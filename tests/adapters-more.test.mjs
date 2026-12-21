import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadRepo } from '../src/repo.mjs';
import { preparePlan, runSync } from '../src/engine/sync.mjs';
import { runUnlink } from '../src/engine/unlink.mjs';
import { resolveTargets } from '../src/adapters/index.mjs';
import claude from '../src/adapters/claude.mjs';
import codex from '../src/adapters/codex.mjs';
import cursor from '../src/adapters/cursor.mjs';
import gemini from '../src/adapters/gemini.mjs';
import opencode from '../src/adapters/opencode.mjs';
import { claudeAgent, codexAgent, geminiAgent, opencodeAgent } from '../src/compile/agents.mjs';
import { IMPORT_LINE } from '../src/rules/imports.mjs';
import { inspectBlock } from '../src/rules/block.mjs';
import { SYMLINKS, makeHome, makeRepo, tmpDir, writeTree, snapshot } from './helpers.mjs';

const META = {
  'demo-agent': {
    claude: { tools: ['Read'], model: 'sonnet', color: 'blue' },
    codex: { model: 'gpt-5', model_reasoning_effort: 'xhigh' },
    gemini: { tools: ['Read'], model: 'gemini-2.5-pro', temperature: 0.2, max_turns: 5 },
    opencode: { model: 'anthropic/claude-sonnet-4', color: 'blue', hidden: true, steps: 10 },
  },
};

function loadMetaRepo(t) {
  const sourceRoot = makeRepo(t, {
    'agents/agents.meta.json': `${JSON.stringify(META, null, 2)}\n`,
  });
  return { sourceRoot, repo: loadRepo(sourceRoot) };
}

const opList = (ops) => ops.map((o) => `${o.kind} ${o.dest}`);

test('claude plans skills, compiled agents, and rules in each scope', (t) => {
  const { repo } = loadMetaRepo(t);
  const root = tmpDir(t);
  const project = claude.plan({ repo, scope: 'project', root });
  assert.deepEqual(opList(project.ops), [
    'install .claude/skills/demo-skill',
    'install .claude/skills/other-skill',
    'file .claude/agents/demo-agent.md',
    'line CLAUDE.md',
    'block AGENTS.md',
  ]);
  assert.equal(project.ops[0].src, path.join(repo.root, 'skills/demo-skill'));
  assert.equal(project.ops[0].isDir, true);
  assert.equal(project.ops[2].content, claudeAgent(repo.agents[0], META['demo-agent'].claude));
  assert.equal(project.ops[3].content, IMPORT_LINE);
  assert.equal(project.ops[4].content, repo.rulesBlock);
  assert.deepEqual(project.notes, []);

  const global = claude.plan({ repo, scope: 'global', root });
  assert.deepEqual(opList(global.ops), [
    'install .claude/skills/demo-skill',
    'install .claude/skills/other-skill',
    'file .claude/agents/demo-agent.md',
    'block .claude/CLAUDE.md',
  ]);
  assert.equal(global.ops[2].content, claudeAgent(repo.agents[0], META['demo-agent'].claude));
  assert.equal(global.ops[3].content, repo.rulesBlock);
});

test('claude project plan without a root skips the project rules op', (t) => {
  const { repo } = loadMetaRepo(t);
  const ops = claude.plan({ repo, scope: 'project', root: null }).ops;
  assert.equal(ops.some((op) => op.kind === 'line' || op.kind === 'block'), false);
});

