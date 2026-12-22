import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { main } from '../src/cli.mjs';
import { ADAPTERS } from '../src/adapters/index.mjs';
import { loadRepo } from '../src/repo.mjs';
import { preparePlan, runSync } from '../src/engine/sync.mjs';
import { runWizard } from '../src/init/wizard.mjs';
import { SYMLINKS, makeHome, makeRepo, snapshot, tmpDir, withManifest, writeTree } from './helpers.mjs';

/** Scripted question interface. Every call is recorded; unused answers are an error. */
function scriptedAsk({ choose = [], confirm = [], toggle = [] } = {}) {
  const calls = [];
  const chooseQueue = [...choose];
  const confirmQueue = [...confirm];
  const toggleQueue = [...toggle];
  const next = (queue, label) => {
    if (queue.length === 0) throw new Error(`unexpected ${label} prompt`);
    return queue.shift();
  };
  return {
    calls,
    async choose(question, options, defaultIndex) {
      calls.push({ type: 'choose', question, options, defaultIndex });
      return next(chooseQueue, question);
    },
    async confirm(question, defaultYes) {
      calls.push({ type: 'confirm', question, defaultYes });
      return next(confirmQueue, question);
    },
    async toggle(title, items) {
      calls.push({
        type: 'toggle',
        title,
        items: items.map((item) => ({ ...item })),
      });
      return next(toggleQueue, title);
    },
    info(text) {
      calls.push({ type: 'info', text });
    },
  };
}

const REPO = {
  skills: [
    { name: 'alpha', description: 'Alpha skill' },
    { name: 'beta', description: 'Beta skill' },
  ],
  agents: [
    { name: 'agent-a', description: 'Agent A' },
    { name: 'agent-b', description: 'Agent B' },
  ],
  rules: [
    { name: '00-core.md', content: '# Core\n' },
    { name: '10-extra.md', content: '# Extra\n' },
  ],
};

/** Selection toggles in ADAPTERS registry order, filtered to the scope. */
function targetTicks(names, scope = 'project') {
  return ADAPTERS.filter((adapter) => adapter.scopes.includes(scope))
    .map((adapter) => names.includes(adapter.name));
}

const NOOP_PLAN = () => ({ dests: [], warnings: [] });

function wizardResult(overrides = {}, planFor = NOOP_PLAN) {
  const ask = scriptedAsk(overrides);
  return runWizard({
    ask,
    repoFor: () => REPO,
    detected: [],
    existingConfig: {},
    state: { entries: [] },
    scope: 'project',
    planFor,
  }).then((result) => ({ result, ask }));
}

test('first run defaults produce the documented config and pre-tick detected targets', async () => {
  const ask = scriptedAsk({
    choose: [0, 0],
    confirm: [false],
    toggle: [targetTicks(['dsh', 'claude']), [true, true, true]],
  });
  const result = await runWizard({
    ask,
    repoFor: () => REPO,
    detected: ['dsh', 'claude'],
    existingConfig: {},
    state: { entries: [] },
    scope: 'project',
    planFor: NOOP_PLAN,
  });

  assert.deepEqual(result.config, {
    version: 1,
    targets: ['dsh', 'claude'],
    mode: 'symlink',
    select: { skills: true, agents: true, rules: true },
  });
  const scope = ask.calls.find((c) => c.type === 'choose' && c.question === 'Install scope');
  assert.deepEqual(scope.options, ['project', 'global']);
  assert.equal(scope.defaultIndex, 0);
  const targets = ask.calls.find((c) => c.type === 'toggle' && c.title === 'Install targets');
  assert.deepEqual(targets.items.map((i) => i.name), ADAPTERS.map((a) => a.name));
  assert.deepEqual(targets.items.map((i) => i.selected), targetTicks(['dsh', 'claude']));
  const kinds = ask.calls.find((c) => c.type === 'toggle' && c.title === 'Install kinds');
  assert.deepEqual(kinds.items.map((i) => i.name), ['Skills', 'Agents', 'Rules']);
});

