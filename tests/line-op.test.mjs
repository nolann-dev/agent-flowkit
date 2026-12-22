import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ADAPTERS } from '../src/adapters/index.mjs';
import { runSync } from '../src/engine/sync.mjs';
import { runUnlink } from '../src/engine/unlink.mjs';
import { runDoctor } from '../src/engine/doctor.mjs';
import { loadState } from '../src/state.mjs';
import { IMPORT_LINE, claudeRulesOp, hasImport } from '../src/rules/imports.mjs';
import { SYMLINKS, makeHome, makeRepo, tmpDir, writeTree, snapshot } from './helpers.mjs';

const RULES_BLOCK = '<!-- flowkit:start -->\n# Test rules\n<!-- flowkit:end -->';
let planAgentsBlock = false;

function readFileOrNull(file) {
  let st;
  try {
    st = fs.statSync(file);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  return st.isFile() ? fs.readFileSync(file, 'utf8') : null;
}

const lineAdapter = {
  name: 'line-test',
  scopes: ['project'],
  reads: { project: ['.agents/skills'] },
  plan({ root }) {
    const claudeText = readFileOrNull(path.join(root, 'CLAUDE.md'));
    const agentsText = readFileOrNull(path.join(root, 'AGENTS.md'));
    const op = claudeRulesOp({ claudeText, agentsText, rulesBlock: RULES_BLOCK });
    const ops = [];
    if (op) ops.push(op);
    // Once the managed line is present, claudeRulesOp returns null. Keep the op planned so a
    // repeated sync sees an unchanged managed line instead of dropping it as stale.
    else if (claudeText !== null && hasImport(claudeText)) ops.push({ kind: 'line', dest: 'CLAUDE.md', content: IMPORT_LINE });
    if (planAgentsBlock) ops.push({ kind: 'block', dest: 'AGENTS.md', content: RULES_BLOCK });
    return { ops, notes: [] };
  },
};
ADAPTERS.push(lineAdapter);

function setup(t) {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const home = makeHome(t);
  writeTree(root, { '.agents/skills/brainstorming/SKILL.md': '# fixture dependency\n' });
  const opts = { sourceRoot, root, home, scope: 'project', targets: ['line-test'], mode: 'copy' };
  return { sourceRoot, root, opts, sync: (extra = {}) => runSync({ ...opts, ...extra }) };
}

test('line: absent CLAUDE.md is created and unlink removes it', (t) => {
  const { root, sync } = setup(t);
  const before = snapshot(root);
  const { results } = sync();
  assert.deepEqual(results.map((r) => `${r.dest}:${r.status}`), ['CLAUDE.md:create']);
  assert.equal(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8'), `${IMPORT_LINE}\n`);
  assert.deepEqual(loadState(root).entries, [
    { kind: 'line', dest: 'CLAUDE.md', sep: '', createdFile: true, target: path.join(root, 'CLAUDE.md') },
  ]);
  assert.deepEqual(runUnlink({ root }), [{ dest: 'CLAUDE.md', outcome: 'removed' }]);
  assert.deepEqual(snapshot(root), before);
});

test('line: appended to user text, then unlink restores the bytes', (t) => {
  const { root, sync } = setup(t);
  const original = '# Mine\n\nUser words.';
  writeTree(root, { 'CLAUDE.md': original });
  const before = snapshot(root);
  const { results } = sync();
  assert.equal(results.find((r) => r.dest === 'CLAUDE.md').status, 'create');
  assert.equal(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8'), `${original}\n\n${IMPORT_LINE}\n`);
  assert.deepEqual(loadState(root).entries, [
    { kind: 'line', dest: 'CLAUDE.md', sep: '\n\n', createdFile: false, target: path.join(root, 'CLAUDE.md') },
  ]);
  assert.deepEqual(runUnlink({ root }), [{ dest: 'CLAUDE.md', outcome: 'removed' }]);
  assert.deepEqual(snapshot(root), before);
});

test('line: an existing import is unchanged and records nothing', (t) => {
  const { root, sync } = setup(t);
  writeTree(root, { 'CLAUDE.md': `# Mine\n\n${IMPORT_LINE}\n` });
  const before = snapshot(root);
  const { results } = sync();
  assert.deepEqual(results.map((r) => `${r.dest}:${r.status}`), ['CLAUDE.md:unchanged']);
  assert.deepEqual(snapshot(root), before);
  assert.deepEqual(loadState(root), { version: 1, entries: [], dirs: [] });
});

test('line: byte-identical CLAUDE.md and AGENTS.md both get the rules block', (t) => {
  const { root, sync } = setup(t);
  planAgentsBlock = true;
  t.after(() => { planAgentsBlock = false; });
  const shared = '# Shared\n\nSame rules.\n';
  writeTree(root, { 'CLAUDE.md': shared, 'AGENTS.md': shared });
  const before = snapshot(root);
  const { results } = sync();
  assert.equal(results.find((r) => r.dest === 'CLAUDE.md').status, 'create');
  assert.equal(results.find((r) => r.dest === 'AGENTS.md').status, 'create');
  for (const rel of ['CLAUDE.md', 'AGENTS.md']) {
    assert.equal(fs.readFileSync(path.join(root, rel), 'utf8'), `${shared}\n${RULES_BLOCK}\n`);
  }
  const unlinked = runUnlink({ root });
  assert.equal(unlinked.find((r) => r.dest === 'CLAUDE.md').outcome, 'removed');
  assert.equal(unlinked.find((r) => r.dest === 'AGENTS.md').outcome, 'removed');
  assert.deepEqual(snapshot(root), before);
});

test('line: an edited import line is reported as modified and kept', (t) => {
  const { root, sync } = setup(t);
  sync();
  const file = path.join(root, 'CLAUDE.md');
  const edited = `${IMPORT_LINE} # mine\n`;
  fs.writeFileSync(file, edited);
  const unlinked = runUnlink({ root });
  assert.equal(unlinked.find((r) => r.dest === 'CLAUDE.md').outcome, 'modified');
  assert.equal(fs.readFileSync(file, 'utf8'), edited);
});

test('line: a second sync is idempotent', (t) => {
  const { root, sync } = setup(t);
  writeTree(root, { 'CLAUDE.md': '# Mine\n\nUser text.\n' });
  sync();
  const before = snapshot(root);
  const stateBefore = loadState(root);
  const { results } = sync();
  assert.ok(results.length > 0);
  assert.ok(results.every((r) => r.status === 'unchanged'));
  assert.deepEqual(snapshot(root), before);
  assert.deepEqual(loadState(root), stateBefore);
});

test('line: a symlinked CLAUDE.md is edited and restored through the link', { skip: !SYMLINKS }, (t) => {
  const { root, sync } = setup(t);
  writeTree(root, { 'shared/RULES.md': '# Shared\n' });
  fs.symlinkSync('shared/RULES.md', path.join(root, 'CLAUDE.md'));
  const before = snapshot(root);
  sync();
  const link = path.join(root, 'CLAUDE.md');
  assert.equal(fs.lstatSync(link).isSymbolicLink(), true);
  assert.equal(fs.readFileSync(path.join(root, 'shared/RULES.md'), 'utf8'), `# Shared\n\n${IMPORT_LINE}\n`);
  assert.deepEqual(loadState(root).entries, [
    { kind: 'line', dest: 'CLAUDE.md', sep: '\n', createdFile: false, target: path.join(root, 'shared/RULES.md') },
  ]);
  runUnlink({ root });
  assert.equal(fs.lstatSync(link).isSymbolicLink(), true);
  assert.deepEqual(snapshot(root), before);
});

test('line: a non-regular CLAUDE.md is a conflict', (t) => {
  const { root, sync } = setup(t);
  fs.mkdirSync(path.join(root, 'CLAUDE.md'));
  const before = snapshot(root);
  assert.throws(() => sync(), /CLAUDE\.md: is not a regular file/);
  assert.deepEqual(snapshot(root), before);
});

test('doctor: line entries report a missing file or an edited import line', (t) => {
  const { root, opts, sync } = setup(t);
  sync();
  assert.deepEqual(runDoctor(opts), { ok: true, checks: [] });
  const file = path.join(root, 'CLAUDE.md');
  fs.writeFileSync(file, `${IMPORT_LINE} # mine\n`);
  const modified = runDoctor({ ...opts, targets: null });
  assert.equal(modified.ok, false);
  assert.deepEqual(modified.checks, [
    { level: 'error', code: 'modified', path: 'CLAUDE.md', message: 'managed import line was edited' },
  ]);
  fs.rmSync(file);
  const missing = runDoctor({ ...opts, targets: null });
  assert.deepEqual(missing.checks, [
    { level: 'error', code: 'missing', path: 'CLAUDE.md', message: 'managed item is missing; run flowkit sync' },
  ]);
});
