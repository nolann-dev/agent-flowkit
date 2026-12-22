import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { discoverSkills, readRoots, superpowersStatus } from '../src/deps/discover.mjs';
import { runSync } from '../src/engine/sync.mjs';
import { runDoctor } from '../src/engine/doctor.mjs';
import { main } from '../src/cli.mjs';
import claude from '../src/adapters/claude.mjs';
import cursor from '../src/adapters/cursor.mjs';
import dsh from '../src/adapters/dsh.mjs';
import { SYMLINKS, makeHome, makeRepo, tmpDir, writeTree } from './helpers.mjs';

const SKILL = (name) => `---\nname: ${name}\ndescription: Fixture superpowers skill ${name}.\n---\n\n# ${name}\n`;

function writeSkill(base, rootRel, name) {
  writeTree(base, { [`${rootRel}/${name}/SKILL.md`]: SKILL(name) });
}

function discover(home, adapters = [cursor], scope = 'global', root = home) {
  return discoverSkills({ root, home, adapters, scope });
}

test('readRoots returns absolute, deduped adapter roots; project scope adds user-level roots', (t) => {
  const root = tmpDir(t);
  const home = tmpDir(t);
  const adapters = [
    { reads: { project: ['.agents/skills', '.claude/skills'], global: ['.agents/skills'] } },
    { reads: { project: ['.agents/skills', '.agent/skills'], global: [] } },
  ];
  assert.deepEqual(readRoots({ adapters, scope: 'project', root, home }), [
    path.join(root, '.agents/skills'),
    path.join(root, '.claude/skills'),
    path.join(root, '.agent/skills'),
    path.join(home, '.agents/skills'),
  ]);
  assert.deepEqual(readRoots({ adapters, scope: 'global', root, home }), [
    path.join(home, '.agents/skills'),
  ]);
});

test('all required superpowers present', (t) => {
  const home = tmpDir(t);
  writeSkill(home, '.agents/skills', 'brainstorming');
  writeSkill(home, '.agents/skills', 'writing-plans');
  const found = discover(home);
  const status = superpowersStatus({
    required: ['brainstorming', 'writing-plans'], found, adapters: [cursor], scope: 'global', root: home, home,
  });
  assert.deepEqual(status, {
    missing: [], missingFor: {}, duplicates: [], brokenLinks: [],
  });
  assert.deepEqual(found.get('brainstorming'), [{
    path: path.join(home, '.agents/skills/brainstorming'),
    realPath: fs.realpathSync(path.join(home, '.agents/skills/brainstorming')),
    managed: false,
  }]);
});

test('some required superpowers missing', (t) => {
  const home = tmpDir(t);
  writeSkill(home, '.agents/skills', 'brainstorming');
  const found = discover(home);
  const status = superpowersStatus({
    required: ['brainstorming', 'writing-plans', 'using-superpowers'],
    found, adapters: [cursor], scope: 'global', root: home, home,
  });
  assert.deepEqual(status.missing, ['using-superpowers', 'writing-plans']);
  assert.deepEqual(status.duplicates, []);
});

test('a harness that cannot read a home skill reports it missing for that adapter', (t) => {
  const home = makeHome(t, ['brainstorming']);
  const root = tmpDir(t);
  const found = discoverSkills({ root, home, adapters: [claude], scope: 'project' });
  const status = superpowersStatus({
    required: ['writing-plans', 'brainstorming'], found, adapters: [claude], scope: 'project', root, home,
  });
  assert.deepEqual(status.missing, ['brainstorming', 'writing-plans']);
  assert.deepEqual(status.missingFor, {
    brainstorming: ['claude'],
    'writing-plans': ['claude'],
  });

  writeSkill(home, '.claude/skills', 'brainstorming');
  const withClaudeHome = superpowersStatus({
    required: ['brainstorming'], found: discoverSkills({ root, home, adapters: [claude], scope: 'project' }),
    adapters: [claude], scope: 'project', root, home,
  });
  assert.deepEqual(withClaudeHome.missing, []);
});

test('project scope also counts a harness\'s user-level skill roots', (t) => {
  const required = ['brainstorming', 'writing-plans'];
  const home = makeHome(t, required);
  const root = tmpDir(t);
  const found = discoverSkills({ root, home, adapters: [dsh], scope: 'project' });
  const status = superpowersStatus({ required, found, adapters: [dsh], scope: 'project', root, home });
  assert.deepEqual(status.missing, []);

  const sourceRoot = makeRepo(t);
  const report = runDoctor({ sourceRoot, root, home, scope: 'project', targets: ['dsh'], mode: 'copy' });
  assert.deepEqual(report.checks.filter((c) => c.code === 'dependency-missing'), []);
});

test('sync and doctor name the adapter when a selected harness cannot read a required skill', (t) => {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const home = makeHome(t, ['brainstorming']);
  const options = { sourceRoot, root, home, scope: 'project', targets: ['claude'], mode: 'copy' };
  const { warnings } = runSync(options);
  assert.ok(warnings.includes(
    'missing superpowers skill brainstorming for claude; run flowkit sync --with-deps (pinned v7.1.0) or clone https://github.com/obra/superpowers.git at v7.1.0',
  ), warnings.join('\n'));
  const report = runDoctor(options);
  assert.deepEqual(
    report.checks.filter((c) => c.code === 'dependency-missing').map((c) => c.message),
    warnings,
  );
});