test('customize with future items answers yes and saves exclude lists', async () => {
  const ask = scriptedAsk({
    choose: [0, 0],
    confirm: [true, true],
    toggle: [
      targetTicks(['claude']),
      [true, true, true],
      [true, false],
      [true, true],
      [false, true],
    ],
  });
  const result = await runWizard({
    ask,
    repoFor: () => REPO,
    detected: ['claude'],
    existingConfig: {},
    state: { entries: [] },
    scope: 'project',
    planFor: NOOP_PLAN,
  });

  assert.deepEqual(result.config.select, {
    skills: { exclude: ['beta'] },
    agents: { exclude: [] },
    rules: { exclude: ['00-core.md'] },
  });
  const skillToggle = ask.calls.find((c) => c.type === 'toggle' && c.title === 'Skills');
  assert.deepEqual(skillToggle.items, [
    { name: 'alpha', description: 'Alpha skill', selected: true },
    { name: 'beta', description: 'Beta skill', selected: true },
  ]);
  const ruleToggle = ask.calls.find((c) => c.type === 'toggle' && c.title === 'Rules');
  assert.deepEqual(ruleToggle.items.map((i) => i.name), ['00-core.md', '10-extra.md']);
  const future = ask.calls.find((c) => c.type === 'confirm'
    && c.question === 'Install items added in future flowkit versions automatically?');
  assert.equal(future.defaultYes, true);
});

test('customize with future items answers no and saves include lists', async () => {
  const ask = scriptedAsk({
    choose: [0, 0],
    confirm: [true, false],
    toggle: [
      targetTicks(['claude']),
      [true, true, true],
      [true, false],
      [true, true],
      [false, true],
    ],
  });
  const result = await runWizard({
    ask,
    repoFor: () => REPO,
    detected: ['claude'],
    existingConfig: {},
    state: { entries: [] },
    scope: 'project',
    planFor: NOOP_PLAN,
  });

  assert.deepEqual(result.config.select, {
    skills: { include: ['alpha'] },
    agents: { include: ['agent-a', 'agent-b'] },
    rules: { include: ['10-extra.md'] },
  });
});

test('unticking Agents saves agents: false and skips its item checklist', async () => {
  const ask = scriptedAsk({
    choose: [0, 0],
    confirm: [true, true],
    toggle: [
      targetTicks(['claude']),
      [true, false, true],
      [true, true],
      [true, true],
    ],
  });
  const result = await runWizard({
    ask,
    repoFor: () => REPO,
    detected: ['claude'],
    existingConfig: {},
    state: { entries: [] },
    scope: 'project',
    planFor: NOOP_PLAN,
  });

  assert.deepEqual(result.config.select, {
    skills: { exclude: [] },
    agents: false,
    rules: { exclude: [] },
  });
  assert.equal(ask.calls.some((c) => c.type === 'toggle' && c.title === 'Agents'), false);
});

test('a dsh-only target run drops Agents with the documented info note', async () => {
  const ask = scriptedAsk({
    choose: [0, 0],
    confirm: [true, true],
    toggle: [
      targetTicks(['dsh']),
      [true, true, true],
      [true, true],
      [true, true],
    ],
  });
  const result = await runWizard({
    ask,
    repoFor: () => REPO,
    detected: ['dsh'],
    existingConfig: {},
    state: { entries: [] },
    scope: 'project',
    planFor: NOOP_PLAN,
  });

  assert.equal(result.config.select.agents, false);
  assert.deepEqual(result.config.targets, ['dsh']);
  assert.equal(ask.calls.some((c) => c.type === 'toggle' && c.title === 'Agents'), false);
  assert.ok(ask.calls.some((c) => c.type === 'info'
    && c.text === 'Agents step skipped: none of the selected targets installs agents.'));
});

