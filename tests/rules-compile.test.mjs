import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRules } from '../src/validate/rules.mjs';
import { compileRules } from '../src/rules/compile.mjs';
import { issueMessages, makeRepo } from './helpers.mjs';

test('compileRules wraps trimmed rules in markers, in order', () => {
  const block = compileRules([{ content: '# A\n\nx\n' }, { content: '\n# B\n' }]);
  assert.equal(block, '<!-- flowkit:start -->\n# A\n\nx\n\n# B\n<!-- flowkit:end -->');
});

test('loadRules compiles rules in filename order', (t) => {
  const r = loadRules(makeRepo(t, { 'rules/05-mid.md': '# Mid\n' }));
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.rules.map((x) => x.name), ['00-core.md', '05-mid.md', '10-extra.md']);
  assert.ok(r.block.indexOf('# Core') < r.block.indexOf('# Mid'));
  assert.ok(r.block.indexOf('# Mid') < r.block.indexOf('# Extra'));
});

test('rejects empty rules, template tokens, and marker text', (t) => {
  const r = loadRules(makeRepo(t, {
    'rules/20-empty.md': '  \n',
    'rules/30-token.md': 'Hi {{user}}\n',
    'rules/40-marker.md': 'see <!-- flowkit:end -->\n',
  }));
  const m = issueMessages(r);
  assert.ok(m.includes('rules/20-empty.md: content: must not be empty'));
  assert.ok(m.includes('rules/30-token.md: content: contains an unresolved template token'));
  assert.ok(m.includes('rules/40-marker.md: content: must not contain flowkit block markers'));
  assert.equal(r.block, null);
});

test('requires balanced fences within each rule', (t) => {
  const r = loadRules(makeRepo(t, {
    'rules/a.md': '```js\nx\n~~~',
    'rules/b.md': '~~~~\nx\n~~~',
    'rules/c.md': '```md\nx\n````\n~~~\ny\n~~~',
  }));
  assert.deepEqual(issueMessages(r), [
    'rules/a.md: content: has an unclosed code fence',
    'rules/b.md: content: has an unclosed code fence',
  ]);
  assert.equal(r.block, null);
});

test('ignores directories named like Markdown files', (t) => {
  const r = loadRules(makeRepo(t, { 'rules/x.md/child.md': 'ignored' }));
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.rules.map((rule) => rule.name), ['00-core.md', '10-extra.md']);
});

test('rejects a compiled block over 8 KB', (t) => {
  const r = loadRules(makeRepo(t, { 'rules/99-big.md': 'x'.repeat(8 * 1024) }));
  assert.equal(r.issues.length, 1);
  assert.match(issueMessages(r)[0], /^rules: compiled: block is \d+ bytes; limit is 8192$/);
  assert.equal(r.block, null);
});

test('reports a missing rules directory', (t) => {
  const r = loadRules(makeRepo(t, { 'rules/00-core.md': null, 'rules/10-extra.md': null }));
  assert.deepEqual(issueMessages(r), ['rules: directory: rules/ directory is missing']);
  assert.equal(r.block, null);
});

test('reports a rules directory without Markdown files', (t) => {
  const r = loadRules(makeRepo(t, { 'rules/00-core.md': null, 'rules/10-extra.md': null, 'rules/readme.txt': 'x' }));
  assert.deepEqual(issueMessages(r), ['rules: directory: must contain at least one .md file']);
});

test('strips frontmatter from compiled rules and keeps the trigger', (t) => {
  const plain = loadRules(makeRepo(t));
  const r = loadRules(makeRepo(t, {
    'rules/00-core.md': '---\ntrigger: always_on\n---\n\n# Core\n\nAlways verify before claiming success.\n',
  }));
  assert.deepEqual(r.issues, []);
  assert.equal(r.block, plain.block);
  assert.equal(r.rules[0].trigger, 'always_on');
  assert.equal(r.rules[1].trigger, undefined);
});

test('rejects malformed frontmatter and unknown triggers', (t) => {
  const r = loadRules(makeRepo(t, {
    'rules/20-bad.md': '---\nnot yaml\n---\n\n# Bad\n',
    'rules/30-trigger.md': '---\ntrigger: sometimes\n---\n\n# Trigger\n',
    'rules/40-empty.md': '---\ntrigger: always_on\n---\n',
  }));
  assert.deepEqual(issueMessages(r), [
    'rules/20-bad.md: frontmatter: invalid frontmatter line "not yaml"',
    'rules/30-trigger.md: trigger: must be one of always_on, model_decision, glob, manual',
    'rules/40-empty.md: content: must not be empty',
  ]);
});

test('a leading thematic break without a closing line is content', (t) => {
  const r = loadRules(makeRepo(t, { 'rules/00-core.md': '---\n\n# Core\n' }));
  assert.deepEqual(r.issues, []);
  assert.match(r.block, /---\n\n# Core/);
});
