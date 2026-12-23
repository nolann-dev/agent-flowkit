import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

const PATCH_TEXT = `- insert:
    - id: agent-flowkit
      name: agent-flowkit
`;

test('DSH bundle mounts the bundled skills and registers the rules section', async (t) => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flowkit-dsh-')));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const entry = path.join(tmp, 'extensions/dsh/index.mjs');
  fs.mkdirSync(path.dirname(entry), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'extensions/dsh/index.mjs'), entry);

  const block = path.join(tmp, 'dist/rules/AGENTS.block.md');
  fs.mkdirSync(path.dirname(block), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'dist/rules/AGENTS.block.md'), block);

  const stubRoot = path.join(tmp, 'node_modules/@deepseek-ai/dsh-skill-filesystem');
  fs.mkdirSync(stubRoot, { recursive: true });
  fs.writeFileSync(path.join(stubRoot, 'package.json'), JSON.stringify({
    name: '@deepseek-ai/dsh-skill-filesystem',
    version: '0.0.0',
    type: 'module',
    main: 'index.mjs',
  }));
  fs.writeFileSync(path.join(stubRoot, 'index.mjs'), "export const MARKER = 'stub-skill-filesystem'\n");

  const mod = await import(pathToFileURL(entry).href);
  const stub = await import(pathToFileURL(path.join(stubRoot, 'index.mjs')).href);
  const calls = [];
  const sections = [];
  const fakeCtx = {
    plugin: (...args) => calls.push(args),
    systemPrompt: { section: (section) => sections.push(section) },
  };

  mod.apply(fakeCtx);

  assert.equal(calls.length, 1);
  assert.equal(Object.is(calls[0][0], stub), true);
  const options = calls[0][1];
  assert.deepEqual(options, {
    providerName: 'agent-flowkit',
    includeDefaultRoots: false,
    watch: false,
    bundledSkillDir: path.join(tmp, 'skills'),
  });
  assert.equal(path.isAbsolute(options.bundledSkillDir), true);
  assert.equal(options.bundledSkillDir.endsWith(`${path.sep}skills`), true);
  assert.equal(mod.name, 'agent-flowkit');
  assert.deepEqual(mod.inject, ['systemPrompt']);
  assert.deepEqual(sections, [{
    name: 'agent-flowkit:rules',
    order: 100,
    interpolate: false,
    text: fs.readFileSync(block, 'utf8').trim(),
  }]);
});

test('package.json declares the DSH bundle entry and optional peer', () => {
  const pkg = readJson('package.json');
  assert.deepEqual(pkg.exports, {
    '.': './extensions/dsh/index.mjs',
    './icon': './assets/icon.svg',
    './locale/*.json': './locale/*.json',
    './package.json': './package.json',
  });
  assert.deepEqual(pkg.dsh, { bundle: { patch: './cordis.patch.yml' } });
  assert.deepEqual(pkg.peerDependencies, { '@deepseek-ai/dsh-skill-filesystem': '*' });
  assert.deepEqual(pkg.peerDependenciesMeta, {
    '@deepseek-ai/dsh-skill-filesystem': { optional: true },
  });
  assert.ok(pkg.files.includes('extensions/'));
  assert.ok(pkg.files.includes('cordis.patch.yml'));
  assert.equal('dependencies' in pkg, false);
});

test('cordis.patch.yml matches the bundle patch exactly', () => {
  const pkg = readJson('package.json');
  const patchPath = path.resolve(ROOT, pkg.dsh.bundle.patch);
  assert.equal(patchPath, path.join(ROOT, 'cordis.patch.yml'));
  assert.equal(fs.readFileSync(patchPath, 'utf8'), PATCH_TEXT);
});

test('npm pack includes the bundle, skills, agents, rules, and dist', { timeout: 60000 }, () => {
  const pkg = readJson('package.json');
  assert.equal('dependencies' in pkg, false);
  // npm is npm.cmd on Windows, which must be launched through the shell.
  const out = execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' });
  const files = JSON.parse(out)[0].files.map((f) => f.path);
  assert.ok(files.includes('extensions/dsh/index.mjs'));
  assert.ok(files.includes('cordis.patch.yml'));
  for (const manifest of [
    '.antigravity-plugin/plugin.json',
    '.claude-plugin/plugin.json',
    'hooks/session-start.json',
    'assets/icon.svg',
    'locale/en.json',
    'locale/vi.json',
    'cli/flowkit.mjs',
    '.claude-plugin/marketplace.json',
    'plugin.json',
    '.agents/plugins/marketplace.json',
    'gemini-extension.json',
  ]) {
    assert.ok(files.includes(manifest), manifest);
  }
  for (const dir of ['skills/', 'agents/', 'rules/', 'dist/']) {
    assert.ok(files.some((f) => f.startsWith(dir)), dir);
  }
});
