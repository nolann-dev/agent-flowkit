import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadRepo } from '../src/repo.mjs';
import { buildArtifacts, writeDist, checkDist } from '../src/build.mjs';
import { codexAgent } from '../src/compile/agents.mjs';
import { makeRepo, writeTree } from './helpers.mjs';

test('build writes inventory and the rules block', (t) => {
  const root = makeRepo(t);
  writeDist(root, buildArtifacts(loadRepo(root)));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'dist/inventory.json'), 'utf8')), {
    skills: ['demo-skill', 'other-skill'], agents: ['demo-agent'], rules: ['00-core.md', '10-extra.md'],
  });
  assert.match(fs.readFileSync(path.join(root, 'dist/rules/AGENTS.block.md'), 'utf8'), /<!-- flowkit:end -->\n$/);
  assert.deepEqual(checkDist(root, buildArtifacts(loadRepo(root))), []);
});

test('checkDist reports missing, stale, and extra artifacts', (t) => {
  const root = makeRepo(t);
  assert.deepEqual(checkDist(root, buildArtifacts(loadRepo(root))), ['dist/ is missing; run flowkit build']);
  writeDist(root, buildArtifacts(loadRepo(root)));
  writeTree(root, { 'rules/10-extra.md': '# Changed\n', 'dist/old.txt': 'x' });
  fs.rmSync(path.join(root, 'dist/inventory.json'));
  assert.deepEqual(checkDist(root, buildArtifacts(loadRepo(root))), [
    'dist/inventory.json is missing',
    'dist/rules/AGENTS.block.md is stale',
    'dist/old.txt is not produced by flowkit build',
  ]);
});

test('build emits compiled agent files under each target dist directory', (t) => {
  const root = makeRepo(t);
  const repo = loadRepo(root);
  writeDist(root, buildArtifacts(repo));
  assert.equal(
    fs.readFileSync(path.join(root, 'dist/codex/.codex/agents/demo-agent.toml'), 'utf8'),
    codexAgent(repo.agents[0], undefined),
  );
  assert.equal(fs.existsSync(path.join(root, 'dist/pilot-board')), false);
  assert.deepEqual(checkDist(root, buildArtifacts(loadRepo(root))), []);
});

test('changing an agent marks its compiled dist file stale', (t) => {
  const root = makeRepo(t);
  writeDist(root, buildArtifacts(loadRepo(root)));
  writeTree(root, {
    'agents/demo-agent.md':
      '---\nname: demo-agent\ndescription: Fixture agent used by tests.\n---\n\nYou are a changed agent.\n',
  });
  assert.ok(checkDist(root, buildArtifacts(loadRepo(root)))
    .includes('dist/codex/.codex/agents/demo-agent.toml is stale'));
});