test('a re-run pre-ticks the saved selection and the summary removes deselected items', async () => {
  const repo = {
    ...REPO,
    skills: [...REPO.skills, { name: 'gamma', description: 'Gamma skill' }],
  };
  const ask = scriptedAsk({
    choose: [0, 0],
    confirm: [true, true],
    toggle: [
      targetTicks(['claude']),
      [true, true, false],
      [true, false, false],
      [true, false],
    ],
  });
  const planFor = () => ({
    dests: ['.claude/skills/alpha', '.claude/agents/agent-a.md'],
    warnings: [],
  });
  const result = await runWizard({
    ask,
    repoFor: () => repo,
    detected: [],
    existingConfig: {
      version: 1,
      targets: ['claude'],
      mode: 'copy',
      select: {
        skills: { include: ['alpha', 'beta'] },
        agents: { include: ['agent-a'] },
        rules: false,
      },
    },
    state: {
      entries: [
        { dest: '.claude/skills/alpha' },
        { dest: '.claude/skills/beta' },
        { dest: '.claude/agents/agent-a.md' },
      ],
    },
    scope: 'project',
    planFor,
  });

  const targets = ask.calls.find((c) => c.type === 'toggle' && c.title === 'Install targets');
  assert.deepEqual(targets.items.map((i) => i.selected), targetTicks(['claude']));
  const kinds = ask.calls.find((c) => c.type === 'toggle' && c.title === 'Install kinds');
  assert.deepEqual(kinds.items.map((i) => i.name), ['Skills', 'Agents', 'Rules']);
  const skillToggle = ask.calls.find((c) => c.type === 'toggle' && c.title === 'Skills');
  assert.deepEqual(skillToggle.items.map((i) => i.name), ['alpha', 'beta', 'gamma']);
  assert.deepEqual(skillToggle.items.map((i) => i.selected), [true, true, false]);
  const agentToggle = ask.calls.find((c) => c.type === 'toggle' && c.title === 'Agents');
  assert.deepEqual(agentToggle.items.map((i) => i.name), ['agent-a', 'agent-b']);
  assert.deepEqual(agentToggle.items.map((i) => i.selected), [true, false]);
  assert.deepEqual(result.config.select, {
    skills: { exclude: ['beta', 'gamma'] },
    agents: { exclude: ['agent-b'] },
    rules: false,
  });
  assert.equal(result.config.mode, 'copy');
  assert.deepEqual(result.summary.remove, ['.claude/skills/beta']);
  assert.deepEqual(result.summary.add, []);
});

test('a re-run pre-fills a saved false selector as none ticked', async () => {
  const ask = scriptedAsk({
    choose: [0, 0],
    confirm: [true, true],
    toggle: [
      targetTicks(['claude']),
      [true, false, false],
      [false, false],
    ],
  });
  const result = await runWizard({
    ask,
    repoFor: () => REPO,
    detected: [],
    existingConfig: {
      version: 1,
      targets: ['claude'],
      mode: 'symlink',
      select: { skills: false, agents: true, rules: true },
    },
    state: { entries: [] },
    scope: 'project',
    planFor: NOOP_PLAN,
  });

  const skillToggle = ask.calls.find((c) => c.type === 'toggle' && c.title === 'Skills');
  assert.deepEqual(skillToggle.items.map((i) => i.selected), [false, false]);
  assert.deepEqual(result.config.select, {
    skills: { exclude: ['alpha', 'beta'] },
    agents: false,
    rules: false,
  });
});

