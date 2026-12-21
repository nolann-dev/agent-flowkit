# agent-flowkit Plan 3 — Adapters, Overlays, Dependencies, and Init Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Every task is TDD: write the listed tests first, watch them fail, implement, watch them pass, commit.

**Goal:** Complete the CLI. Add the remaining five target adapters, `agents.meta.json` enrichment, the `CLAUDE.md` import rules, overlays, environment-override warnings, superpowers discovery and `--with-deps`, foreign-duplicate detection, and the interactive `init` wizard with item selection.

**Architecture:** Every new target is one adapter module that returns ops (`install`/`file`/`block`, plus a new `line` op for the Claude import). Agent compilers are pure functions `(agent, meta) → string`, one per format, in `src/compile/`. The engine gets one new op kind (`line`) handled in preflight, apply, and remove. Overlays merge into `loadRepo`. Dependency discovery is a read-only scanner. `--with-deps` is the only code that touches the network, through an injectable `git` runner. `init` is a pure flow over an injected `ask` interface, so it is fully scriptable in tests.

**Tech Stack:** Node ≥ 20 ESM, `node:test`, `node:readline/promises`, `node:child_process` (`execFileSync('git', …)` only).

**Spec:** §4.2 (meta), §6.1–6.7, §7.

**Depends on:** Plans 1 and 2 complete.

## Global Constraints

- All Plan 1 and Plan 2 constraints apply.
- Verified paths (spec §6.2) are the only paths written. Adapters never guess; unsupported scope/component → issue or note.
- `agents.meta.json` keys per target (anything else is a validation error):
  - `claude`: `tools` (string or string[]), `model`, `color`, `permissionMode`, `effort`
  - `codex`: `model`, `model_reasoning_effort` (`low|medium|high|xhigh`)
  - `gemini`: `tools` (string[]), `model`, `temperature` (number), `max_turns` (integer)
  - `opencode`: `model`, `color`, `hidden` (boolean), `steps` (integer)
- The only external process is `git` (clone/checkout) for `--with-deps`; never run scripts from a clone; tests never use the network (a local bare repo fixture simulates the remote).
- `init` must work with no TTY only by failing fast: exit 2 with a suggested `flowkit sync …` command.

## File map

| File | Responsibility |
|---|---|
| `src/meta.mjs` | Load/validate `agents/agents.meta.json` (+ overlay meta) |
| `src/compile/yaml.mjs` | Minimal safe YAML frontmatter emitter (scalars, string lists) |
| `src/compile/toml.mjs` | Minimal TOML emitter (strings incl. multi-line, numbers, booleans) |
| `src/compile/agents.mjs` | `claudeAgent`, `codexAgent`, `geminiAgent`, `opencodeAgent` compilers |
| `src/rules/imports.mjs` | Fence-aware `@AGENTS.md` import detection; add/remove import line |
| `src/adapters/{claude,codex,cursor,gemini,opencode}.mjs` | Target adapters |
| `src/adapters/index.mjs` (modify) | Register adapters; adapters declare `reads` (skill roots the harness scans) and `installsAgents` |
| `src/engine/{preflight,apply,remove}.mjs` (modify) | `line` op kind |
| `src/overlays.mjs`, `src/repo.mjs` (modify) | Overlay merge |
| `src/env.mjs` | Environment-override checks |
| `src/deps/discover.mjs` | Find superpowers skills and foreign duplicates in skill roots |
| `src/deps/install.mjs` | `--with-deps`: reuse or clone pinned tag, link missing skills |
| `src/init/detect.mjs`, `src/init/wizard.mjs`, `src/init/prompt.mjs` | Harness detection, wizard flow, readline prompt adapter |
| `src/cli.mjs` (modify) | `init`, `--with-deps`, `--no-deps`, overlay/env/deps reporting |
| `src/build.mjs` (modify) | Per-target compiled agent artifacts in `dist/` |

---

### Task 1: Agent meta and compilers

**Files:** `src/meta.mjs`, `src/compile/yaml.mjs`, `src/compile/toml.mjs`, `src/compile/agents.mjs`; tests `tests/meta.test.mjs`, `tests/compile-agents.test.mjs`.

