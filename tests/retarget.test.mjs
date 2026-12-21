import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runSync } from '../src/engine/sync.mjs';
import { runUnlink } from '../src/engine/unlink.mjs';
import { runDoctor } from '../src/engine/doctor.mjs';
import { SYMLINKS, makeHome, makeRepo, tmpDir, writeTree } from './helpers.mjs';

test('an instruction symlink retargeted to another file is never edited', { skip: !SYMLINKS }, (t) => {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const home = makeHome(t);
  const opts = { sourceRoot, root, home, scope: 'project', targets: ['claude'], mode: 'copy' };
  runSync(opts);
  const claude = path.join(root, 'CLAUDE.md');
  assert.equal(fs.readFileSync(claude, 'utf8'), '@AGENTS.md\n');

  const userText = '# my own file\n\n@AGENTS.md\n';
  writeTree(root, { 'shared/USER.md': userText });
  fs.rmSync(claude);
  fs.symlinkSync('shared/USER.md', claude);

  const again = runSync(opts);
  const item = again.results.find((r) => r.dest === 'CLAUDE.md');
  assert.deepEqual([item.status, item.reason], ['modified', 'instruction file now points elsewhere']);
  assert.equal(fs.readFileSync(path.join(root, 'shared/USER.md'), 'utf8'), userText);

  const doctor = runDoctor(opts);
  assert.ok(doctor.checks.some((check) => check.code === 'modified' && check.path === 'CLAUDE.md'
    && check.message === 'instruction file now points elsewhere'));

  const unlinked = runUnlink({ root });
  assert.equal(unlinked.find((r) => r.dest === 'CLAUDE.md').outcome, 'modified');
  assert.equal(fs.readFileSync(path.join(root, 'shared/USER.md'), 'utf8'), userText);

  runSync(opts);
  assert.equal(fs.readFileSync(path.join(root, 'shared/USER.md'), 'utf8'), userText);
});
