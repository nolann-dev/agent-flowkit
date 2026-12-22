import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadRepo } from '../src/repo.mjs';
import { assertInside } from '../src/engine/plan.mjs';
import { applySelection } from '../src/select.mjs';
import { preparePlan } from '../src/engine/sync.mjs';
import { loadConfig } from '../src/state.mjs';
import { main } from '../src/cli.mjs';
import { makeRepo, tmpDir, writeTree, snapshot, issueMessages } from './helpers.mjs';

const overlaySkill = (name, body) => `---\nname: ${name}\ndescription: Overlay description for ${name}.\n---\n\n${body}\n`;

async function run(argv, { cwd, home } = {}) {
  let stdout = '';
  let stderr = '';
  const code = await main(argv, { cwd, home, stdout: (s) => { stdout += s; }, stderr: (s) => { stderr += s; } });
  return { code, stdout, stderr };
}

test('an overlay replaces a skill, an agent, and a rule', (t) => {
  const source = makeRepo(t);
  const overlay = tmpDir(t);
  writeTree(overlay, {
    'skills/demo-skill/SKILL.md': overlaySkill('demo-skill', '# Team demo'),
    'agents/demo-agent.md': '---\nname: demo-agent\ndescription: Team agent.\n---\n\nTeam agent body.\n',
    'rules/00-core.md': '# Core\n\nTeam core rule.\n',
    'rules/20-new.md': '# New\n\nBrand new rule.\n',
  });
  const repo = loadRepo(source, { overlays: [overlay] });
  assert.deepEqual(repo.issues, []);
  assert.equal(repo.skills.find((s) => s.name === 'demo-skill').dir, path.join(overlay, 'skills/demo-skill'));
  assert.equal(repo.agents.find((a) => a.name === 'demo-agent').file, path.join(overlay, 'agents/demo-agent.md'));
  assert.deepEqual(repo.rules.map((r) => r.name), ['00-core.md', '10-extra.md', '20-new.md']);
  assert.match(repo.rulesBlock, /Team core rule/);
  assert.match(repo.rulesBlock, /Brand new rule/);
  assert.doesNotMatch(repo.rulesBlock, /Always verify before claiming success/);
  assert.deepEqual(repo.overlayNotes, [
    `overlay ${overlay} replaces skill demo-skill`,
    `overlay ${overlay} replaces agent demo-agent`,
    `overlay ${overlay} replaces rule 00-core.md`,
    `overlay ${overlay} adds rule 20-new.md`,
  ]);
  assert.deepEqual(repo.roots, [fs.realpathSync(source), overlay]);
});

test('later overlays replace earlier overlay items in order', (t) => {
  const source = makeRepo(t);
  const first = tmpDir(t);
  const second = tmpDir(t);
  writeTree(first, { 'skills/new/SKILL.md': overlaySkill('new', '# First') });
  writeTree(second, { 'skills/new/SKILL.md': overlaySkill('new', '# Second') });
  const repo = loadRepo(source, { overlays: [first, second] });
  assert.deepEqual(repo.issues, []);
  assert.equal(repo.skills.find((s) => s.name === 'new').dir, path.join(second, 'skills/new'));
  assert.deepEqual(repo.overlayNotes, [
    `overlay ${first} adds skill new`,
    `overlay ${second} replaces skill new`,
  ]);
  assert.deepEqual(repo.roots, [fs.realpathSync(source), first, second]);
});

test('an overlay adds a new skill with and without manifest uses', (t) => {
  const source = makeRepo(t);
  const plain = tmpDir(t);
  writeTree(plain, { 'skills/plain/SKILL.md': overlaySkill('plain', '# Plain') });
  const withoutUses = loadRepo(source, { overlays: [plain] });
  assert.deepEqual(withoutUses.issues, []);
  assert.equal(withoutUses.skills.find((s) => s.name === 'plain').dir, path.join(plain, 'skills/plain'));
  assert.equal(withoutUses.manifest.skills.plain, undefined);
  const project = tmpDir(t);
  const plan = preparePlan({
    sourceRoot: source, scope: 'project', targets: ['dsh'], root: project, overlays: [plain],
  });
  assert.deepEqual(plan.repo.skills.map((s) => s.name), ['demo-skill', 'other-skill', 'plain']);
  assert.deepEqual(plan.dependencyWarnings, []);

  const withUses = tmpDir(t);
  writeTree(withUses, {
    'skills/extra/SKILL.md': overlaySkill('extra', '# Extra'),
    'flowkit.overlay.json': JSON.stringify({
      skills: { extra: { uses: { skills: ['demo-skill'], agents: ['demo-agent'] } } },
    }),
  });
  const loaded = loadRepo(source, { overlays: [withUses] });
  assert.deepEqual(loaded.issues, []);
  assert.deepEqual(loaded.manifest.skills.extra, { uses: { skills: ['demo-skill'], agents: ['demo-agent'] } });
  assert.deepEqual(loaded.manifest.skills['demo-skill'].uses, {
    skills: ['other-skill'], agents: ['demo-agent'], superpowers: ['brainstorming'],
  });
});