test('a re-run pre-fills a saved true selector as all ticked', async () => {
  const ask = scriptedAsk({
    choose: [0, 0],
    confirm: [true, true],
    toggle: [
      targetTicks(['claude']),
      [true, false, false],
      [true, true],
    ],
  });
  await runWizard({
    ask,
    repoFor: () => REPO,
    detected: [],
    existingConfig: {
      version: 1,
      targets: ['claude'],
      mode: 'symlink',
      select: { skills: true, agents: true, rules: true },
    },
    state: { entries: [] },
    scope: 'project',
    planFor: NOOP_PLAN,
  });

  const skillToggle = ask.calls.find((c) => c.type === 'toggle' && c.title === 'Skills');
  assert.deepEqual(skillToggle.items.map((i) => i.selected), [true, true]);
});

test('init summary keeps required dependency entries out of remove', async (t) => {
  const source = makeRepo(t);
  const home = makeHome(t, ['brainstorming']);
  const project = tmpDir(t);
  runSync({
    sourceRoot: source, root: project, home, scope: 'project', targets: ['claude'], mode: 'copy', withDeps: true,
  });
  writeTree(project, {
    '.flowkit/config.json': `${JSON.stringify({
      version: 1, targets: ['claude'], mode: 'copy', select: { skills: true, agents: true, rules: true },
    }, null, 2)}\n`,
  });
  const ask = scriptedAsk({
    choose: [0, 0],
    confirm: [false],
    toggle: [targetTicks(['claude']), [true, true, true]],
  });
  const result = await run(['init', '--source', source], {
    cwd: project, home, isTTY: true, prompt: ask,
  });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /summary: 0 item\(s\) to add, 0 item\(s\) to remove/, result.stdout);
  assert.equal(result.stdout.includes('remove .claude/skills/brainstorming'), false, result.stdout);
});

test('init summary lists dependency links that sync will add after accepting the offer', async (t) => {
  const source = makeRepo(t);
  const home = makeHome(t, ['brainstorming']);
  const project = tmpDir(t);
  fs.mkdirSync(path.join(project, '.claude'), { recursive: true });
  const ask = scriptedAsk({
    choose: [0, 0],
    confirm: [false, true],
    toggle: [targetTicks(['claude']), [true, true, true]],
  });
  const result = await run(['init', '--source', source], {
    cwd: project, home, isTTY: true, prompt: ask,
  });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /add \.claude\/skills\/brainstorming/, result.stdout);
  assert.equal(result.stdout.includes('remove .claude/skills/brainstorming'), false, result.stdout);
});

test('init onto global uses the global config and never carries project overlays', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const home = tmpDir(t);
  writeTree(home, {
    '.claude/skills/brainstorming/SKILL.md': '# brainstorming\n',
    '.flowkit/config.json': `${JSON.stringify({
      version: 1,
      targets: ['claude'],
      mode: 'copy',
      custom: { from: 'global' },
    }, null, 2)}\n`,
  });
  writeTree(project, {
    '.flowkit/config.json': `${JSON.stringify({
      version: 1,
      targets: ['claude'],
      mode: 'copy',
      overlays: ['team'],
      custom: { from: 'project' },
    }, null, 2)}\n`,
    'team/skills/demo-skill/SKILL.md':
      '---\nname: demo-skill\ndescription: Project overlay skill.\n---\n\n# Team project overlay\n',
    'team/skills/team-skill/SKILL.md':
      '---\nname: team-skill\ndescription: Project overlay extra.\n---\n\n# Team project extra\n',
  });
  const ask = scriptedAsk({
    choose: [1, 0],
    confirm: [false],
    toggle: [targetTicks(['claude'], 'global'), [true, true, true]],
  });
  const result = await run(['init', '--source', source], {
    cwd: project, home, isTTY: true, prompt: ask,
  });
  assert.equal(result.code, 0, result.stderr);

  const config = JSON.parse(fs.readFileSync(path.join(home, '.flowkit/config.json'), 'utf8'));
  assert.equal(config.overlays, undefined);
  assert.deepEqual(config.custom, { from: 'global' });
  assert.equal(fs.existsSync(path.join(home, '.claude/skills/team-skill')), false);
  const demo = fs.readFileSync(path.join(home, '.claude/skills/demo-skill/SKILL.md'), 'utf8');
  assert.match(demo, /# Demo/);
  assert.doesNotMatch(demo, /Team project overlay/);
  assert.equal(result.stdout.includes('add .claude/skills/team-skill'), false, result.stdout);
});

