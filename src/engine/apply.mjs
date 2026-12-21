import fs from 'node:fs';
import path from 'node:path';
import { FlowkitError } from '../errors.mjs';
import { copyDir, hashPath, sha256, lstatOrNull, writeFileAtomic, writeTarget } from '../fsutil.mjs';
import { upsertBlock } from '../rules/block.mjs';
import { addImportLine } from '../rules/imports.mjs';
import { dropEntry, putEntry, saveState } from '../state.mjs';
import { assertOpKind } from './ops.mjs';

/** Create missing parent directories of dest, recording each one in state.dirs. */
function ensureParents(root, dest, state) {
  const parts = path.posix.dirname(dest).split('/').filter((p) => p !== '.');
  let rel = '';
  for (const part of parts) {
    rel = rel ? `${rel}/${part}` : part;
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) {
      fs.mkdirSync(abs);
      state.dirs.push(rel);
    }
  }
}

function clear(abs) {
  if (lstatOrNull(abs)) fs.rmSync(abs, { recursive: true, force: true });
}

function installLink(abs, op) {
  clear(abs);
  const type = op.isDir ? (process.platform === 'win32' ? 'junction' : 'dir') : 'file';
  try {
    fs.symlinkSync(op.src, abs, type);
  } catch (error) {
    if (error.code === 'EPERM') {
      throw new FlowkitError(`cannot create symlink ${abs} (${error.code}); re-run with --copy`);
    }
    throw error;
  }
  return { kind: 'link', dest: op.dest, src: op.src };
}

function installCopy(abs, op) {
  const tmp = `${abs}.flowkit-tmp-${process.pid}`;
  clear(tmp);
  try {
    if (op.isDir) copyDir(op.src, tmp);
    else fs.copyFileSync(op.src, tmp);
    clear(abs);
    fs.renameSync(tmp, abs);
  } catch (error) {
    clear(tmp);
    throw error;
  }
  return { kind: 'copy', dest: op.dest, src: op.src, hash: hashPath(abs) };
}

function writeFile(abs, op) {
  writeFileAtomic(abs, op.content);
  return { kind: 'file', dest: op.dest, hash: sha256(op.content) };
}

function writeBlock(abs, op, prev) {
  const before = lstatOrNull(abs) ? fs.readFileSync(abs, 'utf8') : null;
  const { text, sep } = upsertBlock(before, op.content);
  const target = writeTarget(abs);
  writeFileAtomic(target, text);
  const prevBlock = prev?.kind === 'block' ? prev : null;
  return {
    kind: 'block',
    dest: op.dest,
    hash: sha256(op.content),
    sep: sep ?? prevBlock?.sep ?? '',
    createdFile: before === null || (prevBlock?.createdFile ?? false),
    target,
  };
}

function writeLine(abs, op) {
  const before = lstatOrNull(abs) ? fs.readFileSync(abs, 'utf8') : null;
  const { text, sep } = addImportLine(before);
  const target = writeTarget(abs);
  writeFileAtomic(target, text);
  return { kind: 'line', dest: op.dest, sep, createdFile: before === null, target };
}

/**
 * Execute preflighted items. Skips unchanged/modified items; state is saved after every
 * write so an interrupted run can be resumed by sync or cleaned by unlink.
 * Returns [{ dest, status, reason? }].
 */
export function applyPlan({ root, items, state, mode, dryRun = false }) {
  const results = [];
  for (const item of items) {
    const { op, status } = item;
    assertOpKind(op.kind);
    if (status === 'conflict') throw new FlowkitError(`internal: conflict reached apply for ${op.dest}`);
    if (status === 'unchanged' || status === 'modified' || status === 'shared' || status === 'duplicate' || dryRun) {
      if (dryRun && op.dependency && status === 'create') {
        results.push({ dest: op.dest, status, reason: op.dryRunReason });
      } else {
        results.push({ dest: op.dest, status, reason: item.reason });
      }
      continue;
    }
    const abs = path.join(root, op.dest);
    ensureParents(root, op.dest, state);
    let entry;
    switch (op.kind) {
      case 'install':
        entry = mode === 'copy' ? installCopy(abs, op) : installLink(abs, op);
        break;
      case 'file': entry = writeFile(abs, op); break;
      case 'line': entry = writeLine(abs, op); break;
      case 'block': entry = writeBlock(abs, op, item.entry); break;
      default: throw new Error(`unknown op kind: ${op.kind}`);
    }
    if (op.dependency) entry.dependency = true;
    if (item.entry && item.entry.dest !== entry.dest) dropEntry(state, item.entry.dest);
    putEntry(state, entry);
    saveState(root, state);
    results.push({ dest: op.dest, status, reason: item.reason });
  }
  return results;
}
