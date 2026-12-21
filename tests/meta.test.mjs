import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMeta, TARGETS } from '../src/meta.mjs';
import { loadRepo } from '../src/repo.mjs';
import { issueMessages, makeRepo } from './helpers.mjs';

const FILE = 'agents/agents.meta.json';
const AGENT = 'demo-agent';

function metaFile(value) {
  return { [FILE]: `${JSON.stringify(value, null, 2)}\n` };
}

function load(t, data) {
  const root = makeRepo(t, data);
  return loadMeta(root, [AGENT]);
}

test('a missing meta file loads as an empty map', (t) => {
  const root = makeRepo(t);
  assert.deepEqual(loadMeta(root, [AGENT]), { meta: {}, issues: [] });
});

test('loads every allowed target and key', (t) => {
  const meta = {
    [AGENT]: {
      claude: { tools: ['Bash', 'Read'], model: 'sonnet', color: 'blue', permissionMode: 'acceptEdits', effort: 'high' },
      codex: { model: 'gpt-5', model_reasoning_effort: 'xhigh' },
      gemini: { tools: ['Read'], model: 'gemini-2.5-pro', temperature: 0.2, max_turns: 12 },
      opencode: { model: 'anthropic/claude-sonnet-4', color: '#7dd3fc', hidden: true, steps: 20 },
    },
  };
  const r = load(t, metaFile(meta));
  assert.deepEqual(r, { meta, issues: [] });
});

test('claude tools accepts a single string', (t) => {
  const r = load(t, metaFile({ [AGENT]: { claude: { tools: 'Bash, Read' } } }));
  assert.deepEqual(r, { meta: { [AGENT]: { claude: { tools: 'Bash, Read' } } }, issues: [] });
});

test('reports an unknown agent by name', (t) => {
  const r = load(t, metaFile({ ghost: { claude: { model: 'sonnet' } } }));
  assert.deepEqual(issueMessages(r), [`${FILE}: ghost: unknown agent`]);
  assert.deepEqual(r.meta, {});
});

test('reports an unknown target under the agent', (t) => {
  const r = load(t, metaFile({ [AGENT]: { cursor: { model: 'x' } } }));
  assert.deepEqual(issueMessages(r), [`${FILE}: ${AGENT}.cursor: unknown target`]);
});

test('reports an unknown key under agent.target', (t) => {
  const r = load(t, metaFile({ [AGENT]: { claude: { mode: 'x' } } }));
  assert.deepEqual(issueMessages(r), [`${FILE}: ${AGENT}.claude.mode: unknown key`]);
});

test('reports wrong types with the full agent.target.key field', (t) => {
  const cases = [
    ['claude', 'tools', 42, 'must be a string or an array of strings'],
    ['claude', 'tools', ['Bash', 1], 'must be a string or an array of strings'],
    ['claude', 'model', ['sonnet'], 'must be a string'],
    ['claude', 'color', false, 'must be a string'],
    ['claude', 'permissionMode', 1, 'must be a string'],
    ['claude', 'effort', [], 'must be a string'],
    ['codex', 'model', 5, 'must be a string'],
    ['codex', 'model_reasoning_effort', 'extreme', 'must be one of low, medium, high, xhigh'],
    ['gemini', 'tools', 'Bash', 'must be an array of strings'],
    ['gemini', 'tools', ['Read', 2], 'must be an array of strings'],
    ['gemini', 'model', 1, 'must be a string'],
    ['gemini', 'temperature', 'hot', 'must be a number'],
    ['gemini', 'max_turns', 2.5, 'must be an integer'],
    ['opencode', 'model', null, 'must be a string'],
    ['opencode', 'color', 1, 'must be a string'],
    ['opencode', 'hidden', 'yes', 'must be a boolean'],
    ['opencode', 'steps', 'ten', 'must be an integer'],
  ];
  for (const [target, key, value, problem] of cases) {
    const r = load(t, metaFile({ [AGENT]: { [target]: { [key]: value } } }));
    assert.deepEqual(issueMessages(r), [`${FILE}: ${AGENT}.${target}.${key}: ${problem}`]);
    assert.deepEqual(r.meta, {});
  }
});

test('reports malformed entries and targets', (t) => {
  let r = load(t, metaFile({ [AGENT]: [] }));
  assert.deepEqual(issueMessages(r), [`${FILE}: ${AGENT}: must be an object`]);
  r = load(t, metaFile({ [AGENT]: { claude: 'sonnet' } }));
  assert.deepEqual(issueMessages(r), [`${FILE}: ${AGENT}.claude: must be an object`]);
  r = load(t, metaFile([]));
  assert.deepEqual(issueMessages(r), [`${FILE}: root: must be an object`]);
});

test('reports invalid JSON like the manifest loader', (t) => {
  const root = makeRepo(t, { [FILE]: '{not json\n' });
  const r = loadMeta(root, [AGENT]);
  assert.equal(r.issues.length, 1);
  assert.equal(r.issues[0].file, FILE);
  assert.equal(r.issues[0].field, 'file');
  assert.match(r.issues[0].message, /^invalid JSON: /);
});

test('loadRepo exposes meta and merges its issues', (t) => {
  const meta = { [AGENT]: { codex: { model: 'gpt-5' } } };
  const good = loadRepo(makeRepo(t, metaFile(meta)));
  assert.deepEqual(good.meta, meta);
  assert.deepEqual(good.issues, []);
  assert.deepEqual(loadRepo(makeRepo(t)).meta, {});
  const bad = loadRepo(makeRepo(t, metaFile({ ghost: {} })));
  assert.deepEqual(bad.meta, {});
  assert.deepEqual(issueMessages(bad), [`${FILE}: ghost: unknown agent`]);
});

test('exports the single per-target schema in compiler order', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(TARGETS).map(([target, fields]) => [
    target, Object.keys(fields),
  ])), {
    claude: ['tools', 'model', 'color', 'permissionMode', 'effort'],
    codex: ['model', 'model_reasoning_effort'],
    gemini: ['tools', 'model', 'temperature', 'max_turns'],
    opencode: ['model', 'color', 'hidden', 'steps'],
  });
});
