import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADAPTERS } from '../src/adapters/index.mjs';
import { loadRepo } from '../src/repo.mjs';
import { makeRepo } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// The adapter name `claude` is documented under the human-facing `claude-code` name.
const DOC_FILE = { claude: 'claude-code' };
const docFile = (name) => `${DOC_FILE[name] ?? name}.md`;

const OSS_FILES = [
  'README.md',
  'CONTRIBUTING.md',
  'CODE_OF_CONDUCT.md',
  'SECURITY.md',
  'CHANGELOG.md',
];

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const isFile = (rel) => fs.existsSync(path.join(ROOT, rel)) && fs.statSync(path.join(ROOT, rel)).isFile();

/** First two path segments, e.g. `.claude/agents` from `.claude/agents/x.md`. */
function firstTwoSegments(dest) {
  return dest.split('/').slice(0, 2).join('/');
}

test('documentation and OSS files exist', () => {
  for (const file of OSS_FILES) assert.ok(isFile(file), `missing ${file}`);
  for (const adapter of ADAPTERS) {
    for (const dir of ['docs/harnesses', 'tests/smoke']) {
      const file = `${dir}/${docFile(adapter.name)}`;
      assert.ok(isFile(file), `missing ${file}`);
    }
  }
  assert.match(read('CHANGELOG.md'), /^## \[Unreleased\]$/m);
});

test('harness docs stay within 30-70 lines', () => {
  for (const adapter of ADAPTERS) {
    const file = `docs/harnesses/${docFile(adapter.name)}`;
    const lines = read(file).trimEnd().split(/\r?\n/).length;
    assert.ok(lines >= 30 && lines <= 70, `${file}: ${lines} lines`);
  }
});

test('README mentions every skill and every adapter', () => {
  const readme = read('README.md');
  const manifest = JSON.parse(read('flowkit.manifest.json'));
  for (const name of Object.keys(manifest.skills)) {
    assert.ok(readme.includes(name), `README is missing skill "${name}"`);
  }
  for (const adapter of ADAPTERS) {
    assert.ok(readme.includes(adapter.name), `README is missing adapter "${adapter.name}"`);
  }
});

test('each harness doc contains every path its adapter writes', (t) => {
  const repo = loadRepo(makeRepo(t));
  for (const adapter of ADAPTERS) {
    const doc = read(`docs/harnesses/${docFile(adapter.name)}`);
    for (const scope of adapter.scopes) {
      const { ops } = adapter.plan({ repo, scope, root: repo.root });
      assert.ok(ops.length > 0, `${adapter.name} (${scope}) planned no operations`);
      for (const destRoot of new Set(ops.map((op) => firstTwoSegments(op.dest)))) {
        assert.ok(
          doc.includes(destRoot),
          `${docFile(adapter.name)}: missing "${destRoot}" written by ${adapter.name} in ${scope} scope`,
        );
      }
    }
  }
});

const PLUGIN_HARNESSES = ['Claude Code', 'Codex', 'Antigravity', 'DSH'];
const REPO_URL = 'https://github.com/nolann-dev/agent-flowkit';
const LINKED_DOCS = ['README.md', 'README.vi.md', 'INSTALL.md', 'AGENTS.md', 'docs/WORKFLOW.md', 'docs/RULES.md', 'docs/harnesses/antigravity.md'];

/** Text of the section whose heading matches, up to the next heading of the same or higher level. */
function section(text, heading) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => /^#+ /.test(line) && heading.test(line));
  assert.ok(start >= 0, `missing heading ${heading}`);
  const level = /^#+/.exec(lines[start])[0].length;
  const length = lines.slice(start + 1).findIndex((line) => /^#+ /.test(line) && /^#+/.exec(line)[0].length <= level);
  return lines.slice(start, length < 0 ? undefined : start + 1 + length).join('\n');
}

test('INSTALL.md covers install, verify, update, and uninstall for every plugin harness', () => {
  const install = read('INSTALL.md');
  for (const harness of PLUGIN_HARNESSES) {
    const text = section(install, new RegExp(`^## ${harness}`));
    for (const step of ['Install', 'Verify', 'Update', 'Uninstall']) {
      assert.match(text, new RegExp(`^### ${step}$`, 'm'), `${harness}: ${step}`);
    }
    assert.match(text, /nolann-dev\/agent-flowkit/, harness);
  }
});

test('INSTALL.md asks for approval and never bypasses Codex hook trust', () => {
  const install = read('INSTALL.md');
  assert.match(section(install, /^## Procedure/), /^2\. \*\*Get approval\.\*\*/m);
  assert.match(section(install, /^## Codex/), /\*\*User step:\*\*.*`\/hooks`.*trust it/);
  assert.doesNotMatch(install, /bypass-hook-trust/);
});

test('WORKFLOW.md explains every circle and links its skill', () => {
  const workflow = read('docs/WORKFLOW.md');
  const { skills } = JSON.parse(read('flowkit.manifest.json'));
  assert.match(workflow, /^```mermaid$/m);
  for (const [name, { router }] of Object.entries(skills)) {
    assert.ok(workflow.includes(`../skills/${name}/SKILL.md`), `${name}: missing link`);
    if (router) continue;
    const text = section(workflow, new RegExp(`^### .*\`${name}\``));
    for (const label of ['Use it when', 'Steps', 'You decide', 'You get', 'Try']) {
      assert.ok(text.includes(`**${label}`), `${name}: missing ${label}`);
    }
  }
});

test('RULES.md covers every rule file and plugin harness', () => {
  const rules = read('docs/RULES.md');
  for (const name of JSON.parse(read('flowkit.manifest.json')).rules) {
    assert.ok(rules.includes(`../rules/${name}`), name);
  }
  for (const harness of PLUGIN_HARNESSES) assert.ok(rules.includes(harness), harness);
});

test('both READMEs offer the same install prompts and commands', () => {
  // Everything before the CLI section: prompts and plugin commands.
  const blocks = (rel) => read(rel).split(/^## .*CLI$/m)[0].match(/^```(?:text|sh)\n[\s\S]*?^```$/gm) ?? [];
  const prompt = `Install ${REPO_URL} by following its INSTALL.md.`;
  for (const rel of ['README.md', 'README.vi.md']) assert.ok(read(rel).includes(prompt), rel);
  assert.ok(read('README.md').includes('(README.vi.md)'));
  assert.ok(read('README.vi.md').includes('(README.md)'));
  assert.ok(blocks('README.md').length >= 7);
  assert.deepEqual(blocks('README.vi.md'), blocks('README.md'));
});

test('local links in user docs resolve', () => {
  const slug = (heading) => heading.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');
  for (const rel of LINKED_DOCS) {
    for (const [, target] of read(rel).matchAll(/\]\((?!https?:|mailto:)([^)\s]+)\)/g)) {
      const [file, anchor] = target.split('#');
      const linked = file ? path.join(path.dirname(rel), file) : rel;
      assert.ok(fs.existsSync(path.join(ROOT, linked)), `${rel}: broken link ${target}`);
      if (!anchor) continue;
      const slugs = [...read(linked).matchAll(/^#+ (.+)$/gm)].map(([, heading]) => slug(heading));
      assert.ok(slugs.includes(anchor), `${rel}: broken anchor ${target}`);
    }
  }
});