**Interfaces:**
- `loadMeta(root, agentNames) → { meta: { [agent]: { claude?, codex?, gemini?, opencode? } }, issues }`. `loadRepo` calls it and exposes `repo.meta` (default `{}`), with meta issues included in `repo.issues`. Missing file → `{}`. Unknown agent → `agents/agents.meta.json: <agent>: unknown agent`. Unknown target or key, or a wrong type → `agents/agents.meta.json: <agent>.<target>.<key>: <problem>`.
- `yamlFrontmatter(fields: [key, value][]) → string` emits `---\n…\n---\n`. Strings are always JSON-quoted, which is valid YAML. Arrays become flow lists of quoted strings. Numbers and booleans are emitted bare.
- `tomlString(s)`: multi-line strings use a literal `'''…'''` block unless the text contains `'''`, then a basic `"""…"""` block with `\` and `"""` escaped. Single-line strings use JSON-style basic strings.
- `claudeAgent(agent, meta?) → string`: frontmatter `name`, `description`, then meta.claude fields in the fixed key order of the constraint list, then a blank line and the canonical body.
- `codexAgent(agent, meta?) → string`: TOML with `name`, `description`, the optional meta.codex keys, then `developer_instructions` = the body.
- `geminiAgent(agent, meta?)`: frontmatter `name`, `description`, then meta.gemini.
- `opencodeAgent(agent, meta?)`: frontmatter `description`, `mode: "subagent"`, then meta.opencode. There is no `name`, because OpenCode takes the id from the filename.

**Tests (write first):**
- Golden outputs for each compiler with and without meta, using a fixture agent whose body contains `'''`, `"""`, a backslash, and a fenced code block.
- Each output re-parses: the YAML outputs through `parseFrontmatter` (values equal the inputs after unquoting), and the TOML through a small test-only TOML string reader for the fields used.
- Meta validation messages exactly as specified, including unknown-agent and wrong-type cases.

Commit: `feat: agent meta and per-harness agent compilers`.

---

### Task 2: `line` op kind and Claude import rules

**Files:** `src/rules/imports.mjs`, modify `src/engine/preflight.mjs`, `src/engine/apply.mjs`, `src/engine/remove.mjs`, `src/state.mjs` (entry doc); tests `tests/imports.test.mjs`, `tests/line-op.test.mjs`.

**Interfaces:**
- `hasImport(text, target = 'AGENTS.md') → boolean`. It is true when a line outside code fences and inline code is exactly `@AGENTS.md` or `@./AGENTS.md` (surrounding whitespace allowed).
- `addImportLine(text|null) → { text, sep }` mirrors `upsertBlock`. It appends `@AGENTS.md\n` with the same separator rules.
- `removeImportLine(text, sep) → string` is the exact inverse.
- New op `{ kind: 'line', dest, content: '@AGENTS.md' }` and state entry `{ kind: 'line', dest, sep, createdFile }`. Preflight statuses:
  - absent → `create`;
  - present and already importing with no entry → `unchanged` (not managed; nothing recorded);
  - managed and the line still present → `unchanged`;
  - managed and the line gone → `create`.
  - A `line` op never conflicts.
- `removeManaged` for `line` removes the line only if it is present and unchanged, and deletes the file only if flowkit created it and it becomes empty.

**Claude project rule decision** (computed in the claude adapter at plan time from the current `CLAUDE.md` and `AGENTS.md` bytes; spec §6.3):
1. `CLAUDE.md` absent → `line` op, which creates the file containing `@AGENTS.md\n`.
2. `CLAUDE.md` already imports `AGENTS.md` → no op.
3. `CLAUDE.md` byte-identical to `AGENTS.md` and non-empty → `block` op on `CLAUDE.md` with the same content as the `AGENTS.md` block.
4. Otherwise → `line` op (append).

Adapters therefore receive `root` in `plan({ repo, scope, root })`. Plan 1 adapters ignore it.

**Tests:** import detection inside a fence or inline code does not count; round trip `add` then `remove` is byte-exact for `''`, `'x'`, `'x\n'`, and CRLF; each decision case 1–4; unlink restores `CLAUDE.md` byte-for-byte in every case; a user-edited import line (for example `@AGENTS.md # mine`) is reported as modified and kept.

