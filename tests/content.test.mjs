import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PACKAGE_ROOT } from '../src/cli.mjs';
import { loadRepo } from '../src/repo.mjs';
import { parseFrontmatter } from '../src/frontmatter.mjs';
import { buildArtifacts, checkDist } from '../src/build.mjs';

const repo = loadRepo(PACKAGE_ROOT);
const skills = repo.manifest?.skills ?? {};
const router = Object.keys(skills).find((name) => skills[name].router);
const circles = Object.keys(skills).filter((name) => name !== router);

function skillBody(name) {
  const file = path.join(PACKAGE_ROOT, 'skills', name, 'SKILL.md');
  return parseFrontmatter(fs.readFileSync(file, 'utf8')).body;
}

function checkHeadings(name, body, headings, ordered = false) {
  const lines = body.split(/\r?\n/);
  let start = 0;
  for (const heading of headings) {
    const index = lines.indexOf(`## ${heading}`, start);
    assert.ok(index >= 0, `${name}: missing or misplaced ## ${heading}`);
    if (ordered) start = index + 1;
  }
}

function mentions(name, body, dependency) {
  assert.match(body, new RegExp(`(?<![a-z0-9-])${dependency}(?![a-z0-9-])`), `${name}: missing ${dependency}`);
}

test('canonical assets validate against the manifest', { todo: 'Plan 2 Task 5' }, () => {
  assert.deepEqual(repo.issues, []);
});

test('skills have concise triggers and bodies', { todo: 'Plan 2 Task 7' }, () => {
  assert.ok(repo.skills.length > 0);
  for (const { name, description } of repo.skills) {
    assert.match(description, /^Use when\b/, name);
    assert.ok(description.length <= 500, `${name}: description exceeds 500 characters`);
    assert.ok(skillBody(name).replace(/\r?\n$/, '').split(/\r?\n/).length <= 500, `${name}: body exceeds 500 lines`);
  }
});

test('circles present workflow sections in order', { todo: 'Plan 2 Task 7' }, () => {
  assert.ok(circles.length > 0);
  for (const name of circles) {
    checkHeadings(name, skillBody(name), [
      'When to use', 'Steps', 'Human gates', 'Escalation', 'Without superpowers', 'Without subagents',
    ], true);
  }
});

test('router covers every declared circle', { todo: 'Plan 2 Task 6' }, () => {
  assert.ok(router, 'manifest must declare a router');
  const body = skillBody(router);
  checkHeadings(router, body, ['Classify', 'Circles', 'Missing circle', 'Dependencies in use']);
  for (const name of circles) mentions(router, body, name);
});

test('skill bodies identify their declared peers and agents', { todo: 'Plan 2 Task 7' }, () => {
  assert.ok(Object.keys(skills).length > 0);
  for (const [name, { uses }] of Object.entries(skills)) {
    const body = skillBody(name);
    for (const peer of uses?.superpowers ?? []) assert.ok(body.includes(`\`${peer}\``), `${name}: missing backticked ${peer}`);
    for (const agent of uses?.agents ?? []) mentions(name, body, agent);
  }
});

test('router references include gates, escalation and native tool maps', { todo: 'Plan 2 Task 6' }, () => {
  assert.ok(router, 'manifest must declare a router');
  const refs = path.join(PACKAGE_ROOT, 'skills', router, 'references');
  for (const file of ['escalation.md', 'gates.md']) assert.ok(fs.statSync(path.join(refs, file)).isFile(), file);
  for (const harness of ['dsh', 'pilot-board', 'claude-code', 'codex', 'cursor', 'gemini', 'opencode']) {
    const text = fs.readFileSync(path.join(refs, `${harness}-tools.md`), 'utf8');
    assert.match(text, /^\| Action \| Native \| How \|\r?\n\|(?: *:?-+:? *\|){3}$/m, harness);
  }
});

test('agent roles have a common structure and stay harness-neutral', { todo: 'Plan 2 Task 5' }, () => {
  assert.ok(repo.agents.length > 0);
  for (const { name, body } of repo.agents) {
    checkHeadings(name, body, ['Role', 'Inputs', 'Process', 'Output', 'Boundaries']);
    for (const token of ['Bash(', 'apply_patch', 'send_message', 'TodoWrite', 'Read tool']) {
      assert.ok(!body.includes(token), `${name}: contains ${token}`);
    }
  }
});

test('compiled rules fit 8 KiB and the first rule names the router', { todo: 'Plan 2 Task 4' }, () => {
  const [core] = repo.rules;
  assert.ok(core, 'missing core rule');
  assert.ok(Buffer.byteLength(repo.rulesBlock) <= 8192);
  // Rules land before the router is declared in Task 6.
  if (router) mentions(core.name, core.content, router);
});

test('committed distribution matches canonical assets', { todo: 'Plan 2 Task 7' }, () => {
  assert.deepEqual(checkDist(PACKAGE_ROOT, buildArtifacts(repo)), []);
});
