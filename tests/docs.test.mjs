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