Commit: `feat: claude import line op and CLAUDE.md rules`.

---

### Task 3: Five adapters and the `reads` contract

**Files:** `src/adapters/{claude,codex,cursor,gemini,opencode}.mjs`, modify `src/adapters/index.mjs`, `src/engine/plan.mjs` (pass `root`), `src/build.mjs`; tests `tests/adapters-more.test.mjs`, `tests/sync-all-targets.test.mjs`.

**Adapter contract additions:** `{ name, scopes, reads: { project: string[], global: string[] }, installsAgents: boolean, plan({ repo, scope, root }) }` (adapters read `repo.meta`)`. `reads` lists the skill roots that harness scans (verified, spec §6.2). Task 6 uses it for duplicate detection.

| Adapter | Scope | Ops |
|---|---|---|
| `claude` | project, global | skills → `.claude/skills/<n>` (install); agents → `.claude/agents/<n>.md` (`file`, `claudeAgent`); rules: project per Task 2 decision; global `block` on `.claude/CLAUDE.md` |
| `codex` | project, global | skills → `.agents/skills/<n>`; agents → `.codex/agents/<n>.toml` (`file`, `codexAgent`); rules: project `AGENTS.md` block; global `block` on `.codex/AGENTS.md` |
| `cursor` | project, global | skills → `.agents/skills/<n>`; rules: project `AGENTS.md` block; global: no rules op + note `cursor: user rules are settings-only; paste dist/rules/AGENTS.block.md into Cursor Settings → Rules if wanted` |
| `gemini` | project, global | skills → `.agents/skills/<n>`; agents → `.gemini/agents/<n>.md` (`file`, `geminiAgent`); rules: `block` on `GEMINI.md` (project) or `.gemini/GEMINI.md` (global) |
| `opencode` | project, global | skills → `.agents/skills/<n>`; agents: project `.opencode/agents/<n>.md`, global `.config/opencode/agents/<n>.md` (`file`, `opencodeAgent`); rules: project `AGENTS.md` block, global `block` on `.config/opencode/AGENTS.md` |

`reads` values: dsh `['.dsh/skills', '.agents/skills']`; pilot-board `['.agent/skills']`; claude `['.claude/skills']`; codex `['.agents/skills']`; cursor `['.agents/skills', '.cursor/skills', '.claude/skills', '.codex/skills']`; gemini `['.agents/skills', '.gemini/skills']`; opencode `['.agents/skills', '.opencode/skills', '.claude/skills']`. Global values are the same relative paths under home, except opencode's `.config/opencode/skills`.

`build` adds `dist/<target>/agents/<file>` artifacts for claude, codex, gemini, and opencode (compiled with meta).

**Tests:** for each adapter × scope, an exact op list against the fixture; `--targets all` in project scope plans each shared `AGENTS.md` block and each `.agents/skills/<n>` once with merged owners; a full sync/unlink round trip for all targets restores a fixture byte-for-byte, including pre-existing `CLAUDE.md`/`AGENTS.md`/`GEMINI.md`; a Codex TOML on disk equals `codexAgent` output; `build --check` covers the new artifacts.

Commit: `feat: claude, codex, cursor, gemini, opencode adapters`.

---

### Task 4: Overlays

**Files:** `src/overlays.mjs`, modify `src/repo.mjs`, `src/state.mjs` (`overlays` config validation), `src/engine/plan.mjs` (containment over allowed roots), `src/cli.mjs` (resolve overlays relative to the scope root; print overlay notes); test `tests/overlays.test.mjs`.

**Interfaces:**
- `loadRepo(sourceRoot, { overlays = [] })`: overlays are absolute paths, applied in order.
- Return shape: `repo.roots = [canonicalRoot, ...overlayRoots]` and `repo.overlayNotes = ['overlay <dir> replaces skill <n>' | 'overlay <dir> adds agent <n>' | …]`.
- An overlay's `flowkit.overlay.json` may contain `{ skills: { <n>: { uses } }, agents: { <n>: {} } }`. Its `uses` names are validated after the merge.
- Overlay items need no inventory entry. A replaced item keeps the canonical manifest `uses` unless the overlay provides its own.
- Overlay meta: an optional `agents/agents.meta.json` in an overlay merges per agent and replaces per target.
- `assertInside(roots[], p)` accepts any root in `repo.roots`.

**Tests:**
- replace a skill, an agent, and a rule;
- add a new skill, with and without `uses`;
- an invalid overlay asset gives an issue naming the overlay path;
- a missing overlay directory is an issue;
- containment rejects paths outside every root;
- selection applies to overlay items by name;
- config `overlays` resolves relative to the project root.

Commit: `feat: overlays replace or add assets without forking`.

---

### Task 5: Environment override warnings

**Files:** `src/env.mjs`, modify `src/engine/doctor.mjs`, `src/cli.mjs` (pass `io.env ?? process.env`); test `tests/env.test.mjs`.

`envWarnings({ env, home, targets, scope }) → string[]`. It checks `DSH_HOME` (dsh: `~/.dsh`), `DSH_AGENTS_HOME` (dsh: `~/.agents`), and `CODEX_HOME` (codex: `~/.codex`). A warning is emitted only when the target is selected, the scope is global, and the variable is set to a path that resolves differently from the default. Format: `<VAR> is set to <value>; flowkit writes <default> — <target> will not see global installs`. `doctor` reports these as `warn` with code `env`.

Commit: `feat: warn when harness home overrides hide global installs`.

---

### Task 6: Superpowers discovery and foreign duplicates

**Files:** `src/deps/discover.mjs`, modify `src/engine/doctor.mjs`, `src/engine/sync.mjs`, `src/cli.mjs` (`--no-deps` on doctor); test `tests/discover.test.mjs`.

**Interfaces:**
- `discoverSkills({ root, home, adapters, scope }) → Map<name, [{ path, realPath, managed: boolean }]>`. It scans each selected adapter's `reads` roots (project or global) plus `~/.agents/skills` and `~/.claude/skills`, looking only at direct children that contain `SKILL.md`. Broken links are recorded with `realPath: null`.
- `superpowersStatus({ required, found }) → { missing: string[], duplicates: [{ name, paths }] }`.
  - A skill counts as present if any readable root has it.
  - A duplicate is one name in two or more **different real paths** within the roots one harness reads.
  - Copies flowkit manages are excluded from duplicate reporting (spec §6.4).
- Foreign duplicates of flowkit's own skills are not written: in `preflight`, an `install` whose skill name already exists as an unmanaged copy in another root the same harness reads gets status `duplicate`, with reason `<harness> already reads <path>`. It is skipped and reported, never a conflict abort.
- `doctor` reports:
  - missing required superpowers as an `error` with code `dependency-missing`, unless `--no-deps`; the message includes the remediation `flowkit sync --with-deps` or the clone command with the pinned tag;
  - duplicates as a `warn` with code `duplicate`;
  - broken links in read roots as a `warn` with code `broken-skill-link`.
- `sync` prints the missing-superpowers warning but exits 0.

**Tests:**
- Fixture homes for: all present; some missing; duplicates across `~/.agents/skills` and `~/.claude/skills` with different real paths (reported); the same real path through two symlinks (not a duplicate); a broken `~/.agents/skills/superpowers` link (warned).
- A flowkit skill with a foreign copy in `.claude/skills` while syncing `cursor` gives a `duplicate` status and no write.
- `doctor --no-deps` ignores missing superpowers.

Commit: `feat: superpowers discovery, duplicate detection, doctor dependency checks`.

---

### Task 7: `--with-deps`

**Files:** `src/deps/install.mjs`, modify `src/engine/sync.mjs`, `src/cli.mjs`; test `tests/with-deps.test.mjs`.

**Behavior** (spec §6.4):
- Compute the missing required superpowers for the selection.
- If every missing skill exists in a standard root, link from that copy.
- Otherwise use `vendorDir = <home>/.agents/vendor/obra-superpowers`:
  - absent → `git clone --branch <tag> --depth 1 <repo> <vendorDir>`;
  - present and a git checkout of the same remote → `git fetch --depth 1 origin tag <tag>` + `git checkout --detach <tag>`;
  - present and not a git dir, or the remote differs → `FlowkitError` naming the path.
- For each selected target, link each missing skill from `vendorDir/skills/<n>` into the target's skill root as normal state entries (kind `link`, src under the vendor root).
- Containment: the vendor root is an allowed root for these ops only.
- Never execute anything from the clone except `git` itself.
- `runGit(args, { cwd })` is injectable, with a default `execFileSync('git', args, { stdio: 'pipe' })`.

**Tests:**
- Use a local bare repo fixture built with `git init`, adding `skills/brainstorming/SKILL.md` etc., `git tag v7.1.0`, and `git clone --bare`, as the `repo` URL (`file://…`):
  - a fresh clone links missing skills;
  - re-running is a no-op (unchanged);
  - an existing install is reused without cloning (assert `runGit` is never called);
  - a non-git `vendorDir` → error;
  - unlink removes the links but never the vendor clone.