test('init onto global resolves the global scope overlays against the home root', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const home = tmpDir(t);
  writeTree(home, {
    '.claude/skills/brainstorming/SKILL.md': '# brainstorming\n',
    '.flowkit/config.json': `${JSON.stringify({
      version: 1,
      targets: ['claude'],
      mode: 'copy',
      overlays: ['team-global'],
    }, null, 2)}\n`,
    'team-global/skills/demo-skill/SKILL.md':
      '---\nname: demo-skill\ndescription: Global overlay skill.\n---\n\n# Global team overlay\n',
    'team-global/skills/global-skill/SKILL.md':
      '---\nname: global-skill\ndescription: Global overlay extra.\n---\n\n# Global extra\n',
  });
  writeTree(project, {
    '.flowkit/config.json': `${JSON.stringify({
      version: 1,
      targets: ['claude'],
      mode: 'copy',
    }, null, 2)}\n`,
  });
  const ask = scriptedAsk({
    choose: [1, 0],
    confirm: [false],
    toggle: [targetTicks(['claude'], 'global'), [true, true, true]],
  });
  const result = await run(['init', '--source', source], {
    cwd: project, home, isTTY: true, prompt: ask,
  });
  assert.equal(result.code, 0, result.stderr);

  const config = JSON.parse(fs.readFileSync(path.join(home, '.flowkit/config.json'), 'utf8'));
  assert.deepEqual(config.overlays, ['team-global']);
  const demo = fs.readFileSync(path.join(home, '.claude/skills/demo-skill/SKILL.md'), 'utf8');
  assert.match(demo, /Global team overlay/);
  assert.ok(fs.existsSync(path.join(home, '.claude/skills/global-skill')));
  assert.equal(result.stdout.includes('add .claude/skills/global-skill'), true, result.stdout);
});

test('dependency warnings from planFor appear in the summary and the prompt', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const repo = loadRepo(source);
  const planFor = (config, scope) => {
    const { plan, warnings, dependencyWarnings } = preparePlan({
      sourceRoot: source,
      scope,
      targets: config.targets,
      select: config.select,
      root: project,
    });
    return { dests: plan.ops.map((op) => op.dest), warnings: [...warnings, ...dependencyWarnings] };
  };
  const ask = scriptedAsk({
    choose: [0, 0],
    confirm: [true, true],
    toggle: [
      targetTicks(['dsh']),
      [true, false, false],
      [true, false],
    ],
  });
  const result = await runWizard({
    ask,
    repoFor: () => repo,
    detected: ['dsh'],
    existingConfig: {},
    state: { entries: [] },
    scope: 'project',
    planFor,
  });

  assert.equal(result.summary.warnings.length, 2);
  assert.ok(result.summary.warnings.some((w) => /demo-skill: agent demo-agent is not selected/.test(w)));
  assert.ok(result.summary.warnings.some((w) => /demo-skill: skill other-skill is not selected/.test(w)));
  const info = ask.calls.filter((c) => c.type === 'info').map((c) => c.text);
  assert.ok(info.some((line) => line.includes('demo-skill: agent demo-agent is not selected')));
  assert.deepEqual(result.summary.add, ['.agents/skills/demo-skill']);
});

