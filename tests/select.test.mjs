import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRepo } from '../src/repo.mjs';
import { applySelection, parseSelectFlag, validateSelect } from '../src/select.mjs';
import { makeRepo } from './helpers.mjs';

const names = (repo) => ({
  skills: repo.skills.map((s) => s.name),
  agents: repo.agents.map((a) => a.name),
  rules: repo.rules.map((r) => r.name),
});

test('no selection keeps everything', (t) => {
  const repo = loadRepo(makeRepo(t));
  const { repo: out, warnings } = applySelection(repo, {});
  assert.deepEqual(names(out), names(repo));
  assert.equal(out.rulesBlock, repo.rulesBlock);
  assert.deepEqual(warnings, []);
});

test('true, false, include, and exclude selectors', (t) => {
  const repo = loadRepo(makeRepo(t));
  const { repo: out } = applySelection(repo, {
    skills: { exclude: ['other-skill'] },
    agents: false,
    rules: { include: ['10-extra.md'] },
  });
  assert.deepEqual(names(out), { skills: ['demo-skill'], agents: [], rules: ['10-extra.md'] });
  assert.equal(out.rulesBlock, '<!-- flowkit:start -->\n# Extra\n\nDelegate politely.\n<!-- flowkit:end -->');
  assert.deepEqual(names(repo).skills, ['demo-skill', 'other-skill'], 'input repo is not mutated');
});

test('no selected rules means no rules block', (t) => {
  const { repo } = applySelection(loadRepo(makeRepo(t)), { rules: false });
  assert.equal(repo.rulesBlock, null);
});

test('unknown names warn from config and fail from flags', (t) => {
  const repo = loadRepo(makeRepo(t));
  const { warnings } = applySelection(repo, { skills: { include: ['demo-skill', 'gone'] } });
  assert.deepEqual(warnings, ['select.skills: "gone" does not exist (known: demo-skill, other-skill); ignored']);
  assert.throws(
    () => applySelection(repo, { agents: { include: ['typo'] } }, { strictKinds: ['agents'] }),
    (e) => e.exitCode === 2 && /select\.agents: "typo" does not exist/.test(e.message),
  );
});

test('parseSelectFlag forms', () => {
  assert.equal(parseSelectFlag('skills', ' all '), true);
  assert.equal(parseSelectFlag('skills', ' none '), false);
  assert.equal(parseSelectFlag('skills', 'all'), true);
  assert.equal(parseSelectFlag('skills', 'none'), false);
  assert.deepEqual(parseSelectFlag('skills', 'a, b'), { include: ['a', 'b'] });
  assert.deepEqual(parseSelectFlag('skills', '-a,-b'), { exclude: ['a', 'b'] });
});

for (const [kind, value, message] of [
  ['skills', 'a,-b', /cannot mix/],
  ['rules', ' , ', /needs all, none/],
  ['agents', '-', '--agents has an empty name'],
  ['rules', '-a,-  ', '--rules has an empty name'],
]) {
  test(`parseSelectFlag reports a usage error for --${kind}=${value}`, () => {
    assert.throws(() => parseSelectFlag(kind, value), { name: 'FlowkitError', exitCode: 2, message });
  });
}

test('validateSelect reports malformed selectors', () => {
  assert.deepEqual(validateSelect({ toString: true }), ['select.toString: unknown kind (expected skills, agents, rules)']);
  assert.deepEqual(validateSelect(undefined), []);
  assert.deepEqual(validateSelect({ skills: true, agents: { include: ['x'] }, rules: { exclude: [] } }), []);
  assert.deepEqual(validateSelect({ plugins: true }), ['select.plugins: unknown kind (expected skills, agents, rules)']);
  assert.deepEqual(validateSelect({ skills: { include: ['a'], exclude: ['b'] } }), [
    'select.skills: must have exactly one key: "include" or "exclude"',
  ]);
  assert.deepEqual(validateSelect({ agents: { include: [1] } }), ['select.agents: "include" must be an array of names']);
  assert.deepEqual(validateSelect({ rules: 'all' }), [
    'select.rules: must be true, false, { "include": [...] }, or { "exclude": [...] }',
  ]);
  assert.deepEqual(validateSelect([]), ['select must be an object']);
});
