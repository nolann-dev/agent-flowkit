import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { removeManaged, pruneEmptyDirs } from '../src/engine/remove.mjs';
import { hashPath, sha256 } from '../src/fsutil.mjs';
import { SYMLINKS, tmpDir, writeTree, snapshot } from './helpers.mjs';

const BLOCK = '<!-- flowkit:start -->\nx\n<!-- flowkit:end -->';

test('removes an intact link, reports a retargeted one', { skip: !SYMLINKS }, (t) => {
  const root = tmpDir(t);
  writeTree(root, { 'src/a/SKILL.md': 'a', 'src/b/SKILL.md': 'b' });
  fs.symlinkSync(path.join(root, 'src/a'), path.join(root, 'link'), 'dir');
  assert.equal(removeManaged(root, { kind: 'link', dest: 'other', src: path.join(root, 'src/a') }), 'missing');
  assert.equal(removeManaged(root, { kind: 'link', dest: 'link', src: path.join(root, 'src/b') }), 'modified');
  assert.equal(removeManaged(root, { kind: 'link', dest: 'link', src: path.join(root, 'src/a') }), 'removed');
  assert.equal(fs.existsSync(path.join(root, 'link')), false);
  assert.equal(fs.existsSync(path.join(root, 'src/a/SKILL.md')), true, 'link target untouched');
});

test('removes intact copies and files by hash, keeps edited ones', (t) => {
  const root = tmpDir(t);
  writeTree(root, { 'copy/SKILL.md': 'c', 'gen.toml': 'g' });
  const copyHash = hashPath(path.join(root, 'copy'));
  fs.writeFileSync(path.join(root, 'gen.toml'), 'edited');
  assert.equal(removeManaged(root, { kind: 'file', dest: 'gen.toml', hash: sha256('g') }), 'modified');
  assert.equal(removeManaged(root, { kind: 'copy', dest: 'copy', src: '/x', hash: copyHash }), 'removed');
  assert.deepEqual(snapshot(root), { 'gen.toml': 'edited' });
});

test('removes a block, deleting the file only if flowkit created it', (t) => {
  const root = tmpDir(t);
  writeTree(root, { 'A.md': `${BLOCK}\n`, 'B.md': `${BLOCK}\n`, 'C.md': `mine\n\n${BLOCK}\n` });
  const entry = (dest, extra) => ({ kind: 'block', dest, hash: sha256(BLOCK), sep: '', createdFile: false, ...extra });
  assert.equal(removeManaged(root, entry('A.md', { createdFile: true })), 'removed');
  assert.equal(removeManaged(root, entry('B.md')), 'removed');
  assert.equal(removeManaged(root, entry('C.md', { sep: '\n' })), 'removed');
  assert.deepEqual(snapshot(root), { 'B.md': '', 'C.md': 'mine\n' });
  assert.equal(removeManaged(root, entry('C.md', { sep: '\n' })), 'missing');
});

test('pruneEmptyDirs removes only empty tracked dirs, deepest first', (t) => {
  const root = tmpDir(t);
  writeTree(root, { 'a/keep/user.md': 'u' });
  fs.mkdirSync(path.join(root, 'a/empty/deeper'), { recursive: true });
  const state = { version: 1, entries: [], dirs: ['a', 'a/empty', 'a/empty/deeper', 'gone'] };
  pruneEmptyDirs(root, state);
  assert.deepEqual(state.dirs, ['a']);
  assert.deepEqual(snapshot(root), { 'a/': 'dir', 'a/keep/': 'dir', 'a/keep/user.md': 'u' });
});