test('a re-run preserves existing config fields the wizard does not own', async () => {
  const ask = scriptedAsk({
    choose: [0, 0],
    confirm: [false],
    toggle: [targetTicks(['claude']), [true, true, true]],
  });
  const result = await runWizard({
    ask,
    repoFor: () => REPO,
    detected: ['claude'],
    existingConfig: {
      version: 1,
      targets: ['claude'],
      mode: 'symlink',
      select: { skills: true, agents: true, rules: true },
      overlays: ['team'],
      custom: { keep: true },
    },
    state: { entries: [] },
    scope: 'project',
    planFor: NOOP_PLAN,
  });

  assert.deepEqual(result.config.overlays, ['team']);
  assert.deepEqual(result.config.custom, { keep: true });
  assert.deepEqual(result.config.targets, ['claude']);
});

test('answering Back at the summary returns to step 3 and keeps earlier prompt answers', async () => {
  const ask = scriptedAsk({
    choose: [0, 1, 0],
    confirm: [false, false],
    toggle: [
      targetTicks(['claude']),
      [true, true, true],
      [true, false, true],
    ],
  });
  const result = await runWizard({
    ask,
    repoFor: () => REPO,
    detected: ['claude'],
    existingConfig: {},
    state: { entries: [] },
    scope: 'project',
    planFor: NOOP_PLAN,
  });

  const chooseCalls = ask.calls.filter((c) => c.type === 'choose');
  assert.deepEqual(chooseCalls.map((c) => c.question), ['Install scope', 'Proceed?', 'Proceed?']);
  const firstProceed = ask.calls.findIndex((c) => c.type === 'choose' && c.question === 'Proceed?');
  assert.equal(ask.calls[firstProceed + 1].type, 'toggle');
  assert.equal(ask.calls[firstProceed + 1].title, 'Install kinds');
  assert.deepEqual(ask.calls[firstProceed + 1].items.map((i) => i.selected), [true, true, true]);
  assert.equal(ask.calls.filter((c) => c.type === 'choose' && c.question === 'Install scope').length, 1);
  assert.equal(ask.calls.filter((c) => c.type === 'toggle' && c.title === 'Install targets').length, 1);
  assert.equal(result.config.select.agents, false);
  const proceed = ask.calls.find((c) => c.type === 'choose' && c.question === 'Proceed?');
  assert.deepEqual(proceed.options, ['Install', 'Back', 'Cancel']);
  assert.equal(proceed.defaultIndex, 0);
});

test('the superpowers offer records withDeps and names the missing skills', async () => {
  const ask = scriptedAsk({
    choose: [0, 0],
    confirm: [false, false],
    toggle: [targetTicks(['dsh']), [true, true, true]],
  });
  const result = await runWizard({
    ask,
    repoFor: () => REPO,
    detected: ['dsh'],
    existingConfig: {},
    state: { entries: [] },
    scope: 'project',
    superpowersMissing: ['brainstorming', 'writing-plans'],
    planFor: NOOP_PLAN,
  });
  const offer = ask.calls.find((c) => c.type === 'confirm'
    && c.question.startsWith('Install missing superpowers skills'));
  assert.equal(offer.question, 'Install missing superpowers skills (brainstorming, writing-plans)?');
  assert.equal(offer.defaultYes, true);
  assert.equal(result.withDeps, false);
});

test('no TTY exits 2 with the sync suggestion', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const home = makeHome(t);
  fs.mkdirSync(path.join(project, '.claude'), { recursive: true });
  const result = await run(['init', '--source', source], { cwd: project, home, isTTY: false });
  assert.equal(result.code, 2);
  assert.equal(result.stderr,
    'flowkit: init needs an interactive terminal; run: flowkit sync --targets claude [--skills …]\n');
  assert.equal(result.stdout, '');

  const bare = tmpDir(t);
  const fallback = await run(['init', '--source', source], { cwd: bare, home: tmpDir(t), isTTY: false });
  assert.equal(fallback.code, 2);
  assert.match(fallback.stderr, /flowkit sync --targets all \[--skills …\]/);
});

