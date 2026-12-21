# agent-flowkit Plan 1 — Core CLI Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a working, zero-dependency `flowkit` CLI that validates canonical assets and safely installs (all or a selected subset), verifies, and removes them for the `dsh` and `pilot-board` targets.

**Architecture:** Canonical assets (`skills/`, `agents/`, `rules/`) are loaded and validated into a `repo` object. Each target adapter turns the repo into a list of planned operations (`install` a skill/agent, write a generated `file`, or patch a managed `block` into a Markdown file). The engine merges the operations, classifies each one against the filesystem and `.flowkit/state.json` (`create`/`update`/`unchanged`/`modified`/`conflict`), aborts before writing anything if there is a conflict, and records every write in state so `unlink` can undo it byte-for-byte.

**Tech Stack:** Node ≥ 20, ESM `.mjs`, built-in modules only (`node:fs`, `node:path`, `node:crypto`, `node:util` `parseArgs`, `node:test`). No npm dependencies.

**Spec:** [`docs/superpowers/specs/2026-12-21-agent-flowkit-design.md`](../specs/2026-12-21-agent-flowkit-design.md)

## Plan series

The spec is split into four plans. Each one produces working, testable software.

| Plan | Scope | Status |
|---|---|---|
| **1 — Core CLI foundation (this plan)** | Package, validators, rule-block patching, selection (§6.6), state, desired-state `sync`/`unlink`/`doctor`/`build`, `dsh` + `pilot-board` adapters | This document |
| 2 — Canonical content | `using-flowkit` + 6 `flow-*` skills, 7 agents, 3 rules, per-harness tool maps, `flowkit.manifest.json` (pin, required skills, asset inventory, `uses`) + manifest validation | Next |
| 3 — Remaining adapters and dependencies | `claude` (incl. `CLAUDE.md` import rules), `codex` TOML, `cursor` MDC, `gemini`, `opencode`, `agents.meta.json`, superpowers discovery + `--with-deps`, duplicate detection, dependency warnings, `init` wizard with item selection | After 2 |
| 4 — Distribution and release | Claude/Codex/Gemini manifests, DSH bundle, CI matrix, README/docs/OSS files, smoke guides | Last |

Plan 1 is deliberately extensible: Plan 3 adds adapters to `src/adapters/index.mjs`, uses the existing `file` op kind for generated agent files, and adds artifacts to `buildArtifacts`.

## Global Constraints

- Node ≥ 20 (`engines.node: ">=20"`); every API used must exist in Node 20.
- Zero runtime npm dependencies; tests use `node:test` and `node:assert/strict` only.
- Package `name: agent-flowkit`, `bin: { "flowkit": "bin/flowkit.mjs" }`, MIT license, version `0.1.0`.
- Skill `name`: equals its directory, lowercase letters/digits/single hyphens, ≤ 64 characters. `description` ≤ 1024 characters. Body ≤ 500 lines. Allowed frontmatter keys: `name`, `description`, `whenToUse`, `metadata`, `license`.
- Agent frontmatter contains **only** `name` and a one-line `description` (≤ 1024); `name` matches the filename; body ≤ 16 KB (16384 bytes).
- Rules: concatenated in filename order inside `<!-- flowkit:start -->` / `<!-- flowkit:end -->`; compiled block ≤ 8 KB (8192 bytes); no unresolved `{{…}}` tokens.
- Text outside the markers is preserved byte-for-byte. Markers inside Markdown code fences are ignored. Duplicate, nested, or unclosed markers are a conflict, never rewritten.
- If a destination exists and is not flowkit-managed, `sync` aborts with the exact path and writes nothing. User-modified managed items are reported, never overwritten. There is no `--force`.
- `unlink` removes only items recorded in state and restores the original tree byte-for-byte.
- Config: `.flowkit/config.json` (project) or `~/.flowkit/config.json` (global) with `version`, `targets`, `mode`. State: `.flowkit/state.json` / `~/.flowkit/state.json`, pretty-printed JSON written with temp file + rename.
- `pilot-board` is project-scope only. `dsh` supports project and global.
- No network access, no telemetry, and the CLI never runs scripts found in assets.
- Exit codes: `0` success, `1` validation/conflict/doctor error, `2` usage error.

## File map

| File | Responsibility |
|---|---|
| `package.json`, `LICENSE`, `.gitignore`, `.gitattributes` | Package metadata, MIT license, ignore and line-ending rules |
| `bin/flowkit.mjs` | Executable entry; calls `main()` |
| `src/cli.mjs` | Argument parsing, command dispatch, output formatting |
| `src/errors.mjs` | `FlowkitError` with an exit code |
| `src/fsutil.mjs` | Hashing, atomic writes, directory copy, symlink helpers |
| `src/frontmatter.mjs` | Minimal frontmatter parser |
| `src/validate/common.mjs` | Shared name/description checks and limits |
| `src/validate/skills.mjs` | Load and validate `skills/*/SKILL.md` |
| `src/validate/agents.mjs` | Load and validate `agents/*.md` (strict pilot-board shape) |
| `src/validate/rules.mjs` | Load, validate, and compile `rules/*.md` |
| `src/rules/compile.mjs` | Markers and `compileRules()` |
| `src/rules/block.mjs` | Fence-aware block inspection, insert/replace/remove |
| `src/repo.mjs` | `loadRepo()` aggregating all assets and issues |
| `src/select.mjs` | Selection: validate `select`, parse flags, filter the repo |
| `src/state.mjs` | State and config files |
| `src/adapters/{dsh,pilot-board,index}.mjs` | Target adapters and target resolution |
| `src/engine/plan.mjs` | Merge adapter ops; source-root containment |
| `src/engine/preflight.mjs` | Classify each op against filesystem + state |
| `src/engine/apply.mjs` | Execute ops, track created dirs, save state per op |
| `src/engine/sync.mjs` | Validate → plan → preflight → apply |
| `src/engine/remove.mjs` | Safe removal of one managed item; prune empty created dirs |
| `src/engine/unlink.mjs` | Remove everything in state |
| `src/engine/doctor.mjs` | Installation health report |
| `src/build.mjs` | `dist/` artifacts and `--check` |
| `tests/*.test.mjs`, `tests/helpers.mjs` | `node:test` suites and shared fixtures |

**Note for Plan 1:** the repository root has no canonical assets yet (Plan 2 adds them), so running `flowkit build` or `flowkit sync` from the repo root reports `skills/ directory is missing`. All Plan 1 tests use temporary fixture repos through `--source` or `sourceRoot`.

---

### Task 1: Package scaffold and filesystem utilities

**Files:**
- Create: `package.json`, `LICENSE`, `.gitignore`, `.gitattributes`
- Create: `src/fsutil.mjs`
- Create: `tests/helpers.mjs`
- Test: `tests/fsutil.test.mjs`

