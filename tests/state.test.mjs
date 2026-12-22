import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadState, saveState, putEntry, dropEntry, loadConfig } from '../src/state.mjs';
import { entryFor } from '../src/engine/locate.mjs';
import { tmpDir, writeTree } from './helpers.mjs';

test('loadState returns an empty state when missing', (t) => {
  assert.deepEqual(loadState(tmpDir(t)), { version: 1, entries: [], dirs: [] });
});

test('saveState round-trips and entries are keyed by dest', (t) => {
  const root = tmpDir(t);
  const state = loadState(root);
  putEntry(state, { kind: 'file', dest: 'a.md', hash: '1' });
  putEntry(state, { kind: 'file', dest: 'a.md', hash: '2' });
  saveState(root, state);
  const loaded = loadState(root);
  assert.equal(loaded.entries.length, 1);
  assert.equal(entryFor(loaded, root, 'a.md', 'file').hash, '2');
  assert.equal(entryFor(loaded, root, 'b.md', 'file'), null);
});

test('saving an empty state removes state.json and the empty .flowkit dir', (t) => {
  const root = tmpDir(t);
  const state = loadState(root);
  putEntry(state, { kind: 'file', dest: 'a.md', hash: '1' });
  saveState(root, state);
  dropEntry(state, 'a.md');
  saveState(root, state);
  assert.deepEqual(fs.readdirSync(root), []);
});

test('lastSync alone does not keep state.json or .flowkit', (t) => {
  const root = tmpDir(t);
  const state = loadState(root);
  state.lastSync = { targets: ['claude'], select: {}, scope: 'project' };
  saveState(root, state);
  assert.deepEqual(fs.readdirSync(root), []);
});

test('saving an empty state keeps .flowkit when config.json exists', (t) => {
  const root = tmpDir(t);
  writeTree(root, { '.flowkit/config.json': '{"targets":"all"}' });
  saveState(root, loadState(root));
  assert.deepEqual(fs.readdirSync(path.join(root, '.flowkit')), ['config.json']);
});

test('loadState rejects corrupt state', (t) => {
  const root = tmpDir(t);
  writeTree(root, { '.flowkit/state.json': '{"version":2}' });
  assert.throws(() => loadState(root), /unsupported or corrupt state file/);
  writeTree(root, { '.flowkit/state.json': '{not json' });
  assert.throws(() => loadState(root), (e) => e.message.startsWith(path.join(root, '.flowkit/state.json') + ': invalid JSON:'));
});

test('loadConfig validates mode and targets', (t) => {
  const root = tmpDir(t);
  assert.deepEqual(loadConfig(root), {});
  writeTree(root, { '.flowkit/config.json': '{"version":1,"targets":["dsh"],"mode":"copy"}' });
  assert.deepEqual(loadConfig(root), { version: 1, targets: ['dsh'], mode: 'copy' });
  writeTree(root, { '.flowkit/config.json': '{"mode":"hardlink"}' });
  assert.throws(() => loadConfig(root), /mode must be one of symlink, copy/);
  writeTree(root, { '.flowkit/config.json': '{"targets":"dsh"}' });
  assert.throws(() => loadConfig(root), /targets must be "all" or an array/);
  writeTree(root, { '.flowkit/config.json': '{"select":{"skills":{"include":["a"],"exclude":["b"]}}}' });
  assert.throws(() => loadConfig(root), /select\.skills: must have exactly one key/);
  writeTree(root, { '.flowkit/config.json': '{"select":{"skills":{"exclude":["x"]},"rules":false}}' });
  assert.deepEqual(loadConfig(root).select, { skills: { exclude: ['x'] }, rules: false });
  writeTree(root, { '.flowkit/config.json': 'null' });
  assert.throws(() => loadConfig(root), /config\.json: must contain a JSON object/);
  writeTree(root, { '.flowkit/config.json': '{"targets":' });
  assert.throws(() => loadConfig(root), /config\.json: invalid JSON:/);
});
