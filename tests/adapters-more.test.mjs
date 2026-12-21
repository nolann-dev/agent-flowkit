import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadRepo } from '../src/repo.mjs';
import { runSync } from '../src/engine/sync.mjs';
import { runUnlink } from '../src/engine/unlink.mjs';
import { resolveTargets } from '../src/adapters/index.mjs';
import claude from '../src/adapters/claude.mjs';
import codex from '../src/adapters/codex.mjs';
import { claudeAgent, codexAgent } from '../src/compile/agents.mjs';
import { IMPORT_LINE } from '../src/rules/imports.mjs';
import { makeRepo, tmpDir, writeTree, snapshot } from './helpers.mjs';

const META = {
  'demo-agent': {
    claude: { tools: ['Read'], model: 'sonnet', color: 'blue' },
    codex: { model: 'gpt-5', model_reasoning_effort: 'xhigh' },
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
  ]);
  assert.equal(project.ops[0].src, path.join(repo.root, 'skills/demo-skill'));
  assert.equal(project.ops[0].isDir, true);
  assert.equal(project.ops[2].content, claudeAgent(repo.agents[0], META['demo-agent'].claude));
  assert.equal(project.ops[3].content, IMPORT_LINE);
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
  assert.deepEqual(ruleOps(absent), [{ kind: 'line', dest: 'CLAUDE.md', content: IMPORT_LINE }]);

  const importing = tmpDir(t);
  writeTree(importing, { 'CLAUDE.md': `# Mine\n\n${IMPORT_LINE}\n` });
  // claudeRulesOp returns null once the import is present, but the adapter keeps the line op
  // planned so a repeated sync reports it unchanged instead of dropping it as stale.
  assert.deepEqual(ruleOps(importing), [{ kind: 'line', dest: 'CLAUDE.md', content: IMPORT_LINE }]);

  const identical = tmpDir(t);
  const shared = '# Shared\n\nSame rules.\n';
  writeTree(identical, { 'CLAUDE.md': shared, 'AGENTS.md': shared });
  assert.deepEqual(ruleOps(identical), [
    { kind: 'block', dest: 'CLAUDE.md', content: repo.rulesBlock },
  ]);

  const distinct = tmpDir(t);
  writeTree(distinct, { 'CLAUDE.md': '# Mine\n', 'AGENTS.md': '# Team\n' });
  assert.deepEqual(ruleOps(distinct), [{ kind: 'line', dest: 'CLAUDE.md', content: IMPORT_LINE }]);

  const linked = tmpDir(t);
  writeTree(linked, { 'shared/INSTRUCTIONS.md': `# Mine\n\n${IMPORT_LINE}\n` });
  fs.symlinkSync('shared/INSTRUCTIONS.md', path.join(linked, 'CLAUDE.md'));
  assert.deepEqual(ruleOps(linked), [{ kind: 'line', dest: 'CLAUDE.md', content: IMPORT_LINE }]);
});

test('claude and codex sync then unlink restore existing instruction files byte-for-byte', (t) => {
  for (const mode of ['symlink', 'copy']) {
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
  }
});

test('a synced Codex TOML equals the codexAgent output', (t) => {
  const { sourceRoot, repo } = loadMetaRepo(t);
  const root = tmpDir(t);
  runSync({ sourceRoot, root, scope: 'project', targets: ['codex'], mode: 'symlink' });
  const file = path.join(root, '.codex/agents/demo-agent.toml');
  assert.equal(fs.readFileSync(file, 'utf8'), codexAgent(repo.agents[0], META['demo-agent'].codex));
});

test('resolveTargets all in global scope includes claude and codex', () => {
  assert.deepEqual(resolveTargets('all', 'global').adapters.map((a) => a.name), ['dsh', 'claude', 'codex']);
});

test('claude and codex declare read roots and agent installation', () => {
  assert.deepEqual(claude.reads, { project: ['.claude/skills'], global: ['.claude/skills'] });
  assert.deepEqual(codex.reads, { project: ['.agents/skills'], global: ['.agents/skills'] });
  assert.equal(claude.installsAgents, true);
  assert.equal(codex.installsAgents, true);
});
