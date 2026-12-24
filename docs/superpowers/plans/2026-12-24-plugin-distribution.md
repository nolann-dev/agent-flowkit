# Plugin distribution Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the repository installable as a plugin, with always-on rules, in Claude Code, Codex, Antigravity, and DSH, by giving an agent the URL.

**Architecture:** The repository root is the plugin. Thin manifests point at canonical `skills/`, `agents/`, and `rules/`. Rules load through a `cat` hook, native rules, or a DSH prompt section, all from the same source.

**Tech Stack:** Node 20+ built-ins, `node:test`, JSON and Markdown manifests.

**Spec:** [2026-12-24-plugin-distribution-design.md](../specs/2026-12-24-plugin-distribution-design.md)

## Global Constraints

- No runtime npm dependencies.
- `dist/rules/AGENTS.block.md` stays byte-identical.
- The hook only prints a file: no script, network access, or Node requirement.
- Docs are in English except `README.vi.md`.
- Every behavior change starts with a failing test. `npm run check` passes at every commit.
- Real installs use a throwaway home. Nothing is pushed or published.

---

### Task 1: Rule frontmatter

**Files:** `src/validate/rules.mjs`, `rules/*.md`, `tests/rules-compile.test.mjs`, `tests/content.test.mjs`

**Produces:** `loadRules(root).rules[]` is `{ name, content, trigger }`, where `content` excludes frontmatter and `trigger` may be undefined.

- [ ] Test that frontmatter is stripped from the block, that an invalid trigger is reported, and that each canonical rule has `trigger: always_on`. Run; expect failures.
- [ ] Parse frontmatter with `parseFrontmatter` when the file opens with a closed `---` block. Accept `always_on`, `model_decision`, `glob`, and `manual`.
- [ ] Add the frontmatter to the three rules. `git diff --exit-code dist/` stays clean after `flowkit build`.
- [ ] Commit `feat: rules carry an always_on trigger for native loading`.

### Task 2: Session hook and manifests

**Files:** `hooks/session-start.json`, `.antigravity-plugin/plugin.json`, `.claude-plugin/*.json`, `plugin.json`, `gemini-extension.json`, `package.json`, `assets/icon.svg`, `locale/{en,vi}.json`, `scripts/sync-manifests.mjs`, `bin/` to `cli/`, `tests/manifests.test.mjs`, `tests/session-hook.test.mjs`, `tests/dsh-bundle.test.mjs`

**Produces:** `syncManifests(root, { check })` returns the relative paths that differ, and writes them unless `check` is true.

- [ ] Test the exact hook command, its real output, both manifest references, shared metadata, named paths, drift detection, and the absence of a root `bin/`. Run; expect failures.
- [ ] Add the hook, manifests, icon, locale files, and sync script. Move the CLI entry and update every live reference.
- [ ] Add `node scripts/sync-manifests.mjs --check` to `npm run check`.
- [ ] Run both real validators.
- [ ] Commit `feat: native manifests and session hook for four harnesses`.

### Task 3: DSH rules section

**Files:** `extensions/dsh/index.mjs`, `tests/dsh-bundle.test.mjs`

**Consumes:** `dist/rules/AGENTS.block.md`.

- [ ] Test that `apply` registers `{ name: 'agent-flowkit:rules', order: 100, interpolate: false, text }` and the skill provider, and that `inject` is `['systemPrompt']`. Run; expect failure.
- [ ] Read the block once in `apply` and call `ctx.systemPrompt.section(...)`.
- [ ] Commit `feat: DSH bundle loads the rules`.

### Task 4: Double-install warning

**Files:** `src/native.mjs`, `src/engine/doctor.mjs`, `tests/native.test.mjs`

**Produces:** `nativePluginInstalled(target, { home, root })` returns a boolean and never throws.

- [ ] Test Claude user, matching-project, and other-project records; the Codex cache directory; missing and malformed records; and the `doctor` warning. Run; expect failures.
- [ ] Read `~/.claude/plugins/installed_plugins.json` and `~/.codex/plugins/cache/agent-flowkit/agent-flowkit`. Warn with code `duplicate-rules` when that target's rules are recorded in state.
- [ ] Commit `feat: doctor warns when plugin and CLI both load rules`.

### Task 5: Documentation

**Files:** `INSTALL.md`, `AGENTS.md`, `README.md`, `README.vi.md`, `docs/WORKFLOW.md`, `docs/RULES.md`, `docs/harnesses/*.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `tests/docs.test.mjs`

- [ ] Test harness coverage in `INSTALL.md`, circle coverage in `WORKFLOW.md`, rule coverage in `RULES.md`, install prompts in both READMEs, and local links. Run; expect failures.
- [ ] Write the docs from the skills and from commands that were actually run.
- [ ] Commit `docs: agent install guide, workflow, rules, and Vietnamese README`.

### Task 6: CI and real installs

**Files:** `.github/workflows/ci.yml`, `docs/harnesses/*.md`

- [ ] Add a job for `claude plugin validate . --strict`. Add Antigravity only if its CLI installs without sign-in; otherwise put it in the release checklist.
- [ ] Install the branch in Claude Code, Codex, Antigravity, and DSH using throwaway homes. Compare with the spec's evidence table.
- [ ] Review the whole diff, run `npm run check`, and commit.
