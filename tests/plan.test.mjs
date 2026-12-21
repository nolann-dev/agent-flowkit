import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRepo } from '../src/repo.mjs';
import { buildPlan, assertInside } from '../src/engine/plan.mjs';
import { resolveTargets } from '../src/adapters/index.mjs';
import { makeRepo } from './helpers.mjs';

test('buildPlan merges the shared AGENTS.md block across targets', (t) => {
  const repo = loadRepo(makeRepo(t));
  const { adapters } = resolveTargets('all', 'project');
  const plan = buildPlan({ repo, adapters, scope: 'project' });
  const blocks = plan.ops.filter((o) => o.dest === 'AGENTS.md');
  assert.equal(blocks.length, 1);
  assert.deepEqual(blocks[0].owners, ['dsh', 'pilot-board', 'claude', 'codex', 'cursor', 'opencode']);
  assert.equal(plan.ops.length, 14);
  assert.equal(plan.notes.length, 1);
});

test('buildPlan rejects disagreeing ops for the same dest', (t) => {
  const repo = loadRepo(makeRepo(t));
  const a = { name: 'a', plan: () => ({ ops: [{ kind: 'block', dest: 'X.md', content: '1' }], notes: [] }) };
  const b = { name: 'b', plan: () => ({ ops: [{ kind: 'block', dest: 'X.md', content: '2' }], notes: [] }) };
  assert.throws(() => buildPlan({ repo, adapters: [a, b], scope: 'project' }), /targets a and b disagree about X.md/);
});

test('assertInside rejects paths outside the source root', () => {
  assert.doesNotThrow(() => assertInside('/repo', '/repo/skills/x'));
  assert.throws(() => assertInside('/repo', '/etc/passwd'), /outside \/repo/);
  assert.throws(() => assertInside('/repo', '/repo'), /outside/);
});
