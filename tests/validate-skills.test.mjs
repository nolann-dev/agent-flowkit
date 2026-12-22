import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSkills } from '../src/validate/skills.mjs';
import { issueMessages, makeRepo } from './helpers.mjs';

const skill = (name, description = 'Use when testing.', body = '# Body\n', extra = '') =>
  `---\nname: ${name}\ndescription: ${description}\n${extra}---\n\n${body}`;

test('valid repo loads skills sorted by name with no issues', (t) => {
  const r = loadSkills(makeRepo(t));
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.skills.map((s) => s.name), ['demo-skill', 'other-skill']);
});

test('accepts a 64-character name, 1024-character description and 500-line body', (t) => {
  const name = 'a'.repeat(64);
  const description = 'x'.repeat(1024);
  const r = loadSkills(makeRepo(t, {
    [`skills/${name}/SKILL.md`]: `---\nname: ${name}\ndescription: ${description}\n---\n${'line\n'.repeat(500)}`,
  }));
  assert.deepEqual(r.issues, []);
  assert.equal(r.skills.find((s) => s.name === name)?.description, description);
});

test('reports a missing skills directory', (t) => {
  const r = loadSkills(makeRepo(t, {
    'skills/demo-skill/SKILL.md': null, 'skills/demo-skill/references/guide.md': null, 'skills/other-skill/SKILL.md': null,
  }));
  assert.deepEqual(issueMessages(r), ['skills: directory: skills/ directory is missing']);
});

test('rejects invalid names and folder mismatch', (t) => {
  const r = loadSkills(makeRepo(t, {
    'skills/Bad_Name/SKILL.md': skill('Bad_Name'),
    'skills/mismatch/SKILL.md': skill('other'),
  }));
  assert.ok(issueMessages(r).includes('skills/Bad_Name/SKILL.md: name: must use lowercase letters, digits, and single hyphens'));
  assert.ok(issueMessages(r).includes('skills/mismatch/SKILL.md: name: must equal "mismatch"'));
  assert.deepEqual(r.skills.map((s) => s.name), ['demo-skill', 'other-skill']);
});

test('rejects long descriptions, unknown keys, long bodies, tokens, missing references', (t) => {
  const r = loadSkills(makeRepo(t, {
    'skills/long-desc/SKILL.md': skill('long-desc', 'x'.repeat(1025)),
    'skills/extra-key/SKILL.md': skill('extra-key', 'Use when x.', '# B\n', 'tools: all\n'),
    'skills/long-body/SKILL.md': skill('long-body', 'Use when x.', 'line\n'.repeat(501)),
    'skills/token/SKILL.md': skill('token', 'Use when x.', 'Hello {{name}}\n'),
    'skills/bad-ref/SKILL.md': skill('bad-ref', 'Use when x.', 'Read `references/nope.md`.\n'),
  }));
  const m = issueMessages(r);
  assert.ok(m.includes('skills/long-desc/SKILL.md: description: must be at most 1024 characters'));
  assert.ok(m.includes('skills/extra-key/SKILL.md: tools: unknown frontmatter key'));
  assert.ok(m.includes('skills/long-body/SKILL.md: body: has 502 lines; limit is 500'));
  assert.ok(m.includes('skills/token/SKILL.md: body: contains an unresolved template token'));
  assert.ok(m.includes('skills/bad-ref/SKILL.md: body: references missing file references/nope.md'));
});

test('reports a directory without SKILL.md', (t) => {
  const r = loadSkills(makeRepo(t, { 'skills/empty/README.md': 'x' }));
  assert.ok(issueMessages(r).includes('skills/empty/SKILL.md: file: SKILL.md is missing'));
});
