import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { detectTargets } from '../src/init/detect.mjs';
import { adapterNames } from '../src/adapters/index.mjs';
import { tmpDir } from './helpers.mjs';

const PROJECT_MARKERS = {
  dsh: '.dsh',
  'pilot-board': '.agent',
  claude: '.claude',
  codex: '.codex',
  cursor: '.cursor',
  gemini: '.gemini',
  opencode: '.opencode',
};

const GLOBAL_MARKERS = {
  dsh: '.dsh',
  claude: '.claude',
  codex: '.codex',
  cursor: '.cursor',
  gemini: '.gemini',
  opencode: '.config/opencode',
};

const REGISTRY_ORDER = ['dsh', 'pilot-board', 'claude', 'codex', 'cursor', 'gemini', 'opencode'];

function makeMarkers(base, markers) {
  for (const rel of Object.values(markers)) fs.mkdirSync(path.join(base, rel), { recursive: true });
}

test('project scope detects every adapter marker in registry order', (t) => {
  const root = tmpDir(t);
  const home = tmpDir(t);
  makeMarkers(root, PROJECT_MARKERS);
  assert.deepEqual(adapterNames(), REGISTRY_ORDER);
  assert.deepEqual(detectTargets({ root, home, scope: 'project' }), REGISTRY_ORDER);
});

test('each project marker is detected on its own', (t) => {
  for (const [name, marker] of Object.entries(PROJECT_MARKERS)) {
    const root = tmpDir(t);
    const home = tmpDir(t);
    fs.mkdirSync(path.join(root, marker), { recursive: true });
    assert.deepEqual(detectTargets({ root, home, scope: 'project' }), [name], `project marker ${marker}`);
  }
});

test('each global marker is detected on its own', (t) => {
  for (const [name, marker] of Object.entries(GLOBAL_MARKERS)) {
    const root = tmpDir(t);
    const home = tmpDir(t);
    fs.mkdirSync(path.join(home, marker), { recursive: true });
    assert.deepEqual(detectTargets({ root, home, scope: 'global' }), [name], `global marker ${marker}`);
  }
});

test('project scope ignores markers under home', (t) => {
  const root = tmpDir(t);
  const home = tmpDir(t);
  makeMarkers(home, PROJECT_MARKERS);
  fs.mkdirSync(path.join(home, '.config/opencode'), { recursive: true });
  assert.deepEqual(detectTargets({ root, home, scope: 'project' }), []);
});

test('global scope ignores markers under root', (t) => {
  const root = tmpDir(t);
  const home = tmpDir(t);
  makeMarkers(root, PROJECT_MARKERS);
  assert.deepEqual(detectTargets({ root, home, scope: 'global' }), []);
});

test('global scope uses the global marker table and never detects pilot-board', (t) => {
  const root = tmpDir(t);
  const home = tmpDir(t);
  makeMarkers(root, PROJECT_MARKERS);
  makeMarkers(home, { ...GLOBAL_MARKERS, 'pilot-board': '.agent', opencodeProject: '.opencode' });
  assert.deepEqual(detectTargets({ root, home, scope: 'global' }), [
    'dsh',
    'claude',
    'codex',
    'cursor',
    'gemini',
    'opencode',
  ]);
});

test('a marker file rather than a directory is not detected', (t) => {
  const root = tmpDir(t);
  const home = tmpDir(t);
  fs.writeFileSync(path.join(root, '.claude'), 'not a directory');
  assert.deepEqual(detectTargets({ root, home, scope: 'project' }), []);
});
