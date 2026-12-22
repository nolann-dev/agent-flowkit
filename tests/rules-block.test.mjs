import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectBlock, upsertBlock, removeBlock, currentBlock } from '../src/rules/block.mjs';

const BLOCK = '<!-- flowkit:start -->\nrules v1\n<!-- flowkit:end -->';
const BLOCK2 = '<!-- flowkit:start -->\nrules v2\n<!-- flowkit:end -->';

test('inspectBlock finds none, one, and conflicts', () => {
  assert.equal(inspectBlock('# Title\n').status, 'none');
  const one = inspectBlock(`a\n${BLOCK}\nb\n`);
  assert.equal(one.status, 'one');
  assert.equal(`a\n${BLOCK}\nb\n`.slice(one.block.start, one.block.end), BLOCK);
  assert.match(inspectBlock(`${BLOCK}\n${BLOCK}\n`).message, /found 2 flowkit blocks/);
  assert.match(inspectBlock('<!-- flowkit:start -->\nx\n').message, /unclosed/);
  assert.match(inspectBlock('<!-- flowkit:end -->\n').message, /without start/);
  assert.match(inspectBlock('<!-- flowkit:start -->\n<!-- flowkit:start -->\n').message, /nested/);
});

test('upsert preserves an indented list example and appends a real block', () => {
  const text = '1. Document…\n\n    ```md\n    <!-- flowkit:start -->\n    example content\n    <!-- flowkit:end -->\n    ```\n';
  assert.deepEqual(inspectBlock(text), { status: 'none' });
  assert.equal(upsertBlock(text, BLOCK).text, `${text}\n${BLOCK}\n`);
});

test('markers must occupy an entire line without surrounding whitespace', () => {
  assert.deepEqual(inspectBlock('  <!-- flowkit:start -->'), { status: 'none' });
  assert.deepEqual(inspectBlock('<!-- flowkit:end --> '), { status: 'none' });
  assert.equal(inspectBlock(BLOCK.replaceAll('\n', '\r\n') + '\r\n').status, 'one');
});

test('markers inside code fences are ignored', () => {
  const text = `# Doc\n\n\`\`\`md\n${BLOCK}\n\`\`\`\n\n~~~~\n<!-- flowkit:start -->\n~~~~\n`;
  assert.equal(inspectBlock(text).status, 'none');
  const withReal = `${text}\n${BLOCK}\n`;
  assert.equal(currentBlock(withReal), BLOCK);
});

test('upsertBlock creates, appends with separator, and replaces in place', () => {
  assert.deepEqual(upsertBlock(null, BLOCK), { text: `${BLOCK}\n`, sep: '' });
  assert.deepEqual(upsertBlock('', BLOCK), { text: `${BLOCK}\n`, sep: '' });
  assert.deepEqual(upsertBlock('mine\n', BLOCK), { text: `mine\n\n${BLOCK}\n`, sep: '\n' });
  assert.deepEqual(upsertBlock('mine', BLOCK), { text: `mine\n\n${BLOCK}\n`, sep: '\n\n' });
  const replaced = upsertBlock(`top\n${BLOCK}\nbottom`, BLOCK2);
  assert.deepEqual(replaced, { text: `top\n${BLOCK2}\nbottom`, sep: null });
  assert.throws(() => upsertBlock(`${BLOCK}\n${BLOCK}`, BLOCK2), /found 2 flowkit blocks/);
});

test('upsertBlock refuses unmatched markers', () => {
  assert.throws(() => upsertBlock('<!-- flowkit:start -->\nx', BLOCK), /unclosed/);
  assert.throws(() => upsertBlock('<!-- flowkit:end -->', BLOCK), /without start/);
});

test('removeBlock restores the original bytes after upsert', () => {
  for (const original of ['', 'mine\n', 'mine', '# A\r\n\r\ntext\r\n', '```\n<!-- flowkit:start -->\n```\n']) {
    const { text, sep } = upsertBlock(original, BLOCK);
    const updated = upsertBlock(text, BLOCK2).text;
    assert.equal(removeBlock(updated, sep), original, JSON.stringify(original));
  }
});

test('removeBlock without a block returns text unchanged', () => {
  assert.equal(removeBlock('plain\n', '\n'), 'plain\n');
});