test('overlay uses names are validated after the merge', (t) => {
  const source = makeRepo(t);
  const overlay = tmpDir(t);
  writeTree(overlay, {
    'skills/extra/SKILL.md': overlaySkill('extra', '# Extra'),
    'flowkit.overlay.json': JSON.stringify({
      skills: { extra: { uses: { skills: ['missing-skill'], agents: ['missing-agent'] } } },
    }),
  });
  const repo = loadRepo(source, { overlays: [overlay] });
  const config = path.join(overlay, 'flowkit.overlay.json');
  assert.deepEqual(issueMessages(repo), [
    `${config}: skills.extra.uses.skills: unknown skills "missing-skill"`,
    `${config}: skills.extra.uses.agents: unknown agents "missing-agent"`,
  ]);
});

test('overlay manifest skill entries accept only uses', (t) => {
  const source = makeRepo(t);
  const overlay = tmpDir(t);
  writeTree(overlay, {
    'skills/extra/SKILL.md': overlaySkill('extra', '# Extra'),
    'flowkit.overlay.json': JSON.stringify({
      skills: {
        extra: {
          uses: { skills: ['demo-skill'] },
          router: true,
          model: 'anything',
        },
      },
    }),
  });
  const repo = loadRepo(source, { overlays: [overlay] });
  const config = path.join(overlay, 'flowkit.overlay.json');
  assert.deepEqual(issueMessages(repo), [
    `${config}: skills.extra.router: not allowed in overlays`,
    `${config}: skills.extra.model: not allowed in overlays`,
  ]);
  assert.equal(repo.manifest.skills.extra, undefined);
});

test('overlay manifest skill entries must name a skill', (t) => {
  const source = makeRepo(t);
  const overlay = tmpDir(t);
  writeTree(overlay, {
    'flowkit.overlay.json': JSON.stringify({
      skills: { ghost: { uses: { skills: ['demo-skill'] } } },
    }),
  });
  const repo = loadRepo(source, { overlays: [overlay] });
  const config = path.join(overlay, 'flowkit.overlay.json');
  assert.deepEqual(issueMessages(repo), [`${config}: skills.ghost: has no skill`]);
});

test('an invalid overlay asset gives an issue naming the overlay path', (t) => {
  const source = makeRepo(t);
  const overlay = tmpDir(t);
  writeTree(overlay, { 'agents/broken.md': '---\nname: wrong\ndescription: Broken agent.\n---\nBody.\n' });
  const repo = loadRepo(source, { overlays: [overlay] });
  assert.deepEqual(issueMessages(repo), [`${path.join(overlay, 'agents/broken.md')}: name: must equal "broken"`]);
});

test('a missing overlay directory is an issue', (t) => {
  const source = makeRepo(t);
  const missing = path.join(tmpDir(t), 'missing-overlay');
  const repo = loadRepo(source, { overlays: [missing] });
  assert.deepEqual(issueMessages(repo), [`${missing}: overlay: directory does not exist`]);
  assert.deepEqual(repo.roots, [fs.realpathSync(source), missing]);
});

test('overlay meta merges per agent and replaces per target', (t) => {
  const source = makeRepo(t, {
    'agents/agents.meta.json': `${JSON.stringify({
      'demo-agent': { claude: { model: 'sonnet', color: 'blue' }, codex: { model: 'gpt-5' } },
    }, null, 2)}\n`,
  });
  const overlay = tmpDir(t);
  writeTree(overlay, {
    'agents/agents.meta.json': `${JSON.stringify({
      'demo-agent': { claude: { model: 'opus' }, opencode: { hidden: true } },
    }, null, 2)}\n`,
  });
  const repo = loadRepo(source, { overlays: [overlay] });
  assert.deepEqual(repo.issues, []);
  assert.deepEqual(repo.meta['demo-agent'], {
    claude: { model: 'opus' },
    codex: { model: 'gpt-5' },
    opencode: { hidden: true },
  });
});

