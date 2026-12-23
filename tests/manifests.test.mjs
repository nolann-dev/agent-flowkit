import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { syncManifests } from '../scripts/sync-manifests.mjs';
import { tmpDir } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

const pkg = readJson('package.json');

const SHARED = {
  version: pkg.version,
  description: pkg.description,
  author: pkg.author,
  homepage: pkg.homepage,
  repository: 'https://github.com/nolann-dev/agent-flowkit',
  license: 'MIT',
  keywords: pkg.keywords,
};

const MANIFEST_FILES = [
  '.antigravity-plugin/plugin.json',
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

test('Claude Code plugin manifest has the shared metadata and the session hook', () => {
  assert.deepEqual(readJson('.claude-plugin/plugin.json'), {
    name: 'agent-flowkit',
    displayName: 'Flowkit',
    ...SHARED,
    hooks: './hooks/session-start.json',
  });
});

test('Antigravity manifest uses the native schema and presentation fields', () => {
  const { suggestedPrompts, ...manifest } = readJson('.antigravity-plugin/plugin.json');
  assert.deepEqual(manifest, {
    $schema: 'https://antigravity.google/schemas/v1/plugin.json',
    name: 'agent-flowkit',
    displayName: 'Flowkit',
    ...SHARED,
    logo: 'assets/icon.svg',
  });
  assert.ok(suggestedPrompts.length > 0 && suggestedPrompts.length <= 3);
});

test('Claude Code marketplace points at the repo root with a description', () => {
  const manifest = readJson('.claude-plugin/marketplace.json');
  assert.equal(manifest.name, 'agent-flowkit');
  assert.deepEqual(manifest.owner, { name: 'agent-flowkit contributors' });
  assert.equal(manifest.plugins.length, 1);
  assert.equal(manifest.plugins[0].name, 'agent-flowkit');
  assert.equal(manifest.plugins[0].source, './');
  assert.equal(manifest.description, pkg.description);
  assert.equal(manifest.plugins[0].description, pkg.description);
});

test('root plugin manifest has the portable schema and the OpenAI extension', () => {
  const { extensions, ...manifest } = readJson('plugin.json');
  assert.deepEqual(manifest, {
    $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
    name: 'agent-flowkit',
    ...SHARED,
  });
  const openai = extensions['com.openai'];
  assert.equal(openai.hooks, './hooks/session-start.json');
  assert.equal(openai.interface.displayName, 'Flowkit');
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
    '.antigravity-plugin/plugin.json',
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
    readJson('.antigravity-plugin/plugin.json'),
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

test('every file a manifest names exists inside the package', () => {
  const openai = readJson('plugin.json').extensions['com.openai'];
  const paths = [
    readJson('.claude-plugin/plugin.json').hooks,
    readJson('.antigravity-plugin/plugin.json').logo,
    openai.hooks,
    openai.interface.logo,
    pkg.bin.flowkit,
    pkg.exports['./icon'],
  ];
  for (const rel of paths) {
    assert.ok(fs.statSync(path.join(ROOT, rel)).isFile(), rel);
    assert.ok(pkg.files.some((entry) => path.normalize(rel).split(path.sep).join('/').startsWith(entry)), `${rel} is not packed`);
  }
});

test('the plugin root has no bin directory or default hooks file', () => {
  // claude.ai refuses plugins with bin/; other harnesses auto-load hooks/hooks.json.
  assert.equal(fs.existsSync(path.join(ROOT, 'bin')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'hooks/hooks.json')), false);
});

test('manifests match package.json', () => {
  assert.deepEqual(syncManifests(ROOT, { check: true }), []);
});

test('syncManifests repairs drift and keeps harness-specific fields', (t) => {
  const root = tmpDir(t);
  for (const rel of [...MANIFEST_FILES, 'package.json']) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), path.join(root, rel));
  }
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ ...pkg, version: '9.9.9' }));
  const drifted = ['.antigravity-plugin/plugin.json', '.claude-plugin/plugin.json', 'gemini-extension.json', 'plugin.json'];

  assert.deepEqual(syncManifests(root, { check: true }).sort(), drifted);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'plugin.json'), 'utf8')).version, pkg.version);

  assert.deepEqual(syncManifests(root).sort(), drifted);
  assert.deepEqual(syncManifests(root, { check: true }), []);
  const updated = JSON.parse(fs.readFileSync(path.join(root, 'plugin.json'), 'utf8'));
  assert.deepEqual(updated, { ...readJson('plugin.json'), version: '9.9.9' });
});

test('syncManifests applies an author change everywhere', (t) => {
  const root = tmpDir(t);
  for (const rel of MANIFEST_FILES) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), path.join(root, rel));
  }
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ ...pkg, author: { name: 'New Author' } }));
  syncManifests(root);
  for (const rel of MANIFEST_FILES) {
    assert.ok(!fs.readFileSync(path.join(root, rel), 'utf8').includes(pkg.author.name), rel);
  }
});