test('duplicates across ~/.agents/skills and ~/.claude/skills with different real paths are reported', (t) => {
  const home = tmpDir(t);
  writeSkill(home, '.agents/skills', 'brainstorming');
  writeSkill(home, '.claude/skills', 'brainstorming');
  const found = discover(home);
  const status = superpowersStatus({
    required: ['brainstorming'], found, adapters: [cursor], scope: 'global', root: home, home,
  });
  assert.deepEqual(status, {
    missing: [],
    missingFor: {},
    duplicates: [{
      name: 'brainstorming',
      paths: [
        path.join(home, '.agents/skills/brainstorming'),
        path.join(home, '.claude/skills/brainstorming'),
      ],
    }],
    brokenLinks: [],
  });

  const sourceRoot = makeRepo(t);
  const report = runDoctor({
    sourceRoot, root: home, home, scope: 'global', targets: ['cursor'], mode: 'copy',
  });
  const duplicates = report.checks.filter((c) => c.code === 'duplicate');
  assert.deepEqual(duplicates.map((c) => [c.level, c.code]), [['warn', 'duplicate']]);
  assert.match(duplicates[0].message, /brainstorming/);
  assert.ok(duplicates[0].message.includes(path.join(home, '.agents/skills/brainstorming')));
  assert.ok(duplicates[0].message.includes(path.join(home, '.claude/skills/brainstorming')));
});

test('the same real path through two symlinks is not a duplicate', { skip: !SYMLINKS }, (t) => {
  const home = tmpDir(t);
  writeSkill(home, '.agents/vendor', 'brainstorming');
  fs.mkdirSync(path.join(home, '.agents/skills'), { recursive: true });
  fs.mkdirSync(path.join(home, '.claude/skills'), { recursive: true });
  const real = path.join(home, '.agents/vendor/brainstorming');
  fs.symlinkSync(real, path.join(home, '.agents/skills/brainstorming'), 'dir');
  fs.symlinkSync(real, path.join(home, '.claude/skills/brainstorming'), 'dir');
  const found = discover(home);
  assert.equal(found.get('brainstorming').length, 2);
  assert.ok(found.get('brainstorming').every((entry) => entry.realPath === fs.realpathSync(real)));
  const status = superpowersStatus({
    required: ['brainstorming'], found, adapters: [cursor], scope: 'global', root: home, home,
  });
  assert.deepEqual(status, {
    missing: [], missingFor: {}, duplicates: [], brokenLinks: [],
  });
});

test('a broken ~/.agents/skills/superpowers link is warned', { skip: !SYMLINKS }, (t) => {
  const home = makeHome(t);
  const broken = path.join(home, '.agents/skills/superpowers');
  fs.symlinkSync(path.join(home, '.agents/vendor/missing'), broken, 'dir');
  const found = discover(home);
  assert.equal(found.get('superpowers')[0].realPath, null);
  const status = superpowersStatus({
    required: ['brainstorming'], found, adapters: [cursor], scope: 'global', root: home, home,
  });
  assert.deepEqual(status.brokenLinks, [broken]);
  assert.deepEqual(status.missing, []);

  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const report = runDoctor({ sourceRoot, root, home, scope: 'project', targets: ['dsh'], mode: 'symlink' });
  const warnings = report.checks.filter((c) => c.code === 'broken-skill-link');
  assert.deepEqual(warnings.map((c) => [c.level, c.code, c.path]), [['warn', 'broken-skill-link', broken]]);
});

test('a flowkit skill with a foreign copy in another root is skipped as duplicate and not written', (t) => {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const home = makeHome(t);
  writeTree(root, { '.claude/skills/demo-skill/SKILL.md': 'foreign' });
  const foreign = path.join(root, '.claude/skills/demo-skill');
  const { results } = runSync({
    sourceRoot, root, home, scope: 'project', targets: ['cursor'], mode: 'copy',
  });
  const item = results.find((r) => r.dest === '.agents/skills/demo-skill');
  assert.deepEqual([item.status, item.reason], ['duplicate', `cursor already reads ${foreign}`]);
  assert.equal(fs.existsSync(path.join(root, '.agents/skills/demo-skill')), false);
  assert.equal(fs.readFileSync(path.join(foreign, 'SKILL.md'), 'utf8'), 'foreign');
  assert.ok(fs.existsSync(path.join(root, '.agents/skills/other-skill')));
});

test('sync prints duplicate as skipped and writes nothing for it', async (t) => {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const home = makeHome(t);
  writeTree(root, { '.claude/skills/demo-skill/SKILL.md': 'foreign' });
  let stdout = '';
  const code = await main(['sync', '--copy', '--targets', 'cursor', '--source', sourceRoot], {
    cwd: root, home, stdout: (s) => { stdout += s; }, stderr: () => {},
  });
  assert.equal(code, 0);
  assert.match(stdout, /skipped \(duplicate\) \.agents\/skills\/demo-skill — cursor already reads /);
});

test('sync warns about missing superpowers; doctor fails and --no-deps ignores it', async (t) => {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const home = tmpDir(t);
  const message = 'missing superpowers skill brainstorming for dsh; run flowkit sync --with-deps (pinned v7.1.0) or clone https://github.com/obra/superpowers.git at v7.1.0';
  const options = { sourceRoot, root, home, scope: 'project', targets: ['dsh'], mode: 'copy' };
  assert.deepEqual(runSync(options).warnings, [message]);

  const strict = runDoctor(options);
  assert.equal(strict.ok, false);
  assert.deepEqual(
    strict.checks.filter((c) => c.code === 'dependency-missing').map((c) => [c.level, c.code, c.message]),
    [['error', 'dependency-missing', message]],
  );

  writeTree(root, { '.flowkit/config.json': '{"version":1,"mode":"copy"}\n' });
  let stdout = '';
  const code = await main(
    ['doctor', '--targets', 'dsh', '--source', sourceRoot, '--json', '--no-deps'],
    { cwd: root, home, stdout: (s) => { stdout += s; }, stderr: () => {} },
  );
  assert.equal(code, 0);
  assert.deepEqual(JSON.parse(stdout), { ok: true, checks: [] });
});