- No test touches the network.

Commit: `feat: --with-deps installs pinned superpowers safely`.

---

### Task 8: `init` wizard with item selection

**Files:** `src/init/detect.mjs`, `src/init/wizard.mjs`, `src/init/prompt.mjs`, modify `src/cli.mjs`; test `tests/init.test.mjs`.

**Interfaces:**
- `detectTargets({ root, home, scope }) → string[]` uses existing directories (verified per adapter):
  - `dsh`: `.dsh` or `~/.dsh`;
  - `pilot-board`: `.agent`;
  - `claude`: `.claude` or `~/.claude`;
  - `codex`: `.codex` or `~/.codex`;
  - `cursor`: `.cursor` or `~/.cursor`;
  - `gemini`: `.gemini` or `~/.gemini`;
  - `opencode`: `.opencode` or `~/.config/opencode`.
- `ask` interface: `{ choose(question, options, defaultIndex) → index, confirm(question, defaultYes) → boolean, toggle(title, items: [{ name, description, selected }]) → boolean[], info(text) }`. `prompt.mjs` implements it with `node:readline/promises` and numbered toggles (`2 7`, `a`, `n`, Enter), per spec §6.6.
- `runWizard({ ask, repo, detected, existingConfig, existingState, root, scope }) → { config, summary: { add: string[], remove: string[], warnings: string[] } }` is pure: no filesystem writes. Steps 1–9 follow spec §6.6 exactly, in order. Step 3 skips Agents (with an `info` note) when no chosen target has `installsAgents`. Step 6 chooses `exclude` vs `include` serialization. The summary diff compares the planned dests with the state entries.
- CLI `init`:
  - requires `process.stdin.isTTY` (overridable through `io.isTTY`); otherwise exit 2 with `flowkit: init needs an interactive terminal; run: flowkit sync --targets <detected> [--skills …]`;
  - after confirmation, writes `.flowkit/config.json` (atomic) and runs `sync` (with `--with-deps` when the user accepted the superpowers offer).

