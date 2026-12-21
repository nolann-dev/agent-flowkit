import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAgents } from '../src/validate/agents.mjs';
import { makeRepo } from './helpers.mjs';

const messages = (r) => r.issues.map((i) => `${i.file}: ${i.field}: ${i.message}`);

test('valid agent loads', (t) => {
  const r = loadAgents(makeRepo(t));
  assert.deepEqual(r.issues, []);
  assert.equal(r.agents.length, 1);
  assert.equal(r.agents[0].name, 'demo-agent');
  assert.equal(r.agents[0].description, 'Fixture agent used by tests.');
  assert.equal(r.agents[0].content, '---\nname: demo-agent\ndescription: Fixture agent used by tests.\n---\n\nYou are a fixture agent.\n');
});

test('rejects extra frontmatter keys (pilot-board strict shape)', (t) => {
  const r = loadAgents(makeRepo(t, {
    'agents/extra.md': '---\nname: extra\ndescription: d\nmodel: opus\n---\nbody\n',
  }));
  assert.ok(messages(r).includes('agents/extra.md: model: only name and description are allowed in agent frontmatter'));
});

test('rejects name mismatch, missing or multi-line description, empty body', (t) => {
  const r = loadAgents(makeRepo(t, {
    'agents/mismatch.md': '---\nname: other\ndescription: d\n---\nbody\n',
    'agents/no-desc.md': '---\nname: no-desc\n---\nbody\n',
    'agents/multi.md': '---\nname: multi\ndescription:\n  line one\n  line two\n---\nbody\n',
    'agents/empty.md': '---\nname: empty\ndescription: d\n---\n\n',
  }));
  const m = messages(r);
  assert.ok(m.includes('agents/mismatch.md: name: must equal "mismatch"'));
  assert.ok(m.includes('agents/no-desc.md: description: must be a non-empty one-line string'));
  assert.ok(m.includes('agents/multi.md: description: must be a non-empty one-line string'));
  assert.ok(m.includes('agents/empty.md: body: must not be empty'));
});

test('rejects bodies over 16 KB', (t) => {
  const r = loadAgents(makeRepo(t, {
    'agents/big.md': `---\nname: big\ndescription: d\n---\n${'x'.repeat(16 * 1024 + 1)}`,
  }));
  assert.ok(messages(r).includes('agents/big.md: body: is 16385 bytes; limit is 16384'));
});

test('ignores non-markdown files', (t) => {
  const r = loadAgents(makeRepo(t, { 'agents/agents.meta.json': '{}' }));
  assert.deepEqual(r.issues, []);
});
