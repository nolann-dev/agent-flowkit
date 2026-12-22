import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runSync } from '../src/engine/sync.mjs';
import { runUnlink } from '../src/engine/unlink.mjs';
import { SYMLINKS, makeRepo, tmpDir, writeTree, snapshot } from './helpers.mjs';

for (const mode of ['symlink', 'copy']) {
  test(`${mode}: unlink restores an empty project byte-for-byte`, { skip: mode === 'symlink' && !SYMLINKS }, (t) => {
    const sourceRoot = makeRepo(t);
    const root = tmpDir(t);
    runSync({ sourceRoot, root, scope: 'project', targets: 'all', mode });
    runUnlink({ root });
    assert.deepEqual(snapshot(root), {});
  });

  test(`${mode}: unlink restores pre-existing user files byte-for-byte`, { skip: mode === 'symlink' && !SYMLINKS }, (t) => {
    const sourceRoot = makeRepo(t);
    const root = tmpDir(t);
    writeTree(root, {
      'AGENTS.md': '# Mine\r\nno trailing newline',
      '.agents/skills/my-own/SKILL.md': 'user skill',
      '.flowkit/config.json': '{"targets":"all"}\n',
      'src/index.js': 'console.log(1)\n',
    });
    const before = snapshot(root);
    runSync({ sourceRoot, root, scope: 'project', targets: 'all', mode });
    assert.notDeepEqual(snapshot(root), before);
    runUnlink({ root });
    assert.deepEqual(snapshot(root), before);
  });
}

test('unlink keeps and reports user-modified items, and is idempotent', (t) => {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  runSync({ sourceRoot, root, scope: 'project', targets: 'all', mode: 'copy' });
  fs.writeFileSync(path.join(root, '.agent/agents/demo-agent.md'), 'edited');
  fs.rmSync(path.join(root, '.agents/skills/other-skill'), { recursive: true });
  const results = runUnlink({ root });
  const outcome = (dest) => results.find((r) => r.dest === dest).outcome;
  assert.equal(outcome('.agent/agents/demo-agent.md'), 'modified');
  assert.equal(outcome('.agents/skills/other-skill'), 'missing');
  assert.equal(outcome('AGENTS.md'), 'removed');
  assert.deepEqual(snapshot(root), { '.agent/': 'dir', '.agent/agents/': 'dir', '.agent/agents/demo-agent.md': 'edited' });
  assert.deepEqual(runUnlink({ root }), []);
});

test('unlink leaves an edited rules block in place', (t) => {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  runSync({ sourceRoot, root, scope: 'project', targets: ['dsh'], mode: 'copy' });
  const file = path.join(root, 'AGENTS.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('Delegate politely.', 'Edited.'));
  const results = runUnlink({ root });
  assert.equal(results.find((r) => r.dest === 'AGENTS.md').outcome, 'modified');
  assert.match(fs.readFileSync(file, 'utf8'), /Edited\./);
});

test('a symlinked AGENTS.md keeps its link; the block goes into the link target', { skip: !SYMLINKS }, (t) => {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  writeTree(root, { 'shared/RULES.md': '# Shared\n' });
  fs.symlinkSync('shared/RULES.md', path.join(root, 'AGENTS.md'));
  const before = snapshot(root);
  runSync({ sourceRoot, root, scope: 'project', targets: ['dsh'], mode: 'symlink' });
  assert.equal(fs.lstatSync(path.join(root, 'AGENTS.md')).isSymbolicLink(), true);
  assert.match(fs.readFileSync(path.join(root, 'shared/RULES.md'), 'utf8'), /^# Shared\n\n<!-- flowkit:start -->/);
  runUnlink({ root });
  assert.deepEqual(snapshot(root), before);
});

test('a copy-mode skill with a user-added empty directory is modified and unlink keeps it', (t) => {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const options = { sourceRoot, root, scope: 'project', targets: ['dsh'], mode: 'copy' };
  runSync(options);
  const empty = path.join(root, '.agents/skills/demo-skill/empty');
  fs.mkdirSync(empty);
  const { results } = runSync(options);
  assert.equal(results.find((r) => r.dest === '.agents/skills/demo-skill').status, 'modified');
  const unlinked = runUnlink({ root });
  assert.equal(unlinked.find((r) => r.dest === '.agents/skills/demo-skill').outcome, 'modified');
  assert.equal(fs.existsSync(empty), true);
});

test('copy mode reproduces empty dirs and symlinks, stays unchanged, and unlinks byte-for-byte', (t) => {
  const sourceRoot = makeRepo(t);
  fs.mkdirSync(path.join(sourceRoot, 'skills/demo-skill/empty'));
  if (SYMLINKS) fs.symlinkSync('references/guide.md', path.join(sourceRoot, 'skills/demo-skill/guide-link.md'));
  const root = tmpDir(t);
  const before = snapshot(root);
  const options = { sourceRoot, root, scope: 'project', targets: ['dsh'], mode: 'copy' };
  runSync(options);
  const dest = path.join(root, '.agents/skills/demo-skill');
  assert.equal(fs.statSync(path.join(dest, 'empty')).isDirectory(), true);
  if (SYMLINKS) assert.equal(fs.readlinkSync(path.join(dest, 'guide-link.md')), 'references/guide.md');
  const { results } = runSync(options);
  assert.equal(results.find((r) => r.dest === '.agents/skills/demo-skill').status, 'unchanged');
  runUnlink({ root });
  assert.deepEqual(snapshot(root), before);
});
