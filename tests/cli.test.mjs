import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { main } from '../src/cli.mjs';
import { makeHome, makeRepo, tmpDir, writeTree, snapshot } from './helpers.mjs';

const BIN = fileURLToPath(new URL('../cli/flowkit.mjs', import.meta.url));

async function run(argv, { cwd, home } = {}) {
  let stdout = '';
  let stderr = '';
  const code = await main(argv, { cwd, home, stdout: (s) => { stdout += s; }, stderr: (s) => { stderr += s; } });
  return { code, stdout, stderr };
}

test('version, help, and usage errors', async () => {
  assert.deepEqual(await run(['--version']), { code: 0, stdout: '0.2.0\n', stderr: '' });
  const help = await run(['--help']);
  assert.equal(help.code, 0);
  assert.match(help.stdout, /^Usage: flowkit <command>/);
  assert.equal((await run([])).code, 2);
  assert.match((await run(['launch'])).stderr, /unknown command "launch"/);
  assert.match((await run(['sync', '--bogus'])).stderr, /Unknown option '--bogus'/);
  assert.match((await run(['build', '--targets', 'all'])).stderr, /option --targets is not supported/);
  assert.equal((await run(['sync', '--scope', 'galaxy', '--targets', 'all'])).code, 2);
});

test('sync → doctor → unlink round trip in a project', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const home = makeHome(t);
  writeTree(project, {
    'AGENTS.md': '# Mine\n',
    '.flowkit/config.json': '{"version":1,"targets":["all"],"mode":"copy"}\n',
  });
  const before = snapshot(project);
  const sync = await run(['sync', '--with-deps', '--targets', 'all', '--source', source], { cwd: project, home });
  assert.equal(sync.code, 0, sync.stderr);
  assert.match(sync.stdout, /created \.agent\/agents\/demo-agent\.md/);
  assert.match(sync.stdout, /note: pilot-board: map a model/);
  const doctor = await run(['doctor', '--targets', 'all', '--source', source, '--json'], { cwd: project, home });
  assert.equal(doctor.code, 0);
  assert.deepEqual(JSON.parse(doctor.stdout), { ok: true, checks: [] });
  const unlink = await run(['unlink'], { cwd: project, home });
  assert.equal(unlink.code, 0);
  assert.deepEqual(snapshot(project), before);
});

test('sync uses targets and mode from .flowkit/config.json', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  writeTree(project, { '.flowkit/config.json': '{"version":1,"targets":["dsh"],"mode":"copy"}' });
  const r = await run(['sync', '--source', source, '--project', project]);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(fs.lstatSync(path.join(project, '.agents/skills/demo-skill')).isSymbolicLink(), false);
  assert.equal(fs.existsSync(path.join(project, '.agent')), false);
});

test('doctor uses the targets from the last sync when none are configured', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const home = makeHome(t, []);
  const sync = await run(['sync', '--targets', 'claude', '--source', source], { cwd: project, home });
  assert.equal(sync.code, 0, sync.stderr);
  const doctor = await run(['doctor', '--json', '--source', source], { cwd: project, home });
  assert.equal(doctor.code, 1);
  const report = JSON.parse(doctor.stdout);
  assert.ok(report.checks.some((c) => c.code === 'dependency-missing'));
});

test('doctor uses the selection recorded by the last sync', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const home = makeHome(t);
  const sync = await run(['sync', '--targets', 'claude', '--agents', 'none', '--source', source], { cwd: project, home });
  assert.equal(sync.code, 0, sync.stderr);
  const doctor = await run(['doctor', '--no-deps', '--source', source], { cwd: project, home });
  assert.equal(doctor.code, 0, doctor.stdout);
  assert.match(doctor.stdout, /doctor: ok/);
});

test('plain sync re-applies the last synced targets', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const home = makeHome(t);
  const first = await run(['sync', '--targets', 'claude', '--source', source], { cwd: project, home });
  assert.equal(first.code, 0, first.stderr);
  fs.rmSync(path.join(project, '.claude/agents/demo-agent.md'));
  const second = await run(['sync', '--source', source], { cwd: project, home });
  assert.equal(second.code, 0, second.stderr);
  assert.match(second.stdout, /created \.claude\/agents\/demo-agent\.md/);
  assert.equal(fs.existsSync(path.join(project, '.claude/agents/demo-agent.md')), true);
});

