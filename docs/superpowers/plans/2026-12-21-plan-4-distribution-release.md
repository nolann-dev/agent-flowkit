# agent-flowkit Plan 4 — Native Distribution, CI, and Docs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the same canonical assets installable through native plugin channels (Claude Code, Codex, Gemini CLI, DSH bundle), add CI across Node versions and OSes including Windows in copy mode, and ship complete, accurate open-source documentation and smoke guides.

**Architecture:** Manifests are static JSON/YAML files at the repository root that point at the root `skills/` and `agents/`. A manifest test validates each against the facts in spec §6.5 and keeps versions in lockstep with `package.json`. The DSH bundle is a ~15-line host plugin that mounts DSH's filesystem skill provider over the package's `skills/`. It is tested with a stub module so tests need no DSH install. CI runs `npm run check`.

**Tech Stack:** Node ≥ 20, GitHub Actions, Markdown.

**Spec:** §6.5, §7.3 (CI, smoke), §8, §9.

**Depends on:** Plans 1–3 complete.

## Global Constraints

- All earlier constraints apply. The npm package keeps **zero runtime dependencies**. `@deepseek-ai/dsh-skill-filesystem` is an **optional** peer (`peerDependenciesMeta.optional: true`).
- Manifest versions always equal `package.json` `version`.
- Docs state only verified facts (spec §6.2 table and its "facts" paragraph). Each per-harness doc lists the exact paths written, the scope support, manual steps, and the smoke procedure.
- No secrets in the repo; no telemetry.

## File map

| File | Responsibility |
|---|---|
| `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json` | Claude Code plugin + marketplace (`source: "./"`) |
| `plugin.json` | Codex / Agent Plugins manifest (root `skills/` auto-discovered) |
| `.agents/plugins/marketplace.json` | Codex marketplace entry (local source `./`) |
| `gemini-extension.json` | Gemini CLI extension (`name`, `version`, `description`) |
| `cordis.patch.yml`, `extensions/dsh/index.mjs` | DSH bundle |
| `package.json` (modify) | `exports`, `dsh.bundle.patch`, optional peer, `files`, `scripts.check` |
| `tests/manifests.test.mjs`, `tests/dsh-bundle.test.mjs` | Manifest and bundle tests |
| `tests/helpers.mjs` (modify) | `SYMLINKS` flag; symlink-only tests skip on Windows |
| `scripts/pack-smoke.mjs` | `npm pack` → install into a temp dir → run `flowkit --version`, `build --check`, a copy-mode sync/unlink |
| `.github/workflows/ci.yml` | Matrix CI |
| `README.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `CHANGELOG.md` | OSS docs |
| `docs/harnesses/{dsh,pilot-board,claude-code,codex,cursor,gemini,opencode}.md` | Per-harness docs |
| `tests/smoke/{dsh,pilot-board,claude-code,codex,cursor,gemini,opencode}.md` | Manual smoke guides |

---

### Task 1: Native manifests

**Files:** the five manifest files; `tests/manifests.test.mjs`.

**Content (minimal, verified shapes):**
- `.claude-plugin/plugin.json`: `{ "name": "agent-flowkit", "version": <pkg>, "description": <pkg description>, "license": "MIT" }`. This relies on the default `skills/` and `agents/` directories. Do **not** set an `agents` key, because it would replace the default.
- `.claude-plugin/marketplace.json`: `{ "name": "agent-flowkit", "owner": { "name": "agent-flowkit contributors" }, "plugins": [{ "name": "agent-flowkit", "source": "./", "description": … }] }`.
- `plugin.json`: `{ "$schema": "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json", "name": "agent-flowkit", "version": <pkg>, "description": … }`.
- `.agents/plugins/marketplace.json`: `{ "name": "agent-flowkit", "plugins": [{ "name": "agent-flowkit", "source": { "source": "local", "path": "./" }, "policy": { "installation": "AVAILABLE", "authentication": "ON_INSTALL" }, "category": "Productivity" }] }`.
- `gemini-extension.json`: `{ "name": "agent-flowkit", "version": <pkg>, "description": … }`.

**Tests:** each file parses; the required fields are present with the exact values above; every version equals `package.json`; every plugin name is `agent-flowkit`; Claude `source` is `./`; no manifest sets `agents`/`skills` paths that would override the defaults; the `.agents/plugins` source path resolves to the repo root, which contains `skills/`.

Commit: `feat: native plugin manifests for Claude Code, Codex, Gemini CLI`.

---

### Task 2: DSH bundle

**Files:** `cordis.patch.yml`, `extensions/dsh/index.mjs`, `package.json`; `tests/dsh-bundle.test.mjs`.

`cordis.patch.yml`:

```yaml
- insert:
    - id: agent-flowkit
      name: agent-flowkit
```

`extensions/dsh/index.mjs`:

```js
import { fileURLToPath } from 'node:url'
import * as SkillFilesystem from '@deepseek-ai/dsh-skill-filesystem'

export const name = 'agent-flowkit'

