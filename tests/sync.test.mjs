import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runSync } from '../src/engine/sync.mjs';
import { loadState } from '../src/state.mjs';
import { SYMLINKS, makeHome, makeRepo, tmpDir, writeTree, snapshot } from './helpers.mjs';

function setup(t) {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const home = makeHome(t);
  const sync = (extra = {}) => runSync({ sourceRoot, root, home, scope: 'project', targets: 'all', mode: 'copy', ...extra });
  return { sourceRoot, root, sync };
}

test('fresh project sync links skills and agents and writes the rules block', { skip: !SYMLINKS }, (t) => {
  const { sourceRoot, root, sync } = setup(t);
  const { results, notes } = sync({ mode: 'symlink' });
  assert.ok(results.every((r) => r.status === 'create'));
  assert.equal(fs.readlinkSync(path.join(root, '.agents/skills/demo-skill')), path.join(sourceRoot, 'skills/demo-skill'));
  const agentFile = path.join(root, '.agent/agents/demo-agent.md');
  assert.equal(fs.lstatSync(agentFile).isFile(), true, 'pilot-board agents are regular files, never symlinks');
  assert.equal(fs.readFileSync(agentFile, 'utf8'), fs.readFileSync(path.join(sourceRoot, 'agents/demo-agent.md'), 'utf8'));
  assert.match(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), /^<!-- flowkit:start -->\n# Core/);
  assert.deepEqual(loadState(root).dirs, [
    '.agents', '.agents/skills', '.agent', '.agent/skills', '.agent/agents',
    '.claude', '.claude/skills', '.claude/agents', '.codex', '.codex/agents',
    '.gemini', '.gemini/agents', '.opencode', '.opencode/agents',
  ]);
  assert.equal(notes.length, 1);
});

test('sync is idempotent', (t) => {
  const { root, sync } = setup(t);
  sync();
  const before = snapshot(root);
  const { results } = sync();
  assert.ok(results.every((r) => r.status === 'unchanged'));
  assert.deepEqual(snapshot(root), before);
});

test('sync records the effective desired state in lastSync', (t) => {
  const { root, sync } = setup(t);
  sync({ targets: ['claude'], select: { agents: false } });
  assert.deepEqual(loadState(root).lastSync, {
    targets: ['claude'],
    select: { agents: false },
    scope: 'project',
  });
});

test('an unmanaged destination aborts sync with no changes', (t) => {
  const { root, sync } = setup(t);
  writeTree(root, { '.agents/skills/demo-skill/SKILL.md': 'user owned' });
  const before = snapshot(root);
  assert.throws(() => sync(), /sync aborted; nothing was written[\s\S]*demo-skill: exists and is not managed by flowkit/);
  assert.deepEqual(snapshot(root), before);
});

test('conflicting markers in AGENTS.md abort sync', (t) => {
  const { root, sync } = setup(t);
  writeTree(root, { 'AGENTS.md': '<!-- flowkit:start -->\nunclosed\n' });
  assert.throws(() => sync(), /AGENTS\.md: unclosed flowkit:start marker/);
});

test('dry run writes nothing', (t) => {
  const { root, sync } = setup(t);
  const { results } = sync({ dryRun: true });
  assert.ok(results.every((r) => r.status === 'create'));
  assert.deepEqual(snapshot(root), {});
});

test('existing AGENTS.md content outside the block is preserved', (t) => {
  const { root, sync } = setup(t);
  writeTree(root, { 'AGENTS.md': '# My project\n\nMy rules.\n' });
  sync();
  const text = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.ok(text.startsWith('# My project\n\nMy rules.\n\n<!-- flowkit:start -->'));
});

test('rule changes update the block in place', (t) => {
  const { sourceRoot, root, sync } = setup(t);
  writeTree(root, { 'AGENTS.md': 'top\n' });
  sync();
  writeTree(sourceRoot, { 'rules/10-extra.md': '# Extra\n\nChanged.\n' });
  const { results } = sync();
  assert.equal(results.find((r) => r.dest === 'AGENTS.md').status, 'update');
  assert.match(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), /^top\n\n<!-- flowkit:start -->[\s\S]*Changed\./);
});

