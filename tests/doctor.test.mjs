import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runSync } from '../src/engine/sync.mjs';
import { runDoctor } from '../src/engine/doctor.mjs';
import { SYMLINKS, makeHome, makeRepo, tmpDir, withManifest, writeTree } from './helpers.mjs';

function setup(t) {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const home = makeHome(t);
  const opts = {
    sourceRoot, root, home, scope: 'project', targets: 'all', mode: 'copy', withDeps: true,
  };
  return { sourceRoot, root, opts };
}

const codes = (r) => r.checks.map((c) => `${c.level} ${c.code} ${c.path ?? ''}`.trim());

test('a fresh sync is healthy', (t) => {
  const { opts } = setup(t);
  runSync(opts);
  assert.deepEqual(runDoctor(opts), { ok: true, checks: [] });
});

test('reports items that are not installed', (t) => {
  const { opts } = setup(t);
  const r = runDoctor(opts);
  assert.equal(r.ok, false);
  assert.ok(codes(r).includes('error not-installed AGENTS.md'));
});

test('reports broken links', { skip: !SYMLINKS }, (t) => {
  const { sourceRoot, root, opts } = setup(t);
  const symlinkOpts = { ...opts, mode: 'symlink' };
  runSync(symlinkOpts);
  fs.rmSync(path.join(sourceRoot, 'skills/other-skill'), { recursive: true });
  writeTree(sourceRoot, withManifest({ 'rules/10-extra.md': '# Extra\n\nNew text.\n' }, (m) => {
    delete m.skills['other-skill'];
    m.skills['demo-skill'].uses.skills = [];
  }));
  const r1 = runDoctor({ ...symlinkOpts, targets: null });
  assert.deepEqual(codes(r1), [
    'error broken-link .agents/skills/other-skill',
    'error broken-link .agent/skills/other-skill',
    'error broken-link .claude/skills/other-skill',
  ]);
});

test('reports modified blocks and outdated items', (t) => {
  const { sourceRoot, root, opts } = setup(t);
  runSync(opts);
  writeTree(sourceRoot, withManifest({ 'rules/10-extra.md': '# Extra\n\nNew text.\n' }, (m) => {
    m.skills['demo-skill'].uses.skills = [];
  }));
  const r2 = runDoctor(opts);
  assert.ok(codes(r2).includes('warn outdated AGENTS.md'));
  const agents = path.join(root, 'AGENTS.md');
  fs.writeFileSync(agents, fs.readFileSync(agents, 'utf8').replace('# Core', '# Hacked'));
  assert.ok(codes(runDoctor(opts)).includes('error modified AGENTS.md'));
});

test('reports invalid assets and bad targets', (t) => {
  const sourceRoot = makeRepo(t, withManifest({ 'rules/50-empty.md': '' }, (m) => m.rules.push('50-empty.md')));
  const root = tmpDir(t);
  const home = makeHome(t);
  const r = runDoctor({ sourceRoot, root, home, scope: 'project', targets: 'all' });
  assert.deepEqual(codes(r), ['error invalid-asset']);
  const good = makeRepo(t);
  const r2 = runDoctor({ sourceRoot: good, root, home, scope: 'global', targets: ['pilot-board'] });
  assert.deepEqual(codes(r2), ['error plan']);
});

test('warns about installed items that are no longer selected', (t) => {
  const { opts } = setup(t);
  runSync(opts);
  const r = runDoctor({ ...opts, select: { agents: false } });
  assert.equal(r.ok, true);
  assert.deepEqual(codes(r), [
    'warn dependency',
    'warn not-selected .agent/agents/demo-agent.md',
    'warn not-selected .claude/agents/demo-agent.md',
    'warn not-selected .codex/agents/demo-agent.toml',
    'warn not-selected .gemini/agents/demo-agent.md',
    'warn not-selected .opencode/agents/demo-agent.md',
  ]);
});
