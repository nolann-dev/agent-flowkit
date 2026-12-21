import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { FlowkitError } from '../errors.mjs';
import { lstatOrNull } from '../fsutil.mjs';

const STANDARD_ROOTS = ['.agents', '.claude'];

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

function git(runGit, args) {
  try {
    return runGit(args) ?? '';
  } catch (error) {
    if (error instanceof FlowkitError) throw error;
    const detail = String(error.stderr ?? error.message ?? error).trim();
    throw new FlowkitError(`git ${args.join(' ')} failed${detail ? `: ${detail}` : ''}`);
  }
}

/**
 * Make sure every missing superpowers skill has a local source directory. An existing
 * unmanaged install in a standard home skill root is reused; otherwise the pinned tag is
 * cloned (or refreshed) into the vendor directory. Returns { sourceRoot, cloned } where
 * sourceRoot contains `skills/<name>`.
 */
export function ensureSuperpowers({
  home, manifest, missing, runGit = defaultRunGit, managedPaths = new Set(),
}) {
  const managed = new Set([...managedPaths].map((p) => path.resolve(p)));
  for (const rel of STANDARD_ROOTS) {
    const sourceRoot = path.join(home, rel);
    const reusable = missing.every((name) => usableSkill(sourceRoot, name)
      && !managed.has(path.resolve(sourceRoot, 'skills', name)));
    if (reusable) return { sourceRoot, cloned: false };
  }

  const { repo, tag } = manifest.superpowers;
  const vendorDir = path.join(home, '.agents', 'vendor', 'obra-superpowers');
  const present = lstatOrNull(vendorDir) !== null;
  if (!present) {
    fs.mkdirSync(path.dirname(vendorDir), { recursive: true });
    git(runGit, ['clone', '--branch', tag, '--depth', '1', repo, vendorDir]);
    return { sourceRoot: vendorDir, cloned: true };
  }
  if (lstatOrNull(path.join(vendorDir, '.git')) === null) {
    throw new FlowkitError(
      `superpowers directory ${vendorDir} exists but is not a git checkout; remove it or install ${repo} at ${tag} there`,
    );
  }
  const remote = String(git(runGit, ['-C', vendorDir, 'config', '--get', 'remote.origin.url'])).trim();
  if (remote !== repo) {
    throw new FlowkitError(
      `superpowers checkout ${vendorDir} has remote ${remote || '(none)'}, expected ${repo}; remove it or install ${repo} at ${tag} there`,
    );
  }
  git(runGit, ['-C', vendorDir, 'fetch', '--depth', '1', 'origin', 'tag', tag]);
  git(runGit, ['-C', vendorDir, 'checkout', '--detach', tag]);
  return { sourceRoot: vendorDir, cloned: false };
}