test('copy mode copies, updates from source, and never overwrites user edits', (t) => {
  const { sourceRoot, root, sync } = setup(t);
  sync({ mode: 'copy' });
  const copied = path.join(root, '.agents/skills/other-skill/SKILL.md');
  assert.equal(fs.lstatSync(path.join(root, '.agents/skills/other-skill')).isSymbolicLink(), false);
  writeTree(sourceRoot, { 'skills/other-skill/SKILL.md': fs.readFileSync(copied, 'utf8') + '\nMore.\n' });
  const second = sync({ mode: 'copy' });
  assert.equal(second.results.find((r) => r.dest === '.agents/skills/other-skill').status, 'update');
  assert.match(fs.readFileSync(copied, 'utf8'), /More\./);
  fs.writeFileSync(copied, 'user edit');
  const third = sync({ mode: 'copy' });
  const item = third.results.find((r) => r.dest === '.agents/skills/other-skill');
  assert.deepEqual([item.status, item.reason], ['modified', 'managed copy was edited']);
  assert.equal(fs.readFileSync(copied, 'utf8'), 'user edit');
});

test('switching from copy to symlink mode replaces untouched copies with links', { skip: !SYMLINKS }, (t) => {
  const { root, sync } = setup(t);
  sync({ mode: 'copy' });
  sync({ mode: 'symlink' });
  assert.equal(fs.lstatSync(path.join(root, '.agents/skills/demo-skill')).isSymbolicLink(), true);
});

test('invalid assets abort before writing', (t) => {
  const sourceRoot = makeRepo(t, { 'agents/bad.md': '---\nname: bad\n---\nbody\n' });
  const root = tmpDir(t);
  assert.throws(
    () => runSync({ sourceRoot, root, scope: 'project', targets: 'all', mode: 'copy' }),
    /validation failed:\n {2}agents\/bad\.md: description/,
  );
  assert.deepEqual(snapshot(root), {});
});

test('agent source changes update the pilot-board copy; user edits are kept', (t) => {
  const { sourceRoot, root, sync } = setup(t);
  sync();
  writeTree(sourceRoot, { 'agents/demo-agent.md': '---\nname: demo-agent\ndescription: Fixture agent used by tests.\n---\n\nUpdated.\n' });
  const second = sync();
  assert.equal(second.results.find((r) => r.dest === '.agent/agents/demo-agent.md').status, 'update');
  assert.match(fs.readFileSync(path.join(root, '.agent/agents/demo-agent.md'), 'utf8'), /Updated\./);
  fs.writeFileSync(path.join(root, '.agent/agents/demo-agent.md'), 'mine');
  assert.equal(sync().results.find((r) => r.dest === '.agent/agents/demo-agent.md').status, 'modified');
});

test('dests aliased through a symlinked parent are written once (pilot-board layout)', { skip: !SYMLINKS }, (t) => {
  const { root, sync } = setup(t);
  fs.mkdirSync(path.join(root, '.agent/skills'), { recursive: true });
  fs.mkdirSync(path.join(root, '.agents'));
  fs.symlinkSync('../.agent/skills', path.join(root, '.agents/skills'), 'dir');
  const { results } = sync({ mode: 'symlink' });
  const item = results.find((r) => r.dest === '.agent/skills/demo-skill');
  assert.deepEqual([item.status, item.reason], ['shared', 'same location as .agents/skills/demo-skill']);
  assert.ok(fs.lstatSync(path.join(root, '.agent/skills/demo-skill')).isSymbolicLink());
  assert.ok(sync({ mode: 'symlink' }).results.every((r) => r.status === 'unchanged' || r.status === 'shared'));
});

test('global scope writes under the given home and rejects project-only targets', { skip: !SYMLINKS }, (t) => {
  const sourceRoot = makeRepo(t);
  const home = tmpDir(t);
  runSync({ sourceRoot, root: home, scope: 'global', targets: 'all', mode: 'symlink' });
  assert.ok(fs.existsSync(path.join(home, '.agents/AGENTS.md')));
  assert.ok(fs.lstatSync(path.join(home, '.agents/skills/demo-skill')).isSymbolicLink());
  assert.equal(fs.existsSync(path.join(home, '.agent')), false);
  assert.throws(
    () => runSync({ sourceRoot, root: home, scope: 'global', targets: ['pilot-board'], mode: 'symlink' }),
    /target "pilot-board" does not support global scope/,
  );
});

test('selection installs only selected items and compiles only selected rules', (t) => {
  const { root, sync } = setup(t);
  const { warnings } = sync({ select: { skills: { include: ['demo-skill'] }, agents: false, rules: { exclude: ['00-core.md'] } } });
  assert.deepEqual(warnings, [
    'demo-skill: agent demo-agent is not selected → that step runs inline in the current session',
    'demo-skill: skill other-skill is not selected → demo-skill will say so and offer an installed alternative',
    'missing superpowers skill brainstorming for dsh, pilot-board, claude, codex, cursor, gemini, opencode; run flowkit sync --with-deps (pinned v7.1.0) or clone https://github.com/obra/superpowers.git at v7.1.0',
  ]);
  assert.ok(fs.existsSync(path.join(root, '.agents/skills/demo-skill')));
  assert.equal(fs.existsSync(path.join(root, '.agents/skills/other-skill')), false);
  assert.equal(fs.existsSync(path.join(root, '.agent/agents')), false);
  const agentsMd = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.ok(agentsMd.includes('# Extra') && !agentsMd.includes('# Core'));
});

