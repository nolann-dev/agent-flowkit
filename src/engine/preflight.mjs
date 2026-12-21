import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hashPath, sha256, lstatOrNull, linkPointsTo, writeTarget } from '../fsutil.mjs';
import { inspectBlock } from '../rules/block.mjs';
import { hasImport } from '../rules/imports.mjs';
import { findEntry } from '../state.mjs';
import { discoverSkills } from '../deps/discover.mjs';

/**
 * Status of one planned op against the filesystem and state:
 *  create    – destination absent (or block absent from an existing file)
 *  update    – flowkit-managed and untouched, but differs from the plan
 *  unchanged – already exactly as planned
 *  modified  – flowkit-managed but changed by the user; never overwritten
 *  conflict  – exists and is not flowkit-managed; sync aborts before writing
 */
function classifyInstall(abs, op, entry, mode) {
  const st = lstatOrNull(abs);
  if (!st) return { status: 'create' };
  if (!entry) return { status: 'conflict', reason: 'exists and is not managed by flowkit' };
  if (entry.kind === 'link') {
    if (!st.isSymbolicLink() || !linkPointsTo(abs, entry.src)) {
      return { status: 'modified', reason: 'managed link was replaced or retargeted' };
    }
    return mode === 'symlink' && entry.src === op.src ? { status: 'unchanged' } : { status: 'update' };
  }
  if (entry.kind === 'copy') {
    if (st.isSymbolicLink() || hashPath(abs) !== entry.hash) {
      return { status: 'modified', reason: 'managed copy was edited' };
    }
    const same = mode === 'copy' && entry.src === op.src && hashPath(op.src) === entry.hash;
    return same ? { status: 'unchanged' } : { status: 'update' };
  }
  return { status: 'conflict', reason: `state records a ${entry.kind}, but the plan installs a skill or agent` };
}

function classifyFile(abs, op, entry) {
  const st = lstatOrNull(abs);
  if (!st) return { status: 'create' };
  if (!entry || entry.kind !== 'file') return { status: 'conflict', reason: 'exists and is not managed by flowkit' };
  if (!st.isFile() || sha256(fs.readFileSync(abs)) !== entry.hash) {
    return { status: 'modified', reason: 'managed file was edited' };
  }
  return entry.hash === sha256(op.content) ? { status: 'unchanged' } : { status: 'update' };
}

function classifyBlock(abs, op, entry) {
  // A symlinked instruction file (e.g. AGENTS.md → shared rules) is patched through the link.
  const target = writeTarget(abs);
  if (entry?.target !== undefined && target !== entry.target) {
    return { status: 'modified', reason: 'instruction file now points elsewhere' };
  }
  const st = lstatOrNull(target);
  if (!st) return { status: 'create' };
  if (!st.isFile()) return { status: 'conflict', reason: 'is not a regular file' };
  const text = fs.readFileSync(abs, 'utf8');
  const found = inspectBlock(text);
  if (found.status === 'conflict') return { status: 'conflict', reason: found.message };
  if (found.status === 'none') return { status: 'create' };
  if (!entry || entry.kind !== 'block') return { status: 'update', reason: 'adopting existing flowkit block' };
  const current = text.slice(found.block.start, found.block.end);
  if (sha256(current) !== entry.hash) return { status: 'modified', reason: 'managed block was edited' };
  return current === op.content ? { status: 'unchanged' } : { status: 'update' };
}

function classifyLine(abs, entry) {
  const target = writeTarget(abs);
  if (entry?.target !== undefined && target !== entry.target) {
    return { status: 'modified', reason: 'instruction file now points elsewhere' };
  }
  const st = lstatOrNull(target);
  if (!st) return { status: 'create' };
  if (!st.isFile()) return { status: 'conflict', reason: 'is not a regular file' };
  return hasImport(fs.readFileSync(abs, 'utf8')) ? { status: 'unchanged' } : { status: 'create' };
}

export function classify({ root, op, entry, mode }) {
  const abs = path.join(root, op.dest);
  if (op.kind === 'install') return classifyInstall(abs, op, entry, mode);
  if (op.kind === 'file') return classifyFile(abs, op, entry);
  if (op.kind === 'line') return classifyLine(abs, entry);
  return classifyBlock(abs, op, entry);
}

/**
 * Where dest would really live: realpath of its nearest existing ancestor plus the rest.
 * Lets preflight spot two dests that alias through a symlinked parent directory
 * (e.g. dsh-pilot-board links .agents/skills → ../.agent/skills).
 */
export function realDest(root, dest) {
  let dir = path.dirname(path.join(root, dest));
  const rest = [path.basename(dest)];
  while (!fs.existsSync(dir)) {
    rest.unshift(path.basename(dir));
    dir = path.dirname(dir);
  }
  return path.join(fs.realpathSync(dir), ...rest);
}

function isInside(dir, target) {
  const rel = path.relative(dir, target);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * A foreign copy of the same skill name in another root that an owning adapter reads.
 * Flowkit-managed copies are excluded, and the destination itself is never "another root".
 */
function duplicateReason(context, op) {
  if (op.kind !== 'install') return null;
  const { root, home, scope, adapters, found } = context;
  const destAbs = path.resolve(root, op.dest);
  const name = path.basename(op.dest);
  const base = scope === 'global' ? home : root;
  for (const owner of op.owners ?? []) {
    const adapter = adapters.find((candidate) => candidate.name === owner);
    if (!adapter) continue;
    const roots = new Set((adapter.reads?.[scope] ?? []).map((rel) => path.resolve(base, rel)));
    if (![...roots].some((dir) => isInside(dir, destAbs))) continue;
    const foreign = (found.get(name) ?? [])
      .filter((entry) => !entry.managed && entry.realPath !== null && entry.path !== destAbs
        && roots.has(path.dirname(path.resolve(entry.path))))
      .sort((a, b) => a.path.localeCompare(b.path));
    if (foreign.length > 0) return `${adapter.name} already reads ${foreign[0].path}`;
  }
  return null;
}

/**
 * Classify every planned op. An op whose real location equals an earlier op's is 'shared'
 * and skipped; an install shadowed by an unmanaged copy in another root an owning adapter
 * reads is 'duplicate' and skipped. Returns items: { op, entry, status, reason? }.
 */
export function preflight({ root, plan, state, mode, home = os.homedir(), scope, adapters = [] }) {
  const managedPaths = new Set(state.entries.map((entry) => path.resolve(root, entry.dest)));
  const needsDiscovery = plan.ops.some((op) => op.kind === 'install' && (op.owners?.length ?? 0) > 0);
  const found = needsDiscovery && scope !== undefined
    ? discoverSkills({ root, home, adapters, scope, managedPaths })
    : new Map();
  const context = { root, home, scope, adapters, found };
  const seen = new Map();
  return plan.ops.map((op) => {
    const real = realDest(root, op.dest);
    if (seen.has(real)) return { op, entry: null, status: 'shared', reason: `same location as ${seen.get(real)}` };
    seen.set(real, op.dest);
    const entry = findEntry(state, op.dest);
    const classified = classify({ root, op, entry, mode });
    if (classified.status !== 'conflict' && classified.status !== 'modified') {
      const reason = duplicateReason(context, op);
      if (reason) return { op, entry: null, status: 'duplicate', reason };
    }
    return { op, entry, ...classified };
  });
}
