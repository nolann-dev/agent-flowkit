import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFrontmatter } from '../src/frontmatter.mjs';

test('parses scalar keys and body', () => {
  const r = parseFrontmatter('---\nname: demo\ndescription: Use when x.\n---\n\n# Body\n');
  assert.equal(r.ok, true);
  assert.equal(r.data.name, 'demo');
  assert.equal(r.data.description, 'Use when x.');
  assert.deepEqual(r.keys, ['name', 'description']);
  assert.equal(r.body, '\n# Body\n');
});

test('strips matching quotes', () => {
  const r = parseFrontmatter(`---\na: "x: y"\nb: 'it''s'\n---\n`);
  assert.equal(r.data.a, 'x: y');
  assert.equal(r.data.b, "it's");
});

test('indented lines under an empty key become an array', () => {
  const r = parseFrontmatter('---\nmetadata:\n  author: me\n  tags: a\n---\nbody');
  assert.deepEqual(r.data.metadata, ['author: me', 'tags: a']);
  assert.equal(r.body, 'body');
});

test('rejects missing frontmatter, duplicate keys, stray indentation', () => {
  assert.equal(parseFrontmatter('# no fm').ok, false);
  assert.match(parseFrontmatter('---\na: 1\na: 2\n---\n').error, /duplicate key "a"/);
  assert.match(parseFrontmatter('---\na: 1\n  b: 2\n---\n').error, /unexpected indented line/);
});

test('accepts a BOM before the opening delimiter', () => {
  const r = parseFrontmatter('\uFEFF---\nname: demo\n---\nbody');
  assert.equal(r.ok, true);
  assert.equal(r.data.name, 'demo');
  assert.equal(r.body, 'body');
});

test('handles CRLF line endings', () => {
  const r = parseFrontmatter('---\r\nname: demo\r\n---\r\nbody');
  assert.equal(r.data.name, 'demo');
  assert.equal(r.body, 'body');
});
