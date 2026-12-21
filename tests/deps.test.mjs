import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRepo } from '../src/repo.mjs';
import { requiredSuperpowers } from '../src/deps.mjs';
import { applySelection } from '../src/select.mjs';
import { preparePlan, runSync } from '../src/engine/sync.mjs';
import { runDoctor } from '../src/engine/doctor.mjs';
import { issueMessages, makeHome, makeRepo, tmpDir, withManifest } from './helpers.mjs';

const agentWarning = 'demo-skill: agent demo-agent is not selected → that step runs inline in the current session';
const skillWarning = 'demo-skill: skill other-skill is not selected → demo-skill will say so and offer an installed alternative';
const target = { scope: 'project', targets: ['dsh'] };

test('required peers are sorted, unique and limited to selected skills', (t) => {
  const full = loadRepo(makeRepo(t, withManifest({}, (m) => {
    m.skills['demo-skill'].uses.superpowers = ['writing-plans'];
    m.skills['other-skill'].uses = { superpowers: ['brainstorming', 'writing-plans'] };
  })));
  assert.deepEqual(requiredSuperpowers(full.manifest, full), ['brainstorming', 'writing-plans']);
  const { repo } = applySelection(full, { skills: { include: ['demo-skill'] } });
  assert.deepEqual(requiredSuperpowers(full.manifest, repo), ['writing-plans']);
});

test('only missing dependencies of selected skills warn, even without a router', (t) => {
  const sourceRoot = makeRepo(t);
  const warnings = (select) => preparePlan({ ...target, sourceRoot, select }).dependencyWarnings;
  assert.deepEqual(warnings(), []);
  assert.deepEqual(warnings({ agents: false }), [agentWarning]);
  assert.deepEqual(warnings({ skills: { exclude: ['other-skill'] } }), [skillWarning]);
  assert.deepEqual(warnings({ skills: false, agents: false }), []);
});

test('rules warn only when their declared router is omitted', (t) => {
  const sourceRoot = makeRepo(t, withManifest({}, (m) => { m.skills['demo-skill'].router = true; }));
  const warnings = (select) => preparePlan({ ...target, sourceRoot, select }).dependencyWarnings;
  assert.deepEqual(warnings({ skills: false }), [
    'rules are installed without the demo-skill router → routing guidance in the rules cannot load a circle',
  ]);
  assert.deepEqual(warnings({ skills: false, rules: false }), []);
  assert.deepEqual(warnings(), []);
});

test('manifest rejects multiple routers', (t) => {
  const root = makeRepo(t, withManifest({}, (m) => {
    for (const skill of Object.values(m.skills)) skill.router = true;
  }));
  assert.deepEqual(issueMessages(loadRepo(root)), ['flowkit.manifest.json: skills: at most one skill may set "router"']);
});

test('router must be boolean even on skills without uses', (t) => {
  const root = makeRepo(t, withManifest({}, (m) => { m.skills['other-skill'].router = 'true'; }));
  assert.deepEqual(issueMessages(loadRepo(root)), ['flowkit.manifest.json: skills.other-skill.router: must be a boolean']);
});

test('sync orders warnings and doctor distinguishes selection from dependency', (t) => {
  const options = { ...target, sourceRoot: makeRepo(t), root: tmpDir(t), mode: 'copy',
    home: makeHome(t), withDeps: true, select: { agents: { include: ['gone'] } } };
  const selection = 'select.agents: "gone" does not exist (known: demo-agent); ignored';
  assert.deepEqual(preparePlan(options).warnings, [selection]);
  assert.deepEqual(runSync(options).warnings, [selection, agentWarning]);
  assert.deepEqual(runDoctor(options).checks, [
    { level: 'warn', code: 'selection', message: selection },
    { level: 'warn', code: 'dependency', message: agentWarning },
  ]);
});
