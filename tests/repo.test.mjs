import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRepo, formatIssue } from '../src/repo.mjs';
import { makeRepo } from './helpers.mjs';

test('loadRepo returns all assets and the compiled block', (t) => {
  const repo = loadRepo(makeRepo(t));
  assert.deepEqual(repo.issues, []);
  assert.deepEqual(repo.skills.map((s) => s.name), ['demo-skill', 'other-skill']);
  assert.deepEqual(repo.agents.map((a) => a.name), ['demo-agent']);
  assert.match(repo.rulesBlock, /^<!-- flowkit:start -->\n# Core/);
});

test('loadRepo aggregates issues from every asset kind', (t) => {
  const repo = loadRepo(makeRepo(t, {
    'skills/bad/SKILL.md': '# no frontmatter',
    'agents/x.md': '---\nname: y\ndescription: d\n---\nbody\n',
    'rules/50-empty.md': '',
  }));
  assert.deepEqual(repo.issues.map(formatIssue), [
    'skills/bad/SKILL.md: frontmatter: missing frontmatter: file must start with a --- block',
    'agents/x.md: name: must equal "x"',
    'rules/50-empty.md: content: must not be empty',
    'skills/bad/SKILL.md: manifest: missing entry in flowkit.manifest.json skills',
    'agents/x.md: manifest: missing entry in flowkit.manifest.json agents',
    'rules/50-empty.md: manifest: missing entry in flowkit.manifest.json rules',
  ]);
});