test('containment accepts the canonical and overlay roots and rejects other paths', (t) => {
  const source = makeRepo(t);
  const overlay = tmpDir(t);
  const repo = loadRepo(source, { overlays: [overlay] });
  assert.doesNotThrow(() => assertInside(repo.roots, path.join(source, 'skills/demo-skill')));
  assert.doesNotThrow(() => assertInside(repo.roots, path.join(overlay, 'skills/demo-skill')));
  const other = tmpDir(t);
  assert.throws(() => assertInside(repo.roots, path.join(other, 'skills/demo-skill')), /outside/);
  assert.throws(() => assertInside([source], path.join(overlay, 'skills/demo-skill')), /outside/);
});

test('selection applies to overlay items by name', (t) => {
  const source = makeRepo(t);
  const overlay = tmpDir(t);
  writeTree(overlay, {
    'skills/demo-skill/SKILL.md': overlaySkill('demo-skill', '# Team demo'),
    'skills/extra/SKILL.md': overlaySkill('extra', '# Extra'),
  });
  const loaded = loadRepo(source, { overlays: [overlay] });
  assert.deepEqual(loaded.issues, []);
  const extra = applySelection(loaded, { skills: { include: ['extra'] } }).repo;
  assert.deepEqual(extra.skills.map((s) => s.name), ['extra']);
  const replaced = applySelection(loaded, { skills: { include: ['demo-skill'] } }).repo;
  assert.equal(replaced.skills[0].dir, path.join(overlay, 'skills/demo-skill'));
  const plan = preparePlan({
    sourceRoot: source, scope: 'project', targets: ['dsh'], root: tmpDir(t),
    overlays: [overlay], select: { skills: { include: ['extra'] } },
  });
  assert.deepEqual(plan.repo.skills.map((s) => s.name), ['extra']);
});

test('loadConfig validates overlays as an array of strings', (t) => {
  const root = tmpDir(t);
  writeTree(root, { '.flowkit/config.json': '{"overlays":"team"}' });
  assert.throws(() => loadConfig(root), /overlays must be an array/);
  writeTree(root, { '.flowkit/config.json': '{"overlays":["team",1]}' });
  assert.throws(() => loadConfig(root), /overlays must be an array/);
  writeTree(root, { '.flowkit/config.json': '{"overlays":["team"]}' });
  assert.deepEqual(loadConfig(root).overlays, ['team']);
});

test('config overlays resolve relative to the project root through the CLI', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const other = tmpDir(t);
  const overlay = path.join(project, 'team');
  writeTree(overlay, {
    'skills/demo-skill/SKILL.md': overlaySkill('demo-skill', '# Team demo'),
    'skills/team-skill/SKILL.md': overlaySkill('team-skill', '# Team skill'),
  });
  writeTree(project, {
    '.flowkit/config.json': `${JSON.stringify({ version: 1, targets: ['dsh'], mode: 'copy', overlays: ['team'] }, null, 2)}\n`,
  });
  const r = await run(['sync', '--source', source, '--project', project], { cwd: other });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(r.stdout.includes(`note: overlay ${overlay} replaces skill demo-skill`), r.stdout);
  assert.ok(r.stdout.includes(`note: overlay ${overlay} adds skill team-skill`), r.stdout);
  assert.match(fs.readFileSync(path.join(project, '.agents/skills/demo-skill/SKILL.md'), 'utf8'), /# Team demo/);
  assert.ok(fs.existsSync(path.join(project, '.agents/skills/team-skill')));
});

test('sync and unlink with an overlay are byte-identical', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const overlay = path.join(project, 'team');
  writeTree(project, { 'AGENTS.md': '# Mine\n' });
  writeTree(overlay, {
    'skills/demo-skill/SKILL.md': overlaySkill('demo-skill', '# Team demo'),
    'skills/team-skill/SKILL.md': overlaySkill('team-skill', '# Team skill'),
    'agents/demo-agent.md': '---\nname: demo-agent\ndescription: Team agent.\n---\n\nTeam agent body.\n',
    'rules/00-core.md': '# Core\n\nTeam core rule.\n',
    'flowkit.overlay.json': JSON.stringify({ skills: { 'team-skill': { uses: { skills: ['demo-skill'] } } } }),
  });
  writeTree(project, {
    '.flowkit/config.json': `${JSON.stringify({ version: 1, targets: 'all', mode: 'copy', overlays: ['team'] }, null, 2)}\n`,
  });
  const before = snapshot(project);
  const sync = await run(['sync', '--source', source], { cwd: project });
  assert.equal(sync.code, 0, sync.stderr);
  assert.match(sync.stdout, /note: overlay .* replaces skill demo-skill/);
  assert.match(fs.readFileSync(path.join(project, 'AGENTS.md'), 'utf8'), /Team core rule/);
  const unlink = await run(['unlink'], { cwd: project });
  assert.equal(unlink.code, 0, unlink.stderr);
  assert.deepEqual(snapshot(project), before);
});
