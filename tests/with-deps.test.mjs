import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { main } from '../src/cli.mjs';
import { ADAPTERS } from '../src/adapters/index.mjs';
import { ensureSuperpowers } from '../src/deps/install.mjs';
import { runSync } from '../src/engine/sync.mjs';
import { runUnlink } from '../src/engine/unlink.mjs';
import { runDoctor } from '../src/engine/doctor.mjs';
import { loadState } from '../src/state.mjs';
import { SYMLINKS, makeHome, makeRepo, snapshot, tmpDir, withManifest, writeTree } from './helpers.mjs';

const GIT_CONFIG = [
  '-c', 'init.defaultBranch=main',
  '-c', 'user.name=Flowkit Tests',
  '-c', 'user.email=flowkit@example.invalid',
];

function git(args, { cwd } = {}) {
  const result = spawnSync('git', [...GIT_CONFIG, ...args], { cwd, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout;
}

function superpowersSkill(name) {
  return `---\nname: ${name}\ndescription: Fixture superpowers skill ${name}.\n---\n\n# ${name}\n`;
}

/** Local bare repo tagged v7.1.0; tests never touch the network. */
function makeRemote(t, names = ['brainstorming', 'writing-plans']) {
  const work = tmpDir(t);
  git(['init'], { cwd: work });
  writeTree(work, Object.fromEntries(names.map((name) => [
    `skills/${name}/SKILL.md`, superpowersSkill(name),
  ])));
  git(['add', '.'], { cwd: work });
  git(['commit', '-m', 'fixture superpowers'], { cwd: work });
  git(['tag', 'v7.1.0'], { cwd: work });
  const bare = path.join(tmpDir(t), 'superpowers.git');
  git(['clone', '--bare', work, bare], { cwd: work });
  return { url: `file://${bare}`, bare };
}

function makeFixture(t, { names = ['brainstorming', 'writing-plans'], required = names, homeNames = [] } = {}) {
  const remote = makeRemote(t, names);
  const sourceRoot = makeRepo(t, withManifest({}, (manifest) => {
    manifest.superpowers.repo = remote.url;
    manifest.skills['demo-skill'].uses.superpowers = required;
  }));
  const root = tmpDir(t);
  const home = homeNames.length > 0 ? makeHome(t, homeNames) : tmpDir(t);
  return { sourceRoot, root, home, remote };
}

function gitSpy() {
  const calls = [];
  const runGit = (args) => {
    calls.push(args);
    return execFileSync('git', args, { stdio: 'pipe', encoding: 'utf8' });
  };
  return { calls, runGit };
}

function hooksPath(args) {
  const index = args.indexOf('-c');
  if (index === -1) return null;
  const value = args[index + 1] ?? '';
  return value.startsWith('core.hooksPath=') ? value.slice('core.hooksPath='.length) : null;
}

function syncOptions(fixture, extra = {}) {
  return {
    sourceRoot: fixture.sourceRoot,
    root: fixture.root,
    home: fixture.home,
    scope: 'project',
    targets: 'all',
    mode: 'symlink',
    withDeps: true,
    ...extra,
  };
}

function assertLinkedTo(root, rel, target) {
  assert.equal(fs.readlinkSync(path.join(root, rel)), target);
}

test('every adapter exposes the primary skills root its plan writes', () => {
  const expected = {
    dsh: '.agents/skills',
    'pilot-board': '.agent/skills',
    claude: '.claude/skills',
    codex: '.agents/skills',
    cursor: '.agents/skills',
    gemini: '.agents/skills',
    opencode: '.agents/skills',
  };
  for (const adapter of ADAPTERS) {
    assert.equal(typeof adapter.skillsRoot, 'function', `${adapter.name}.skillsRoot`);
    assert.equal(adapter.skillsRoot('project'), expected[adapter.name]);
    if (adapter.scopes.includes('global')) assert.equal(adapter.skillsRoot('global'), expected[adapter.name]);
  }
});

test('ensureSuperpowers reuses every missing skill from a standard root without git', (t) => {
  const home = makeHome(t, ['brainstorming', 'writing-plans']);
  const manifest = JSON.parse(JSON.stringify({
    superpowers: { repo: 'https://example.invalid/superpowers.git', tag: 'v7.1.0', skills: [] },
  }));
  const never = () => { throw new Error('git must not run'); };
  assert.deepEqual(
    ensureSuperpowers({ home, manifest, missing: ['brainstorming', 'writing-plans'], runGit: never }),
    { sourceRoot: path.join(home, '.agents'), cloned: false },
  );

  const claudeHome = tmpDir(t);
  writeTree(claudeHome, {
    '.claude/skills/brainstorming/SKILL.md': superpowersSkill('brainstorming'),
    '.claude/skills/writing-plans/SKILL.md': superpowersSkill('writing-plans'),
  });
  assert.deepEqual(
    ensureSuperpowers({ home: claudeHome, manifest, missing: ['brainstorming', 'writing-plans'], runGit: never }),
    { sourceRoot: path.join(claudeHome, '.claude'), cloned: false },
  );
});

test('fresh sync --with-deps clones the pinned tag and links missing skills for every target', { skip: !SYMLINKS }, (t) => {
  const fixture = makeFixture(t);
  const spy = gitSpy();
  const vendorDir = path.join(fixture.home, '.agents/vendor/obra-superpowers');
  const { results, warnings } = runSync(syncOptions(fixture, { runGit: spy.runGit }));

  assert.deepEqual(spy.calls[0], [
    'clone', '--branch', 'v7.1.0', '--depth', '1', fixture.remote.url, vendorDir,
  ]);
  assert.equal(git(['-C', vendorDir, 'describe', '--tags', '--exact-match']).trim(), 'v7.1.0');
  assert.equal(fs.readFileSync(path.join(vendorDir, '.flowkit-vendor'), 'utf8'), fixture.remote.url);

  for (const name of ['brainstorming', 'writing-plans']) {
    const source = path.join(vendorDir, 'skills', name);
    assertLinkedTo(fixture.root, `.agents/skills/${name}`, source);
    assertLinkedTo(fixture.root, `.claude/skills/${name}`, source);
    assertLinkedTo(fixture.root, `.agent/skills/${name}`, source);
  }
  for (const dest of [
    '.agents/skills/brainstorming', '.agents/skills/writing-plans',
    '.claude/skills/brainstorming', '.claude/skills/writing-plans',
    '.agent/skills/brainstorming', '.agent/skills/writing-plans',
  ]) {
    assert.equal(results.filter((r) => r.dest === dest).length, 1, `${dest} is planned once`);
    assert.equal(results.find((r) => r.dest === dest).status, 'create');
  }
  assert.equal(warnings.some((w) => /missing superpowers skill/.test(w)), false);

  const doctor = runDoctor({
    sourceRoot: fixture.sourceRoot, root: fixture.root, home: fixture.home,
    scope: 'project', targets: 'all', mode: 'symlink',
  });
  assert.equal(doctor.ok, true);
  assert.equal(doctor.checks.some((c) => c.code === 'dependency-missing'), false);
});

test('re-running sync --with-deps is a no-op', { skip: !SYMLINKS }, (t) => {
  const fixture = makeFixture(t);
  const spy = gitSpy();
  const options = syncOptions(fixture, { runGit: spy.runGit });
  runSync(options);
  const before = snapshot(fixture.root);
  spy.calls.length = 0;

  const { results } = runSync(options);
  assert.ok(results.every((r) => r.status === 'unchanged'));
  assert.deepEqual(snapshot(fixture.root), before);
  const fetch = spy.calls.find((args) => args.includes('fetch'));
  const checkout = spy.calls.find((args) => args.includes('checkout'));
  assert.ok(fetch);
  assert.ok(checkout);
  assert.ok(hooksPath(fetch), 'fetch uses a hooks path');
  assert.ok(hooksPath(checkout), 'checkout uses a hooks path');
  assert.equal(hooksPath(fetch), hooksPath(checkout));
  assert.ok(spy.calls.every((args) => hooksPath(args)), 'every vendor git command uses a hooks path');
});

test('an existing install in ~/.agents/skills is reused without running git', { skip: !SYMLINKS }, (t) => {
  const fixture = makeFixture(t, { homeNames: ['brainstorming', 'writing-plans'] });
  const calls = [];
  const runGit = (args) => {
    calls.push(args);
    throw new Error(`git must not run: ${args.join(' ')}`);
  };
  const options = syncOptions(fixture, { runGit });

  runSync(options);
  assert.deepEqual(calls, []);
  assert.equal(fs.existsSync(path.join(fixture.home, '.agents/vendor')), false);
  for (const name of ['brainstorming', 'writing-plans']) {
    const source = path.join(fixture.home, '.agents/skills', name);
    // Every harness that reads .agents/skills also reads ~/.agents/skills in a project session.
    assert.equal(fs.existsSync(path.join(fixture.root, `.agents/skills/${name}`)), false);
    assertLinkedTo(fixture.root, `.claude/skills/${name}`, source);
    assertLinkedTo(fixture.root, `.agent/skills/${name}`, source);
  }

  const second = runSync(options);
  assert.ok(second.results.every((r) => r.status === 'unchanged'));
  assert.deepEqual(calls, []);
});

test('standard installs split across ~/.agents and ~/.claude are reused per skill', { skip: !SYMLINKS }, (t) => {
  const fixture = makeFixture(t);
  const home = tmpDir(t);
  writeTree(home, {
    '.agents/skills/brainstorming/SKILL.md': superpowersSkill('brainstorming'),
    '.claude/skills/writing-plans/SKILL.md': superpowersSkill('writing-plans'),
  });
  const split = { ...fixture, home };
  const calls = [];
  const runGit = (args) => {
    calls.push(args);
    throw new Error(`git must not run: ${args.join(' ')}`);
  };

  const { results } = runSync(syncOptions(split, { runGit }));
  assert.deepEqual(calls, []);
  assert.equal(fs.existsSync(path.join(home, '.agents/vendor')), false);
  // A harness already reading the home root that holds a skill gets no project link for it.
  for (const root of ['.claude', '.agent']) {
    assertLinkedTo(fixture.root, `${root}/skills/brainstorming`, path.join(home, '.agents/skills/brainstorming'));
  }
  for (const root of ['.agents', '.agent']) {
    assertLinkedTo(fixture.root, `${root}/skills/writing-plans`, path.join(home, '.claude/skills/writing-plans'));
  }
  assert.equal(fs.existsSync(path.join(fixture.root, '.agents/skills/brainstorming')), false);
  assert.equal(fs.existsSync(path.join(fixture.root, '.claude/skills/writing-plans')), false);
  assert.equal(results.filter((r) => r.dest === '.agents/skills/writing-plans').length, 1);
  assert.ok(runSync(syncOptions(split, { runGit })).results.every((r) => r.status === 'unchanged'));
  assert.deepEqual(calls, []);
});

test('dry run with --with-deps never runs git, creates the vendor directory, or writes', (t) => {
  const fixture = makeFixture(t);
  const vendorDir = path.join(fixture.home, '.agents/vendor/obra-superpowers');
  const calls = [];
  const runGit = (args) => {
    calls.push(args);
    throw new Error(`git must not run: ${args.join(' ')}`);
  };

  const { results } = runSync(syncOptions(fixture, { mode: 'copy', dryRun: true, runGit }));
  assert.deepEqual(calls, []);
  assert.equal(fs.existsSync(vendorDir), false);
  assert.deepEqual(snapshot(fixture.root), {});
  for (const name of ['brainstorming', 'writing-plans']) {
    for (const root of ['.agents', '.claude', '.agent']) {
      const item = results.find((r) => r.dest === `${root}/skills/${name}`);
      assert.equal(item.status, 'create');
      assert.equal(item.reason, `would install superpowers ${name} from ${fixture.remote.url}@v7.1.0`);
    }
  }
});

test('a dry run after --with-deps reports installed dependencies as unchanged', { skip: !SYMLINKS }, (t) => {
  const fixture = makeFixture(t);
  const spy = gitSpy();
  const options = syncOptions(fixture, { runGit: spy.runGit });
  runSync(options);
  const { results } = runSync({ ...options, dryRun: true });
  for (const name of ['brainstorming', 'writing-plans']) {
    for (const root of ['.agents', '.claude', '.agent']) {
      const item = results.find((r) => r.dest === `${root}/skills/${name}`);
      assert.equal(item.status, 'unchanged');
    }
  }
});

test('plain sync preserves dependency links while required and doctor accepts them; deselection removes them', { skip: !SYMLINKS }, (t) => {
  const fixture = makeFixture(t);
  runSync(syncOptions(fixture, { runGit: gitSpy().runGit }));
  const state = loadState(fixture.root);
  for (const dest of [
    '.agents/skills/brainstorming', '.claude/skills/writing-plans', '.agent/skills/brainstorming',
  ]) {
    const entry = state.entries.find((e) => e.dest === dest);
    assert.equal(entry.dependency, true, `${dest} is tagged as a dependency`);
  }

  const plain = {
    sourceRoot: fixture.sourceRoot, root: fixture.root, home: fixture.home,
    scope: 'project', targets: 'all', mode: 'symlink',
  };
  const { results } = runSync(plain);
  assert.ok(results.every((r) => r.status !== 'removed'));
  for (const name of ['brainstorming', 'writing-plans']) {
    for (const root of ['.agents', '.claude', '.agent']) {
      assert.equal(fs.lstatSync(path.join(fixture.root, root, 'skills', name)).isSymbolicLink(), true);
    }
  }
  const doctor = runDoctor(plain);
  assert.equal(doctor.ok, true);
  assert.deepEqual(doctor.checks, []);

  runSync({ ...plain, select: { skills: { include: ['other-skill'] } } });
  for (const name of ['brainstorming', 'writing-plans']) {
    for (const root of ['.agents', '.claude', '.agent']) {
      assert.equal(fs.existsSync(path.join(fixture.root, root, 'skills', name)), false);
    }
  }
  assert.equal(loadState(fixture.root).entries.some((e) => e.dependency === true), false);
});

test('dependency links are removed when their target adapter is no longer selected', { skip: !SYMLINKS }, (t) => {
  const fixture = makeFixture(t);
  const plain = {
    sourceRoot: fixture.sourceRoot, root: fixture.root, home: fixture.home,
    scope: 'project', targets: 'all', mode: 'symlink',
  };
  runSync(syncOptions(fixture, { runGit: gitSpy().runGit }));
  runSync({ ...plain, targets: ['dsh'] });
  assert.equal(fs.lstatSync(path.join(fixture.root, '.agents/skills/brainstorming')).isSymbolicLink(), true);
  assert.equal(fs.existsSync(path.join(fixture.root, '.claude/skills/brainstorming')), false);
  assert.equal(fs.existsSync(path.join(fixture.root, '.agent/skills/brainstorming')), false);
});

test('a non-git vendor directory is refused with its path and nothing is written', (t) => {
  const fixture = makeFixture(t);
  const vendorDir = path.join(fixture.home, '.agents/vendor/obra-superpowers');
  writeTree(vendorDir, {
    'README.md': 'not a checkout\n',
    '.flowkit-vendor': fixture.remote.url,
  });
  const calls = [];
  assert.throws(
    () => runSync(syncOptions(fixture, {
      mode: 'copy',
      runGit: (args) => { calls.push(args); throw new Error('git must not run'); },
    })),
    (error) => error.name === 'FlowkitError'
      && error.message.includes(vendorDir)
      && /not a git/.test(error.message),
  );
  assert.deepEqual(calls, []);
  assert.deepEqual(snapshot(fixture.root), {});
  assert.equal(fs.readFileSync(path.join(vendorDir, 'README.md'), 'utf8'), 'not a checkout\n');
});

test('a vendor checkout with a different remote is refused with its path', (t) => {
  const fixture = makeFixture(t);
  const vendorDir = path.join(fixture.home, '.agents/vendor/obra-superpowers');
  fs.mkdirSync(vendorDir, { recursive: true });
  git(['init'], { cwd: vendorDir });
  git(['remote', 'add', 'origin', 'https://example.invalid/other.git'], { cwd: vendorDir });
  fs.writeFileSync(path.join(vendorDir, '.flowkit-vendor'), fixture.remote.url);
  const spy = gitSpy();
  assert.throws(
    () => runSync(syncOptions(fixture, { mode: 'copy', runGit: spy.runGit })),
    (error) => error.name === 'FlowkitError'
      && error.message.includes(vendorDir)
      && error.message.includes('https://example.invalid/other.git'),
  );
  assert.equal(spy.calls.some((args) => args.includes('fetch')), false);
  assert.deepEqual(snapshot(fixture.root), {});
});

test('a vendor checkout without the flowkit marker is refused with its path', (t) => {
  const fixture = makeFixture(t);
  const vendorDir = path.join(fixture.home, '.agents/vendor/obra-superpowers');
  fs.mkdirSync(vendorDir, { recursive: true });
  git(['init'], { cwd: vendorDir });
  git(['remote', 'add', 'origin', fixture.remote.url], { cwd: vendorDir });
  const calls = [];
  assert.throws(
    () => runSync(syncOptions(fixture, {
      mode: 'copy',
      runGit: (args) => { calls.push(args); throw new Error('git must not run'); },
    })),
    (error) => error.name === 'FlowkitError'
      && error.message.includes(vendorDir)
      && error.message.includes('.flowkit-vendor'),
  );
  assert.deepEqual(calls, []);
  assert.deepEqual(snapshot(fixture.root), {});
});

test('a vendor checkout with a different flowkit marker is refused with its path', (t) => {
  const fixture = makeFixture(t);
  const vendorDir = path.join(fixture.home, '.agents/vendor/obra-superpowers');
  fs.mkdirSync(vendorDir, { recursive: true });
  git(['init'], { cwd: vendorDir });
  git(['remote', 'add', 'origin', fixture.remote.url], { cwd: vendorDir });
  fs.writeFileSync(path.join(vendorDir, '.flowkit-vendor'), 'https://example.invalid/other.git');
  const calls = [];
  assert.throws(
    () => runSync(syncOptions(fixture, {
      mode: 'copy',
      runGit: (args) => { calls.push(args); throw new Error('git must not run'); },
    })),
    (error) => error.name === 'FlowkitError'
      && error.message.includes(vendorDir)
      && error.message.includes('.flowkit-vendor'),
  );
  assert.deepEqual(calls, []);
  assert.deepEqual(snapshot(fixture.root), {});
});

test('unlink removes dependency items and leaves the vendor checkout intact', (t) => {
  const fixture = makeFixture(t);
  const vendorDir = path.join(fixture.home, '.agents/vendor/obra-superpowers');
  runSync(syncOptions(fixture, { mode: 'copy', runGit: gitSpy().runGit }));

  const results = runUnlink({ root: fixture.root });
  assert.ok(results.some((r) => r.dest === '.agents/skills/brainstorming' && r.outcome === 'removed'));
  for (const name of ['brainstorming', 'writing-plans']) {
    for (const rel of [`.agents/skills/${name}`, `.claude/skills/${name}`, `.agent/skills/${name}`]) {
      assert.equal(fs.existsSync(path.join(fixture.root, rel)), false);
    }
    assert.equal(
      fs.existsSync(path.join(vendorDir, 'skills', name, 'SKILL.md')), true,
      `vendor skill ${name} survives unlink`,
    );
  }
  assert.equal(fs.existsSync(path.join(vendorDir, '.git')), true);
  assert.deepEqual(loadState(fixture.root).entries, []);
});

test('the sync CLI accepts --with-deps', { skip: !SYMLINKS }, async (t) => {
  const fixture = makeFixture(t, { required: ['brainstorming'] });
  let help = '';
  await main(['--help'], { stdout: (s) => { help += s; }, stderr: () => {} });
  assert.match(help, /--with-deps/);

  let stdout = '';
  let stderr = '';
  const code = await main(
    ['sync', '--with-deps', '--targets', 'dsh', '--source', fixture.sourceRoot],
    { cwd: fixture.root, home: fixture.home, stdout: (s) => { stdout += s; }, stderr: (s) => { stderr += s; } },
  );
  assert.equal(code, 0, stderr);
  assert.match(stdout, /created \.agents\/skills\/brainstorming/);
  assert.equal(fs.lstatSync(path.join(fixture.root, '.agents/skills/brainstorming')).isSymbolicLink(), true);
});

test('narrowing targets keeps a dependency link recorded under an aliased dest', { skip: !SYMLINKS }, (t) => {
  const fixture = makeFixture(t);
  fs.mkdirSync(path.join(fixture.root, '.agent/skills'), { recursive: true });
  fs.mkdirSync(path.join(fixture.root, '.agents'));
  fs.symlinkSync('../.agent/skills', path.join(fixture.root, '.agents/skills'));
  runSync(syncOptions(fixture, { runGit: gitSpy().runGit }));
  const { results } = runSync({
    sourceRoot: fixture.sourceRoot, root: fixture.root, home: fixture.home,
    scope: 'project', targets: ['pilot-board'], mode: 'symlink',
  });
  for (const name of ['brainstorming', 'writing-plans']) {
    assert.equal(results.some((r) => r.dest.endsWith(`/${name}`) && r.dest !== `.claude/skills/${name}`
      && r.status === 'removed'), false, `${name} dependency link is kept`);
    assert.equal(fs.lstatSync(path.join(fixture.root, '.agent/skills', name)).isSymbolicLink(), true, name);
  }
  assert.equal(loadState(fixture.root).entries.filter((e) => e.dependency === true).length >= 2, true);
});
