import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadRepo, formatIssue } from '../src/repo.mjs';
import { runSync } from '../src/engine/sync.mjs';
import { makeRepo, tmpDir, withManifest } from './helpers.mjs';

const extra = { 'skills/new/SKILL.md': '---\nname: new\ndescription: Use when testing.\n---\nNew\n' };

test('loadRepo exposes the validated manifest', (t) => {
  const repo = loadRepo(makeRepo(t));
  assert.deepEqual(repo.issues, []);
  assert.equal(repo.manifest?.superpowers.tag, 'v7.1.0');
});

test('missing manifest yields only a file issue', (t) => {
  const repo = loadRepo(makeRepo(t, { 'flowkit.manifest.json': null }));
  assert.deepEqual(repo.issues.map(formatIssue), ['flowkit.manifest.json: file: is missing']);
  assert.equal(repo.manifest, null);
});

test('malformed JSON reports the parse error without inventory noise', (t) => {
  const repo = loadRepo(makeRepo(t, { 'flowkit.manifest.json': '{' }));
  assert.equal(repo.issues.length, 1);
  assert.match(repo.issues[0].message, /^invalid JSON: .+/);
});

test('inventory names both missing sides for every asset kind', (t) => {
  const repo = loadRepo(makeRepo(t, withManifest({
    ...extra,
    'agents/new.md': '---\nname: new\ndescription: Test agent.\n---\nNew\n',
    'rules/new.md': 'New\n',
  }, (m) => {
    m.skills.absent = {};
    m.agents.absent = {};
    m.rules.push('absent.md');
  })));
  assert.deepEqual(repo.issues.map(formatIssue).sort(), [
    'flowkit.manifest.json: skills.absent: has no skills/absent/SKILL.md',
    'skills/new/SKILL.md: manifest: missing entry in flowkit.manifest.json skills',
    'agents/new.md: manifest: missing entry in flowkit.manifest.json agents',
    'flowkit.manifest.json: agents.absent: has no agents/absent.md',
    'rules/new.md: manifest: missing entry in flowkit.manifest.json rules',
    'flowkit.manifest.json: rules: lists absent.md but rules/absent.md does not exist',
  ].sort());
});

test('unknown dependencies are checked against their own inventories', (t) => {
  const repo = loadRepo(makeRepo(t, withManifest({}, (m) => {
    m.skills['other-skill'].uses = { skills: ['demo-agent'], agents: ['constructor'], superpowers: ['demo-skill'] };
  })));
  assert.deepEqual(repo.issues.map(formatIssue), [
    'flowkit.manifest.json: skills.other-skill.uses.skills: unknown skills "demo-agent"',
    'flowkit.manifest.json: skills.other-skill.uses.agents: unknown agents "constructor"',
    'flowkit.manifest.json: skills.other-skill.uses.superpowers: unknown superpowers "demo-skill"',
  ]);
});

test('invalid shape aggregates errors and skips inventory', (t) => {
  const repo = loadRepo(makeRepo(t, withManifest(extra, (m) => {
    m.version = 2;
    m.superpowers.tag = '';
    m.rules = {};
  })));
  assert.deepEqual(repo.issues.map(formatIssue), [
    'flowkit.manifest.json: version: must be 1',
    'flowkit.manifest.json: superpowers.tag: must be a non-empty string',
    'flowkit.manifest.json: rules: must be an array',
  ]);
  assert.equal(repo.manifest, null);
});

test('rejects malformed names, nested entries and duplicate rules', (t) => {
  const repo = loadRepo(makeRepo(t, withManifest({}, (m) => {
    m.superpowers.skills.push('Bad');
    m.skills['demo-skill'].uses.skills = null;
    m.agents['demo-agent'] = [];
    m.rules.push('00-core.md');
  })));
  assert.deepEqual(repo.issues.map(i => i.field), [
    'superpowers.skills[2]', 'skills.demo-skill.uses.skills', 'agents.demo-agent', 'rules[2]',
  ]);
});

test('a new skill plus its entry validates and installs', (t) => {
  const sourceRoot = makeRepo(t, withManifest(extra, (m) => { m.skills.new = {}; }));
  const repo = loadRepo(sourceRoot);
  assert.deepEqual(repo.issues, []);
  assert.deepEqual(repo.manifest?.skills.new, {});
  const root = tmpDir(t);
  runSync({ sourceRoot, root, scope: 'project', targets: 'all', mode: 'copy' });
  assert.equal(
    fs.readFileSync(path.join(root, '.agents/skills/new/SKILL.md'), 'utf8'),
    extra['skills/new/SKILL.md'],
  );
});