**Interfaces:**
- Produces: `sha256(data): string`, `byName(a, b): number`, `listFiles(dir): string[]` (sorted POSIX relative paths), `hashPath(p): string` (file or directory tree), `lstatOrNull(p): fs.Stats|null`, `linkPointsTo(linkPath, target): boolean`, `writeFileAtomic(file, content): void`, `copyDir(src, dest): void`, `writeTarget(p): string` (a symlink to an existing file resolves to its target, so in-place edits of a symlinked `AGENTS.md` keep the user's link).
- Produces (tests): `tmpDir(t)`, `writeTree(root, tree)`, `snapshot(root)`, `VALID_REPO`, `makeRepo(t, overrides)` where an override value of `null` omits that file.

- [ ] **Step 1: Create package metadata and repo hygiene files**

`package.json`:

```json
{
  "name": "agent-flowkit",
  "version": "0.1.0",
  "description": "Workflow router, circles, subagents, and rules for AI coding agents, built on obra/superpowers.",
  "license": "MIT",
  "type": "module",
  "bin": {
    "flowkit": "bin/flowkit.mjs"
  },
  "engines": {
    "node": ">=20"
  },
  "files": [
    "bin/",
    "src/",
    "skills/",
    "agents/",
    "rules/",
    "dist/",
    "README.md",
    "LICENSE"
  ],
  "scripts": {
    "test": "node --test"
  }
}
```

`LICENSE`:

```text
MIT License

Copyright (c) 2026 agent-flowkit contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

`.gitignore`:

```text
node_modules/
*.tgz
.DS_Store
.flowkit/
```

`.gitattributes` (keeps `build --check` byte-stable on Windows checkouts):

```text
* text=auto eol=lf
```

- [ ] **Step 2: Write the shared test helpers**

`tests/helpers.mjs`:

```js
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Create a real (symlink-resolved) temp dir that is removed after the test. */
export function tmpDir(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flowkit-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Write { 'rel/path': 'content' } under root. */
export function writeTree(root, tree) {
  for (const [rel, content] of Object.entries(tree)) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
}

/** Snapshot every entry under root: files by content, symlinks by target, dirs as 'dir'. */
export function snapshot(root) {
  const out = {};
  const walk = (rel) => {
    const entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = rel ? `${rel}/${entry.name}` : entry.name;
      const abs = path.join(root, r);
      if (entry.isSymbolicLink()) out[r] = `symlink:${fs.readlinkSync(abs)}`;
      else if (entry.isDirectory()) {
        out[`${r}/`] = 'dir';
        walk(r);
      } else out[r] = fs.readFileSync(abs, 'utf8');
    }
  };
  walk('');
  return out;
}

/** Minimal valid canonical asset repo used across tests. */
export const VALID_REPO = {
  'skills/demo-skill/SKILL.md':
    '---\nname: demo-skill\ndescription: Use when testing flowkit fixtures.\n---\n\n# Demo\n\nSee [guide](references/guide.md).\n',
  'skills/demo-skill/references/guide.md': '# Guide\n',
  'skills/other-skill/SKILL.md':
    '---\nname: other-skill\ndescription: Use when a second fixture skill is needed.\n---\n\n# Other\n',
  'agents/demo-agent.md':
    '---\nname: demo-agent\ndescription: Fixture agent used by tests.\n---\n\nYou are a fixture agent.\n',
  'rules/00-core.md': '# Core\n\nAlways verify before claiming success.\n',
  'rules/10-extra.md': '# Extra\n\nDelegate politely.\n',
};

/** Write VALID_REPO (plus overrides; a null value deletes a file) into a fresh temp dir. */
export function makeRepo(t, overrides = {}) {
  const dir = tmpDir(t);
  const tree = { ...VALID_REPO, ...overrides };
  writeTree(dir, Object.fromEntries(Object.entries(tree).filter(([, v]) => v !== null)));
  return dir;
}
```

- [ ] **Step 3: Write the failing test**

`tests/fsutil.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { hashPath, sha256, writeFileAtomic, copyDir, linkPointsTo, lstatOrNull, writeTarget } from '../src/fsutil.mjs';
import { tmpDir, writeTree } from './helpers.mjs';

test('hashPath hashes files by content', (t) => {
  const dir = tmpDir(t);
  writeTree(dir, { 'a.txt': 'hello' });
  assert.equal(hashPath(path.join(dir, 'a.txt')), sha256('hello'));
});

test('hashPath of a directory is stable and changes when a file changes', (t) => {
  const dir = tmpDir(t);
  writeTree(dir, { 'd/x.md': 'x', 'd/sub/y.md': 'y' });
  const first = hashPath(path.join(dir, 'd'));
  assert.equal(hashPath(path.join(dir, 'd')), first);
  fs.writeFileSync(path.join(dir, 'd/sub/y.md'), 'changed');
  assert.notEqual(hashPath(path.join(dir, 'd')), first);
});

test('writeFileAtomic writes content and leaves no temp file', (t) => {
  const dir = tmpDir(t);
  writeFileAtomic(path.join(dir, 'f.json'), '{}\n');
  assert.deepEqual(fs.readdirSync(dir), ['f.json']);
  assert.equal(fs.readFileSync(path.join(dir, 'f.json'), 'utf8'), '{}\n');
});

test('copyDir copies a tree with identical hash', (t) => {
  const dir = tmpDir(t);
  writeTree(dir, { 'src/a.md': 'a', 'src/r/b.md': 'b' });
  copyDir(path.join(dir, 'src'), path.join(dir, 'dest'));
  assert.equal(hashPath(path.join(dir, 'dest')), hashPath(path.join(dir, 'src')));
});

test('linkPointsTo and lstatOrNull', (t) => {
  const dir = tmpDir(t);
  writeTree(dir, { 'target/a.md': 'a' });
  fs.symlinkSync(path.join(dir, 'target'), path.join(dir, 'link'), 'dir');
  assert.equal(linkPointsTo(path.join(dir, 'link'), path.join(dir, 'target')), true);
  assert.equal(linkPointsTo(path.join(dir, 'link'), path.join(dir, 'other')), false);
  assert.equal(lstatOrNull(path.join(dir, 'missing')), null);
  assert.equal(lstatOrNull(path.join(dir, 'link')).isSymbolicLink(), true);
});

test('writeTarget follows a symlink to an existing file, otherwise returns the path', (t) => {
  const dir = tmpDir(t);
  writeTree(dir, { 'shared/RULES.md': 'x' });
  fs.symlinkSync(path.join(dir, 'shared/RULES.md'), path.join(dir, 'AGENTS.md'));
  fs.symlinkSync(path.join(dir, 'missing.md'), path.join(dir, 'dangling.md'));
  assert.equal(writeTarget(path.join(dir, 'AGENTS.md')), path.join(dir, 'shared/RULES.md'));
  assert.equal(writeTarget(path.join(dir, 'dangling.md')), path.join(dir, 'dangling.md'));
  assert.equal(writeTarget(path.join(dir, 'plain.md')), path.join(dir, 'plain.md'));
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `node --test tests/fsutil.test.mjs`
Expected: FAIL with `Cannot find module '.../src/fsutil.mjs'`.

- [ ] **Step 5: Write the implementation**

`src/fsutil.mjs`:

```js
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

/** Deterministic name ordering that does not depend on the locale. */
export function byName(a, b) {
  const x = typeof a === 'string' ? a : a.name;
  const y = typeof b === 'string' ? b : b.name;
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Relative POSIX paths of every regular file under dir, sorted. */
export function listFiles(dir) {
  const out = [];
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(r);
      else if (entry.isFile()) out.push(r);
    }
  };
  walk('');
  return out.sort(byName);
}

/** Content hash of a file, or of a directory tree (relative paths + contents). */
export function hashPath(p) {
  if (fs.statSync(p).isFile()) return sha256(fs.readFileSync(p));
  const h = createHash('sha256');
  for (const rel of listFiles(p)) {
    h.update(rel).update('\0').update(fs.readFileSync(path.join(p, rel))).update('\0');
  }
  return h.digest('hex');
}

export function lstatOrNull(p) {
  return fs.lstatSync(p, { throwIfNoEntry: false }) ?? null;
}

/** True when the symlink at linkPath resolves to target. */
export function linkPointsTo(linkPath, target) {
  return path.resolve(path.dirname(linkPath), fs.readlinkSync(linkPath)) === target;
}

/** Write via temp file + rename so readers never see a partial file. */
export function writeFileAtomic(file, content) {
  const tmp = `${file}.flowkit-tmp-${process.pid}`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
}

/**
 * Path to write when updating a file in place: a symlink to an existing file resolves to
 * its target, so the user's link survives (rename would replace the link with a file).
 */
export function writeTarget(p) {
  const st = lstatOrNull(p);
  return st?.isSymbolicLink() && fs.existsSync(p) ? fs.realpathSync(p) : p;
}

export function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const rel of listFiles(src)) {
    const to = path.join(dest, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(src, rel), to);
  }
}
```

- [ ] **Step 6: Run test to verify it passes**

Run: `node --test tests/fsutil.test.mjs`
Expected: PASS, 6 tests.

- [ ] **Step 7: Commit**

```bash
git add package.json LICENSE .gitignore .gitattributes src/fsutil.mjs tests/helpers.mjs tests/fsutil.test.mjs
git commit -m "chore: scaffold agent-flowkit package and fs utilities"
```

---

### Task 2: Frontmatter parser

**Files:**
- Create: `src/frontmatter.mjs`
- Test: `tests/frontmatter.test.mjs`

**Interfaces:**
- Produces: `parseFrontmatter(text) → { ok: true, data, keys: string[], body: string } | { ok: false, error: string }`. Scalars are strings (matching quotes stripped). A key with an empty value followed by indented lines becomes `string[]` of the trimmed lines. Handles BOM and CRLF.

- [ ] **Step 1: Write the failing test**

`tests/frontmatter.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFrontmatter } from '../src/frontmatter.mjs';

test('parses scalar keys and body', () => {
  const r = parseFrontmatter('---\nname: demo\ndescription: Use when x.\n---\n\n# Body\n');
  assert.equal(r.ok, true);
  assert.equal(r.data.name, 'demo');
  assert.equal(r.data.description, 'Use when x.');
  assert.deepEqual(r.keys, ['name', 'description']);
  assert.equal(r.body, '\n# Body\n');
});

test('strips matching quotes', () => {
  const r = parseFrontmatter(`---\na: "x: y"\nb: 'it''s'\n---\n`);
  assert.equal(r.data.a, 'x: y');
  assert.equal(r.data.b, "it's");
});

test('indented lines under an empty key become an array', () => {
  const r = parseFrontmatter('---\nmetadata:\n  author: me\n  tags: a\n---\nbody');
  assert.deepEqual(r.data.metadata, ['author: me', 'tags: a']);
  assert.equal(r.body, 'body');
});

test('rejects missing frontmatter, duplicate keys, stray indentation', () => {
  assert.equal(parseFrontmatter('# no fm').ok, false);
  assert.match(parseFrontmatter('---\na: 1\na: 2\n---\n').error, /duplicate key "a"/);
  assert.match(parseFrontmatter('---\na: 1\n  b: 2\n---\n').error, /unexpected indented line/);
});

test('handles CRLF line endings', () => {
  const r = parseFrontmatter('---\r\nname: demo\r\n---\r\nbody');
  assert.equal(r.data.name, 'demo');
  assert.equal(r.body, 'body');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/frontmatter.test.mjs`
Expected: FAIL with `Cannot find module '.../src/frontmatter.mjs'`.

- [ ] **Step 3: Write the implementation**

`src/frontmatter.mjs`:

```js
function unquote(value) {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  return value;
}

/**
 * Parse a leading `---` frontmatter block. Supports `key: value` scalars (optionally
 * quoted) and `key:` followed by indented lines, which become an array of trimmed lines.
 * Returns { ok: true, data, keys, body } or { ok: false, error }.
 */
export function parseFrontmatter(text) {
  const src = text.replace(/^\uFEFF/, '');
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(src);
  if (!match) return { ok: false, error: 'missing frontmatter: file must start with a --- block' };
  const data = Object.create(null);
  const keys = [];
  let last = null;
  for (const line of match[1].split(/\r?\n/)) {
    if (line.trim() === '' || /^\s*#/.test(line)) continue;
    if (/^\s/.test(line)) {
      if (last === null || !(data[last] === '' || Array.isArray(data[last]))) {
        return { ok: false, error: `unexpected indented line "${line.trim()}"` };
      }
      if (!Array.isArray(data[last])) data[last] = [];
      data[last].push(line.trim());
      continue;
    }
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!kv) return { ok: false, error: `invalid frontmatter line "${line}"` };
    const [, key, raw] = kv;
    if (key in data) return { ok: false, error: `duplicate key "${key}"` };
    keys.push(key);
    data[key] = unquote(raw.trim());
    last = key;
  }
  return { ok: true, data, keys, body: src.slice(match[0].length) };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/frontmatter.test.mjs`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/frontmatter.mjs tests/frontmatter.test.mjs
git commit -m "feat: add minimal frontmatter parser"
```

---

### Task 3: Skill validator

**Files:**
- Create: `src/validate/common.mjs`
- Create: `src/validate/skills.mjs`
- Test: `tests/validate-skills.test.mjs`

**Interfaces:**
- Consumes: `parseFrontmatter` (Task 2), `byName` (Task 1).
- Produces: `NAME_RE`, `MAX_NAME = 64`, `MAX_DESCRIPTION = 1024`, `TEMPLATE_TOKEN_RE`, `checkName(issues, file, name, expected)`, `checkDescription(issues, file, description)`.
- Produces: `loadSkills(root) → { skills: [{ name, dir (absolute), description }], issues: [{ file, field, message }] }`. Only valid skills appear in `skills`; `file` in issues is relative to `root`.

- [ ] **Step 1: Write the failing test**

`tests/validate-skills.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSkills } from '../src/validate/skills.mjs';
import { makeRepo } from './helpers.mjs';

const skill = (name, description = 'Use when testing.', body = '# Body\n', extra = '') =>
  `---\nname: ${name}\ndescription: ${description}\n${extra}---\n\n${body}`;

const messages = (r) => r.issues.map((i) => `${i.file}: ${i.field}: ${i.message}`);

test('valid repo loads skills sorted by name with no issues', (t) => {
  const r = loadSkills(makeRepo(t));
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.skills.map((s) => s.name), ['demo-skill', 'other-skill']);
});

test('reports a missing skills directory', (t) => {
  const r = loadSkills(makeRepo(t, {
    'skills/demo-skill/SKILL.md': null, 'skills/demo-skill/references/guide.md': null, 'skills/other-skill/SKILL.md': null,
  }));
  assert.deepEqual(messages(r), ['skills: directory: skills/ directory is missing']);
});

test('rejects invalid names and folder mismatch', (t) => {
  const r = loadSkills(makeRepo(t, {
    'skills/Bad_Name/SKILL.md': skill('Bad_Name'),
    'skills/mismatch/SKILL.md': skill('other'),
  }));
  assert.ok(messages(r).includes('skills/Bad_Name/SKILL.md: name: must use lowercase letters, digits, and single hyphens'));
  assert.ok(messages(r).includes('skills/mismatch/SKILL.md: name: must equal "mismatch"'));
  assert.deepEqual(r.skills.map((s) => s.name), ['demo-skill', 'other-skill']);
});

test('rejects long descriptions, unknown keys, long bodies, tokens, missing references', (t) => {
  const r = loadSkills(makeRepo(t, {
    'skills/long-desc/SKILL.md': skill('long-desc', 'x'.repeat(1025)),
    'skills/extra-key/SKILL.md': skill('extra-key', 'Use when x.', '# B\n', 'tools: all\n'),
    'skills/long-body/SKILL.md': skill('long-body', 'Use when x.', 'line\n'.repeat(501)),
    'skills/token/SKILL.md': skill('token', 'Use when x.', 'Hello {{name}}\n'),
    'skills/bad-ref/SKILL.md': skill('bad-ref', 'Use when x.', 'Read `references/nope.md`.\n'),
  }));
  const m = messages(r);
  assert.ok(m.includes('skills/long-desc/SKILL.md: description: must be at most 1024 characters'));
  assert.ok(m.includes('skills/extra-key/SKILL.md: tools: unknown frontmatter key'));
  assert.ok(m.includes('skills/long-body/SKILL.md: body: has 502 lines; limit is 500'));
  assert.ok(m.includes('skills/token/SKILL.md: body: contains an unresolved template token'));
  assert.ok(m.includes('skills/bad-ref/SKILL.md: body: references missing file references/nope.md'));
});

test('reports a directory without SKILL.md', (t) => {
  const r = loadSkills(makeRepo(t, { 'skills/empty/README.md': 'x' }));
  assert.ok(messages(r).includes('skills/empty/SKILL.md: file: SKILL.md is missing'));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/validate-skills.test.mjs`
Expected: FAIL with `Cannot find module '.../src/validate/skills.mjs'`.

- [ ] **Step 3: Write the shared checks**

`src/validate/common.mjs`:

```js
export const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MAX_NAME = 64;
export const MAX_DESCRIPTION = 1024;
export const TEMPLATE_TOKEN_RE = /\{\{[^{}\n]*\}\}/;

/** Push name issues: string, ≤ 64 chars, lowercase/digits/single hyphens, equals expected. */
export function checkName(issues, file, name, expected) {
  if (typeof name !== 'string' || name === '') {
    issues.push({ file, field: 'name', message: 'is required' });
    return;
  }
  if (name.length > MAX_NAME) issues.push({ file, field: 'name', message: `must be at most ${MAX_NAME} characters` });
  if (!NAME_RE.test(name)) {
    issues.push({ file, field: 'name', message: 'must use lowercase letters, digits, and single hyphens' });
  }
  if (name !== expected) issues.push({ file, field: 'name', message: `must equal "${expected}"` });
}

/** Push description issues: one-line string, non-empty, ≤ 1024 chars. */
export function checkDescription(issues, file, description) {
  if (typeof description !== 'string' || description.trim() === '') {
    issues.push({ file, field: 'description', message: 'must be a non-empty one-line string' });
    return;
  }
  if (description.length > MAX_DESCRIPTION) {
    issues.push({ file, field: 'description', message: `must be at most ${MAX_DESCRIPTION} characters` });
  }
}
```

- [ ] **Step 4: Write the skill loader**

`src/validate/skills.mjs`:

```js
import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from '../frontmatter.mjs';
import { byName } from '../fsutil.mjs';
import { checkName, checkDescription, TEMPLATE_TOKEN_RE } from './common.mjs';

export const SKILL_KEYS = new Set(['name', 'description', 'whenToUse', 'metadata', 'license']);
export const MAX_SKILL_BODY_LINES = 500;
const REFERENCE_RE = /(?:\]\(|`)(references\/[^)`\s#]+)/g;

/** Load and validate skills/<name>/SKILL.md. Returns { skills, issues }. */
export function loadSkills(root) {
  const skillsDir = path.join(root, 'skills');
  const skills = [];
  const issues = [];
  if (!fs.existsSync(skillsDir)) {
    return { skills, issues: [{ file: 'skills', field: 'directory', message: 'skills/ directory is missing' }] };
  }
  for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true }).sort(byName)) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(skillsDir, entry.name);
    const rel = `skills/${entry.name}/SKILL.md`;
    const file = path.join(dir, 'SKILL.md');
    if (!fs.existsSync(file)) {
      issues.push({ file: rel, field: 'file', message: 'SKILL.md is missing' });
      continue;
    }
    const before = issues.length;
    const fm = parseFrontmatter(fs.readFileSync(file, 'utf8'));
    if (!fm.ok) {
      issues.push({ file: rel, field: 'frontmatter', message: fm.error });
      continue;
    }
    const { data, keys, body } = fm;
    for (const key of keys) {
      if (!SKILL_KEYS.has(key)) issues.push({ file: rel, field: key, message: 'unknown frontmatter key' });
    }
    checkName(issues, rel, data.name, entry.name);
    checkDescription(issues, rel, data.description);
    const lines = body.replace(/\r?\n$/, '').split(/\r?\n/).length;
    if (lines > MAX_SKILL_BODY_LINES) {
      issues.push({ file: rel, field: 'body', message: `has ${lines} lines; limit is ${MAX_SKILL_BODY_LINES}` });
    }
    if (TEMPLATE_TOKEN_RE.test(body)) {
      issues.push({ file: rel, field: 'body', message: 'contains an unresolved template token' });
    }
    for (const [, ref] of body.matchAll(REFERENCE_RE)) {
      if (!fs.existsSync(path.join(dir, ref))) {
        issues.push({ file: rel, field: 'body', message: `references missing file ${ref}` });
      }
    }
    if (issues.length === before) skills.push({ name: data.name, dir, description: data.description });
  }
  return { skills, issues };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `node --test tests/validate-skills.test.mjs`
Expected: PASS, 5 tests.

- [ ] **Step 6: Commit**

```bash
git add src/validate/common.mjs src/validate/skills.mjs tests/validate-skills.test.mjs
git commit -m "feat: validate canonical skills"
```

---

### Task 4: Agent validator (strict pilot-board shape)

**Files:**
- Create: `src/validate/agents.mjs`
- Test: `tests/validate-agents.test.mjs`

**Interfaces:**
- Consumes: `parseFrontmatter`, `byName`, `checkName`, `checkDescription`.
- Produces: `MAX_AGENT_BODY_BYTES = 16384`; `loadAgents(root) → { agents: [{ name, file (absolute), description, body, content }], issues }` (`content` is the raw file text, which pilot-board receives verbatim). Non-`.md` files in `agents/` (for example the future `agents.meta.json`) are ignored here; Plan 3 validates meta.

- [ ] **Step 1: Write the failing test**

`tests/validate-agents.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAgents } from '../src/validate/agents.mjs';
import { makeRepo } from './helpers.mjs';

const messages = (r) => r.issues.map((i) => `${i.file}: ${i.field}: ${i.message}`);

test('valid agent loads', (t) => {
  const r = loadAgents(makeRepo(t));
  assert.deepEqual(r.issues, []);
  assert.equal(r.agents.length, 1);
  assert.equal(r.agents[0].name, 'demo-agent');
  assert.equal(r.agents[0].description, 'Fixture agent used by tests.');
  assert.equal(r.agents[0].content, '---\nname: demo-agent\ndescription: Fixture agent used by tests.\n---\n\nYou are a fixture agent.\n');
});

test('rejects extra frontmatter keys (pilot-board strict shape)', (t) => {
  const r = loadAgents(makeRepo(t, {
    'agents/extra.md': '---\nname: extra\ndescription: d\nmodel: opus\n---\nbody\n',
  }));
  assert.ok(messages(r).includes('agents/extra.md: model: only name and description are allowed in agent frontmatter'));
});

test('rejects name mismatch, missing or multi-line description, empty body', (t) => {
  const r = loadAgents(makeRepo(t, {
    'agents/mismatch.md': '---\nname: other\ndescription: d\n---\nbody\n',
    'agents/no-desc.md': '---\nname: no-desc\n---\nbody\n',
    'agents/multi.md': '---\nname: multi\ndescription:\n  line one\n  line two\n---\nbody\n',
    'agents/empty.md': '---\nname: empty\ndescription: d\n---\n\n',
  }));
  const m = messages(r);
  assert.ok(m.includes('agents/mismatch.md: name: must equal "mismatch"'));
  assert.ok(m.includes('agents/no-desc.md: description: must be a non-empty one-line string'));
  assert.ok(m.includes('agents/multi.md: description: must be a non-empty one-line string'));
  assert.ok(m.includes('agents/empty.md: body: must not be empty'));
});

test('rejects bodies over 16 KB', (t) => {
  const r = loadAgents(makeRepo(t, {
    'agents/big.md': `---\nname: big\ndescription: d\n---\n${'x'.repeat(16 * 1024 + 1)}`,
  }));
  assert.ok(messages(r).includes('agents/big.md: body: is 16385 bytes; limit is 16384'));
});

test('ignores non-markdown files', (t) => {
  const r = loadAgents(makeRepo(t, { 'agents/agents.meta.json': '{}' }));
  assert.deepEqual(r.issues, []);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/validate-agents.test.mjs`
Expected: FAIL with `Cannot find module '.../src/validate/agents.mjs'`.

- [ ] **Step 3: Write the implementation**

`src/validate/agents.mjs`:

```js
import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from '../frontmatter.mjs';
import { byName } from '../fsutil.mjs';
import { checkName, checkDescription } from './common.mjs';

export const MAX_AGENT_BODY_BYTES = 16 * 1024;
const AGENT_KEYS = ['name', 'description'];

/**
 * Load and validate agents/<name>.md in the strict dsh-pilot-board shape.
 * Returns { agents: [{ name, file, description, body, content }], issues } where content is the raw file text.
 */
export function loadAgents(root) {
  const agentsDir = path.join(root, 'agents');
  const agents = [];
  const issues = [];
  if (!fs.existsSync(agentsDir)) {
    return { agents, issues: [{ file: 'agents', field: 'directory', message: 'agents/ directory is missing' }] };
  }
  for (const entry of fs.readdirSync(agentsDir, { withFileTypes: true }).sort(byName)) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    const rel = `agents/${entry.name}`;
    const file = path.join(agentsDir, entry.name);
    const before = issues.length;
    const content = fs.readFileSync(file, 'utf8');
    const fm = parseFrontmatter(content);
    if (!fm.ok) {
      issues.push({ file: rel, field: 'frontmatter', message: fm.error });
      continue;
    }
    const { data, keys, body } = fm;
    for (const key of keys) {
      if (!AGENT_KEYS.includes(key)) {
        issues.push({ file: rel, field: key, message: 'only name and description are allowed in agent frontmatter' });
      }
    }
    checkName(issues, rel, data.name, entry.name.slice(0, -'.md'.length));
    checkDescription(issues, rel, data.description);
    const bytes = Buffer.byteLength(body, 'utf8');
    if (body.trim() === '') issues.push({ file: rel, field: 'body', message: 'must not be empty' });
    if (bytes > MAX_AGENT_BODY_BYTES) {
      issues.push({ file: rel, field: 'body', message: `is ${bytes} bytes; limit is ${MAX_AGENT_BODY_BYTES}` });
    }
    if (issues.length === before) agents.push({ name: data.name, file, description: data.description, body, content });
  }
  return { agents, issues };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/validate-agents.test.mjs`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/validate/agents.mjs tests/validate-agents.test.mjs
git commit -m "feat: validate canonical agents in pilot-board strict shape"
```

---

### Task 5: Rule compilation and validation

**Files:**
- Create: `src/rules/compile.mjs`
- Create: `src/validate/rules.mjs`
- Test: `tests/rules-compile.test.mjs`

**Interfaces:**
- Produces: `START_MARKER = '<!-- flowkit:start -->'`, `END_MARKER = '<!-- flowkit:end -->'`, `compileRules(rules: [{ content }]) → string` (no trailing newline).
- Produces: `MAX_RULES_BLOCK_BYTES = 8192`; `loadRules(root) → { rules: [{ name, content }], block: string|null, issues }`. `block` is `null` whenever there are per-file issues.

- [ ] **Step 1: Write the failing test**

`tests/rules-compile.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRules } from '../src/validate/rules.mjs';
import { compileRules } from '../src/rules/compile.mjs';
import { makeRepo } from './helpers.mjs';

const messages = (r) => r.issues.map((i) => `${i.file}: ${i.field}: ${i.message}`);

test('compileRules wraps trimmed rules in markers, in order', () => {
  const block = compileRules([{ content: '# A\n\nx\n' }, { content: '\n# B\n' }]);
  assert.equal(block, '<!-- flowkit:start -->\n# A\n\nx\n\n# B\n<!-- flowkit:end -->');
});

test('loadRules compiles rules in filename order', (t) => {
  const r = loadRules(makeRepo(t, { 'rules/05-mid.md': '# Mid\n' }));
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.rules.map((x) => x.name), ['00-core.md', '05-mid.md', '10-extra.md']);
  assert.ok(r.block.indexOf('# Core') < r.block.indexOf('# Mid'));
  assert.ok(r.block.indexOf('# Mid') < r.block.indexOf('# Extra'));
});

test('rejects empty rules, template tokens, and marker text', (t) => {
  const r = loadRules(makeRepo(t, {
    'rules/20-empty.md': '  \n',
    'rules/30-token.md': 'Hi {{user}}\n',
    'rules/40-marker.md': 'see <!-- flowkit:end -->\n',
  }));
  const m = messages(r);
  assert.ok(m.includes('rules/20-empty.md: content: must not be empty'));
  assert.ok(m.includes('rules/30-token.md: content: contains an unresolved template token'));
  assert.ok(m.includes('rules/40-marker.md: content: must not contain flowkit block markers'));
  assert.equal(r.block, null);
});