test('no TTY global hint includes the scope', async (t) => {
  const source = makeRepo(t);
  const home = tmpDir(t);
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  const result = await run(['init', '--scope', 'global', '--source', source], {
    cwd: tmpDir(t), home, isTTY: false,
  });
  assert.equal(result.code, 2);
  assert.equal(result.stderr,
    'flowkit: init needs an interactive terminal; run: flowkit sync --scope global --targets claude [--skills …]\n');
});

async function run(argv, io = {}) {
  let stdout = '';
  let stderr = '';
  const code = await main(argv, {
    stdout: (s) => { stdout += s; },
    stderr: (s) => { stderr += s; },
    ...io,
  });
  return { code, stdout, stderr };
}

test('init cancel writes nothing and reports that nothing changed', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  fs.mkdirSync(path.join(project, '.claude'), { recursive: true });
  const ask = scriptedAsk({
    choose: [0, 2],
    confirm: [false, false],
    toggle: [targetTicks(['claude']), [true, true, true]],
  });
  const result = await run(['init', '--source', source], {
    cwd: project,
    home: makeHome(t, ['brainstorming']),
    isTTY: true,
    prompt: ask,
  });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /nothing changed/);
  assert.equal(fs.existsSync(path.join(project, '.flowkit/config.json')), false);
  assert.equal(fs.existsSync(path.join(project, '.claude/agents/demo-agent.md')), false);
});

test('init end to end writes config, installs, and unlink restores the tree', { skip: !SYMLINKS }, async (t) => {
  const source = makeRepo(t);
  const home = makeHome(t, ['brainstorming']);
  const project = tmpDir(t);
  writeTree(project, { 'README.md': '# Mine\n' });
  fs.mkdirSync(path.join(project, '.claude'), { recursive: true });
  const before = snapshot(project);
  const ask = scriptedAsk({
    choose: [0, 0],
    confirm: [false, false],
    toggle: [targetTicks(['claude']), [true, true, true]],
  });
  const result = await run(['init', '--source', source], {
    cwd: project,
    home,
    isTTY: true,
    prompt: ask,
  });
  assert.equal(result.code, 0, result.stderr);

  const configFile = path.join(project, '.flowkit/config.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(configFile, 'utf8')), {
    version: 1,
    targets: ['claude'],
    mode: 'symlink',
    select: { skills: true, agents: true, rules: true },
  });
  assert.ok(fs.existsSync(path.join(project, '.claude/skills/demo-skill')));
  assert.ok(fs.existsSync(path.join(project, '.claude/agents/demo-agent.md')));
  assert.ok(result.stdout.indexOf('summary:') >= 0);
  assert.ok(result.stdout.indexOf('summary:') < result.stdout.indexOf('created '));

  const unlink = await run(['unlink'], { cwd: project, home });
  assert.equal(unlink.code, 0, unlink.stderr);
  const after = snapshot(project);
  for (const key of Object.keys(after)) {
    if (key === '.flowkit/' || key.startsWith('.flowkit/')) delete after[key];
  }
  assert.deepEqual(after, before);
  assert.ok(fs.existsSync(configFile));
});