test('deselected items are removed on the next sync; dry run only lists them', (t) => {
  const { root, sync } = setup(t);
  writeTree(root, { 'AGENTS.md': 'mine\n' });
  sync();
  const dry = sync({ dryRun: true, select: { skills: { exclude: ['other-skill'] }, agents: false, rules: false } });
  assert.deepEqual(dry.results.filter((r) => r.status === 'remove').map((r) => r.dest).sort(), [
    '.agent/agents/demo-agent.md', '.agent/skills/other-skill', '.agents/skills/other-skill',
    '.claude/agents/demo-agent.md', '.claude/skills/other-skill', '.codex/agents/demo-agent.toml',
    '.gemini/agents/demo-agent.md', '.opencode/agents/demo-agent.md',
    'AGENTS.md', 'CLAUDE.md', 'GEMINI.md',
  ]);
  assert.ok(fs.existsSync(path.join(root, '.agents/skills/other-skill')), 'dry run removed nothing');
  const real = sync({ select: { skills: { exclude: ['other-skill'] }, agents: false, rules: false } });
  assert.equal(real.results.filter((r) => r.status === 'removed').length, 11);
  assert.equal(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), 'mine\n');
  assert.equal(fs.existsSync(path.join(root, '.agent/agents')), false, 'empty flowkit dir pruned');
  assert.ok(fs.existsSync(path.join(root, '.agent/skills/demo-skill')));
});

test('dropping a target removes its items; user-edited copies are kept', (t) => {
  const { root, sync } = setup(t);
  sync({ mode: 'copy' });
  fs.writeFileSync(path.join(root, '.agent/agents/demo-agent.md'), 'edited');
  const { results } = sync({ mode: 'copy', targets: ['dsh'] });
  const status = (dest) => results.find((r) => r.dest === dest).status;
  assert.equal(status('.agent/agents/demo-agent.md'), 'kept-modified');
  assert.equal(status('.agent/skills/demo-skill'), 'removed');
  assert.equal(status('AGENTS.md'), 'unchanged');
  assert.equal(fs.readFileSync(path.join(root, '.agent/agents/demo-agent.md'), 'utf8'), 'edited');
  assert.equal(fs.existsSync(path.join(root, '.agent/skills')), false);
});

test('unknown selected names warn from config and fail from flags', (t) => {
  const { sync } = setup(t);
  const { warnings } = sync({ select: { skills: { exclude: ['gone'] } } });
  assert.match(warnings[0], /select\.skills: "gone" does not exist/);
  assert.throws(() => sync({ select: { skills: { include: ['gone'] } }, strictKinds: ['skills'] }), (e) => e.exitCode === 2);
});

test('unknown target names are usage errors; unsupported scopes are operational errors', (t) => {
  const { sync } = setup(t);
  assert.throws(
    () => sync({ targets: ['nope'] }),
    (error) => error.exitCode === 2 && /unknown target "nope"/.test(error.message),
  );
  assert.throws(
    () => sync({ targets: ['pilot-board'], scope: 'global' }),
    (error) => error.exitCode === 1 && /does not support global scope/.test(error.message),
  );
});

test('a failed copy install leaves no temp directory and can be retried', (t) => {
  const { root, sync } = setup(t);
  const original = fs.copyFileSync;
  let calls = 0;
  fs.copyFileSync = (...args) => {
    calls++;
    if (calls === 2) {
      const error = new Error('no space left on device');
      error.code = 'ENOSPC';
      throw error;
    }
    return original.apply(fs, args);
  };
  t.after(() => { fs.copyFileSync = original; });
  try {
    assert.throws(() => sync({ mode: 'copy' }), /ENOSPC|no space left/);
  } finally {
    fs.copyFileSync = original;
  }
  const { results } = sync({ mode: 'copy' });
  assert.ok(results.some((r) => r.status === 'create'));
  const leftovers = [];
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.name.includes('.flowkit-tmp-')) leftovers.push(r);
      if (entry.isDirectory()) walk(r);
    }
  };
  walk('');
  assert.deepEqual(leftovers, []);
});
