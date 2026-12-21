import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runSync } from '../src/engine/sync.mjs';
import { runUnlink } from '../src/engine/unlink.mjs';
import { loadState } from '../src/state.mjs';
import { SYMLINKS, makeHome, makeRepo, tmpDir, snapshot, writeTree } from './helpers.mjs';

function setup(t) {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const home = makeHome(t);
  const sync = (extra = {}) => runSync({ sourceRoot, root, home, scope: 'project', targets: 'all', mode: 'copy', ...extra });
  return { sourceRoot, root, sync };
}

test('a symlinked GEMINI.md keeps its block when targets narrow to dsh', { skip: !SYMLINKS }, (t) => {
  const { root, sync } = setup(t);
  writeTree(root, { 'AGENTS.md': '# Mine\n' });
  fs.symlinkSync('AGENTS.md', path.join(root, 'GEMINI.md'));
  const before = snapshot(root);

  sync({ targets: ['dsh', 'gemini'] });
  sync({ targets: ['dsh'] });

  assert.match(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), /<!-- flowkit:start -->/);
  assert.equal(fs.lstatSync(path.join(root, 'GEMINI.md')).isSymbolicLink(), true, 'the user link survives');
  const after = snapshot(root);
  const { results } = sync({ targets: ['dsh'] });
  assert.ok(results.every((r) => r.status === 'unchanged' || r.status === 'shared' || r.status === 'duplicate'));
  assert.deepEqual(snapshot(root), after, 're-sync is idempotent');

  runUnlink({ root });
  assert.deepEqual(snapshot(root), before);
});

test('a symlinked skills parent stays manageable when targets narrow to pilot-board', { skip: !SYMLINKS }, (t) => {
  const { sourceRoot, root, sync } = setup(t);
  fs.mkdirSync(path.join(root, '.agent/skills'), { recursive: true });
  fs.mkdirSync(path.join(root, '.agents'));
  fs.symlinkSync('../.agent/skills', path.join(root, '.agents/skills'), 'dir');
  const before = snapshot(root);

  sync({ targets: ['dsh', 'pilot-board'], mode: 'symlink' });
  const { results } = sync({ targets: ['pilot-board'], mode: 'symlink' });
  assert.ok(!results.some((r) => r.status === 'conflict'));
  assert.equal(fs.lstatSync(path.join(root, '.agents/skills')).isSymbolicLink(), true);
  assert.equal(fs.readlinkSync(path.join(root, '.agents/skills')), '../.agent/skills');
  assert.equal(
    fs.readlinkSync(path.join(root, '.agent/skills/demo-skill')),
    path.join(sourceRoot, 'skills/demo-skill'),
  );
  const after = snapshot(root);
  const again = sync({ targets: ['pilot-board'], mode: 'symlink' });
  assert.ok(again.results.every((r) => r.status === 'unchanged' || r.status === 'shared' || r.status === 'duplicate'));
  assert.deepEqual(snapshot(root), after, 're-sync is idempotent');

  runUnlink({ root });
  assert.deepEqual(snapshot(root), before);
});

test('an aliased state entry re-keys to the planned dest when apply writes it', { skip: !SYMLINKS }, (t) => {
  const { sourceRoot, root, sync } = setup(t);
  fs.mkdirSync(path.join(root, '.agent/skills'), { recursive: true });
  fs.mkdirSync(path.join(root, '.agents'));
  fs.symlinkSync('../.agent/skills', path.join(root, '.agents/skills'), 'dir');

  sync({ targets: ['dsh', 'pilot-board'], mode: 'copy' });
  assert.ok(loadState(root).entries.some((e) => e.dest === '.agents/skills/demo-skill'));
  writeTree(sourceRoot, {
    'skills/demo-skill/SKILL.md':
      '---\nname: demo-skill\ndescription: Use when testing flowkit fixtures.\n---\n\n# Demo\n\nChanged.\n',
  });
  sync({ targets: ['pilot-board'], mode: 'copy' });

  const dests = loadState(root).entries.map((e) => e.dest);
  assert.ok(dests.includes('.agent/skills/demo-skill'));
  assert.ok(!dests.includes('.agents/skills/demo-skill'));
});