function git(args, { cwd } = {}) {
  const result = spawnSync('git', [
    '-c', 'init.defaultBranch=main',
    '-c', 'user.name=Flowkit Tests',
    '-c', 'user.email=flowkit@example.invalid',
    ...args,
  ], { cwd, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout;
}

function makeSuperpowersRemote(t, names) {
  const work = tmpDir(t);
  git(['init'], { cwd: work });
  writeTree(work, Object.fromEntries(names.map((name) => [
    `skills/${name}/SKILL.md`,
    `---\nname: ${name}\ndescription: Fixture superpowers skill ${name}.\n---\n\n# ${name}\n`,
  ])));
  git(['add', '.'], { cwd: work });
  git(['commit', '-m', 'fixture superpowers'], { cwd: work });
  git(['tag', 'v7.1.0'], { cwd: work });
  const bare = path.join(tmpDir(t), 'superpowers.git');
  git(['clone', '--bare', work, bare], { cwd: work });
  return { url: `file://${bare}` };
}

test('init passes the accepted superpowers offer and io.runGit into sync', { skip: !SYMLINKS }, async (t) => {
  const remote = makeSuperpowersRemote(t, ['brainstorming', 'writing-plans']);
  const source = makeRepo(t, withManifest({}, (manifest) => {
    manifest.superpowers.repo = remote.url;
    manifest.skills['demo-skill'].uses.superpowers = ['brainstorming', 'writing-plans'];
  }));
  const project = tmpDir(t);
  fs.mkdirSync(path.join(project, '.claude'), { recursive: true });
  const gitCalls = [];
  const runGit = (args) => {
    gitCalls.push(args);
    return execFileSync('git', args, { stdio: 'pipe', encoding: 'utf8' });
  };
  const ask = scriptedAsk({
    choose: [0, 0],
    confirm: [false, true],
    toggle: [targetTicks(['claude']), [true, true, true]],
  });
  const result = await run(['init', '--source', source], {
    cwd: project,
    home: tmpDir(t),
    isTTY: true,
    prompt: ask,
    runGit,
  });
  assert.equal(result.code, 0, result.stderr);
  assert.ok(gitCalls.some((args) => args[0] === 'clone' && args.includes('v7.1.0')));
  assert.ok(fs.lstatSync(path.join(project, '.claude/skills/brainstorming')).isSymbolicLink());
  assert.ok(fs.lstatSync(path.join(project, '.claude/skills/writing-plans')).isSymbolicLink());
});

function teamOnlyFixture(t, overlayScope) {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const home = tmpDir(t);
  const overlayRoot = overlayScope === 'global' ? home : project;
  const otherRoot = overlayScope === 'global' ? project : home;
  writeTree(home, { '.claude/skills/brainstorming/SKILL.md': '# brainstorming\n' });
  writeTree(overlayRoot, {
    '.flowkit/config.json': `${JSON.stringify({
      version: 1, targets: ['claude'], mode: 'copy', overlays: ['team'],
    }, null, 2)}\n`,
    'team/skills/team-only/SKILL.md':
      '---\nname: team-only\ndescription: Overlay-only skill.\n---\n\n# Team only\n',
  });
  writeTree(otherRoot, {
    '.flowkit/config.json': `${JSON.stringify({ version: 1, targets: ['claude'], mode: 'copy' }, null, 2)}\n`,
  });
  return { source, project, home };
}

function customizeAsk(scopeIndex, scope, confirm = [true, true]) {
  return scriptedAsk({
    choose: [scopeIndex, 0],
    confirm,
    toggle: [targetTicks(['claude'], scope), [true, true, true], [true, true, true], [true], [true, true]],
  });
}

test('init lists the chosen scope overlay items: project start, global chosen', async (t) => {
  const { source, project, home } = teamOnlyFixture(t, 'global');
  const ask = customizeAsk(1, 'global');
  const result = await run(['init', '--source', source], { cwd: project, home, isTTY: true, prompt: ask });
  assert.equal(result.code, 0, result.stderr);
  const skills = ask.calls.find((c) => c.type === 'toggle' && c.title === 'Skills');
  assert.ok(skills.items.some((i) => i.name === 'team-only'), JSON.stringify(skills.items));
});

test('init lists the chosen scope overlay items: global start, project chosen', async (t) => {
  const { source, project, home } = teamOnlyFixture(t, 'global');
  const ask = customizeAsk(0, 'project', [true, true, false]);
  const result = await run(['init', '--scope', 'global', '--source', source], {
    cwd: project, home, isTTY: true, prompt: ask,
  });
  assert.equal(result.code, 0, result.stderr);
  const skills = ask.calls.find((c) => c.type === 'toggle' && c.title === 'Skills');
  assert.equal(skills.items.some((i) => i.name === 'team-only'), false, JSON.stringify(skills.items));
});