test('claude-only project sync installs the shared AGENTS.md block and imports it from CLAUDE.md', (t) => {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const before = snapshot(root);
  runSync({
    sourceRoot, root, home: makeHome(t), scope: 'project', targets: ['claude'], mode: 'copy',
  });
  const agents = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.match(agents, /<!-- flowkit:start -->/);
  assert.match(agents, /# Core/);
  assert.equal(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8'), `${IMPORT_LINE}\n`);
  runUnlink({ root });
  assert.deepEqual(snapshot(root), before);
});

test('codex plans skills, compiled agents, and rules in each scope', (t) => {
  const { repo } = loadMetaRepo(t);
  const root = tmpDir(t);
  const project = codex.plan({ repo, scope: 'project', root });
  assert.deepEqual(opList(project.ops), [
    'install .agents/skills/demo-skill',
    'install .agents/skills/other-skill',
    'file .codex/agents/demo-agent.toml',
    'block AGENTS.md',
  ]);
  assert.equal(project.ops[0].src, path.join(repo.root, 'skills/demo-skill'));
  assert.equal(project.ops[0].isDir, true);
  assert.equal(project.ops[2].content, codexAgent(repo.agents[0], META['demo-agent'].codex));
  assert.equal(project.ops[3].content, repo.rulesBlock);
  assert.deepEqual(project.notes, []);

  const global = codex.plan({ repo, scope: 'global', root });
  assert.deepEqual(opList(global.ops), [
    'install .agents/skills/demo-skill',
    'install .agents/skills/other-skill',
    'file .codex/agents/demo-agent.toml',
    'block .codex/AGENTS.md',
  ]);
  assert.equal(global.ops[2].content, codexAgent(repo.agents[0], META['demo-agent'].codex));
  assert.equal(global.ops[3].content, repo.rulesBlock);
});

test('claude project rules follow the CLAUDE.md decision cases', (t) => {
  const { repo } = loadMetaRepo(t);
  const ruleOps = (root) => claude.plan({ repo, scope: 'project', root }).ops
    .filter((op) => op.kind === 'line' || op.kind === 'block');

  const absent = tmpDir(t);
  assert.deepEqual(ruleOps(absent), [
    { kind: 'line', dest: 'CLAUDE.md', content: IMPORT_LINE },
    { kind: 'block', dest: 'AGENTS.md', content: repo.rulesBlock },
  ]);

  const importing = tmpDir(t);
  writeTree(importing, { 'CLAUDE.md': `# Mine\n\n${IMPORT_LINE}\n` });
  // claudeRulesOp returns null once the import is present, but the adapter keeps the line op
  // planned so a repeated sync reports it unchanged instead of dropping it as stale.
  assert.deepEqual(ruleOps(importing), [
    { kind: 'line', dest: 'CLAUDE.md', content: IMPORT_LINE },
    { kind: 'block', dest: 'AGENTS.md', content: repo.rulesBlock },
  ]);

  const identical = tmpDir(t);
  const shared = '# Shared\n\nSame rules.\n';
  writeTree(identical, { 'CLAUDE.md': shared, 'AGENTS.md': shared });
  assert.deepEqual(ruleOps(identical), [
    { kind: 'block', dest: 'CLAUDE.md', content: repo.rulesBlock },
    { kind: 'block', dest: 'AGENTS.md', content: repo.rulesBlock },
  ]);

  const distinct = tmpDir(t);
  writeTree(distinct, { 'CLAUDE.md': '# Mine\n', 'AGENTS.md': '# Team\n' });
  assert.deepEqual(ruleOps(distinct), [
    { kind: 'line', dest: 'CLAUDE.md', content: IMPORT_LINE },
    { kind: 'block', dest: 'AGENTS.md', content: repo.rulesBlock },
  ]);
});

test('claude project rules follow a symlinked CLAUDE.md', { skip: !SYMLINKS }, (t) => {
  const { repo } = loadMetaRepo(t);
  const ruleOps = (root) => claude.plan({ repo, scope: 'project', root }).ops
    .filter((op) => op.kind === 'line' || op.kind === 'block');
  const linked = tmpDir(t);
  writeTree(linked, { 'shared/INSTRUCTIONS.md': `# Mine\n\n${IMPORT_LINE}\n` });
  fs.symlinkSync('shared/INSTRUCTIONS.md', path.join(linked, 'CLAUDE.md'));
  assert.deepEqual(ruleOps(linked), [
    { kind: 'line', dest: 'CLAUDE.md', content: IMPORT_LINE },
    { kind: 'block', dest: 'AGENTS.md', content: repo.rulesBlock },
  ]);
});

for (const mode of ['symlink', 'copy']) {
  test(`claude and codex sync then unlink restore existing instruction files byte-for-byte (${mode})`, { skip: mode === 'symlink' && !SYMLINKS }, (t) => {
    const sourceRoot = makeRepo(t);
    const root = tmpDir(t);
    writeTree(root, {
      'AGENTS.md': '# Team\n\nUser rules without trailing newline',
      'CLAUDE.md': '# Claude\n\nUser text.\n',
    });
    const before = snapshot(root);
    runSync({ sourceRoot, root, scope: 'project', targets: ['claude', 'codex'], mode });
    const agentsText = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
    const claudeText = fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8');
    assert.ok(agentsText.startsWith('# Team\n\nUser rules without trailing newline\n\n<!-- flowkit:start -->'));
    assert.ok(claudeText.endsWith(`\n\n${IMPORT_LINE}\n`));
    assert.ok(fs.existsSync(path.join(root, '.claude/skills/demo-skill')));
    assert.ok(fs.existsSync(path.join(root, '.agents/skills/demo-skill')));
    assert.ok(fs.existsSync(path.join(root, '.codex/agents/demo-agent.toml')));
    runUnlink({ root });
    assert.deepEqual(snapshot(root), before, mode);
  });
}

test('claude keeps managing its existing CLAUDE.md block when AGENTS.md diverges', (t) => {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const home = makeHome(t);
  const opts = { sourceRoot, root, home, scope: 'project', targets: ['claude', 'codex'], mode: 'copy' };
  const shared = '# Shared\n\nSame rules.\n';
  writeTree(root, { 'CLAUDE.md': shared, 'AGENTS.md': shared });
  runSync(opts);
  const appended = '\nAppended team note.\n';
  fs.appendFileSync(path.join(root, 'AGENTS.md'), appended);

  runSync(opts);
  const claudeText = fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8');
  assert.equal(inspectBlock(claudeText).status, 'one');
  assert.equal(claudeText.split('<!-- flowkit:start -->').length - 1, 1);
  assert.equal(claudeText.includes(IMPORT_LINE), false);

  runUnlink({ root });
  assert.equal(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8'), shared);
  assert.equal(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), `${shared}${appended}`);
});

test('a synced Codex TOML equals the codexAgent output', (t) => {
  const { sourceRoot, repo } = loadMetaRepo(t);
  const root = tmpDir(t);
  runSync({ sourceRoot, root, scope: 'project', targets: ['codex'], mode: 'copy' });
  const file = path.join(root, '.codex/agents/demo-agent.toml');
  assert.equal(fs.readFileSync(file, 'utf8'), codexAgent(repo.agents[0], META['demo-agent'].codex));
});

test('resolveTargets all in global scope includes claude and codex', () => {
  assert.deepEqual(resolveTargets('all', 'global').adapters.map((a) => a.name), [
    'dsh', 'claude', 'codex', 'cursor', 'gemini', 'opencode',
  ]);
});

test('claude and codex declare read roots and agent installation', () => {
  assert.deepEqual(claude.reads, { project: ['.claude/skills'], global: ['.claude/skills'] });
  assert.deepEqual(codex.reads, { project: ['.agents/skills'], global: ['.agents/skills'] });
  assert.equal(claude.installsAgents, true);
  assert.equal(codex.installsAgents, true);
});

test('cursor plans shared skills, the project rules block, and the global settings note', (t) => {
  const { repo } = loadMetaRepo(t);
  const root = tmpDir(t);
  const project = cursor.plan({ repo, scope: 'project', root });
  assert.deepEqual(opList(project.ops), [
    'install .agents/skills/demo-skill',
    'install .agents/skills/other-skill',
    'block AGENTS.md',
  ]);
  assert.equal(project.ops[0].src, path.join(repo.root, 'skills/demo-skill'));
  assert.equal(project.ops[0].isDir, true);
  assert.equal(project.ops[2].content, repo.rulesBlock);
  assert.deepEqual(project.notes, []);

  const global = cursor.plan({ repo, scope: 'global', root });
  assert.deepEqual(opList(global.ops), [
    'install .agents/skills/demo-skill',
    'install .agents/skills/other-skill',
  ]);
  assert.deepEqual(global.notes, [
    'cursor: user rules are settings-only; paste dist/rules/AGENTS.block.md into Cursor Settings → Rules if wanted',
  ]);

  const noRules = { ...repo, rulesBlock: null };
  assert.deepEqual(cursor.plan({ repo: noRules, scope: 'global', root }).notes, []);
  assert.deepEqual(opList(cursor.plan({ repo: noRules, scope: 'project', root }).ops), [
    'install .agents/skills/demo-skill',
    'install .agents/skills/other-skill',
  ]);
});

test('gemini plans shared skills, compiled agents, and rules in each scope', (t) => {
  const { repo } = loadMetaRepo(t);
  const root = tmpDir(t);
  const project = gemini.plan({ repo, scope: 'project', root });
  assert.deepEqual(opList(project.ops), [
    'install .agents/skills/demo-skill',
    'install .agents/skills/other-skill',
    'file .gemini/agents/demo-agent.md',
    'block GEMINI.md',
  ]);
  assert.equal(project.ops[0].src, path.join(repo.root, 'skills/demo-skill'));
  assert.equal(project.ops[0].isDir, true);
  assert.equal(project.ops[2].content, geminiAgent(repo.agents[0], META['demo-agent'].gemini));
  assert.equal(project.ops[3].content, repo.rulesBlock);
  assert.deepEqual(project.notes, []);

  const global = gemini.plan({ repo, scope: 'global', root });
  assert.deepEqual(opList(global.ops), [
    'install .agents/skills/demo-skill',
    'install .agents/skills/other-skill',
    'file .gemini/agents/demo-agent.md',
    'block .gemini/GEMINI.md',
  ]);
  assert.equal(global.ops[2].content, geminiAgent(repo.agents[0], META['demo-agent'].gemini));
  assert.equal(global.ops[3].content, repo.rulesBlock);
});

test('opencode plans shared skills, compiled agents, and rules in each scope', (t) => {
  const { repo } = loadMetaRepo(t);
  const root = tmpDir(t);
  const project = opencode.plan({ repo, scope: 'project', root });
  assert.deepEqual(opList(project.ops), [
    'install .agents/skills/demo-skill',
    'install .agents/skills/other-skill',
    'file .opencode/agents/demo-agent.md',
    'block AGENTS.md',
  ]);
  assert.equal(project.ops[0].src, path.join(repo.root, 'skills/demo-skill'));
  assert.equal(project.ops[0].isDir, true);
  assert.equal(project.ops[2].content, opencodeAgent(repo.agents[0], META['demo-agent'].opencode));
  assert.equal(project.ops[3].content, repo.rulesBlock);
  assert.deepEqual(project.notes, []);

  const global = opencode.plan({ repo, scope: 'global', root });
  assert.deepEqual(opList(global.ops), [
    'install .agents/skills/demo-skill',
    'install .agents/skills/other-skill',
    'file .config/opencode/agents/demo-agent.md',
    'block .config/opencode/AGENTS.md',
  ]);
  assert.equal(global.ops[2].content, opencodeAgent(repo.agents[0], META['demo-agent'].opencode));
  assert.equal(global.ops[3].content, repo.rulesBlock);
});

test('cursor, gemini, and opencode declare read roots and agent installation', () => {
  assert.deepEqual(cursor.reads, {
    project: ['.agents/skills', '.cursor/skills', '.claude/skills', '.codex/skills'],
    global: ['.agents/skills', '.cursor/skills', '.claude/skills', '.codex/skills'],
  });
  assert.equal(cursor.installsAgents, false);
  assert.deepEqual(gemini.reads, {
    project: ['.agents/skills', '.gemini/skills'],
    global: ['.agents/skills', '.gemini/skills'],
  });
  assert.equal(gemini.installsAgents, true);
  assert.deepEqual(opencode.reads, {
    project: ['.agents/skills', '.opencode/skills', '.claude/skills'],
    global: ['.agents/skills', '.config/opencode/skills', '.claude/skills'],
  });
  assert.equal(opencode.installsAgents, true);
});

test('targets all in project scope plans shared destinations once with merged owners', (t) => {
  const { sourceRoot } = loadMetaRepo(t);
  const root = tmpDir(t);
  const { plan } = preparePlan({ sourceRoot, scope: 'project', targets: 'all', root });
  for (const name of ['demo-skill', 'other-skill']) {
    const ops = plan.ops.filter((op) => op.dest === `.agents/skills/${name}`);
    assert.equal(ops.length, 1);
    assert.deepEqual(ops[0].owners, ['dsh', 'codex', 'cursor', 'gemini', 'opencode']);
  }
  const agentsOps = plan.ops.filter((op) => op.dest === 'AGENTS.md');
  assert.equal(agentsOps.length, 1);
  assert.deepEqual(agentsOps[0].owners, ['dsh', 'pilot-board', 'claude', 'codex', 'cursor', 'opencode']);
});

for (const mode of ['symlink', 'copy']) {
  test(`targets all in project scope sync and unlink restore user instruction files byte-for-byte (${mode})`, { skip: mode === 'symlink' && !SYMLINKS }, (t) => {
    const sourceRoot = makeRepo(t);
    const root = tmpDir(t);
    writeTree(root, {
      'AGENTS.md': '# Team\n\nUser rules without trailing newline',
      'CLAUDE.md': '# Claude\n\nUser text.\n',
      'GEMINI.md': '# Gemini\n\nUser text.',
    });
    const before = snapshot(root);
    runSync({ sourceRoot, root, scope: 'project', targets: 'all', mode });
    assert.match(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), /<!-- flowkit:start -->/);
    assert.ok(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8').endsWith(`\n\n${IMPORT_LINE}\n`));
    assert.match(fs.readFileSync(path.join(root, 'GEMINI.md'), 'utf8'), /<!-- flowkit:start -->/);
    assert.ok(fs.existsSync(path.join(root, '.gemini/agents/demo-agent.md')));
    assert.ok(fs.existsSync(path.join(root, '.opencode/agents/demo-agent.md')));
    runUnlink({ root });
    assert.deepEqual(snapshot(root), before, mode);
  });
}

for (const mode of ['symlink', 'copy']) {
  test(`targets all in global scope sync and unlink restore user instruction files byte-for-byte (${mode})`, { skip: mode === 'symlink' && !SYMLINKS }, (t) => {
    const sourceRoot = makeRepo(t);
    const home = tmpDir(t);
    writeTree(home, {
      '.agents/AGENTS.md': '# Shared\n\nUser rules.',
      '.claude/CLAUDE.md': '# Claude\n\nUser text.\n',
      '.gemini/GEMINI.md': '# Gemini\n\nUser text.',
      '.codex/AGENTS.md': '# Codex\n\nUser text.',
      '.config/opencode/AGENTS.md': '# OpenCode\n\nUser text.',
    });
    const before = snapshot(home);
    runSync({ sourceRoot, root: home, scope: 'global', targets: 'all', mode });
    for (const rel of [
      '.agents/AGENTS.md', '.claude/CLAUDE.md', '.gemini/GEMINI.md',
      '.codex/AGENTS.md', '.config/opencode/AGENTS.md',
    ]) {
      assert.match(fs.readFileSync(path.join(home, rel), 'utf8'), /<!-- flowkit:start -->/, rel);
    }
    assert.ok(fs.existsSync(path.join(home, '.gemini/agents/demo-agent.md')));
    assert.ok(fs.existsSync(path.join(home, '.config/opencode/agents/demo-agent.md')));
    runUnlink({ root: home });
    assert.deepEqual(snapshot(home), before, mode);
  });
}
