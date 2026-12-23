import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nativePluginInstalled } from '../src/native.mjs';
import { runSync } from '../src/engine/sync.mjs';
import { runDoctor } from '../src/engine/doctor.mjs';
import { makeHome, makeRepo, tmpDir, writeTree } from './helpers.mjs';

const CLAUDE_RECORD = '.claude/plugins/installed_plugins.json';
const claudeRecord = (...installs) => ({
  [CLAUDE_RECORD]: JSON.stringify({ version: 2, plugins: { 'agent-flowkit@agent-flowkit': installs } }),
});
const CODEX_CACHE = { '.codex/plugins/cache/agent-flowkit/agent-flowkit/0.1.0/plugin.json': '{}' };

test('detects a Claude Code plugin installed for the user or this project', (t) => {
  const home = tmpDir(t);
  const root = tmpDir(t);
  assert.equal(nativePluginInstalled('claude', { home, root }), false);
  writeTree(home, claudeRecord({ scope: 'user' }));
  assert.equal(nativePluginInstalled('claude', { home, root }), true);
  writeTree(home, claudeRecord({ scope: 'project', projectPath: root }));
  assert.equal(nativePluginInstalled('claude', { home, root }), true);
  writeTree(home, claudeRecord({ scope: 'project', projectPath: tmpDir(t) }));
  assert.equal(nativePluginInstalled('claude', { home, root }), false);
});

test('detects a cached Codex plugin', (t) => {
  const home = tmpDir(t);
  assert.equal(nativePluginInstalled('codex', { home, root: home }), false);
  writeTree(home, CODEX_CACHE);
  assert.equal(nativePluginInstalled('codex', { home, root: home }), true);
});

test('unreadable records and other targets count as not installed', (t) => {
  const home = tmpDir(t);
  for (const text of ['{', 'null', '[]', '{"plugins":{"agent-flowkit@agent-flowkit":7}}', '{"plugins":{"agent-flowkit@agent-flowkit":[null]}}']) {
    writeTree(home, { [CLAUDE_RECORD]: text });
    assert.equal(nativePluginInstalled('claude', { home, root: home }), false, text);
  }
  assert.equal(nativePluginInstalled('dsh', { home, root: home }), false);
});

function duplicateWarnings(t, { targets, select = {}, records }) {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const home = makeHome(t);
  writeTree(home, records);
  const options = { sourceRoot, root, scope: 'project', targets, select, mode: 'copy' };
  runSync(options);
  const report = runDoctor({ ...options, home, noDeps: true });
  assert.equal(report.ok, true, JSON.stringify(report.checks));
  return report.checks.filter((check) => check.code === 'duplicate-rules').map((check) => check.level);
}

test('doctor warns once per target whose rules load from both plugin and CLI', (t) => {
  const records = { ...claudeRecord({ scope: 'user' }), ...CODEX_CACHE };
  assert.deepEqual(duplicateWarnings(t, { targets: ['claude', 'codex'], records }), ['warn', 'warn']);
});

test('doctor stays quiet without CLI rules or without the plugin', (t) => {
  assert.deepEqual(duplicateWarnings(t, { targets: ['codex'], select: { rules: false }, records: CODEX_CACHE }), []);
  assert.deepEqual(duplicateWarnings(t, { targets: ['codex'], records: {} }), []);
});
