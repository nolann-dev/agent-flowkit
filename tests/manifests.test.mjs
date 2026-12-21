import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

const pkg = readJson('package.json');

const MANIFEST_FILES = [
  '.claude-plugin/plugin.json',
  '.claude-plugin/marketplace.json',
  'plugin.json',
  '.agents/plugins/marketplace.json',
  'gemini-extension.json',
];

test('every native manifest parses as JSON', () => {
  for (const rel of MANIFEST_FILES) {
    assert.doesNotThrow(() => readJson(rel), rel);
  }
});

test('Claude Code plugin manifest has the expected locked metadata', () => {
  const manifest = readJson('.claude-plugin/plugin.json');
  assert.deepEqual(manifest, {
    name: 'agent-flowkit',
    version: pkg.version,
    description: pkg.description,
    license: 'MIT',
  });
});

test('Claude Code marketplace points at the repo root with a description', () => {
  const manifest = readJson('.claude-plugin/marketplace.json');
  assert.equal(manifest.name, 'agent-flowkit');
  assert.deepEqual(manifest.owner, { name: 'agent-flowkit contributors' });
  assert.equal(manifest.plugins.length, 1);
  assert.equal(manifest.plugins[0].name, 'agent-flowkit');
  assert.equal(manifest.plugins[0].source, './');
  assert.equal(manifest.plugins[0].description, pkg.description);
});

test('root plugin manifest has the expected schema and metadata', () => {
  const manifest = readJson('plugin.json');
  assert.deepEqual(manifest, {
    $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
    name: 'agent-flowkit',
    version: pkg.version,
    description: pkg.description,
  });
});

test('.agents marketplace source resolves to the repo root with skills/', () => {
  const manifest = readJson('.agents/plugins/marketplace.json');
  assert.equal(manifest.name, 'agent-flowkit');
  assert.equal(manifest.plugins.length, 1);
  const plugin = manifest.plugins[0];
  assert.equal(plugin.name, 'agent-flowkit');
  assert.deepEqual(plugin.source, { source: 'local', path: './' });
  assert.deepEqual(plugin.policy, { installation: 'AVAILABLE', authentication: 'ON_INSTALL' });
  assert.equal(plugin.category, 'Productivity');
  // Marketplace source paths are resolved from the repository root.
  const sourceRoot = path.resolve(ROOT, plugin.source.path);
  assert.equal(sourceRoot, ROOT);
  assert.ok(fs.existsSync(path.join(sourceRoot, 'skills')));
});

test('Gemini CLI extension manifest has the expected locked metadata', () => {
  const manifest = readJson('gemini-extension.json');
  assert.deepEqual(manifest, {
    name: 'agent-flowkit',
    version: pkg.version,
    description: pkg.description,
  });
});

test('wrapper manifests lock versions to package.json and keep the plugin name', () => {
  const wrappers = [
    '.claude-plugin/plugin.json',
    'plugin.json',
    'gemini-extension.json',
  ];
  for (const rel of wrappers) {
    const manifest = readJson(rel);
    assert.equal(manifest.name, 'agent-flowkit', rel);
    assert.equal(manifest.version, pkg.version, rel);
    assert.equal(manifest.description, pkg.description, rel);
  }
});

test('no manifest overrides the default agents or skills paths', () => {
  const objects = [
    readJson('.claude-plugin/plugin.json'),
    readJson('.claude-plugin/marketplace.json'),
    readJson('plugin.json'),
    readJson('.agents/plugins/marketplace.json'),
    readJson('gemini-extension.json'),
    ...readJson('.claude-plugin/marketplace.json').plugins,
    ...readJson('.agents/plugins/marketplace.json').plugins,
  ];
  for (const manifest of objects) {
    assert.equal('agents' in manifest, false);
    assert.equal('skills' in manifest, false);
  }
});