test('rejects a compiled block over 8 KB', (t) => {
  const r = loadRules(makeRepo(t, { 'rules/99-big.md': 'x'.repeat(8 * 1024) }));
  assert.equal(r.issues.length, 1);
  assert.match(messages(r)[0], /^rules: compiled: block is \d+ bytes; limit is 8192$/);
});

test('reports missing or empty rules directory', (t) => {
  const r = loadRules(makeRepo(t, { 'rules/00-core.md': null, 'rules/10-extra.md': null, 'rules/readme.txt': 'x' }));
  assert.deepEqual(messages(r), ['rules: directory: must contain at least one .md file']);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/rules-compile.test.mjs`
Expected: FAIL with `Cannot find module '.../src/validate/rules.mjs'`.

- [ ] **Step 3: Write the compiler**

`src/rules/compile.mjs`:

```js
export const START_MARKER = '<!-- flowkit:start -->';
export const END_MARKER = '<!-- flowkit:end -->';

/** Concatenate rules (already in filename order) into one marker-wrapped block, no trailing newline. */
export function compileRules(rules) {
  return [START_MARKER, rules.map((r) => r.content.trim()).join('\n\n'), END_MARKER].join('\n');
}
```

- [ ] **Step 4: Write the rules loader**

`src/validate/rules.mjs`:

```js
import fs from 'node:fs';
import path from 'node:path';
import { byName } from '../fsutil.mjs';
import { compileRules } from '../rules/compile.mjs';
import { TEMPLATE_TOKEN_RE } from './common.mjs';

export const MAX_RULES_BLOCK_BYTES = 8 * 1024;

/** Load rules/*.md in filename order, validate, and compile. Returns { rules, block, issues }. */
export function loadRules(root) {
  const rulesDir = path.join(root, 'rules');
  const issues = [];
  if (!fs.existsSync(rulesDir)) {
    return { rules: [], block: null, issues: [{ file: 'rules', field: 'directory', message: 'rules/ directory is missing' }] };
  }
  const names = fs.readdirSync(rulesDir).filter((n) => n.endsWith('.md')).sort(byName);
  if (names.length === 0) issues.push({ file: 'rules', field: 'directory', message: 'must contain at least one .md file' });
  const rules = names.map((name) => ({ name, content: fs.readFileSync(path.join(rulesDir, name), 'utf8') }));
  for (const rule of rules) {
    const rel = `rules/${rule.name}`;
    if (rule.content.trim() === '') issues.push({ file: rel, field: 'content', message: 'must not be empty' });
    if (TEMPLATE_TOKEN_RE.test(rule.content)) {
      issues.push({ file: rel, field: 'content', message: 'contains an unresolved template token' });
    }
    if (/flowkit:(start|end)/.test(rule.content)) {
      issues.push({ file: rel, field: 'content', message: 'must not contain flowkit block markers' });
    }
  }
  if (issues.length > 0) return { rules, block: null, issues };
  const block = compileRules(rules);
  const bytes = Buffer.byteLength(block, 'utf8');
  if (bytes > MAX_RULES_BLOCK_BYTES) {
    issues.push({ file: 'rules', field: 'compiled', message: `block is ${bytes} bytes; limit is ${MAX_RULES_BLOCK_BYTES}` });
  }
  return { rules, block, issues };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `node --test tests/rules-compile.test.mjs`
Expected: PASS, 5 tests.

- [ ] **Step 6: Commit**

```bash
git add src/rules/compile.mjs src/validate/rules.mjs tests/rules-compile.test.mjs
git commit -m "feat: compile and validate rules into a marked block"
```

---

### Task 6: Fence-aware managed block patching

**Files:**
- Create: `src/rules/block.mjs`
- Test: `tests/rules-block.test.mjs`

**Interfaces:**
- Consumes: `START_MARKER`, `END_MARKER`.
- Produces:
  - `inspectBlock(text) → { status: 'none' } | { status: 'one', block: { start, end } } | { status: 'conflict', message }`
  - `upsertBlock(text|null, block) → { text, sep }`; `sep` is the separator inserted before a new block (`''`, `'\n'`, or `'\n\n'`), or `null` when an existing block was replaced. Throws on conflicting markers.
  - `removeBlock(text, sep) → string`, the exact inverse of an insert with that `sep`.
  - `currentBlock(text) → string|null`.

- [ ] **Step 1: Write the failing test**

`tests/rules-block.test.mjs`:

````js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectBlock, upsertBlock, removeBlock, currentBlock } from '../src/rules/block.mjs';

const BLOCK = '<!-- flowkit:start -->\nrules v1\n<!-- flowkit:end -->';
const BLOCK2 = '<!-- flowkit:start -->\nrules v2\n<!-- flowkit:end -->';

test('inspectBlock finds none, one, and conflicts', () => {
  assert.equal(inspectBlock('# Title\n').status, 'none');
  const one = inspectBlock(`a\n${BLOCK}\nb\n`);
  assert.equal(one.status, 'one');
  assert.equal(`a\n${BLOCK}\nb\n`.slice(one.block.start, one.block.end), BLOCK);
  assert.match(inspectBlock(`${BLOCK}\n${BLOCK}\n`).message, /found 2 flowkit blocks/);
  assert.match(inspectBlock('<!-- flowkit:start -->\nx\n').message, /unclosed/);
  assert.match(inspectBlock('<!-- flowkit:end -->\n').message, /without start/);
  assert.match(inspectBlock('<!-- flowkit:start -->\n<!-- flowkit:start -->\n').message, /nested/);
});

test('markers inside code fences are ignored', () => {
  const text = `# Doc\n\n\`\`\`md\n${BLOCK}\n\`\`\`\n\n~~~~\n<!-- flowkit:start -->\n~~~~\n`;
  assert.equal(inspectBlock(text).status, 'none');
  const withReal = `${text}\n${BLOCK}\n`;
  assert.equal(currentBlock(withReal), BLOCK);
});

test('upsertBlock creates, appends with separator, and replaces in place', () => {
  assert.deepEqual(upsertBlock(null, BLOCK), { text: `${BLOCK}\n`, sep: '' });
  assert.deepEqual(upsertBlock('', BLOCK), { text: `${BLOCK}\n`, sep: '' });
  assert.deepEqual(upsertBlock('mine\n', BLOCK), { text: `mine\n\n${BLOCK}\n`, sep: '\n' });
  assert.deepEqual(upsertBlock('mine', BLOCK), { text: `mine\n\n${BLOCK}\n`, sep: '\n\n' });
  const replaced = upsertBlock(`top\n${BLOCK}\nbottom`, BLOCK2);
  assert.deepEqual(replaced, { text: `top\n${BLOCK2}\nbottom`, sep: null });
  assert.throws(() => upsertBlock(`${BLOCK}\n${BLOCK}`, BLOCK2), /found 2 flowkit blocks/);
});

test('removeBlock restores the original bytes after upsert', () => {
  for (const original of ['', 'mine\n', 'mine', '# A\r\n\r\ntext\r\n', '```\n<!-- flowkit:start -->\n```\n']) {
    const { text, sep } = upsertBlock(original, BLOCK);
    const updated = upsertBlock(text, BLOCK2).text;
    assert.equal(removeBlock(updated, sep), original, JSON.stringify(original));
  }
});

test('removeBlock without a block returns text unchanged', () => {
  assert.equal(removeBlock('plain\n', '\n'), 'plain\n');
});
````

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/rules-block.test.mjs`
Expected: FAIL with `Cannot find module '.../src/rules/block.mjs'`.

- [ ] **Step 3: Write the implementation**

`src/rules/block.mjs`:

```js
import { START_MARKER, END_MARKER } from './compile.mjs';

/**
 * Locate flowkit-managed blocks outside Markdown code fences.
 * Returns { status: 'none' } | { status: 'one', block: { start, end } } | { status: 'conflict', message }.
 * start/end are character offsets: start of the start-marker line, end of the end-marker text.
 */
export function inspectBlock(text) {
  const blocks = [];
  let fence = null;
  let open = null;
  let offset = 0;
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\r$/, '');
    const lineStart = offset;
    offset += lines[i].length + 1;
    const trimmed = line.trim();
    const fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (fenceMatch && fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length && /^[`~]+$/.test(trimmed)) {
        fence = null;
      }
      continue;
    }
    if (fenceMatch) {
      fence = fenceMatch[1];
      continue;
    }
    if (trimmed === START_MARKER) {
      if (open) return { status: 'conflict', message: `nested flowkit:start marker on line ${i + 1}` };
      open = { start: lineStart };
    } else if (trimmed === END_MARKER) {
      if (!open) return { status: 'conflict', message: `flowkit:end marker without start on line ${i + 1}` };
      blocks.push({ start: open.start, end: lineStart + line.length });
      open = null;
    }
  }
  if (open) return { status: 'conflict', message: 'unclosed flowkit:start marker' };
  if (blocks.length > 1) return { status: 'conflict', message: `found ${blocks.length} flowkit blocks; expected one` };
  if (blocks.length === 0) return { status: 'none' };
  return { status: 'one', block: blocks[0] };
}

/**
 * Insert or replace the managed block. `text` is null when the file does not exist.
 * Returns { text, sep } where sep is the separator inserted before a new block (null when replaced).
 * Throws on conflicting markers.
 */
export function upsertBlock(text, block) {
  if (text === null) return { text: `${block}\n`, sep: '' };
  const found = inspectBlock(text);
  if (found.status === 'conflict') throw new Error(found.message);
  if (found.status === 'one') {
    return { text: text.slice(0, found.block.start) + block + text.slice(found.block.end), sep: null };
  }
  const sep = text === '' ? '' : text.endsWith('\n') ? '\n' : '\n\n';
  return { text: `${text}${sep}${block}\n`, sep };
}

/** Remove the managed block plus its trailing newline and the separator recorded at insert time. */
export function removeBlock(text, sep) {
  const found = inspectBlock(text);
  if (found.status !== 'one') return text;
  let { start, end } = found.block;
  if (text.startsWith('\r\n', end)) end += 2;
  else if (text[end] === '\n') end += 1;
  if (sep && text.slice(start - sep.length, start) === sep) start -= sep.length;
  return text.slice(0, start) + text.slice(end);
}

/** Text of the current managed block, or null. */
export function currentBlock(text) {
  const found = inspectBlock(text);
  return found.status === 'one' ? text.slice(found.block.start, found.block.end) : null;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/rules-block.test.mjs`
Expected: PASS, 5 tests. The round-trip test covers empty files, missing trailing newlines, CRLF files, and fenced markers.

- [ ] **Step 5: Commit**

```bash
git add src/rules/block.mjs tests/rules-block.test.mjs
git commit -m "feat: fence-aware managed block insert, replace, and remove"
```

---

### Task 7: Repository loader

**Files:**
- Create: `src/repo.mjs`
- Test: `tests/repo.test.mjs`

**Interfaces:**
- Consumes: `loadSkills`, `loadAgents`, `loadRules`.
- Produces: `loadRepo(sourceRoot) → { root (realpath), skills, agents, rules, rulesBlock, issues }`; `formatIssue(issue) → "file: field: message"`.

- [ ] **Step 1: Write the failing test**

`tests/repo.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRepo, formatIssue } from '../src/repo.mjs';
import { makeRepo } from './helpers.mjs';

test('loadRepo returns all assets and the compiled block', (t) => {
  const repo = loadRepo(makeRepo(t));
  assert.deepEqual(repo.issues, []);
  assert.deepEqual(repo.skills.map((s) => s.name), ['demo-skill', 'other-skill']);
  assert.deepEqual(repo.agents.map((a) => a.name), ['demo-agent']);
  assert.match(repo.rulesBlock, /^<!-- flowkit:start -->\n# Core/);
});

test('loadRepo aggregates issues from every asset kind', (t) => {
  const repo = loadRepo(makeRepo(t, {
    'skills/bad/SKILL.md': '# no frontmatter',
    'agents/x.md': '---\nname: y\ndescription: d\n---\nbody\n',
    'rules/50-empty.md': '',
  }));
  assert.deepEqual(repo.issues.map(formatIssue), [
    'skills/bad/SKILL.md: frontmatter: missing frontmatter: file must start with a --- block',
    'agents/x.md: name: must equal "x"',
    'rules/50-empty.md: content: must not be empty',
  ]);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/repo.test.mjs`
Expected: FAIL with `Cannot find module '.../src/repo.mjs'`.

- [ ] **Step 3: Write the implementation**

`src/repo.mjs`:

```js
import fs from 'node:fs';
import { loadSkills } from './validate/skills.mjs';
import { loadAgents } from './validate/agents.mjs';
import { loadRules } from './validate/rules.mjs';

/** Load and validate all canonical assets under sourceRoot. */
export function loadRepo(sourceRoot) {
  const root = fs.realpathSync(sourceRoot);
  const s = loadSkills(root);
  const a = loadAgents(root);
  const r = loadRules(root);
  return {
    root,
    skills: s.skills,
    agents: a.agents,
    rules: r.rules,
    rulesBlock: r.block,
    issues: [...s.issues, ...a.issues, ...r.issues],
  };
}

export function formatIssue(issue) {
  return `${issue.file}: ${issue.field}: ${issue.message}`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/repo.test.mjs`
Expected: PASS, 2 tests.

- [ ] **Step 5: Commit**

```bash
git add src/repo.mjs tests/repo.test.mjs
git commit -m "feat: load and validate the canonical asset repo"
```

---

### Task 8: Selection (selective install)

**Files:**
- Create: `src/errors.mjs`
- Create: `src/select.mjs`
- Test: `tests/select.test.mjs`

**Interfaces:**
- Consumes: `compileRules` (Task 5), `loadRepo` (Task 7, tests only).
- Produces: `class FlowkitError(message, exitCode = 1)`.
- Produces: `KINDS` (`{ skills, agents, rules }` → name accessor; rule names are filenames), `selectorProblem(selector) → string|null`, `validateSelect(select) → string[]`, `parseSelectFlag(kind, value) → true|false|{include}|{exclude}` (throws a usage `FlowkitError`), `applySelection(repo, select = {}, { strictKinds = [] }) → { repo, warnings }`. The returned repo is a filtered copy whose `rulesBlock` is recompiled from the selected rules, or `null` when none are selected.

Selector forms (spec §6.6): `true` or absent = all; `false` = none; `{ "include": [...] }` = only these (future items not installed); `{ "exclude": [...] }` = all but these (future items installed).

- [ ] **Step 1: Write the failing test**

`tests/select.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRepo } from '../src/repo.mjs';
import { applySelection, parseSelectFlag, validateSelect } from '../src/select.mjs';
import { makeRepo } from './helpers.mjs';

const names = (repo) => ({
  skills: repo.skills.map((s) => s.name),
  agents: repo.agents.map((a) => a.name),
  rules: repo.rules.map((r) => r.name),
});

test('no selection keeps everything', (t) => {
  const repo = loadRepo(makeRepo(t));
  const { repo: out, warnings } = applySelection(repo, {});
  assert.deepEqual(names(out), names(repo));
  assert.equal(out.rulesBlock, repo.rulesBlock);
  assert.deepEqual(warnings, []);
});

test('true, false, include, and exclude selectors', (t) => {
  const repo = loadRepo(makeRepo(t));
  const { repo: out } = applySelection(repo, {
    skills: { exclude: ['other-skill'] },
    agents: false,
    rules: { include: ['10-extra.md'] },
  });
  assert.deepEqual(names(out), { skills: ['demo-skill'], agents: [], rules: ['10-extra.md'] });
  assert.equal(out.rulesBlock, '<!-- flowkit:start -->\n# Extra\n\nDelegate politely.\n<!-- flowkit:end -->');
  assert.deepEqual(names(repo).skills, ['demo-skill', 'other-skill'], 'input repo is not mutated');
});

test('no selected rules means no rules block', (t) => {
  const { repo } = applySelection(loadRepo(makeRepo(t)), { rules: false });
  assert.equal(repo.rulesBlock, null);
});

test('unknown names warn from config and fail from flags', (t) => {
  const repo = loadRepo(makeRepo(t));
  const { warnings } = applySelection(repo, { skills: { include: ['demo-skill', 'gone'] } });
  assert.deepEqual(warnings, ['select.skills: "gone" does not exist (known: demo-skill, other-skill); ignored']);
  assert.throws(
    () => applySelection(repo, { agents: { include: ['typo'] } }, { strictKinds: ['agents'] }),
    (e) => e.exitCode === 2 && /select\.agents: "typo" does not exist/.test(e.message),
  );
});

test('parseSelectFlag forms', () => {
  assert.equal(parseSelectFlag('skills', 'all'), true);
  assert.equal(parseSelectFlag('skills', 'none'), false);
  assert.deepEqual(parseSelectFlag('skills', 'a, b'), { include: ['a', 'b'] });
  assert.deepEqual(parseSelectFlag('skills', '-a,-b'), { exclude: ['a', 'b'] });
  assert.throws(() => parseSelectFlag('skills', 'a,-b'), /cannot mix/);
  assert.throws(() => parseSelectFlag('rules', ' , '), /needs all, none/);
});

test('validateSelect reports malformed selectors', () => {
  assert.deepEqual(validateSelect(undefined), []);
  assert.deepEqual(validateSelect({ skills: true, agents: { include: ['x'] }, rules: { exclude: [] } }), []);
  assert.deepEqual(validateSelect({ plugins: true }), ['select.plugins: unknown kind (expected skills, agents, rules)']);
  assert.deepEqual(validateSelect({ skills: { include: ['a'], exclude: ['b'] } }), [
    'select.skills: must have exactly one key: "include" or "exclude"',
  ]);
  assert.deepEqual(validateSelect({ agents: { include: [1] } }), ['select.agents: "include" must be an array of names']);
  assert.deepEqual(validateSelect({ rules: 'all' }), [
    'select.rules: must be true, false, { "include": [...] }, or { "exclude": [...] }',
  ]);
  assert.deepEqual(validateSelect([]), ['select must be an object']);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/select.test.mjs`
Expected: FAIL with `Cannot find module '.../src/select.mjs'`.

- [ ] **Step 3: Write the error type**

`src/errors.mjs`:

```js
/** Expected, user-facing failure. exitCode 1 = operational error, 2 = usage error. */
export class FlowkitError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.name = 'FlowkitError';
    this.exitCode = exitCode;
  }
}
```

- [ ] **Step 4: Write the selection module**

`src/select.mjs`:

```js
import { FlowkitError } from './errors.mjs';
import { compileRules } from './rules/compile.mjs';

/** Selectable asset kinds and how to read an item's selectable name. */
export const KINDS = {
  skills: (s) => s.name,
  agents: (a) => a.name,
  rules: (r) => r.name,
};

/**
 * Selector forms (spec §6.6): true | false | { include: string[] } | { exclude: string[] }.
 * Returns a problem string, or null when the selector is well-formed.
 */
export function selectorProblem(selector) {
  if (selector === true || selector === false) return null;
  if (selector === null || typeof selector !== 'object' || Array.isArray(selector)) {
    return 'must be true, false, { "include": [...] }, or { "exclude": [...] }';
  }
  const keys = Object.keys(selector);
  if (keys.length !== 1 || !['include', 'exclude'].includes(keys[0])) {
    return 'must have exactly one key: "include" or "exclude"';
  }
  const names = selector[keys[0]];
  if (!Array.isArray(names) || !names.every((n) => typeof n === 'string' && n !== '')) {
    return `"${keys[0]}" must be an array of names`;
  }
  return null;
}

/** Validate a config `select` object. Returns problem strings. */
export function validateSelect(select) {
  if (select === undefined) return [];
  if (select === null || typeof select !== 'object' || Array.isArray(select)) return ['select must be an object'];
  const problems = [];
  for (const [kind, selector] of Object.entries(select)) {
    if (!(kind in KINDS)) problems.push(`select.${kind}: unknown kind (expected ${Object.keys(KINDS).join(', ')})`);
    else {
      const problem = selectorProblem(selector);
      if (problem) problems.push(`select.${kind}: ${problem}`);
    }
  }
  return problems;
}

/** Parse --skills/--agents/--rules: all | none | a,b | -a,-b. Throws a usage FlowkitError. */
export function parseSelectFlag(kind, value) {
  if (value === 'all') return true;
  if (value === 'none') return false;
  const parts = value.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) throw new FlowkitError(`--${kind} needs all, none, or a comma list of names`, 2);
  const excluded = parts.filter((p) => p.startsWith('-'));
  if (excluded.length > 0 && excluded.length < parts.length) {
    throw new FlowkitError(`--${kind} cannot mix included and -excluded names`, 2);
  }
  return excluded.length > 0 ? { exclude: excluded.map((p) => p.slice(1)) } : { include: parts };
}

function isSelected(selector, name) {
  if (selector === undefined || selector === true) return true;
  if (selector === false) return false;
  return 'include' in selector ? selector.include.includes(name) : !selector.exclude.includes(name);
}

/**
 * Filter a loaded repo by `select`. Unknown names warn, except for kinds listed in
 * `strictKinds` (names from CLI flags), where they are a usage error.
 * Returns { repo, warnings }; repo.rulesBlock is null when no rules are selected.
 */
export function applySelection(repo, select = {}, { strictKinds = [] } = {}) {
  const warnings = [];
  const filtered = { ...repo };
  for (const [kind, nameOf] of Object.entries(KINDS)) {
    const selector = select[kind];
    const known = new Set(repo[kind].map(nameOf));
    const listed = selector && typeof selector === 'object' ? selector.include ?? selector.exclude : [];
    for (const name of listed) {
      if (known.has(name)) continue;
      const message = `select.${kind}: "${name}" does not exist (known: ${[...known].join(', ') || 'none'})`;
      if (strictKinds.includes(kind)) throw new FlowkitError(message, 2);
      warnings.push(`${message}; ignored`);
    }
    filtered[kind] = repo[kind].filter((item) => isSelected(selector, nameOf(item)));
  }
  filtered.rulesBlock = filtered.rules.length > 0 ? compileRules(filtered.rules) : null;
  return { repo: filtered, warnings };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `node --test tests/select.test.mjs`
Expected: PASS, 6 tests.

- [ ] **Step 6: Commit**

```bash
git add src/errors.mjs src/select.mjs tests/select.test.mjs
git commit -m "feat: selection of skills, agents, and rules"
```

---

### Task 9: State and config store

**Files:**
- Create: `src/state.mjs`
- Test: `tests/state.test.mjs`

**Interfaces:**
- Consumes: `writeFileAtomic`, `validateSelect`.
- Produces: `MODES = ['symlink', 'copy']`, `flowkitDir(root)`, `loadState(root) → { version: 1, entries, dirs }`, `saveState(root, state)` (an empty state deletes `state.json` and an empty `.flowkit/`), `findEntry(state, dest) → entry|null`, `putEntry(state, entry)`, `dropEntry(state, dest)`, `loadConfig(root) → { version?, targets?: 'all'|string[], mode?: 'symlink'|'copy', select? }`. Both loaders throw an `Error` whose message starts with the file path for invalid JSON, a non-object, or invalid content.
- Entry shapes (dest is POSIX, relative to the scope root): `{ kind: 'link', dest, src }`, `{ kind: 'copy', dest, src, hash }`, `{ kind: 'file', dest, hash }`, `{ kind: 'block', dest, hash, sep, createdFile }`.

- [ ] **Step 1: Write the failing test**

`tests/state.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadState, saveState, findEntry, putEntry, dropEntry, loadConfig } from '../src/state.mjs';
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
  assert.equal(findEntry(loaded, 'a.md').hash, '2');
  assert.equal(findEntry(loaded, 'b.md'), null);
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/state.test.mjs`
Expected: FAIL with `Cannot find module '.../src/state.mjs'`.

- [ ] **Step 3: Write the implementation**

`src/state.mjs`:

```js
import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from './fsutil.mjs';
import { validateSelect } from './select.mjs';

export const MODES = ['symlink', 'copy'];

export function flowkitDir(root) {
  return path.join(root, '.flowkit');
}

function emptyState() {
  return { version: 1, entries: [], dirs: [] };
}

/** Parse a JSON object file; errors name the file. */
function readJsonObject(file) {
  let value;
  try {
    value = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file}: invalid JSON: ${error.message}`);
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${file}: must contain a JSON object`);
  }
  return value;
}

/**
 * State lists everything flowkit created under `root`:
 *  entries: { kind: 'link', dest, src } | { kind: 'copy', dest, src, hash } | { kind: 'file', dest, hash }
 *         | { kind: 'block', dest, hash, sep, createdFile }   (dest is POSIX, relative to root)
 *  dirs: directories flowkit created, in creation order (POSIX, relative to root)
 */
export function loadState(root) {
  const file = path.join(flowkitDir(root), 'state.json');
  if (!fs.existsSync(file)) return emptyState();
  const state = readJsonObject(file);
  if (state.version !== 1 || !Array.isArray(state.entries) || !Array.isArray(state.dirs)) {
    throw new Error(`${file}: unsupported or corrupt state file`);
  }
  return state;
}

/** Persist state; an empty state removes state.json and an empty .flowkit directory. */
export function saveState(root, state) {
  const dir = flowkitDir(root);
  const file = path.join(dir, 'state.json');
  if (state.entries.length === 0 && state.dirs.length === 0) {
    fs.rmSync(file, { force: true });
    if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
    return;
  }
  fs.mkdirSync(dir, { recursive: true });
  writeFileAtomic(file, `${JSON.stringify(state, null, 2)}\n`);
}

export function findEntry(state, dest) {
  return state.entries.find((e) => e.dest === dest) ?? null;
}

export function putEntry(state, entry) {
  const i = state.entries.findIndex((e) => e.dest === entry.dest);
  if (i >= 0) state.entries[i] = entry;
  else state.entries.push(entry);
}

export function dropEntry(state, dest) {
  state.entries = state.entries.filter((e) => e.dest !== dest);
}

/** Read .flowkit/config.json under root: { version?, targets?, mode?, select? }. Missing file → {}. */
export function loadConfig(root) {
  const file = path.join(flowkitDir(root), 'config.json');
  if (!fs.existsSync(file)) return {};
  const config = readJsonObject(file);
  if (config.mode !== undefined && !MODES.includes(config.mode)) {
    throw new Error(`${file}: mode must be one of ${MODES.join(', ')}`);
  }
  const t = config.targets;
  if (t !== undefined && t !== 'all' && !(Array.isArray(t) && t.every((x) => typeof x === 'string'))) {
    throw new Error(`${file}: targets must be "all" or an array of target names`);
  }
  const problems = validateSelect(config.select);
  if (problems.length > 0) throw new Error(`${file}: ${problems.join('; ')}`);
  return config;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/state.test.mjs`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add src/state.mjs tests/state.test.mjs
git commit -m "feat: add state and config store"
```

---

### Task 10: Target adapters and plan builder

**Files:**
- Create: `src/adapters/dsh.mjs`, `src/adapters/pilot-board.mjs`, `src/adapters/index.mjs`
- Create: `src/engine/plan.mjs`
- Test: `tests/adapters.test.mjs`, `tests/plan.test.mjs`

**Interfaces:**
- Consumes: `loadRepo`, `FlowkitError`.
- Produces: the adapter shape `{ name, scopes: ('project'|'global')[], plan({ repo, scope }) → { ops, notes: string[] } }`. Adapters only see the already-selected repo and plan no `block` op when `repo.rulesBlock` is `null`. Op kinds:
  - `{ kind: 'install', src (absolute, inside repo.root), dest, isDir }`
  - `{ kind: 'file', dest, content }` (used by Plan 3)
  - `{ kind: 'block', dest, content }`
- Produces: `ADAPTERS`, `adapterNames()`, `parseTargetList(value) → 'all'|string[]`, `resolveTargets(requested, scope) → { adapters, issues: string[] }`.
- Produces: `assertInside(root, p)`, `buildPlan({ repo, adapters, scope }) → { ops: (op & { owners: string[] })[], notes }`.

Verified target paths for this plan (spec §6.2):

| Target | Scope | Skills | Agents | Rules |
|---|---|---|---|---|
| `dsh` | project | `.agents/skills/<name>` | — | `AGENTS.md` |
| `dsh` | global | `~/.agents/skills/<name>` | — | `~/.agents/AGENTS.md` |
| `pilot-board` | project only | `.agent/skills/<name>` | `.agent/agents/<name>.md`: canonical bytes written as a regular file (`file` op), because the board rejects symlinked agent files | `AGENTS.md` |

- [ ] **Step 1: Write the failing tests**

`tests/adapters.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadRepo } from '../src/repo.mjs';
import { resolveTargets, parseTargetList } from '../src/adapters/index.mjs';
import dsh from '../src/adapters/dsh.mjs';
import pilotBoard from '../src/adapters/pilot-board.mjs';
import { makeRepo } from './helpers.mjs';

test('dsh plans shared skills and AGENTS.md for each scope', (t) => {
  const repo = loadRepo(makeRepo(t));
  const project = dsh.plan({ repo, scope: 'project' });
  assert.deepEqual(project.ops.map((o) => `${o.kind} ${o.dest}`), [
    'install .agents/skills/demo-skill', 'install .agents/skills/other-skill', 'block AGENTS.md',
  ]);
  assert.equal(project.ops[0].src, path.join(repo.root, 'skills/demo-skill'));
  assert.equal(project.ops[2].content, repo.rulesBlock);
  const global = dsh.plan({ repo, scope: 'global' });
  assert.equal(global.ops.at(-1).dest, '.agents/AGENTS.md');
});

test('adapters plan no block when no rules are selected', (t) => {
  const repo = { ...loadRepo(makeRepo(t)), rulesBlock: null };
  assert.equal(dsh.plan({ repo, scope: 'project' }).ops.some((o) => o.kind === 'block'), false);
  assert.equal(pilotBoard.plan({ repo, scope: 'project' }).ops.some((o) => o.kind === 'block'), false);
});

test('pilot-board plans .agent skills, strict agents, AGENTS.md, and a model-mapping note', (t) => {
  const repo = loadRepo(makeRepo(t));
  const { ops, notes } = pilotBoard.plan({ repo, scope: 'project' });
  assert.deepEqual(ops.map((o) => `${o.kind} ${o.dest}`), [
    'install .agent/skills/demo-skill', 'install .agent/skills/other-skill',
    'file .agent/agents/demo-agent.md', 'block AGENTS.md',
  ]);
  assert.equal(ops[2].content, repo.agents[0].content, 'agent is a regular file with canonical bytes');
  assert.match(notes[0], /map a model to each agent on the board \(demo-agent\)/);
});

test('resolveTargets handles all, explicit lists, unknown names, and unsupported scopes', () => {
  assert.deepEqual(resolveTargets('all', 'project').adapters.map((a) => a.name), ['dsh', 'pilot-board']);
  assert.deepEqual(resolveTargets('all', 'global').adapters.map((a) => a.name), ['dsh']);
  assert.deepEqual(resolveTargets(['pilot-board', 'dsh', 'dsh'], 'project').adapters.map((a) => a.name), ['pilot-board', 'dsh']);
  assert.deepEqual(resolveTargets(['nope'], 'project').issues, ['unknown target "nope" (known: dsh, pilot-board)']);
  assert.deepEqual(resolveTargets(['pilot-board'], 'global').issues, ['target "pilot-board" does not support global scope']);
  assert.deepEqual(resolveTargets([], 'project').issues, ['no targets given']);
});

test('parseTargetList', () => {
  assert.equal(parseTargetList('all'), 'all');
  assert.deepEqual(parseTargetList(' dsh, pilot-board ,'), ['dsh', 'pilot-board']);
});
```

`tests/plan.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRepo } from '../src/repo.mjs';
import { buildPlan, assertInside } from '../src/engine/plan.mjs';
import { resolveTargets } from '../src/adapters/index.mjs';
import { makeRepo } from './helpers.mjs';

test('buildPlan merges the shared AGENTS.md block across targets', (t) => {
  const repo = loadRepo(makeRepo(t));
  const { adapters } = resolveTargets('all', 'project');
  const plan = buildPlan({ repo, adapters, scope: 'project' });
  const blocks = plan.ops.filter((o) => o.dest === 'AGENTS.md');
  assert.equal(blocks.length, 1);
  assert.deepEqual(blocks[0].owners, ['dsh', 'pilot-board']);
  assert.equal(plan.ops.length, 6);
  assert.equal(plan.notes.length, 1);
});

test('buildPlan rejects disagreeing ops for the same dest', (t) => {
  const repo = loadRepo(makeRepo(t));
  const a = { name: 'a', plan: () => ({ ops: [{ kind: 'block', dest: 'X.md', content: '1' }], notes: [] }) };
  const b = { name: 'b', plan: () => ({ ops: [{ kind: 'block', dest: 'X.md', content: '2' }], notes: [] }) };
  assert.throws(() => buildPlan({ repo, adapters: [a, b], scope: 'project' }), /targets a and b disagree about X.md/);
});

test('assertInside rejects paths outside the source root', () => {
  assert.doesNotThrow(() => assertInside('/repo', '/repo/skills/x'));
  assert.throws(() => assertInside('/repo', '/etc/passwd'), /outside \/repo/);
  assert.throws(() => assertInside('/repo', '/repo'), /outside/);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/adapters.test.mjs tests/plan.test.mjs`
Expected: FAIL with `Cannot find module '.../src/adapters/dsh.mjs'` and `'.../src/engine/plan.mjs'`.

- [ ] **Step 3: Write the adapters**

`src/adapters/dsh.mjs`:

```js
/**
 * DeepSeek Harness: skills in the shared .agents/skills root; rules in AGENTS.md
 * (project) or ~/.agents/AGENTS.md (global). DSH uses presets, not agent files.
 */
export default {
  name: 'dsh',
  scopes: ['project', 'global'],
  plan({ repo, scope }) {
    const ops = repo.skills.map((s) => ({ kind: 'install', src: s.dir, dest: `.agents/skills/${s.name}`, isDir: true }));
    if (repo.rulesBlock) {
      ops.push({ kind: 'block', dest: scope === 'global' ? '.agents/AGENTS.md' : 'AGENTS.md', content: repo.rulesBlock });
    }
    return { ops, notes: [] };
  },
};
```

`src/adapters/pilot-board.mjs`:

```js
/**
 * dsh-pilot-board (project only): skills in .agent/skills, strict canonical agents in
 * .agent/agents/<name>.md, shared rules in the project AGENTS.md.
 * The board rejects symlinked agent files, so agents are always written as regular,
 * hash-tracked files (op kind 'file') carrying the canonical bytes, even in symlink mode.
 */
export default {
  name: 'pilot-board',
  scopes: ['project'],
  plan({ repo }) {
    const ops = repo.skills.map((s) => ({ kind: 'install', src: s.dir, dest: `.agent/skills/${s.name}`, isDir: true }));
    for (const a of repo.agents) {
      ops.push({ kind: 'file', dest: `.agent/agents/${a.name}.md`, content: a.content });
    }
    if (repo.rulesBlock) ops.push({ kind: 'block', dest: 'AGENTS.md', content: repo.rulesBlock });
    const notes = repo.agents.length === 0 ? [] : [
      `pilot-board: map a model to each agent on the board (${repo.agents.map((a) => a.name).join(', ')}); flowkit never edits board storage.`,
    ];
    return { ops, notes };
  },
};
```

`src/adapters/index.mjs`:

```js
import dsh from './dsh.mjs';
import pilotBoard from './pilot-board.mjs';

/** Registry order is the order targets are planned in. Plan 3 appends claude, codex, cursor, gemini, opencode. */
export const ADAPTERS = [dsh, pilotBoard];

export function adapterNames() {
  return ADAPTERS.map((a) => a.name);
}

/** "all" → 'all'; "a, b" → ['a', 'b']. */
export function parseTargetList(value) {
  if (value === 'all') return 'all';
  return value.split(',').map((s) => s.trim()).filter(Boolean);
}

/**
 * Resolve requested targets for a scope. 'all' silently skips adapters without that scope;
 * an explicit name that is unknown or lacks the scope is an issue.
 * Returns { adapters, issues: string[] }.
 */
export function resolveTargets(requested, scope) {
  if (requested === 'all') return { adapters: ADAPTERS.filter((a) => a.scopes.includes(scope)), issues: [] };
  const adapters = [];
  const issues = [];
  for (const name of requested) {
    const adapter = ADAPTERS.find((a) => a.name === name);
    if (!adapter) issues.push(`unknown target "${name}" (known: ${adapterNames().join(', ')})`);
    else if (!adapter.scopes.includes(scope)) issues.push(`target "${name}" does not support ${scope} scope`);
    else if (!adapters.includes(adapter)) adapters.push(adapter);
  }
  if (requested.length === 0) issues.push('no targets given');
  return { adapters, issues };
}
```

- [ ] **Step 4: Write the plan builder**

`src/engine/plan.mjs`:

```js
import path from 'node:path';
import { FlowkitError } from '../errors.mjs';

/** Refuse to link or copy anything that is not inside the canonical source root. */
export function assertInside(root, p) {
  const rel = path.relative(root, p);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new FlowkitError(`refusing to install ${p}: it is outside ${root}`);
  }
}

function sameOp(a, b) {
  return a.kind === b.kind && a.src === b.src && a.content === b.content && a.isDir === b.isDir;
}

/**
 * Merge every adapter's ops into one list keyed by dest. Identical ops from several
 * adapters (e.g. the shared AGENTS.md block) merge their `owners`; differing ops for the
 * same dest are an error. Returns { ops, notes }.
 */
export function buildPlan({ repo, adapters, scope }) {
  const byDest = new Map();
  const notes = [];
  for (const adapter of adapters) {
    const result = adapter.plan({ repo, scope });
    notes.push(...result.notes);
    for (const op of result.ops) {
      if (op.kind === 'install') assertInside(repo.root, op.src);
      const prev = byDest.get(op.dest);
      if (!prev) byDest.set(op.dest, { ...op, owners: [adapter.name] });
      else if (!sameOp(prev, op)) {
        throw new FlowkitError(`targets ${prev.owners.join(', ')} and ${adapter.name} disagree about ${op.dest}`);
      } else prev.owners.push(adapter.name);
    }
  }
  return { ops: [...byDest.values()], notes };
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `node --test tests/adapters.test.mjs tests/plan.test.mjs`
Expected: PASS, 8 tests.

- [ ] **Step 6: Commit**

```bash
git add src/adapters src/engine/plan.mjs tests/adapters.test.mjs tests/plan.test.mjs
git commit -m "feat: add dsh and pilot-board adapters and plan builder"
```

---

### Task 11: Safe removal primitives

**Files:**
- Create: `src/engine/remove.mjs`
- Test: `tests/remove.test.mjs`

**Interfaces:**
- Consumes: fs utilities, `inspectBlock`, `removeBlock`.
- Produces: `removeManaged(root, entry) → 'removed'|'missing'|'modified'` (removes only what is byte-identical to what flowkit wrote; a block file is deleted only if flowkit created it and it becomes empty), and `pruneEmptyDirs(root, state)` (removes empty directories in `state.dirs` deepest-first and drops them from the list; non-empty ones stay tracked). Both `sync` (removing deselected items) and `unlink` use these.

- [ ] **Step 1: Write the failing test**

`tests/remove.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { removeManaged, pruneEmptyDirs } from '../src/engine/remove.mjs';
import { hashPath, sha256 } from '../src/fsutil.mjs';
import { tmpDir, writeTree, snapshot } from './helpers.mjs';

const BLOCK = '<!-- flowkit:start -->\nx\n<!-- flowkit:end -->';

test('removes an intact link, reports a retargeted one', (t) => {
  const root = tmpDir(t);
  writeTree(root, { 'src/a/SKILL.md': 'a', 'src/b/SKILL.md': 'b' });
  fs.symlinkSync(path.join(root, 'src/a'), path.join(root, 'link'), 'dir');
  assert.equal(removeManaged(root, { kind: 'link', dest: 'other', src: path.join(root, 'src/a') }), 'missing');
  assert.equal(removeManaged(root, { kind: 'link', dest: 'link', src: path.join(root, 'src/b') }), 'modified');
  assert.equal(removeManaged(root, { kind: 'link', dest: 'link', src: path.join(root, 'src/a') }), 'removed');
  assert.equal(fs.existsSync(path.join(root, 'link')), false);
  assert.equal(fs.existsSync(path.join(root, 'src/a/SKILL.md')), true, 'link target untouched');
});

test('removes intact copies and files by hash, keeps edited ones', (t) => {
  const root = tmpDir(t);
  writeTree(root, { 'copy/SKILL.md': 'c', 'gen.toml': 'g' });
  const copyHash = hashPath(path.join(root, 'copy'));
  fs.writeFileSync(path.join(root, 'gen.toml'), 'edited');
  assert.equal(removeManaged(root, { kind: 'file', dest: 'gen.toml', hash: sha256('g') }), 'modified');
  assert.equal(removeManaged(root, { kind: 'copy', dest: 'copy', src: '/x', hash: copyHash }), 'removed');
  assert.deepEqual(snapshot(root), { 'gen.toml': 'edited' });
});

test('removes a block, deleting the file only if flowkit created it', (t) => {
  const root = tmpDir(t);
  writeTree(root, { 'A.md': `${BLOCK}\n`, 'B.md': `${BLOCK}\n`, 'C.md': `mine\n\n${BLOCK}\n` });
  const entry = (dest, extra) => ({ kind: 'block', dest, hash: sha256(BLOCK), sep: '', createdFile: false, ...extra });
  assert.equal(removeManaged(root, entry('A.md', { createdFile: true })), 'removed');
  assert.equal(removeManaged(root, entry('B.md')), 'removed');
  assert.equal(removeManaged(root, entry('C.md', { sep: '\n' })), 'removed');
  assert.deepEqual(snapshot(root), { 'B.md': '', 'C.md': 'mine\n' });
  assert.equal(removeManaged(root, entry('C.md', { sep: '\n' })), 'missing');
});

test('pruneEmptyDirs removes only empty tracked dirs, deepest first', (t) => {
  const root = tmpDir(t);
  writeTree(root, { 'a/keep/user.md': 'u' });
  fs.mkdirSync(path.join(root, 'a/empty/deeper'), { recursive: true });
  const state = { version: 1, entries: [], dirs: ['a', 'a/empty', 'a/empty/deeper', 'gone'] };
  pruneEmptyDirs(root, state);
  assert.deepEqual(state.dirs, ['a']);
  assert.deepEqual(snapshot(root), { 'a/': 'dir', 'a/keep/': 'dir', 'a/keep/user.md': 'u' });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/remove.test.mjs`
Expected: FAIL with `Cannot find module '.../src/engine/remove.mjs'`.

- [ ] **Step 3: Write the implementation**

`src/engine/remove.mjs`:

```js
import fs from 'node:fs';
import path from 'node:path';
import { hashPath, sha256, lstatOrNull, linkPointsTo, writeFileAtomic, writeTarget } from '../fsutil.mjs';
import { inspectBlock, removeBlock } from '../rules/block.mjs';

/**
 * Remove one managed entry only if it is still exactly what flowkit wrote.
 * Returns 'removed' | 'missing' | 'modified' (modified items are left on disk).
 * Block files are edited through a symlink, never replacing or deleting the link itself.
 */
export function removeManaged(root, entry) {
  const abs = path.join(root, entry.dest);
  const st = lstatOrNull(abs);
  if (!st) return 'missing';
  if (entry.kind === 'link') {
    if (!st.isSymbolicLink() || !linkPointsTo(abs, entry.src)) return 'modified';
    fs.unlinkSync(abs);
    return 'removed';
  }
  if (entry.kind === 'copy' || entry.kind === 'file') {
    if (st.isSymbolicLink() || hashPath(abs) !== entry.hash) return 'modified';
    fs.rmSync(abs, { recursive: true, force: true });
    return 'removed';
  }
  const text = fs.readFileSync(abs, 'utf8');
  const found = inspectBlock(text);
  if (found.status === 'none') return 'missing';
  if (found.status === 'conflict') return 'modified';
  if (sha256(text.slice(found.block.start, found.block.end)) !== entry.hash) return 'modified';
  const next = removeBlock(text, entry.sep);
  if (next === '' && entry.createdFile && !st.isSymbolicLink()) fs.unlinkSync(abs);
  else writeFileAtomic(writeTarget(abs), next);
  return 'removed';
}

/** Remove flowkit-created directories that are now empty (deepest first); keep the rest tracked. */
export function pruneEmptyDirs(root, state) {
  for (const rel of [...state.dirs].reverse()) {
    const abs = path.join(root, rel);
    const st = lstatOrNull(abs);
    if (!st) state.dirs = state.dirs.filter((d) => d !== rel);
    else if (st.isDirectory() && fs.readdirSync(abs).length === 0) {
      fs.rmdirSync(abs);
      state.dirs = state.dirs.filter((d) => d !== rel);
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/remove.test.mjs`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add src/engine/remove.mjs tests/remove.test.mjs
git commit -m "feat: safe removal of managed items and empty dirs"
```

---

### Task 12: Preflight, apply, and desired-state sync

**Files:**
- Create: `src/engine/preflight.mjs`
- Create: `src/engine/apply.mjs`
- Create: `src/engine/sync.mjs`
- Test: `tests/sync.test.mjs`

**Interfaces:**
- Consumes: `loadRepo`, `formatIssue`, `applySelection`, `resolveTargets`, `buildPlan`, state functions, block functions, `removeManaged`, `pruneEmptyDirs`, fs utilities, `FlowkitError`.
- Produces: `classify({ root, op, entry, mode }) → { status, reason? }`; `realDest(root, dest) → string`; `preflight({ root, plan, state, mode }) → [{ op, entry, status, reason? }]`.
- Produces: `applyPlan({ root, items, state, mode, dryRun }) → [{ dest, status, reason? }]`.
- Produces: `preparePlan({ sourceRoot, scope, targets, select, strictKinds }) → { repo, plan, warnings }` (throws `FlowkitError`), `staleEntries(state, plan) → entry[]`, and `runSync({ sourceRoot, root, scope, targets, mode, dryRun, select, strictKinds }) → { results, notes, warnings }`. Result statuses: `create`, `update`, `unchanged`, `modified`, `shared` (planned items); `removed`, `already-missing`, `kept-modified` (stale items); `remove` (stale items in a dry run).

Status rules (the core safety contract):

| Destination | No state entry | Managed and untouched | Managed but user-changed |
|---|---|---|---|
| Absent | `create` | `create` | `create` |
| Present | `conflict` → abort, nothing written | `unchanged` or `update` | `modified` → reported, skipped |

A block file that exists without markers is `create` (insert). An existing marked block with no state entry is adopted (`update`), because the markers declare flowkit ownership. After applying the plan, every state entry the plan no longer contains (a deselected item or a dropped target) is removed with `removeManaged`, then empty flowkit-created directories are pruned. `sync` is a desired-state operation (spec §6.6).

Aliased destinations: dsh-pilot-board may link `.agents/skills` → `../.agent/skills`. Then `.agents/skills/x` and `.agent/skills/x` are the same real path. `preflight` resolves each destination's real location (`realDest`). The first op for a location is classified normally; later ops for the same location become `shared` and are skipped.

- [ ] **Step 1: Write the failing test**

`tests/sync.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runSync } from '../src/engine/sync.mjs';
import { loadState } from '../src/state.mjs';
import { makeRepo, tmpDir, writeTree, snapshot } from './helpers.mjs';

function setup(t) {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const sync = (extra = {}) => runSync({ sourceRoot, root, scope: 'project', targets: 'all', mode: 'symlink', ...extra });
  return { sourceRoot, root, sync };
}

test('fresh project sync links skills and agents and writes the rules block', (t) => {
  const { sourceRoot, root, sync } = setup(t);
  const { results, notes } = sync();
  assert.ok(results.every((r) => r.status === 'create'));
  assert.equal(fs.readlinkSync(path.join(root, '.agents/skills/demo-skill')), path.join(sourceRoot, 'skills/demo-skill'));
  const agentFile = path.join(root, '.agent/agents/demo-agent.md');
  assert.equal(fs.lstatSync(agentFile).isFile(), true, 'pilot-board agents are regular files, never symlinks');
  assert.equal(fs.readFileSync(agentFile, 'utf8'), fs.readFileSync(path.join(sourceRoot, 'agents/demo-agent.md'), 'utf8'));
  assert.match(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), /^<!-- flowkit:start -->\n# Core/);
  assert.deepEqual(loadState(root).dirs, ['.agents', '.agents/skills', '.agent', '.agent/skills', '.agent/agents']);
  assert.equal(notes.length, 1);
});

test('sync is idempotent', (t) => {
  const { root, sync } = setup(t);
  sync();
  const before = snapshot(root);
  const { results } = sync();
  assert.ok(results.every((r) => r.status === 'unchanged'));
  assert.deepEqual(snapshot(root), before);
});

test('an unmanaged destination aborts sync with no changes', (t) => {
  const { root, sync } = setup(t);
  writeTree(root, { '.agents/skills/demo-skill/SKILL.md': 'user owned' });
  const before = snapshot(root);
  assert.throws(() => sync(), /sync aborted; nothing was written[\s\S]*demo-skill: exists and is not managed by flowkit/);
  assert.deepEqual(snapshot(root), before);
});

test('conflicting markers in AGENTS.md abort sync', (t) => {
  const { root, sync } = setup(t);
  writeTree(root, { 'AGENTS.md': '<!-- flowkit:start -->\nunclosed\n' });
  assert.throws(() => sync(), /AGENTS\.md: unclosed flowkit:start marker/);
});

test('dry run writes nothing', (t) => {
  const { root, sync } = setup(t);
  const { results } = sync({ dryRun: true });
  assert.ok(results.every((r) => r.status === 'create'));
  assert.deepEqual(snapshot(root), {});
});

test('existing AGENTS.md content outside the block is preserved', (t) => {
  const { root, sync } = setup(t);
  writeTree(root, { 'AGENTS.md': '# My project\n\nMy rules.\n' });
  sync();
  const text = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.ok(text.startsWith('# My project\n\nMy rules.\n\n<!-- flowkit:start -->'));
});

test('rule changes update the block in place', (t) => {
  const { sourceRoot, root, sync } = setup(t);
  writeTree(root, { 'AGENTS.md': 'top\n' });
  sync();
  writeTree(sourceRoot, { 'rules/10-extra.md': '# Extra\n\nChanged.\n' });
  const { results } = sync();
  assert.equal(results.find((r) => r.dest === 'AGENTS.md').status, 'update');
  assert.match(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), /^top\n\n<!-- flowkit:start -->[\s\S]*Changed\./);
});

test('copy mode copies, updates from source, and never overwrites user edits', (t) => {
  const { sourceRoot, root, sync } = setup(t);
  sync({ mode: 'copy' });
  const copied = path.join(root, '.agents/skills/other-skill/SKILL.md');
  assert.equal(fs.lstatSync(path.join(root, '.agents/skills/other-skill')).isSymbolicLink(), false);
  writeTree(sourceRoot, { 'skills/other-skill/SKILL.md': fs.readFileSync(copied, 'utf8') + '\nMore.\n' });
  const second = sync({ mode: 'copy' });
  assert.equal(second.results.find((r) => r.dest === '.agents/skills/other-skill').status, 'update');
  assert.match(fs.readFileSync(copied, 'utf8'), /More\./);
  fs.writeFileSync(copied, 'user edit');
  const third = sync({ mode: 'copy' });
  const item = third.results.find((r) => r.dest === '.agents/skills/other-skill');
  assert.deepEqual([item.status, item.reason], ['modified', 'managed copy was edited']);
  assert.equal(fs.readFileSync(copied, 'utf8'), 'user edit');
});

test('switching from copy to symlink mode replaces untouched copies with links', (t) => {
  const { root, sync } = setup(t);
  sync({ mode: 'copy' });
  sync({ mode: 'symlink' });
  assert.equal(fs.lstatSync(path.join(root, '.agents/skills/demo-skill')).isSymbolicLink(), true);
});

test('invalid assets abort before writing', (t) => {
  const sourceRoot = makeRepo(t, { 'agents/bad.md': '---\nname: bad\n---\nbody\n' });
  const root = tmpDir(t);
  assert.throws(
    () => runSync({ sourceRoot, root, scope: 'project', targets: 'all', mode: 'symlink' }),
    /validation failed:\n {2}agents\/bad\.md: description/,
  );
  assert.deepEqual(snapshot(root), {});
});

test('agent source changes update the pilot-board copy; user edits are kept', (t) => {
  const { sourceRoot, root, sync } = setup(t);
  sync();
  writeTree(sourceRoot, { 'agents/demo-agent.md': '---\nname: demo-agent\ndescription: Fixture agent used by tests.\n---\n\nUpdated.\n' });
  const second = sync();
  assert.equal(second.results.find((r) => r.dest === '.agent/agents/demo-agent.md').status, 'update');
  assert.match(fs.readFileSync(path.join(root, '.agent/agents/demo-agent.md'), 'utf8'), /Updated\./);
  fs.writeFileSync(path.join(root, '.agent/agents/demo-agent.md'), 'mine');
  assert.equal(sync().results.find((r) => r.dest === '.agent/agents/demo-agent.md').status, 'modified');
});

test('dests aliased through a symlinked parent are written once (pilot-board layout)', (t) => {
  const { root, sync } = setup(t);
  fs.mkdirSync(path.join(root, '.agent/skills'), { recursive: true });
  fs.mkdirSync(path.join(root, '.agents'));
  fs.symlinkSync('../.agent/skills', path.join(root, '.agents/skills'), 'dir');
  const { results } = sync();
  const item = results.find((r) => r.dest === '.agent/skills/demo-skill');
  assert.deepEqual([item.status, item.reason], ['shared', 'same location as .agents/skills/demo-skill']);
  assert.ok(fs.lstatSync(path.join(root, '.agent/skills/demo-skill')).isSymbolicLink());
  assert.ok(sync().results.every((r) => r.status === 'unchanged' || r.status === 'shared'));
});

test('global scope writes under the given home and rejects project-only targets', (t) => {
  const sourceRoot = makeRepo(t);
  const home = tmpDir(t);
  runSync({ sourceRoot, root: home, scope: 'global', targets: 'all', mode: 'symlink' });
  assert.ok(fs.existsSync(path.join(home, '.agents/AGENTS.md')));
  assert.ok(fs.lstatSync(path.join(home, '.agents/skills/demo-skill')).isSymbolicLink());
  assert.equal(fs.existsSync(path.join(home, '.agent')), false);
  assert.throws(
    () => runSync({ sourceRoot, root: home, scope: 'global', targets: ['pilot-board'], mode: 'symlink' }),
    /target "pilot-board" does not support global scope/,
  );
});

test('selection installs only selected items and compiles only selected rules', (t) => {
  const { root, sync } = setup(t);
  const { warnings } = sync({ select: { skills: { include: ['demo-skill'] }, agents: false, rules: { exclude: ['00-core.md'] } } });
  assert.deepEqual(warnings, []);
  assert.ok(fs.existsSync(path.join(root, '.agents/skills/demo-skill')));
  assert.equal(fs.existsSync(path.join(root, '.agents/skills/other-skill')), false);
  assert.equal(fs.existsSync(path.join(root, '.agent/agents')), false);
  const agentsMd = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.ok(agentsMd.includes('# Extra') && !agentsMd.includes('# Core'));
});

test('deselected items are removed on the next sync; dry run only lists them', (t) => {
  const { root, sync } = setup(t);
  writeTree(root, { 'AGENTS.md': 'mine\n' });
  sync();
  const dry = sync({ dryRun: true, select: { skills: { exclude: ['other-skill'] }, agents: false, rules: false } });
  assert.deepEqual(dry.results.filter((r) => r.status === 'remove').map((r) => r.dest).sort(), [
    '.agent/agents/demo-agent.md', '.agent/skills/other-skill', '.agents/skills/other-skill', 'AGENTS.md',
  ]);
  assert.ok(fs.existsSync(path.join(root, '.agents/skills/other-skill')), 'dry run removed nothing');
  const real = sync({ select: { skills: { exclude: ['other-skill'] }, agents: false, rules: false } });
  assert.equal(real.results.filter((r) => r.status === 'removed').length, 4);
  assert.equal(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), 'mine\n');
  assert.equal(fs.existsSync(path.join(root, '.agent/agents')), false, 'empty flowkit dir pruned');
  assert.ok(fs.existsSync(path.join(root, '.agent/skills/demo-skill')));
});

test('dropping a target removes its items; user-edited copies are kept', (t) => {
  const { root, sync } = setup(t);
  sync({ mode: 'copy' });
  fs.writeFileSync(path.join(root, '.agent/agents/demo-agent.md'), 'edited');
  const { results } = sync({ mode: 'copy', targets: ['dsh'] });
  const status = (dest) => results.find((r) => r.dest === dest).status;
  assert.equal(status('.agent/agents/demo-agent.md'), 'kept-modified');
  assert.equal(status('.agent/skills/demo-skill'), 'removed');
  assert.equal(status('AGENTS.md'), 'unchanged');
  assert.equal(fs.readFileSync(path.join(root, '.agent/agents/demo-agent.md'), 'utf8'), 'edited');
  assert.equal(fs.existsSync(path.join(root, '.agent/skills')), false);
});

test('unknown selected names warn from config and fail from flags', (t) => {
  const { sync } = setup(t);
  const { warnings } = sync({ select: { skills: { exclude: ['gone'] } } });
  assert.match(warnings[0], /select\.skills: "gone" does not exist/);
  assert.throws(() => sync({ select: { skills: { include: ['gone'] } }, strictKinds: ['skills'] }), (e) => e.exitCode === 2);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/sync.test.mjs`
Expected: FAIL with `Cannot find module '.../src/engine/sync.mjs'`.

- [ ] **Step 3: Write preflight**

`src/engine/preflight.mjs`:

```js
import fs from 'node:fs';
import path from 'node:path';
import { hashPath, sha256, lstatOrNull, linkPointsTo, writeTarget } from '../fsutil.mjs';
import { inspectBlock } from '../rules/block.mjs';
import { findEntry } from '../state.mjs';

/**
 * Status of one planned op against the filesystem and state:
 *  create    – destination absent (or block absent from an existing file)
 *  update    – flowkit-managed and untouched, but differs from the plan
 *  unchanged – already exactly as planned
 *  modified  – flowkit-managed but changed by the user; never overwritten
 *  conflict  – exists and is not flowkit-managed; sync aborts before writing
 */
function classifyInstall(abs, op, entry, mode) {
  const st = lstatOrNull(abs);
  if (!st) return { status: 'create' };
  if (!entry) return { status: 'conflict', reason: 'exists and is not managed by flowkit' };
  if (entry.kind === 'link') {
    if (!st.isSymbolicLink() || !linkPointsTo(abs, entry.src)) {
      return { status: 'modified', reason: 'managed link was replaced or retargeted' };
    }
    return mode === 'symlink' && entry.src === op.src ? { status: 'unchanged' } : { status: 'update' };
  }
  if (entry.kind === 'copy') {
    if (st.isSymbolicLink() || hashPath(abs) !== entry.hash) {
      return { status: 'modified', reason: 'managed copy was edited' };
    }
    const same = mode === 'copy' && entry.src === op.src && hashPath(op.src) === entry.hash;
    return same ? { status: 'unchanged' } : { status: 'update' };
  }
  return { status: 'conflict', reason: `state records a ${entry.kind}, but the plan installs a skill or agent` };
}

function classifyFile(abs, op, entry) {
  const st = lstatOrNull(abs);
  if (!st) return { status: 'create' };
  if (!entry || entry.kind !== 'file') return { status: 'conflict', reason: 'exists and is not managed by flowkit' };
  if (!st.isFile() || sha256(fs.readFileSync(abs)) !== entry.hash) {
    return { status: 'modified', reason: 'managed file was edited' };
  }
  return entry.hash === sha256(op.content) ? { status: 'unchanged' } : { status: 'update' };
}

function classifyBlock(abs, op, entry) {
  // A symlinked instruction file (e.g. AGENTS.md → shared rules) is patched through the link.
  const st = lstatOrNull(writeTarget(abs));
  if (!st) return { status: 'create' };
  if (!st.isFile()) return { status: 'conflict', reason: 'is not a regular file' };
  const text = fs.readFileSync(abs, 'utf8');
  const found = inspectBlock(text);
  if (found.status === 'conflict') return { status: 'conflict', reason: found.message };
  if (found.status === 'none') return { status: 'create' };
  if (!entry || entry.kind !== 'block') return { status: 'update', reason: 'adopting existing flowkit block' };
  const current = text.slice(found.block.start, found.block.end);
  if (sha256(current) !== entry.hash) return { status: 'modified', reason: 'managed block was edited' };
  return current === op.content ? { status: 'unchanged' } : { status: 'update' };
}

export function classify({ root, op, entry, mode }) {
  const abs = path.join(root, op.dest);
  if (op.kind === 'install') return classifyInstall(abs, op, entry, mode);
  if (op.kind === 'file') return classifyFile(abs, op, entry);
  return classifyBlock(abs, op, entry);
}

/**
 * Where dest would really live: realpath of its nearest existing ancestor plus the rest.
 * Lets preflight spot two dests that alias through a symlinked parent directory
 * (e.g. dsh-pilot-board links .agents/skills → ../.agent/skills).
 */
export function realDest(root, dest) {
  let dir = path.dirname(path.join(root, dest));
  const rest = [path.basename(dest)];
  while (!fs.existsSync(dir)) {
    rest.unshift(path.basename(dir));
    dir = path.dirname(dir);
  }
  return path.join(fs.realpathSync(dir), ...rest);
}

/**
 * Classify every planned op. An op whose real location equals an earlier op's is 'shared'
 * and skipped. Returns items: { op, entry, status, reason? }.
 */
export function preflight({ root, plan, state, mode }) {
  const seen = new Map();
  return plan.ops.map((op) => {
    const real = realDest(root, op.dest);
    if (seen.has(real)) return { op, entry: null, status: 'shared', reason: `same location as ${seen.get(real)}` };
    seen.set(real, op.dest);
    const entry = findEntry(state, op.dest);
    return { op, entry, ...classify({ root, op, entry, mode }) };
  });
}
```

- [ ] **Step 4: Write apply**

`src/engine/apply.mjs`:

```js
import fs from 'node:fs';
import path from 'node:path';
import { FlowkitError } from '../errors.mjs';
import { copyDir, hashPath, sha256, lstatOrNull, writeFileAtomic, writeTarget } from '../fsutil.mjs';
import { upsertBlock } from '../rules/block.mjs';
import { putEntry, saveState } from '../state.mjs';

/** Create missing parent directories of dest, recording each one in state.dirs. */
function ensureParents(root, dest, state) {
  const parts = path.posix.dirname(dest).split('/').filter((p) => p !== '.');
  let rel = '';
  for (const part of parts) {
    rel = rel ? `${rel}/${part}` : part;
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) {
      fs.mkdirSync(abs);
      state.dirs.push(rel);
    }
  }
}

function clear(abs) {
  if (lstatOrNull(abs)) fs.rmSync(abs, { recursive: true, force: true });
}

function installLink(abs, op) {
  clear(abs);
  const type = op.isDir ? (process.platform === 'win32' ? 'junction' : 'dir') : 'file';
  try {
    fs.symlinkSync(op.src, abs, type);
  } catch (error) {
    if (error.code === 'EPERM') {
      throw new FlowkitError(`cannot create symlink ${abs} (${error.code}); re-run with --copy`);
    }
    throw error;
  }
  return { kind: 'link', dest: op.dest, src: op.src };
}

function installCopy(abs, op) {
  clear(abs);
  if (op.isDir) copyDir(op.src, abs);
  else fs.copyFileSync(op.src, abs);
  return { kind: 'copy', dest: op.dest, src: op.src, hash: hashPath(abs) };
}

function writeFile(abs, op) {
  writeFileAtomic(abs, op.content);
  return { kind: 'file', dest: op.dest, hash: sha256(op.content) };
}

function writeBlock(abs, op, prev) {
  const before = lstatOrNull(abs) ? fs.readFileSync(abs, 'utf8') : null;
  const { text, sep } = upsertBlock(before, op.content);
  writeFileAtomic(writeTarget(abs), text);
  const prevBlock = prev?.kind === 'block' ? prev : null;
  return {
    kind: 'block',
    dest: op.dest,
    hash: sha256(op.content),
    sep: sep ?? prevBlock?.sep ?? '',
    createdFile: before === null || (prevBlock?.createdFile ?? false),
  };
}

/**
 * Execute preflighted items. Skips unchanged/modified items; state is saved after every
 * write so an interrupted run can be resumed by sync or cleaned by unlink.
 * Returns [{ dest, status, reason? }].
 */
export function applyPlan({ root, items, state, mode, dryRun = false }) {
  const results = [];
  for (const item of items) {
    const { op, status } = item;
    if (status === 'conflict') throw new FlowkitError(`internal: conflict reached apply for ${op.dest}`);
    if (status === 'unchanged' || status === 'modified' || status === 'shared' || dryRun) {
      results.push({ dest: op.dest, status, reason: item.reason });
      continue;
    }
    const abs = path.join(root, op.dest);
    ensureParents(root, op.dest, state);
    let entry;
    if (op.kind === 'install') entry = mode === 'copy' ? installCopy(abs, op) : installLink(abs, op);
    else if (op.kind === 'file') entry = writeFile(abs, op);
    else entry = writeBlock(abs, op, item.entry);
    putEntry(state, entry);
    saveState(root, state);
    results.push({ dest: op.dest, status, reason: item.reason });
  }
  return results;
}
```

- [ ] **Step 5: Write sync**

`src/engine/sync.mjs`:

```js
import path from 'node:path';
import { FlowkitError } from '../errors.mjs';
import { loadRepo, formatIssue } from '../repo.mjs';
import { resolveTargets } from '../adapters/index.mjs';
import { applySelection } from '../select.mjs';
import { loadState, saveState, dropEntry } from '../state.mjs';
import { buildPlan } from './plan.mjs';
import { preflight } from './preflight.mjs';
import { applyPlan } from './apply.mjs';
import { removeManaged, pruneEmptyDirs } from './remove.mjs';

/**
 * Validate, select, resolve targets, and build the merged plan. Throws FlowkitError on any
 * problem. `strictKinds` lists kinds whose selection came from CLI flags (unknown names fail).
 * Returns { repo (selected), plan, warnings }.
 */
export function preparePlan({ sourceRoot, scope, targets, select = {}, strictKinds = [] }) {
  const loaded = loadRepo(sourceRoot);
  if (loaded.issues.length > 0) {
    throw new FlowkitError(['validation failed:', ...loaded.issues.map((i) => `  ${formatIssue(i)}`)].join('\n'));
  }
  const { repo, warnings } = applySelection(loaded, select, { strictKinds });
  const { adapters, issues } = resolveTargets(targets, scope);
  if (issues.length > 0) throw new FlowkitError(issues.join('\n'));
  return { repo, plan: buildPlan({ repo, adapters, scope }), warnings };
}

/** State entries that the plan no longer wants (deselected items or dropped targets). */
export function staleEntries(state, plan) {
  const planned = new Set(plan.ops.map((op) => op.dest));
  return state.entries.filter((e) => !planned.has(e.dest));
}

const REMOVE_STATUS = { removed: 'removed', missing: 'already-missing', modified: 'kept-modified' };

/**
 * Bring root to the desired state: install/update planned items, then remove stale managed
 * items with unlink's safety rules. Aborts before any write on validation errors or conflicts.
 * Returns { results: [{ dest, status, reason? }], notes, warnings }.
 */
export function runSync({ sourceRoot, root, scope, targets, mode, dryRun = false, select = {}, strictKinds = [] }) {
  const { plan, warnings } = preparePlan({ sourceRoot, scope, targets, select, strictKinds });
  const state = loadState(root);
  const items = preflight({ root, plan, state, mode });
  const conflicts = items.filter((i) => i.status === 'conflict');
  if (conflicts.length > 0) {
    throw new FlowkitError([
      'sync aborted; nothing was written. Conflicts:',
      ...conflicts.map((c) => `  ${path.join(root, c.op.dest)}: ${c.reason}`),
    ].join('\n'));
  }
  const stale = staleEntries(state, plan);
  const results = applyPlan({ root, items, state, mode, dryRun });
  for (const entry of stale) {
    if (dryRun) {
      results.push({ dest: entry.dest, status: 'remove' });
      continue;
    }
    results.push({ dest: entry.dest, status: REMOVE_STATUS[removeManaged(root, entry)] });
    dropEntry(state, entry.dest);
    saveState(root, state);
  }
  if (!dryRun && stale.length > 0) {
    pruneEmptyDirs(root, state);
    saveState(root, state);
  }
  return { results, notes: plan.notes, warnings };
}
```

- [ ] **Step 6: Run test to verify it passes**

Run: `node --test tests/sync.test.mjs`
Expected: PASS, 17 tests.

- [ ] **Step 7: Commit**

```bash
git add src/engine/preflight.mjs src/engine/apply.mjs src/engine/sync.mjs tests/sync.test.mjs
git commit -m "feat: conflict-safe desired-state sync engine"
```

---

### Task 13: Unlink

**Files:**
- Create: `src/engine/unlink.mjs`
- Test: `tests/unlink.test.mjs`

**Interfaces:**
- Consumes: `loadState`, `saveState`, `dropEntry`, `removeManaged`, `pruneEmptyDirs`.
- Produces: `runUnlink({ root }) → [{ dest, outcome }]`. It removes entries newest-first. Modified items stay on disk and stop being tracked. Afterwards no state remains.

- [ ] **Step 1: Write the failing test**

`tests/unlink.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runSync } from '../src/engine/sync.mjs';
import { runUnlink } from '../src/engine/unlink.mjs';
import { makeRepo, tmpDir, writeTree, snapshot } from './helpers.mjs';

for (const mode of ['symlink', 'copy']) {
  test(`${mode}: unlink restores an empty project byte-for-byte`, (t) => {
    const sourceRoot = makeRepo(t);
    const root = tmpDir(t);
    runSync({ sourceRoot, root, scope: 'project', targets: 'all', mode });
    runUnlink({ root });
    assert.deepEqual(snapshot(root), {});
  });

  test(`${mode}: unlink restores pre-existing user files byte-for-byte`, (t) => {
    const sourceRoot = makeRepo(t);
    const root = tmpDir(t);
    writeTree(root, {
      'AGENTS.md': '# Mine\r\nno trailing newline',
      '.agents/skills/my-own/SKILL.md': 'user skill',
      '.flowkit/config.json': '{"targets":"all"}\n',
      'src/index.js': 'console.log(1)\n',
    });
    const before = snapshot(root);
    runSync({ sourceRoot, root, scope: 'project', targets: 'all', mode });
    assert.notDeepEqual(snapshot(root), before);
    runUnlink({ root });
    assert.deepEqual(snapshot(root), before);
  });
}

test('unlink keeps and reports user-modified items, and is idempotent', (t) => {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  runSync({ sourceRoot, root, scope: 'project', targets: 'all', mode: 'copy' });
  fs.writeFileSync(path.join(root, '.agent/agents/demo-agent.md'), 'edited');
  fs.rmSync(path.join(root, '.agents/skills/other-skill'), { recursive: true });
  const results = runUnlink({ root });
  const outcome = (dest) => results.find((r) => r.dest === dest).outcome;
  assert.equal(outcome('.agent/agents/demo-agent.md'), 'modified');
  assert.equal(outcome('.agents/skills/other-skill'), 'missing');
  assert.equal(outcome('AGENTS.md'), 'removed');
  assert.deepEqual(snapshot(root), { '.agent/': 'dir', '.agent/agents/': 'dir', '.agent/agents/demo-agent.md': 'edited' });
  assert.deepEqual(runUnlink({ root }), []);
});

test('unlink leaves an edited rules block in place', (t) => {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  runSync({ sourceRoot, root, scope: 'project', targets: ['dsh'], mode: 'symlink' });
  const file = path.join(root, 'AGENTS.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('Delegate politely.', 'Edited.'));
  const results = runUnlink({ root });
  assert.equal(results.find((r) => r.dest === 'AGENTS.md').outcome, 'modified');
  assert.match(fs.readFileSync(file, 'utf8'), /Edited\./);
});

test('a symlinked AGENTS.md keeps its link; the block goes into the link target', (t) => {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  writeTree(root, { 'shared/RULES.md': '# Shared\n' });
  fs.symlinkSync('shared/RULES.md', path.join(root, 'AGENTS.md'));
  const before = snapshot(root);
  runSync({ sourceRoot, root, scope: 'project', targets: ['dsh'], mode: 'symlink' });
  assert.equal(fs.lstatSync(path.join(root, 'AGENTS.md')).isSymbolicLink(), true);
  assert.match(fs.readFileSync(path.join(root, 'shared/RULES.md'), 'utf8'), /^# Shared\n\n<!-- flowkit:start -->/);
  runUnlink({ root });
  assert.deepEqual(snapshot(root), before);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/unlink.test.mjs`
Expected: FAIL with `Cannot find module '.../src/engine/unlink.mjs'`.

- [ ] **Step 3: Write the implementation**

`src/engine/unlink.mjs`:

```js
import { loadState, saveState, dropEntry } from '../state.mjs';
import { removeManaged, pruneEmptyDirs } from './remove.mjs';

/**
 * Remove everything recorded in state under root, newest first, then the directories
 * flowkit created (only if empty). Modified items are left in place and reported; they
 * stop being tracked. Returns [{ dest, outcome }].
 */
export function runUnlink({ root }) {
  const state = loadState(root);
  const results = [];
  for (const entry of [...state.entries].reverse()) {
    results.push({ dest: entry.dest, outcome: removeManaged(root, entry) });
    dropEntry(state, entry.dest);
    saveState(root, state);
  }
  pruneEmptyDirs(root, state);
  state.dirs = [];
  saveState(root, state);
  return results;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/unlink.test.mjs`
Expected: PASS, 7 tests (byte-for-byte restore in both symlink and copy modes, and a symlinked `AGENTS.md` keeps its link).

- [ ] **Step 5: Commit**

```bash
git add src/engine/unlink.mjs tests/unlink.test.mjs
git commit -m "feat: byte-for-byte unlink of flowkit-managed items"
```

---

### Task 14: Doctor

**Files:**
- Create: `src/engine/doctor.mjs`
- Test: `tests/doctor.test.mjs`

**Interfaces:**
- Consumes: `preparePlan`, `staleEntries`, `preflight`, `loadRepo`, `loadState`, block and fs utilities.
- Produces: `runDoctor({ sourceRoot, root, scope, targets: 'all'|string[]|null, mode, select, strictKinds }) → { ok, checks: [{ level: 'error'|'warn', code, path?, message }] }`.
  - Error codes: `invalid-asset`, `missing`, `modified`, `broken-link`, `not-installed`, `conflict`, `plan`.
  - Warning codes: `outdated`, `not-selected`, `selection`.
  - Plan 3 adds the superpowers peer-skill check, dependency warnings, and `--no-deps`.

- [ ] **Step 1: Write the failing test**

`tests/doctor.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runSync } from '../src/engine/sync.mjs';
import { runDoctor } from '../src/engine/doctor.mjs';
import { makeRepo, tmpDir, writeTree } from './helpers.mjs';

function setup(t) {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const opts = { sourceRoot, root, scope: 'project', targets: 'all', mode: 'symlink' };
  return { sourceRoot, root, opts };
}

const codes = (r) => r.checks.map((c) => `${c.level} ${c.code} ${c.path ?? ''}`.trim());

test('a fresh sync is healthy', (t) => {
  const { opts } = setup(t);
  runSync(opts);
  assert.deepEqual(runDoctor(opts), { ok: true, checks: [] });
});

test('reports items that are not installed', (t) => {
  const { opts } = setup(t);
  const r = runDoctor(opts);
  assert.equal(r.ok, false);
  assert.ok(codes(r).includes('error not-installed AGENTS.md'));
});

test('reports broken links, modified blocks, and outdated items', (t) => {
  const { sourceRoot, root, opts } = setup(t);
  runSync(opts);
  fs.rmSync(path.join(sourceRoot, 'skills/other-skill'), { recursive: true });
  writeTree(sourceRoot, { 'rules/10-extra.md': '# Extra\n\nNew text.\n' });
  const r1 = runDoctor({ ...opts, targets: null });
  assert.deepEqual(codes(r1), ['error broken-link .agents/skills/other-skill', 'error broken-link .agent/skills/other-skill']);
  const r2 = runDoctor(opts);
  assert.ok(codes(r2).includes('warn outdated AGENTS.md'));
  const agents = path.join(root, 'AGENTS.md');
  fs.writeFileSync(agents, fs.readFileSync(agents, 'utf8').replace('# Core', '# Hacked'));
  assert.ok(codes(runDoctor(opts)).includes('error modified AGENTS.md'));
});

test('reports invalid assets and bad targets', (t) => {
  const sourceRoot = makeRepo(t, { 'rules/50-empty.md': '' });
  const root = tmpDir(t);
  const r = runDoctor({ sourceRoot, root, scope: 'project', targets: 'all' });
  assert.deepEqual(codes(r), ['error invalid-asset']);
  const good = makeRepo(t);
  const r2 = runDoctor({ sourceRoot: good, root, scope: 'global', targets: ['pilot-board'] });
  assert.deepEqual(codes(r2), ['error plan']);
});

test('warns about installed items that are no longer selected', (t) => {
  const { opts } = setup(t);
  runSync(opts);
  const r = runDoctor({ ...opts, select: { agents: false } });
  assert.equal(r.ok, true);
  assert.deepEqual(codes(r), ['warn not-selected .agent/agents/demo-agent.md']);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/doctor.test.mjs`
Expected: FAIL with `Cannot find module '.../src/engine/doctor.mjs'`.

- [ ] **Step 3: Write the implementation**

`src/engine/doctor.mjs`:

```js
import fs from 'node:fs';
import path from 'node:path';
import { hashPath, sha256, lstatOrNull, linkPointsTo } from '../fsutil.mjs';
import { currentBlock } from '../rules/block.mjs';
import { loadRepo, formatIssue } from '../repo.mjs';
import { loadState } from '../state.mjs';
import { FlowkitError } from '../errors.mjs';
import { preparePlan, staleEntries } from './sync.mjs';
import { preflight } from './preflight.mjs';

/** Integrity of one state entry. Returns null when healthy, else { code, message }. */
function checkEntry(root, entry) {
  const abs = path.join(root, entry.dest);
  const st = lstatOrNull(abs);
  if (!st) return { code: 'missing', message: 'managed item is missing; run flowkit sync' };
  if (entry.kind === 'link') {
    if (!st.isSymbolicLink() || !linkPointsTo(abs, entry.src)) return { code: 'modified', message: 'managed link was replaced or retargeted' };
    if (!fs.existsSync(abs)) return { code: 'broken-link', message: `link target ${entry.src} does not exist` };
    return null;
  }
  if (entry.kind === 'copy' || entry.kind === 'file') {
    return st.isSymbolicLink() || hashPath(abs) !== entry.hash ? { code: 'modified', message: 'managed copy was edited' } : null;
  }
  const block = currentBlock(fs.readFileSync(abs, 'utf8'));
  if (block === null) return { code: 'missing', message: 'flowkit block is missing or its markers are broken' };
  return sha256(block) !== entry.hash ? { code: 'modified', message: 'managed block was edited' } : null;
}

const PREFLIGHT_CHECKS = {
  create: { level: 'error', code: 'not-installed', message: 'not installed; run flowkit sync' },
  update: { level: 'warn', code: 'outdated', message: 'out of date; run flowkit sync' },
};

/**
 * Verify assets and the installation under root against the desired state (targets +
 * select). When targets is null only recorded state is checked.
 * Returns { ok, checks: [{ level: 'error'|'warn', code, path?, message }] }.
 */
export function runDoctor({ sourceRoot, root, scope, targets, mode = 'symlink', select = {}, strictKinds = [] }) {
  const checks = [];
  const repo = loadRepo(sourceRoot);
  for (const issue of repo.issues) checks.push({ level: 'error', code: 'invalid-asset', message: formatIssue(issue) });
  const reported = new Set();
  const state = loadState(root);
  for (const entry of state.entries) {
    const problem = checkEntry(root, entry);
    if (problem) {
      checks.push({ level: 'error', path: entry.dest, ...problem });
      reported.add(entry.dest);
    }
  }
  if (targets !== null && repo.issues.length === 0) {
    try {
      const { plan, warnings } = preparePlan({ sourceRoot, scope, targets, select, strictKinds });
      for (const message of warnings) checks.push({ level: 'warn', code: 'selection', message });
      for (const item of preflight({ root, plan, state, mode })) {
        if (reported.has(item.op.dest)) continue;
        if (item.status === 'conflict') {
          checks.push({ level: 'error', code: 'conflict', path: item.op.dest, message: item.reason });
        } else if (item.status === 'modified') {
          checks.push({ level: 'error', code: 'modified', path: item.op.dest, message: item.reason });
        } else if (PREFLIGHT_CHECKS[item.status]) {
          checks.push({ path: item.op.dest, ...PREFLIGHT_CHECKS[item.status] });
        }
      }
      for (const entry of staleEntries(state, plan)) {
        if (reported.has(entry.dest)) continue;
        checks.push({ level: 'warn', code: 'not-selected', path: entry.dest, message: 'installed but no longer selected; run flowkit sync to remove' });
      }
    } catch (error) {
      if (!(error instanceof FlowkitError)) throw error;
      checks.push({ level: 'error', code: 'plan', message: error.message });
    }
  }
  return { ok: checks.every((c) => c.level !== 'error'), checks };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/doctor.test.mjs`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/engine/doctor.mjs tests/doctor.test.mjs
git commit -m "feat: doctor reports installation health"
```

---

### Task 15: Build and build --check

**Files:**
- Create: `src/build.mjs`
- Test: `tests/build.test.mjs`

**Interfaces:**
- Consumes: `loadRepo` result, `listFiles`, `writeFileAtomic`.
- Produces: `buildArtifacts(repo) → Map<relPath, content>` (`inventory.json`, `rules/AGENTS.block.md`); `writeDist(root, artifacts)`; `checkDist(root, artifacts) → string[]`. `build` always uses the full (unselected) repo. `dist/` is committed so CI's `flowkit build --check` can detect stale output.

- [ ] **Step 1: Write the failing test**

`tests/build.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadRepo } from '../src/repo.mjs';
import { buildArtifacts, writeDist, checkDist } from '../src/build.mjs';
import { makeRepo, writeTree } from './helpers.mjs';

test('build writes inventory and the rules block', (t) => {
  const root = makeRepo(t);
  writeDist(root, buildArtifacts(loadRepo(root)));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'dist/inventory.json'), 'utf8')), {
    skills: ['demo-skill', 'other-skill'], agents: ['demo-agent'], rules: ['00-core.md', '10-extra.md'],
  });
  assert.match(fs.readFileSync(path.join(root, 'dist/rules/AGENTS.block.md'), 'utf8'), /<!-- flowkit:end -->\n$/);
  assert.deepEqual(checkDist(root, buildArtifacts(loadRepo(root))), []);
});

test('checkDist reports missing, stale, and extra artifacts', (t) => {
  const root = makeRepo(t);
  assert.deepEqual(checkDist(root, buildArtifacts(loadRepo(root))), ['dist/ is missing; run flowkit build']);
  writeDist(root, buildArtifacts(loadRepo(root)));
  writeTree(root, { 'rules/10-extra.md': '# Changed\n', 'dist/old.txt': 'x' });
  fs.rmSync(path.join(root, 'dist/inventory.json'));
  assert.deepEqual(checkDist(root, buildArtifacts(loadRepo(root))), [
    'dist/inventory.json is missing',
    'dist/rules/AGENTS.block.md is stale',
    'dist/old.txt is not produced by flowkit build',
  ]);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/build.test.mjs`
Expected: FAIL with `Cannot find module '.../src/build.mjs'`.

- [ ] **Step 3: Write the implementation**

`src/build.mjs`:

```js
import fs from 'node:fs';
import path from 'node:path';
import { listFiles, writeFileAtomic } from './fsutil.mjs';

/** Compiled artifacts keyed by POSIX path relative to dist/. Plan 3 adds per-target outputs. */
export function buildArtifacts(repo) {
  const inventory = {
    skills: repo.skills.map((s) => s.name),
    agents: repo.agents.map((a) => a.name),
    rules: repo.rules.map((r) => r.name),
  };
  return new Map([
    ['inventory.json', `${JSON.stringify(inventory, null, 2)}\n`],
    ['rules/AGENTS.block.md', `${repo.rulesBlock}\n`],
  ]);
}

/** Replace dist/ under root with exactly the given artifacts. */
export function writeDist(root, artifacts) {
  const dist = path.join(root, 'dist');
  fs.rmSync(dist, { recursive: true, force: true });
  for (const [rel, content] of artifacts) {
    const file = path.join(dist, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeFileAtomic(file, content);
  }
}

/** Problems that make dist/ differ from a fresh build; empty means up to date. */
export function checkDist(root, artifacts) {
  const dist = path.join(root, 'dist');
  if (!fs.existsSync(dist)) return ['dist/ is missing; run flowkit build'];
  const problems = [];
  for (const [rel, content] of artifacts) {
    const file = path.join(dist, rel);
    if (!fs.existsSync(file)) problems.push(`dist/${rel} is missing`);
    else if (fs.readFileSync(file, 'utf8') !== content) problems.push(`dist/${rel} is stale`);
  }
  for (const rel of listFiles(dist)) {
    if (!artifacts.has(rel)) problems.push(`dist/${rel} is not produced by flowkit build`);
  }
  return problems;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/build.test.mjs`
Expected: PASS, 2 tests.

- [ ] **Step 5: Commit**

```bash
git add src/build.mjs tests/build.test.mjs
git commit -m "feat: build dist artifacts with --check"
```

---

### Task 16: CLI and executable

**Files:**
- Create: `src/cli.mjs`
- Create: `bin/flowkit.mjs` (executable)
- Test: `tests/cli.test.mjs`

**Interfaces:**
- Consumes: everything above.
- Produces: `PACKAGE_ROOT`; `main(argv, io?) → Promise<exitCode>`, where `io = { stdout(text), stderr(text), cwd, home }` and every field is optional.
- Commands and options:
  - `sync [--scope] [--targets] [--skills] [--agents] [--rules] [--copy] [--dry-run] [--project] [--source]`
  - `build [--check] [--source]`
  - `doctor [--scope] [--targets] [--skills] [--agents] [--rules] [--json] [--project] [--source]`
  - `unlink [--scope] [--project]`
  - plus `-h/--help` and `-v/--version`.
- Flags override `.flowkit/config.json` for that run only and are never written. `--scope global` uses `~/.flowkit/config.json`. Selection flags take `all | none | a,b | -a,-b`; an unknown name in a flag is exit 2. Plan 3 adds `init`, `--with-deps`, and `--no-deps`.

- [ ] **Step 1: Write the failing test**

`tests/cli.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { main } from '../src/cli.mjs';
import { makeRepo, tmpDir, writeTree, snapshot } from './helpers.mjs';

const BIN = fileURLToPath(new URL('../bin/flowkit.mjs', import.meta.url));

async function run(argv, { cwd, home } = {}) {
  let stdout = '';
  let stderr = '';
  const code = await main(argv, { cwd, home, stdout: (s) => { stdout += s; }, stderr: (s) => { stderr += s; } });
  return { code, stdout, stderr };
}

test('version, help, and usage errors', async () => {
  assert.deepEqual(await run(['--version']), { code: 0, stdout: '0.1.0\n', stderr: '' });
  const help = await run(['--help']);
  assert.equal(help.code, 0);
  assert.match(help.stdout, /^Usage: flowkit <command>/);
  assert.equal((await run([])).code, 2);
  assert.match((await run(['launch'])).stderr, /unknown command "launch"/);
  assert.match((await run(['sync', '--bogus'])).stderr, /Unknown option '--bogus'/);
  assert.match((await run(['build', '--targets', 'all'])).stderr, /option --targets is not supported/);
  assert.equal((await run(['sync', '--scope', 'galaxy', '--targets', 'all'])).code, 2);
});

test('sync → doctor → unlink round trip in a project', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  writeTree(project, { 'AGENTS.md': '# Mine\n' });
  const before = snapshot(project);
  const sync = await run(['sync', '--targets', 'all', '--source', source], { cwd: project });
  assert.equal(sync.code, 0, sync.stderr);
  assert.match(sync.stdout, /created \.agent\/agents\/demo-agent\.md/);
  assert.match(sync.stdout, /note: pilot-board: map a model/);
  const doctor = await run(['doctor', '--targets', 'all', '--source', source, '--json'], { cwd: project });
  assert.equal(doctor.code, 0);
  assert.deepEqual(JSON.parse(doctor.stdout), { ok: true, checks: [] });
  const unlink = await run(['unlink'], { cwd: project });
  assert.equal(unlink.code, 0);
  assert.deepEqual(snapshot(project), before);
});

test('sync uses targets and mode from .flowkit/config.json', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  writeTree(project, { '.flowkit/config.json': '{"version":1,"targets":["dsh"],"mode":"copy"}' });
  const r = await run(['sync', '--source', source, '--project', project]);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(fs.lstatSync(path.join(project, '.agents/skills/demo-skill')).isSymbolicLink(), false);
  assert.equal(fs.existsSync(path.join(project, '.agent')), false);
});

test('sync errors: no targets, conflicts, unsupported scope', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const none = await run(['sync', '--source', source], { cwd: project });
  assert.equal(none.code, 1);
  assert.match(none.stderr, /no targets selected/);
  writeTree(project, { '.agent/agents/demo-agent.md': 'mine' });
  const conflict = await run(['sync', '--targets', 'all', '--source', source], { cwd: project });
  assert.equal(conflict.code, 1);
  assert.match(conflict.stderr, /sync aborted; nothing was written/);
  const home = tmpDir(t);
  const global = await run(['sync', '--scope', 'global', '--targets', 'pilot-board', '--source', source], { home });
  assert.equal(global.code, 1);
  assert.match(global.stderr, /does not support global scope/);
});

test('doctor fails before sync; build and build --check', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  const doctor = await run(['doctor', '--targets', 'dsh', '--source', source], { cwd: project });
  assert.equal(doctor.code, 1);
  assert.match(doctor.stdout, /\[error\] AGENTS\.md: not installed; run flowkit sync/);
  assert.equal((await run(['build', '--check', '--source', source])).code, 1);
  assert.equal((await run(['build', '--source', source])).code, 0);
  const check = await run(['build', '--check', '--source', source]);
  assert.deepEqual([check.code, check.stdout], [0, 'dist/ is up to date\n']);
});

test('bin: global sync honors HOME', (t) => {
  const source = makeRepo(t);
  const home = tmpDir(t);
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  const r = spawnSync(process.execPath, [BIN, 'sync', '--scope', 'global', '--targets', 'dsh', '--source', source], { env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(home, '.agents/AGENTS.md')));
  const u = spawnSync(process.execPath, [BIN, 'unlink', '--scope', 'global'], { env, encoding: 'utf8' });
  assert.equal(u.status, 0, u.stderr);
  assert.deepEqual(snapshot(home), {});
});

test('selection flags override config for one run and validate names', async (t) => {
  const source = makeRepo(t);
  const project = tmpDir(t);
  writeTree(project, { '.flowkit/config.json': '{"targets":["dsh"],"select":{"skills":{"include":["demo-skill"]}}}' });
  const first = await run(['sync', '--source', source], { cwd: project });
  assert.equal(first.code, 0, first.stderr);
  assert.equal(fs.existsSync(path.join(project, '.agents/skills/other-skill')), false);
  const flagged = await run(['sync', '--skills', 'all', '--rules', 'none', '--source', source], { cwd: project });
  assert.equal(flagged.code, 0, flagged.stderr);
  assert.match(flagged.stdout, /created \.agents\/skills\/other-skill/);
  assert.match(flagged.stdout, /removed AGENTS\.md/);
  const back = await run(['sync', '--source', source], { cwd: project });
  assert.match(back.stdout, /removed \.agents\/skills\/other-skill/);
  const typo = await run(['sync', '--skills', 'demo-skil', '--source', source], { cwd: project });
  assert.equal(typo.code, 2);
  assert.match(typo.stderr, /"demo-skil" does not exist/);
  const mixed = await run(['sync', '--agents', 'a,-b', '--source', source], { cwd: project });
  assert.equal(mixed.code, 2);
  const bad = tmpDir(t);
  writeTree(bad, { '.flowkit/config.json': '{"select":{"skills":"some"}}' });
  const invalid = await run(['sync', '--targets', 'dsh', '--source', source], { cwd: bad });
  assert.equal(invalid.code, 1);
  assert.match(invalid.stderr, /select\.skills: must be true, false/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/cli.test.mjs`
Expected: FAIL with `Cannot find module '.../src/cli.mjs'`.

- [ ] **Step 3: Write the CLI**

`src/cli.mjs`:

```js
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { FlowkitError } from './errors.mjs';
import { adapterNames, parseTargetList } from './adapters/index.mjs';
import { loadRepo, formatIssue } from './repo.mjs';
import { buildArtifacts, writeDist, checkDist } from './build.mjs';
import { loadConfig } from './state.mjs';
import { KINDS, parseSelectFlag } from './select.mjs';
import { runSync } from './engine/sync.mjs';
import { runUnlink } from './engine/unlink.mjs';
import { runDoctor } from './engine/doctor.mjs';

export const PACKAGE_ROOT = fileURLToPath(new URL('..', import.meta.url));

const USAGE = `Usage: flowkit <command> [options]

Commands:
  sync     Install or update flowkit assets for the selected targets
  build    Validate assets and compile dist/ (--check verifies without writing)
  doctor   Verify assets and the current installation (--json for tooling)
  unlink   Remove everything flowkit installed in the selected scope

Options:
  --scope project|global   Install scope (default: project)
  --targets all|<list>     Comma-separated targets: ${adapterNames().join(', ')}
  --skills <sel>           Which skills: all | none | a,b | -a,-b (exclude)
  --agents <sel>           Which agents: same forms as --skills
  --rules <sel>            Which rule files: same forms as --skills
  --copy                   Copy files instead of creating symlinks
  --dry-run                Show what sync would change; write nothing
  --check                  build: fail if dist/ is missing or stale
  --json                   doctor: print a JSON report
  --project <dir>          Project directory (default: current directory)
  --source <dir>           Canonical asset root (default: this package)
  -h, --help               Show this help
  -v, --version            Show the version`;

const OPTIONS = {
  scope: { type: 'string' },
  targets: { type: 'string' },
  skills: { type: 'string' },
  agents: { type: 'string' },
  rules: { type: 'string' },
  copy: { type: 'boolean' },
  'dry-run': { type: 'boolean' },
  check: { type: 'boolean' },
  json: { type: 'boolean' },
  project: { type: 'string' },
  source: { type: 'string' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
};

const ALLOWED = {
  sync: ['scope', 'targets', 'skills', 'agents', 'rules', 'copy', 'dry-run', 'project', 'source'],
  build: ['check', 'source'],
  doctor: ['scope', 'targets', 'skills', 'agents', 'rules', 'json', 'project', 'source'],
  unlink: ['scope', 'project'],
};

function readVersion() {
  return JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8')).version;
}

function resolveContext(values, { cwd, home }) {
  const scope = values.scope ?? 'project';
  if (scope !== 'project' && scope !== 'global') {
    throw new FlowkitError(`--scope must be project or global, got "${scope}"`, 2);
  }
  if (scope === 'global' && values.project !== undefined) {
    throw new FlowkitError('--project cannot be combined with --scope global', 2);
  }
  const root = scope === 'global' ? home : path.resolve(cwd, values.project ?? '.');
  let config;
  try {
    config = loadConfig(root);
  } catch (error) {
    throw new FlowkitError(error.message);
  }
  const sourceRoot = path.resolve(cwd, values.source ?? PACKAGE_ROOT);
  const rawTargets = values.targets ?? config.targets;
  const targets = rawTargets === undefined ? null : Array.isArray(rawTargets) ? rawTargets : parseTargetList(rawTargets);
  const select = { ...config.select };
  const strictKinds = [];
  for (const kind of Object.keys(KINDS)) {
    if (values[kind] === undefined) continue;
    select[kind] = parseSelectFlag(kind, values[kind]);
    strictKinds.push(kind);
  }
  return { scope, root, config, sourceRoot, targets, select, strictKinds };
}

const SYNC_VERBS = {
  create: 'created', update: 'updated', unchanged: 'unchanged', modified: 'skipped (modified)', shared: 'shared',
  removed: 'removed', 'already-missing': 'already missing', 'kept-modified': 'kept (modified by user)',
};
const DRY_VERBS = {
  create: 'would create', update: 'would update', unchanged: 'unchanged', modified: 'would skip (modified)', shared: 'shared',
  remove: 'would remove',
};

function cmdSync(values, ctx, log) {
  if (ctx.targets === null) {
    throw new FlowkitError('no targets selected; pass --targets all|<list> or create .flowkit/config.json with "targets"');
  }
  const mode = values.copy ? 'copy' : ctx.config.mode ?? 'symlink';
  const dryRun = values['dry-run'] ?? false;
  const { results, notes, warnings } = runSync({
    sourceRoot: ctx.sourceRoot, root: ctx.root, scope: ctx.scope, targets: ctx.targets,
    mode, dryRun, select: ctx.select, strictKinds: ctx.strictKinds,
  });
  const verbs = dryRun ? DRY_VERBS : SYNC_VERBS;
  for (const r of results) log(`${verbs[r.status]} ${r.dest}${r.reason ? ` — ${r.reason}` : ''}`);
  for (const warning of warnings) log(`warning: ${warning}`);
  for (const note of notes) log(`note: ${note}`);
  const modified = results.filter((r) => r.status === 'modified' || r.status === 'kept-modified').length;
  log(`${dryRun ? 'dry run: ' : ''}${results.length} item(s) in ${ctx.root} (${mode})${modified ? `; ${modified} modified item(s) left untouched` : ''}`);
  return 0;
}

function cmdBuild(values, ctx, log, logErr) {
  const repo = loadRepo(ctx.sourceRoot);
  if (repo.issues.length > 0) {
    for (const issue of repo.issues) logErr(formatIssue(issue));
    return 1;
  }
  const artifacts = buildArtifacts(repo);
  if (values.check) {
    const problems = checkDist(repo.root, artifacts);
    for (const p of problems) logErr(p);
    if (problems.length === 0) log('dist/ is up to date');
    return problems.length === 0 ? 0 : 1;
  }
  writeDist(repo.root, artifacts);
  log(`built ${artifacts.size} artifact(s) into ${path.join(repo.root, 'dist')}`);
  return 0;
}

function cmdDoctor(values, ctx, log) {
  const mode = ctx.config.mode ?? 'symlink';
  const report = runDoctor({
    sourceRoot: ctx.sourceRoot, root: ctx.root, scope: ctx.scope, targets: ctx.targets,
    mode, select: ctx.select, strictKinds: ctx.strictKinds,
  });
  if (values.json) {
    log(JSON.stringify(report, null, 2));
  } else {
    for (const c of report.checks) log(`[${c.level}] ${c.path ? `${c.path}: ` : ''}${c.message}`);
    if (ctx.targets === null) log('note: no targets selected; only recorded installs were checked');
    log(report.ok ? 'doctor: ok' : `doctor: ${report.checks.filter((c) => c.level === 'error').length} error(s)`);
  }
  return report.ok ? 0 : 1;
}

function cmdUnlink(values, ctx, log) {
  const results = runUnlink({ root: ctx.root });
  const words = { removed: 'removed', missing: 'already missing', modified: 'kept (modified by user)' };
  for (const r of results) log(`${words[r.outcome]} ${r.dest}`);
  log(results.length === 0 ? 'nothing to unlink' : `unlinked ${results.filter((r) => r.outcome === 'removed').length} item(s)`);
  return 0;
}

const COMMANDS = { sync: cmdSync, build: cmdBuild, doctor: cmdDoctor, unlink: cmdUnlink };

/** Run the CLI. io: { stdout(text), stderr(text), cwd, home }. Resolves to the exit code. */
export async function main(argv, io = {}) {
  const stdout = io.stdout ?? ((s) => process.stdout.write(s));
  const stderr = io.stderr ?? ((s) => process.stderr.write(s));
  const env = { cwd: io.cwd ?? process.cwd(), home: io.home ?? os.homedir() };
  const log = (line) => stdout(`${line}\n`);
  const logErr = (line) => stderr(`${line}\n`);
  let parsed;
  try {
    parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
  } catch (error) {
    logErr(`flowkit: ${error.message}\n\n${USAGE}`);
    return 2;
  }
  const { values, positionals } = parsed;
  if (values.version) {
    log(readVersion());
    return 0;
  }
  if (values.help) {
    log(USAGE);
    return 0;
  }
  const [command, ...extra] = positionals;
  if (!command || !(command in COMMANDS)) {
    logErr(`${command ? `flowkit: unknown command "${command}"\n\n` : ''}${USAGE}`);
    return 2;
  }
  if (extra.length > 0) {
    logErr(`flowkit ${command}: unexpected argument "${extra[0]}"`);
    return 2;
  }
  for (const key of Object.keys(values)) {
    if (!ALLOWED[command].includes(key)) {
      logErr(`flowkit ${command}: option --${key} is not supported`);
      return 2;
    }
  }
  try {
    const ctx = resolveContext(values, env);
    return COMMANDS[command](values, ctx, log, logErr);
  } catch (error) {
    if (!(error instanceof FlowkitError)) throw error;
    logErr(`flowkit: ${error.message}`);
    return error.exitCode;
  }
}
```

- [ ] **Step 4: Write the executable**

`bin/flowkit.mjs`:

```js
#!/usr/bin/env node
import { main } from '../src/cli.mjs';

process.exitCode = await main(process.argv.slice(2));
```

Run: `chmod +x bin/flowkit.mjs`

- [ ] **Step 5: Run test to verify it passes**

Run: `node --test tests/cli.test.mjs`
Expected: PASS, 7 tests.

- [ ] **Step 6: Run the full suite**

Run: `npm test`
Expected: PASS, 95 tests, 0 failures.

- [ ] **Step 7: Manual smoke check**

Run:

```bash
node bin/flowkit.mjs --version
node bin/flowkit.mjs --help
```

Expected: `0.1.0`, then the usage text listing `sync`, `build`, `doctor`, `unlink`, and the `--skills/--agents/--rules` options.

- [ ] **Step 8: Commit**

```bash
git add src/cli.mjs bin/flowkit.mjs tests/cli.test.mjs
git commit -m "feat: flowkit CLI with sync, build, doctor, unlink, and selection flags"
```

---

## Final verification

- [ ] `npm test` passes on Node 20 and on the newest local Node (95 tests, 0 failures). Use `npx -y node@20 --test` to check the version floor.
- [ ] `npm pack --dry-run` lists only `bin/`, `src/`, `README.md` (if present), `LICENSE`, and `package.json`. The asset directories and `dist/` are absent until Plan 2.
- [ ] `grep -rn "from '[^.n]" src bin` prints nothing. Every import is relative (`./`, `../`) or a `node:` builtin, so the package has no runtime dependencies.

## Spec coverage for Plan 1

| Spec requirement | Task |
|---|---|
| §4.1 skill frontmatter, name==folder, ≤ 500 lines, references exist, no tokens | 2, 3 |
| §4.2 strict agent shape, ≤ 16 KB | 4 |
| §4.3 rule concatenation, markers, ≤ 8 KB, outside bytes preserved | 5, 6 |
| §6.1 `sync` (scope/targets/selection/copy/dry-run), `build --check`, `doctor --json`, `unlink` | 12–16 |
| §6.2 `dsh` and `pilot-board` mappings; unsupported scope reported | 10 |
| §6.3 one managed block per file; duplicates/nested/unclosed → conflict; created file removed when empty | 6, 11, 12 |
| §6.4 config/state, atomic writes, preflight abort, symlink containment, copy-mode hashes, no overwrite of modified items, idempotent unlink, fence-aware markers | 9–13 |
| §6.6 `select` config, filtering before adapters, rules block from selected files, desired-state removal, `--skills/--agents/--rules` flags, unknown-name warning vs flag error | 8, 9, 12, 14, 16 |
| §7.2 exit codes, no partial writes on conflict, EPERM → `--copy` guidance | 12, 16 |
| §7.3 unit + fixture integration tests, idempotency, byte-for-byte unlink, dry-run, temporary HOME, selective install | all |

Deferred by design:
- **Plan 2:** `flowkit.manifest.json` (pin, required skills, asset inventory, `uses`) and its validation.
- **Plan 3:** `init` wizard, `--with-deps`, superpowers checks, duplicate detection, dependency warnings, `agents.meta.json`, and the `claude`/`codex`/`cursor`/`gemini`/`opencode` adapters.
- **Plan 4:** manifests, DSH bundle, CI, and docs.
