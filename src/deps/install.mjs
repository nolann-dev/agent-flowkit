import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FlowkitError } from '../errors.mjs';
import { lstatOrNull } from '../fsutil.mjs';

const STANDARD_ROOTS = ['.agents', '.claude'];
const VENDOR_MARKER = '.flowkit-vendor';

/** The only external process flowkit ever starts for dependencies is git itself. */
export const defaultRunGit = (args) => execFileSync('git', args, { stdio: 'pipe', encoding: 'utf8' });

function usableSkill(sourceRoot, name) {
  const dir = path.join(sourceRoot, 'skills', name);
  try {
    const real = fs.realpathSync(dir);
    return fs.statSync(real).isDirectory() && fs.existsSync(path.join(real, 'SKILL.md'));
  } catch {
    return false;
  }
}

function standardSourceRoot(home, name, managed) {
  for (const rel of STANDARD_ROOTS) {
    const sourceRoot = path.join(home, rel);
    if (usableSkill(sourceRoot, name) && !managed.has(path.resolve(sourceRoot, 'skills', name))) {
      return sourceRoot;
    }
  }
  return null;
}

function git(runGit, args, hooksPath = null) {
  const command = hooksPath ? ['-c', `core.hooksPath=${hooksPath}`, ...args] : args;
  try {
    return runGit(command) ?? '';
  } catch (error) {
    if (error instanceof FlowkitError) throw error;
    const detail = String(error.stderr ?? error.message ?? error).trim();
    throw new FlowkitError(`git ${args.join(' ')} failed${detail ? `: ${detail}` : ''}`);
  }
}

function readVendorMarker(vendorDir) {
  try {
    return fs.readFileSync(path.join(vendorDir, VENDOR_MARKER), 'utf8').trim();
  } catch {
    return null;
  }
}

function result(sourceRoot, cloned, sources) {
  const out = { sourceRoot, cloned };
  Object.defineProperty(out, 'sources', { value: sources, enumerable: false });
  return out;
}

/**
 * Make sure every missing superpowers skill has a local source directory. An existing
 * unmanaged install in a standard home skill root is reused per skill; if any skill is
 * missing everywhere, the pinned tag is cloned (or refreshed) into the vendor directory.
 * Returns { sourceRoot, cloned } and a non-enumerable `sources` Map (name → root) so
 * callers can link each skill from its own real root.
 */
export function ensureSuperpowers({
  home, manifest, missing, runGit = defaultRunGit, managedPaths = new Set(), dryRun = false,
}) {
  const managed = new Set([...managedPaths].map((p) => path.resolve(p)));
  const sources = new Map();
  const unresolved = [];
  for (const name of missing) {
    const standard = standardSourceRoot(home, name, managed);
    if (standard) sources.set(name, standard);
    else unresolved.push(name);
  }

  const vendorDir = path.join(home, '.agents', 'vendor', 'obra-superpowers');
  let cloned = false;
  if (unresolved.length > 0) {
    if (dryRun) {
      for (const name of unresolved) sources.set(name, vendorDir);
    } else {
      const { repo, tag } = manifest.superpowers;
      const present = lstatOrNull(vendorDir) !== null;
      if (!present) {
        fs.mkdirSync(path.dirname(vendorDir), { recursive: true });
        git(runGit, ['clone', '--branch', tag, '--depth', '1', repo, vendorDir]);
        fs.writeFileSync(path.join(vendorDir, VENDOR_MARKER), repo);
        cloned = true;
      } else {
        if (readVendorMarker(vendorDir) !== repo) {
          throw new FlowkitError(
            `superpowers directory ${vendorDir} is not a flowkit vendor checkout (missing or mismatched ${VENDOR_MARKER}); remove it or install ${repo} at ${tag} there`,
          );
        }
        if (lstatOrNull(path.join(vendorDir, '.git')) === null) {
          throw new FlowkitError(
            `superpowers directory ${vendorDir} exists but is not a git checkout; remove it or install ${repo} at ${tag} there`,
          );
        }
        const hooksPath = fs.mkdtempSync(path.join(os.tmpdir(), 'flowkit-git-hooks-'));
        try {
          const remote = String(git(runGit, ['-C', vendorDir, 'config', '--get', 'remote.origin.url'], hooksPath)).trim();
          if (remote !== repo) {
            throw new FlowkitError(
              `superpowers checkout ${vendorDir} has remote ${remote || '(none)'}, expected ${repo}; remove it or install ${repo} at ${tag} there`,
            );
          }
          git(runGit, ['-C', vendorDir, 'fetch', '--depth', '1', 'origin', 'tag', tag], hooksPath);
          git(runGit, ['-C', vendorDir, 'checkout', '--detach', tag], hooksPath);
        } finally {
          fs.rmSync(hooksPath, { recursive: true, force: true });
        }
      }
      for (const name of unresolved) sources.set(name, vendorDir);
    }
  }
  const roots = [...new Set(sources.values())];
  const sourceRoot = roots.length === 0
    ? path.join(home, '.agents')
    : roots.length === 1 ? roots[0] : unresolved.length > 0 ? vendorDir : roots[0];
  return result(sourceRoot, cloned, sources);
}
