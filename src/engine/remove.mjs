import fs from 'node:fs';
import path from 'node:path';
import { hashPath, sha256, lstatOrNull, linkPointsTo, writeFileAtomic, writeTarget } from '../fsutil.mjs';
import { inspectBlock, removeBlock } from '../rules/block.mjs';
import { removeImportLine } from '../rules/imports.mjs';
import { assertEntryKind } from './ops.mjs';

/**
 * Remove one managed entry only if it is still exactly what flowkit wrote.
 * Returns 'removed' | 'missing' | 'modified' (modified items are left on disk).
 * Block files are edited through a symlink, never replacing or deleting the link itself.
 */
export function removeManaged(root, entry) {
  assertEntryKind(entry.kind);
  const abs = path.join(root, entry.dest);
  const st = lstatOrNull(abs);
  if (!st) return 'missing';
  if (entry.kind === 'link') {
    if (!st.isSymbolicLink() || !linkPointsTo(abs, entry.src)) return 'modified';
    fs.unlinkSync(abs);
    return 'removed';
  }
  if (entry.kind === 'copy' || entry.kind === 'file') {
    if (st.isSymbolicLink() || hashPath(abs) !== entry.hash) return 'modified';
    fs.rmSync(abs, { recursive: true, force: true });
    return 'removed';
  }
  if (entry.kind === 'line') {
    if (entry.target !== undefined && writeTarget(abs) !== entry.target) return 'modified';
    const text = fs.readFileSync(abs, 'utf8');
    const next = removeImportLine(text, entry.sep);
    if (next === text) return 'modified';
    if (next === '' && entry.createdFile && !st.isSymbolicLink()) fs.unlinkSync(abs);
    else writeFileAtomic(writeTarget(abs), next);
    return 'removed';
  }
  if (entry.target !== undefined && writeTarget(abs) !== entry.target) return 'modified';
  const text = fs.readFileSync(abs, 'utf8');
  const found = inspectBlock(text);
  if (found.status === 'none') return 'missing';
  if (found.status === 'conflict') return 'modified';
  if (sha256(text.slice(found.block.start, found.block.end)) !== entry.hash) return 'modified';
  const next = removeBlock(text, entry.sep);
  if (next === '' && entry.createdFile && !st.isSymbolicLink()) fs.unlinkSync(abs);
  else writeFileAtomic(writeTarget(abs), next);
  return 'removed';
}

/** Remove flowkit-created directories that are now empty (deepest first); keep the rest tracked. */
export function pruneEmptyDirs(root, state) {
  for (const rel of [...state.dirs].reverse()) {
    const abs = path.join(root, rel);
    const st = lstatOrNull(abs);
    if (!st) state.dirs = state.dirs.filter((d) => d !== rel);
    else if (st.isDirectory() && fs.readdirSync(abs).length === 0) {
      fs.rmdirSync(abs);
      state.dirs = state.dirs.filter((d) => d !== rel);
    }
  }
}