**Tests (scripted `ask`):**
- defaults on first run → config `{ version: 1, targets: [detected], mode: 'symlink', select: { skills: true, agents: true, rules: true } }`;
- customize with "future items: yes" → `exclude` lists;
- "future items: no" → `include` lists;
- unticking Agents → `agents: false`;
- a dsh-only target skips the Agents step;
- a re-run pre-ticks the saved selection, and the summary lists `remove` for deselected installed items;
- dependency warnings appear in the summary;
- answering Back at the summary returns to step 3;
- no TTY → exit 2 with the suggested command;
- the `prompt.mjs` toggle parser handles `2 7`, `a`, `n`, out-of-range numbers (re-ask), and an empty line.

Commit: `feat: interactive init wizard with skill/agent/rule selection`.

---

## Final verification

- [ ] `npm test` is green on Node 20 and the latest version. `build --check` is up to date.
- [ ] A scratch repo with `.claude`, `.codex`, `.cursor`, `.gemini`, `.opencode`, and `.agent` directories:
  - `flowkit init` (scripted through the test harness, or manually) detects all of them;
  - `sync` installs all targets;
  - `doctor` is ok with superpowers present, and reports the exact remediation without them;
  - `unlink` restores the repo byte-for-byte.
- [ ] `grep -rn "execFileSync\|spawn" src` shows only the `git` runner in `src/deps/install.mjs`.