test('unlink removes .flowkit after a flag-only sync', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const home = makeHome(t);
  const sync = await run(['sync', '--targets', 'claude', '--source', source], { cwd: project, home });
  assert.equal(sync.code, 0, sync.stderr);
  const unlink = await run(['unlink'], { cwd: project, home });
  assert.equal(unlink.code, 0, unlink.stderr);
  assert.equal(fs.existsSync(path.join(project, '.flowkit')), false);
});

test('sync errors: no targets, conflicts, unsupported scope', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const none = await run(['sync', '--source', source], { cwd: project });
  assert.equal(none.code, 1);
  assert.match(none.stderr, /no targets selected/);
  const unknown = await run(['sync', '--copy', '--targets', 'nope', '--source', source], { cwd: project });
  assert.equal(unknown.code, 2);
  assert.match(unknown.stderr, /unknown target "nope"/);
  writeTree(project, { '.agent/agents/demo-agent.md': 'mine' });
  const conflict = await run(['sync', '--copy', '--targets', 'all', '--source', source], { cwd: project });
  assert.equal(conflict.code, 1);
  assert.match(conflict.stderr, /sync aborted; nothing was written/);
  const home = tmpDir(t);
  const global = await run(['sync', '--copy', '--scope', 'global', '--targets', 'pilot-board', '--source', source], { home });
  assert.equal(global.code, 1);
  assert.match(global.stderr, /does not support global scope/);
});

test('doctor fails before sync; build and build --check', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const home = makeHome(t);
  const doctor = await run(['doctor', '--targets', 'dsh', '--source', source], { cwd: project, home });
  assert.equal(doctor.code, 1);
  assert.match(doctor.stdout, /\[error\] AGENTS\.md: not installed; run flowkit sync/);
  assert.equal((await run(['build', '--check', '--source', source])).code, 1);
  assert.equal((await run(['build', '--source', source])).code, 0);
  const check = await run(['build', '--check', '--source', source]);
  assert.deepEqual([check.code, check.stdout], [0, 'dist/ is up to date\n']);
});

test('a missing or unusable source is a clear error', async (t) => {
  const project = tmpDir(t);
  const missing = path.join(project, 'missing-source');
  const missingResult = await run(['sync', '--targets', 'claude', '--source', missing], { cwd: project });
  assert.equal(missingResult.code, 1);
  assert.equal(missingResult.stderr, `flowkit: ${missing}: source directory does not exist\n`);
  assert.equal(missingResult.stdout, '');

  const file = path.join(project, 'not-a-directory');
  fs.writeFileSync(file, 'not a repo\n');
  const fileResult = await run(['sync', '--targets', 'claude', '--source', file], { cwd: project });
  assert.equal(fileResult.code, 1);
  assert.equal(fileResult.stderr, `flowkit: ${file}: source is not a readable directory\n`);
});

test('bin: global sync honors HOME', (t) => {
  const source = makeRepo(t);
  const home = tmpDir(t);
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  const r = spawnSync(process.execPath, [BIN, 'sync', '--copy', '--scope', 'global', '--targets', 'dsh', '--source', source], { env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(home, '.agents/AGENTS.md')));
  const u = spawnSync(process.execPath, [BIN, 'unlink', '--scope', 'global'], { env, encoding: 'utf8' });
  assert.equal(u.status, 0, u.stderr);
  assert.deepEqual(snapshot(home), {});
});

