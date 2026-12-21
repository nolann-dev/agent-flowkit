import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadRepo } from '../src/repo.mjs';
import { ADAPTERS, resolveTargets, parseTargetList } from '../src/adapters/index.mjs';
import dsh from '../src/adapters/dsh.mjs';
import pilotBoard from '../src/adapters/pilot-board.mjs';
import { makeRepo } from './helpers.mjs';

test('dsh plans shared skills and AGENTS.md for each scope', (t) => {
  const repo = loadRepo(makeRepo(t));
  const project = dsh.plan({ repo, scope: 'project' });
  assert.deepEqual(project.ops.map((o) => `${o.kind} ${o.dest}`), [
    'install .agents/skills/demo-skill', 'install .agents/skills/other-skill', 'block AGENTS.md',
  ]);
  assert.equal(project.ops[0].src, path.join(repo.root, 'skills/demo-skill'));
  assert.equal(project.ops[2].content, repo.rulesBlock);
  const global = dsh.plan({ repo, scope: 'global' });
  assert.equal(global.ops.at(-1).dest, '.agents/AGENTS.md');
});

test('adapters plan no block when no rules are selected', (t) => {
  const repo = { ...loadRepo(makeRepo(t)), rulesBlock: null };
  assert.equal(dsh.plan({ repo, scope: 'project' }).ops.some((o) => o.kind === 'block'), false);
  assert.equal(pilotBoard.plan({ repo, scope: 'project' }).ops.some((o) => o.kind === 'block'), false);
});

test('dsh and pilot-board declare read roots and agent installation', () => {
  assert.deepEqual(dsh.reads, {
    project: ['.dsh/skills', '.agents/skills'],
    global: ['.dsh/skills', '.agents/skills'],
  });
  assert.equal(dsh.installsAgents, false);
  assert.deepEqual(pilotBoard.reads, { project: ['.agent/skills'], global: [] });
  assert.equal(pilotBoard.installsAgents, true);
});

test('pilot-board plans .agent skills, strict agents, AGENTS.md, and a model-mapping note', (t) => {
  const repo = loadRepo(makeRepo(t));
  const { ops, notes } = pilotBoard.plan({ repo, scope: 'project' });
  assert.deepEqual(ops.map((o) => `${o.kind} ${o.dest}`), [
    'install .agent/skills/demo-skill', 'install .agent/skills/other-skill',
    'file .agent/agents/demo-agent.md', 'block AGENTS.md',
  ]);
  assert.equal(ops[2].content, repo.agents[0].content, 'agent is a regular file with canonical bytes');
  assert.match(notes[0], /map a model to each agent on the board \(demo-agent\)/);
});

test('resolveTargets handles all, explicit lists, unknown names, and unsupported scopes', () => {
  assert.deepEqual(resolveTargets('all', 'project').adapters.map((a) => a.name), [
    'dsh', 'pilot-board', 'claude', 'codex', 'cursor', 'gemini', 'opencode',
  ]);
  assert.deepEqual(resolveTargets('all', 'global').adapters.map((a) => a.name), [
    'dsh', 'claude', 'codex', 'cursor', 'gemini', 'opencode',
  ]);
  assert.deepEqual(resolveTargets(['pilot-board', 'dsh', 'dsh'], 'project').adapters.map((a) => a.name), ['pilot-board', 'dsh']);
  assert.deepEqual(resolveTargets(['nope'], 'project').issues, [
    'unknown target "nope" (known: dsh, pilot-board, claude, codex, cursor, gemini, opencode)',
  ]);
  assert.deepEqual(resolveTargets(['pilot-board'], 'global').issues, ['target "pilot-board" does not support global scope']);
  assert.deepEqual(resolveTargets([], 'project').issues, ['no targets given']);
});

test('parseTargetList', () => {
  assert.equal(parseTargetList('all'), 'all');
  assert.deepEqual(parseTargetList(' dsh, pilot-board ,'), ['dsh', 'pilot-board']);
});

test('every adapter declares the metadata the registry and detectors rely on', () => {
  for (const adapter of ADAPTERS) {
    assert.equal(typeof adapter.name, 'string', `${adapter.name}.name`);
    assert.ok(Array.isArray(adapter.scopes), `${adapter.name}.scopes`);
    assert.ok(adapter.reads && typeof adapter.reads === 'object', `${adapter.name}.reads`);
    assert.equal(typeof adapter.installsAgents, 'boolean', `${adapter.name}.installsAgents`);
    assert.equal(typeof adapter.skillsRoot, 'function', `${adapter.name}.skillsRoot`);
    assert.ok(adapter.detect && typeof adapter.detect === 'object', `${adapter.name}.detect`);
    for (const scope of ['project', 'global']) {
      assert.ok(Array.isArray(adapter.detect[scope]), `${adapter.name}.detect.${scope}`);
      for (const marker of adapter.detect[scope]) {
        assert.equal(typeof marker, 'string', `${adapter.name}.detect.${scope} markers`);
      }
    }
    assert.ok(Array.isArray(adapter.envHomes), `${adapter.name}.envHomes`);
    for (const home of adapter.envHomes) {
      assert.equal(typeof home.variable, 'string', `${adapter.name}.envHomes.variable`);
      assert.equal(typeof home.defaultPath, 'string', `${adapter.name}.envHomes.defaultPath`);
    }
    assert.equal(typeof adapter.plan, 'function', `${adapter.name}.plan`);
  }
});