export function apply(ctx) {
  ctx.plugin(SkillFilesystem, {
    providerName: 'agent-flowkit',
    includeDefaultRoots: false,
    watch: false,
    bundledSkillDir: fileURLToPath(new URL('../../skills', import.meta.url)),
  })
}
```

`package.json` additions:
- `"exports": { ".": "./extensions/dsh/index.mjs", "./package.json": "./package.json" }`
- `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }`
- `"peerDependencies": { "@deepseek-ai/dsh-skill-filesystem": "*" }` with `"peerDependenciesMeta": { "@deepseek-ai/dsh-skill-filesystem": { "optional": true } }`
- `files` gains `extensions/` and `cordis.patch.yml`.

**Test:**
- Copy `extensions/dsh/index.mjs` into a temp package that has a stub `node_modules/@deepseek-ai/dsh-skill-filesystem/index.mjs`, which exports a marker.
- Import it, call `apply(fakeCtx)`, and assert `ctx.plugin` was called once with the stub and `{ providerName: 'agent-flowkit', includeDefaultRoots: false, bundledSkillDir: <abs path ending in /skills> }`.
- Also assert `package.json` has the `dsh.bundle.patch` path and the patch file exists and parses as the YAML above (string compare).
- Assert `npm pack --dry-run --json` lists `extensions/dsh/index.mjs`, `cordis.patch.yml`, `skills/`, `agents/`, `rules/`, `dist/`, and **no** runtime `dependencies`.

Commit: `feat: DSH bundle mounting the bundled skills`.

---

### Task 3: Windows compatibility and pack smoke

**Files:** `tests/helpers.mjs` (export `SYMLINKS = process.platform !== 'win32'`), every test that creates symlinks or syncs in symlink mode (add `{ skip: !SYMLINKS }`; copy-mode variants still run), `scripts/pack-smoke.mjs`, `package.json` scripts:

```json
"scripts": {
  "test": "node --test",
  "check": "node --test && node bin/flowkit.mjs build --check && node scripts/pack-smoke.mjs"
}
```

`scripts/pack-smoke.mjs` does the following:
1. Runs `npm pack --json` into a temp dir.
2. Runs `npm install --no-audit --no-fund --omit=peer <tgz>` into a fresh temp project.
3. Runs `npx flowkit --version` (expects the package version).
4. Runs `flowkit build --check --source <installed package>` (expects exit 0).
5. Runs `flowkit sync --copy --targets dsh` in a temp project, then `doctor --targets dsh --no-deps` (expects exit 0), then `unlink` (expects the project to be restored).

It exits non-zero on the first failure and prints the failing step. No network is needed beyond the local tarball.

Commit: `test: windows copy-mode compatibility and npm pack smoke`.

---

### Task 4: CI

**Files:** `.github/workflows/ci.yml`.

- Triggers: `push` to `main`, `pull_request`.
- Jobs:
  - `test`: matrix `os: [ubuntu-latest, macos-latest]` × `node: [20, 22, 24]`; steps are checkout, setup-node, `npm run check`.
  - `windows`: `windows-latest`, node 22, `npm run check` (symlink tests skip; copy mode runs).
- No secrets are used and there are no network-dependent tests.
- Set `permissions: contents: read`.

Verify locally with `npm run check`. Commit: `ci: test matrix for node 20/22/24 on linux, macos, windows`.

---

### Task 5: Documentation and OSS files

**Files:** `README.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1, unmodified text with a contact placeholder replaced by "the maintainers via GitHub issues"), `SECURITY.md`, `CHANGELOG.md` (Keep a Changelog; `## [Unreleased]` with Added entries for v0.1.0 features), `docs/harnesses/*.md`, `tests/smoke/*.md`.

**README must cover** (spec §8):
- what it is and the superpowers relationship;
- quick start `npx agent-flowkit init`;
- a non-interactive `flowkit sync` example with `--skills/--agents/--rules`;
- the six circles table and the human gates;
- the per-harness install table (CLI, native manifests, `npx skills add <owner>/agent-flowkit`);
- selective install, overlays, `doctor`, and `unlink`/uninstall;
- the no-telemetry/no-network policy.

**CONTRIBUTING must include** the asset recipe from spec §4.4:
1. Add or edit the skill directory, agent file, or rule file.
2. Add or edit its `flowkit.manifest.json` entry (`uses`).
3. Run `node bin/flowkit.mjs build` and `npm test`.
It must also state that no code change is needed, describe how to write an overlay, and say to run `npm run check`.

**Per-harness docs** contain:
- the exact paths written for project and global scope (from spec §6.2);
- manual steps (pilot-board: map a model per agent on the board; cursor: global rules are settings-only);
- the env overrides;
- verification.

**Smoke guides**, one per harness, each a checklist:
1. Install into a scratch repo.
2. Confirm the harness lists the skills and agents.
3. Invoke the router with a sample request and confirm the announced circle.
4. Run `doctor`.
5. Run `unlink`, and confirm a clean tree with `git status --porcelain` empty.

DSH, pilot-board, and Claude Code guides also include one gated feature flow (Gate 1 plan approval, Gate 2 finish), and the pilot-board guide includes a milestone with board gates respected.

**Test:** `tests/docs.test.mjs` asserts:
- every file exists;
- README mentions every circle name and every target name;
- each `docs/harnesses/<t>.md` contains every path the corresponding adapter writes (computed by planning the adapter against the fixture repo and checking each op's dest root appears);
- `CHANGELOG.md` has an `## [Unreleased]` section.

Commit: `docs: README, contributing, security, conduct, changelog, harness docs, smoke guides`.

---

## Final verification

- [ ] `npm run check` is green locally.
- [ ] Every manifest validates, and the versions are in lockstep.
- [ ] `npm pack --dry-run` shows the expected file list and no runtime dependencies.
- [ ] The release smoke (DSH, pilot-board, Claude Code guides) is listed in the hand-off for the human to run. Agents cannot drive those GUIs, so the hand-off says so explicitly.