test('selection flags override config for one run and validate names', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  writeTree(project, { '.flowkit/config.json': '{"targets":["dsh"],"mode":"copy","select":{"skills":{"include":["demo-skill"]}}}' });
  const first = await run(['sync', '--source', source], { cwd: project });
  assert.equal(first.code, 0, first.stderr);
  assert.equal(fs.existsSync(path.join(project, '.agents/skills/other-skill')), false);
  const flagged = await run(['sync', '--skills', 'all', '--rules', 'none', '--source', source], { cwd: project });
  assert.equal(flagged.code, 0, flagged.stderr);
  assert.match(flagged.stdout, /created \.agents\/skills\/other-skill/);
  assert.match(flagged.stdout, /removed AGENTS\.md/);
  const back = await run(['sync', '--source', source], { cwd: project });
  assert.match(back.stdout, /removed \.agents\/skills\/other-skill/);
  const typo = await run(['sync', '--skills', 'demo-skil', '--source', source], { cwd: project });
  assert.equal(typo.code, 2);
  assert.match(typo.stderr, /"demo-skil" does not exist/);
  const mixed = await run(['sync', '--agents', 'a,-b', '--source', source], { cwd: project });
  assert.equal(mixed.code, 2);
  const bad = tmpDir(t);
  writeTree(bad, { '.flowkit/config.json': '{"select":{"skills":"some"}}' });
  const invalid = await run(['sync', '--targets', 'dsh', '--source', source], { cwd: bad });
  assert.equal(invalid.code, 1);
  assert.match(invalid.stderr, /select\.skills: must be true, false/);
});

test('selection flags accept -name exclusions as a separate argument', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const sync = await run(['sync', '--copy', '--targets', 'dsh', '--skills', '-other-skill', '--source', source], { cwd: project });
  assert.equal(sync.code, 0, sync.stderr);
  assert.ok(fs.existsSync(path.join(project, '.agents/skills/demo-skill')));
  assert.equal(fs.existsSync(path.join(project, '.agents/skills/other-skill')), false);
});

test('exclusions passed as a separate argument still validate unknown names', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const r = await run(['sync', '--copy', '--targets', 'dsh', '--agents', '-demo-agent,-x', '--source', source], { cwd: project });
  assert.equal(r.code, 2);
  assert.match(r.stderr, /does not exist/);
});

test('doctor: an unknown target is a usage error; an unsupported scope is a report error', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const home = makeHome(t);
  const unknown = await run(['doctor', '--targets', 'nope', '--source', source], { cwd: project, home });
  assert.equal(unknown.code, 2, unknown.stdout);
  assert.match(unknown.stderr, /unknown target "nope"/);
  const unsupported = await run(['doctor', '--scope', 'global', '--targets', 'pilot-board', '--source', source], { home });
  assert.equal(unsupported.code, 1);
  assert.match(unsupported.stdout, /does not support global scope/);
});

test('doctor falls back to the last synced selection only when config has no select', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const home = makeHome(t);
  writeTree(project, { '.flowkit/config.json': `${JSON.stringify({ version: 1, select: { agents: false } })}\n` });
  const sync = await run(['sync', '--targets', 'claude', '--agents', 'all', '--source', source], { cwd: project, home });
  assert.equal(sync.code, 0, sync.stderr);
  const doctor = await run(['doctor', '--json', '--no-deps', '--source', source], { cwd: project, home });
  const report = JSON.parse(doctor.stdout);
  assert.ok(
    report.checks.some((c) => c.code === 'not-selected' && c.path === '.claude/agents/demo-agent.md'),
    doctor.stdout,
  );
});

test('running from the npx cache copies skills instead of linking into the cache', { timeout: 60000 }, async (t) => {
  const base = tmpDir(t);
  const source = path.join(base, '_npx/0123abcd/node_modules/agent-flowkit');
  fs.cpSync(makeRepo(t), source, { recursive: true });
  const project = tmpDir(t);
  const home = makeHome(t);
  const sync = await run(['sync', '--targets', 'dsh', '--source', source], { cwd: project, home });
  assert.equal(sync.code, 0, sync.stderr);
  assert.equal(fs.lstatSync(path.join(project, '.agents/skills/demo-skill')).isSymbolicLink(), false);
  fs.rmSync(path.join(base, '_npx'), { recursive: true });
  assert.ok(fs.existsSync(path.join(project, '.agents/skills/demo-skill/SKILL.md')));
});
