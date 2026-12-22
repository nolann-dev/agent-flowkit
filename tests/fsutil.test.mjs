import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { hashPath, sha256, writeFileAtomic, copyDir, linkPointsTo, lstatOrNull, writeTarget } from '../src/fsutil.mjs';
import { SYMLINKS, tmpDir, writeTree } from './helpers.mjs';

test('hashPath hashes files by content', (t) => {
  const dir = tmpDir(t);
  writeTree(dir, { 'a.txt': 'hello' });
  assert.equal(hashPath(path.join(dir, 'a.txt')), sha256('hello'));
});

test('hashPath of a directory is stable and changes when a file changes', (t) => {
  const dir = tmpDir(t);
  writeTree(dir, { 'd/x.md': 'x', 'd/sub/y.md': 'y' });
  const first = hashPath(path.join(dir, 'd'));
  assert.equal(hashPath(path.join(dir, 'd')), first);
  fs.writeFileSync(path.join(dir, 'd/sub/y.md'), 'changed');
  assert.notEqual(hashPath(path.join(dir, 'd')), first);
});

test('hashPath of a directory changes when an empty directory is added', (t) => {
  const dir = tmpDir(t);
  writeTree(dir, { 'd/x.md': 'x' });
  const first = hashPath(path.join(dir, 'd'));
  fs.mkdirSync(path.join(dir, 'd/empty'));
  assert.notEqual(hashPath(path.join(dir, 'd')), first);
});

test('hashPath of a directory changes when a symlink is added', { skip: !SYMLINKS }, (t) => {
  const dir = tmpDir(t);
  writeTree(dir, { 'd/x.md': 'x', 'target.md': 'target' });
  const first = hashPath(path.join(dir, 'd'));
  fs.symlinkSync('../target.md', path.join(dir, 'd/link.md'));
  assert.notEqual(hashPath(path.join(dir, 'd')), first);
});

test('writeFileAtomic writes content and leaves no temp file', (t) => {
  const dir = tmpDir(t);
  writeFileAtomic(path.join(dir, 'f.json'), '{}\n');
  assert.deepEqual(fs.readdirSync(dir), ['f.json']);
  assert.equal(fs.readFileSync(path.join(dir, 'f.json'), 'utf8'), '{}\n');
});

test('copyDir copies a tree with identical hash', (t) => {
  const dir = tmpDir(t);
  writeTree(dir, { 'src/a.md': 'a', 'src/r/b.md': 'b' });
  copyDir(path.join(dir, 'src'), path.join(dir, 'dest'));
  assert.equal(hashPath(path.join(dir, 'dest')), hashPath(path.join(dir, 'src')));
});

test('linkPointsTo and lstatOrNull', { skip: !SYMLINKS }, (t) => {
  const dir = tmpDir(t);
  writeTree(dir, { 'target/a.md': 'a' });
  fs.symlinkSync(path.join(dir, 'target'), path.join(dir, 'link'), 'dir');
  assert.equal(linkPointsTo(path.join(dir, 'link'), path.join(dir, 'target')), true);
  assert.equal(linkPointsTo(path.join(dir, 'link'), path.join(dir, 'other')), false);
  assert.equal(lstatOrNull(path.join(dir, 'missing')), null);
  assert.equal(lstatOrNull(path.join(dir, 'link')).isSymbolicLink(), true);
});

test('writeTarget follows a symlink to an existing file, otherwise returns the path', { skip: !SYMLINKS }, (t) => {
  const dir = tmpDir(t);
  writeTree(dir, { 'shared/RULES.md': 'x' });
  fs.symlinkSync(path.join(dir, 'shared/RULES.md'), path.join(dir, 'AGENTS.md'));
  fs.symlinkSync(path.join(dir, 'missing.md'), path.join(dir, 'dangling.md'));
  assert.equal(writeTarget(path.join(dir, 'AGENTS.md')), path.join(dir, 'shared/RULES.md'));
  assert.equal(writeTarget(path.join(dir, 'dangling.md')), path.join(dir, 'dangling.md'));
  assert.equal(writeTarget(path.join(dir, 'plain.md')), path.join(dir, 'plain.md'));
});
