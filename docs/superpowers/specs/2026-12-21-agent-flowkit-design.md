# agent-flowkit — Design

- **Date:** 2026-12-21
- **Status:** Design approved in brainstorming; this document is the spec awaiting review.
- **Repository:** `agent-flowkit` (new public repository at `Documents/03.CODE/agentic/agent-flowkit`)
- **License:** MIT

## 1. Summary

`agent-flowkit` is a public, open-source toolkit of agent **skills**, **subagents**, and **rules** that helps an AI coding agent pick the right workflow for a task and follow it. It installs into DeepSeek Harness (DSH), the `dsh-pilot-board` bundle, Claude Code, and other harnesses that read Agent Skills or `AGENTS.md`.

The toolkit is built **on top of `obra/superpowers`**: the core disciplines (brainstorming, planning, TDD, debugging, review, verification) come from superpowers. Flowkit adds a workflow **router**, six workflow circles, subagents, and rules that make those disciplines fit different sizes of work — from a one-line hotfix to a milestone-driven feature. It does not vendor superpowers; it declares superpowers as a peer skill dependency, installs it on request, and reports it clearly when missing.

The repository has two layers:

1. **Canonical assets at the repo root** — `skills/`, `agents/`, `rules/` — in portable, open formats.
2. **A zero-runtime-dependency Node CLI** (`npx agent-flowkit`) that validates assets and links or copies them into each harness's expected paths.

Thin native manifests and a DSH bundle make the same assets installable through normal plugin channels without the CLI, and `npx skills add <owner>/agent-flowkit` can install the skills directly.

## 2. Goals and non-goals

### Goals

- One source of truth for skills, agents, and rules; per-harness glue is generated or linked.
- A task of any size gets an appropriate workflow instead of the same heavy process every time.
- Honest about human effort: full features are gated at decision points; small work is not interrupted.
- First-class on DSH, `dsh-pilot-board`, and Claude Code; works on Codex, Cursor, Gemini CLI, and OpenCode through shared open formats.
- Safe, idempotent, reversible installation that never clobbers a user's own files.
- Simple for new users: one command to detect harnesses, sync, and verify.

### Non-goals for v1

- No GUI, web app, MCP server, or runtime hooks.
- No vendoring, forking, or redistribution of `obra/superpowers` content in this repository.
- No task orchestration engine or hosted service; the host harness's own subagents and the pilot board own execution.
- No automatic modification of a project's source code, tests, or git history during installation.
- No lock-in to a single cycle: every circle can be invoked on its own, including without the router.
- No editing of `dsh-pilot-board` task state, claims, QA reports, or model mappings.

## 3. Repository architecture

```text
agent-flowkit/
├── skills/                        # Canonical Agent Skills
│   ├── using-flowkit/             # Router: classify task → choose a circle
│   │   ├── SKILL.md
│   │   └── references/            # Per-harness tool maps, escalation and gate rules
│   ├── flow-feature/SKILL.md      # Circle 1: full spec-driven
│   ├── flow-bugfix/SKILL.md       # Circle 2: debugging / regression fix
│   ├── flow-quick/SKILL.md        # Circle 3: small change / hotfix
│   ├── flow-research/SKILL.md     # Circle 4: research / spike
│   ├── flow-refactor/SKILL.md     # Circle 5: review / refactor / maintenance
│   └── flow-release/SKILL.md      # Circle 6: release / ops / incident
├── agents/                        # Canonical subagents, pilot-board strict shape
│   ├── researcher.md
│   ├── architect.md
│   ├── implementer.md
│   ├── code-reviewer.md
│   ├── qa-verifier.md
│   ├── debugger.md
│   ├── release-ops.md
│   └── agents.meta.json           # Optional per-harness enrichment
├── rules/                         # Modular always-on rules
│   ├── 00-flowkit-core.md
│   ├── 10-code-hygiene.md
│   └── 20-multi-agent.md
├── flowkit.manifest.json          # Asset inventory, `uses` dependencies, superpowers pin (§4.4)
├── src/                           # Node ESM: validators, adapters, sync engine
├── bin/flowkit.mjs                # CLI entry
├── tests/                         # node:test suites, fixtures, smoke-check guides
├── docs/                          # User docs and this spec
├── .claude-plugin/                # Claude Code plugin + marketplace manifests
├── plugin.json                    # Codex / Agent Plugins manifest (root; Codex also accepts .codex-plugin/)
├── .agents/plugins/marketplace.json
├── gemini-extension.json          # Gemini CLI extension manifest
├── cordis.patch.yml               # DSH bundle entry (mounts the bundled skill provider)
├── extensions/dsh/index.mjs        # Tiny DSH host plugin registering the bundled skill provider
├── package.json                   # npm package, bin, zero runtime dependencies
├── README.md
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
├── SECURITY.md
├── CHANGELOG.md
└── LICENSE
```

**Data flow:** canonical assets → validation → per-target compile/link → target paths. Native plugin manifests point at the same root assets, so marketplace installs and CLI installs deliver the same content.

**Zero dependencies:** the CLI and tests use only Node 20+ built-in modules. The only external process the CLI ever runs is `git clone` for the optional superpowers install. The DSH bundle is a tiny host plugin that imports only DSH's skill API as a peer; it does not add npm runtime dependencies to the CLI.

## 4. Canonical asset formats

### 4.1 Skills

Every skill is a directory `skills/<name>/SKILL.md` that follows the Agent Skills specification:

- `name` (required): equals the directory name, lowercase letters/digits/hyphens, ≤ 64 characters.
- `description` (required): ≤ 1024 characters (validator limit); canonical flowkit skills keep it ≤ 500 characters because DSH truncates catalog descriptions at 500. It says what the skill does and when to use it; descriptions that select behavior start with "Use when …".
- Optional: `whenToUse`, `metadata`, `license`. Trigger guidance belongs in `description` because harnesses disagree on extra keys (DSH reads `whenToUse`, Claude Code reads `when_to_use`); canonical flowkit skills therefore do not rely on `whenToUse`.
- The body stays ≤ 500 lines. Detailed maps, checklists, and examples live in `references/` and are loaded only when needed.
- Instructions describe **actions**, not tool names ("dispatch a subagent", "load the `brainstorming` skill"). Harness-specific command equivalents live in `skills/using-flowkit/references/<harness>-tools.md` for `dsh`, `pilot-board`, `claude-code`, `codex`, `cursor`, `gemini`, and `opencode`.

The v1 skill set is: `using-flowkit`, `flow-feature`, `flow-bugfix`, `flow-quick`, `flow-research`, `flow-refactor`, `flow-release`. `using-flowkit` routes tasks and loads one circle; each `flow-*` skill can also be invoked directly. The set is data, not code: it is defined by the directories under `skills/` and their entries in `flowkit.manifest.json` (§4.4).

Because users may install a subset (§6.6), the router never assumes a circle is installed: if the chosen circle is missing, it says so, names the closest installed circle, and offers to proceed with it or to install the missing one. Dependencies between assets are declared in `flowkit.manifest.json` as `uses` per skill (for example `"flow-feature": { "uses": { "agents": ["implementer", "code-reviewer", "qa-verifier"], "skills": [] } }`).

**Superpowers fallback:** every `flow-*` skill that references a superpowers skill includes a compact fallback checklist for the case where that skill is not installed. The fallback preserves the minimum discipline of the step (for example, reproduce before fixing; write a failing test before the fix; run verification before claiming success). The router says which dependencies are in use and never pretends a missing skill ran.

**Harness capability fallback:** skills describe actions, and each harness tool map states which actions are native, which are emulated, and which are unavailable. When a harness has no subagent capability (or a target does not install agents), the skill performs the step inline in the current session and keeps the same gates; when there is no worktree facility, it uses a branch only after the human approves that change. The router never claims a subagent or gate ran when the harness cannot do it.

### 4.2 Agents

Canonical agent files use the exact shape accepted by `dsh-pilot-board`:

- Filename `<name>.md`; `name` matches the filename, lowercase/digits with single hyphens, ≤ 64 characters.
- Frontmatter contains **only** `name` and a one-line `description` (≤ 1024 characters).
- Markdown body is the agent's instructions and is ≤ 16 KB.
- The canonical prompt is harness-neutral and works without assuming a specific tool.
- `dsh-pilot-board` rejects symlinked agent files and requires `.agent/agents` to be a real directory, so pilot-board agents are always written as regular, hash-tracked copies of the canonical bytes, even in symlink mode.

Agents: `researcher`, `architect`, `implementer`, `code-reviewer`, `qa-verifier`, `debugger`, `release-ops`.

Per-harness extras live in `agents/agents.meta.json`, keyed by agent name, holding only optional fields such as Claude tool/model overrides, Codex sandbox or reasoning settings, and OpenCode mode. The compiler adds these only to generated target files (Claude `.claude/agents/*.md`, Codex `.codex/agents/*.toml`, Gemini `.gemini/agents/*.md`, OpenCode `.opencode/agents/*.md`). The strict canonical file is what `dsh-pilot-board` receives. A meta entry for an unknown agent is a validation error. If no meta exists, targets receive the canonical name/description/body with no extras.

### 4.3 Rules

Three small rule files are concatenated in filename order into one generated block. The block is wrapped in ownership markers:

```md
<!-- flowkit:start -->
…compiled rules…
<!-- flowkit:end -->
```

- The block is inserted into `AGENTS.md` for tools that read that standard, so it is written once and seen by DSH, Codex, Cursor, OpenCode, and other AGENTS.md-aware harnesses.
- The compiled block must be ≤ 8 KB and contain no unresolved template tokens. Rule content covers routing triggers, verification-first behavior, and delegation etiquette, not project-specific advice.
- Unrelated user content in instruction files is never rewritten or removed. Text outside the markers is preserved byte-for-byte by patch operations.

### 4.4 Manifest and asset inventory

`flowkit.manifest.json` is the single declarative index of the canonical assets. No source file in `src/` names a skill, agent, or rule.

```json
{
  "version": 1,
  "superpowers": {
    "repo": "https://github.com/obra/superpowers.git",
    "tag": "v7.1.0",
    "skills": ["brainstorming", "dispatching-parallel-agents", "executing-plans", "finishing-a-development-branch", "receiving-code-review", "requesting-code-review", "subagent-driven-development", "systematic-debugging", "test-driven-development", "using-git-worktrees", "verification-before-completion", "writing-plans"]
  },
  "skills": {
    "flow-feature": { "uses": { "skills": [], "agents": ["implementer", "code-reviewer", "qa-verifier", "architect", "researcher"], "superpowers": ["brainstorming", "using-git-worktrees", "writing-plans", "subagent-driven-development", "test-driven-development", "requesting-code-review", "verification-before-completion", "finishing-a-development-branch"] } }
  },
  "agents": { "implementer": {} },
  "rules": ["00-flowkit-core.md", "10-code-hygiene.md", "20-multi-agent.md"]
}
```

- `superpowers.skills` lists the superpowers skills flowkit may reference, as they exist at the pinned tag.
- Exactly one skill entry may set `"router": true` (the router, `using-flowkit`); dependency warnings use this flag instead of a hard-coded name.
- Every directory under `skills/`, every `agents/*.md`, and every `rules/*.md` must have exactly one manifest entry, and every entry must have its asset. A mismatch is a validation error that names the missing side.
- `uses` names must exist: `skills` and `agents` in the canonical assets, `superpowers` in `superpowers.skills`.
- The required superpowers set for an installation is the union of `uses.superpowers` over the **selected** skills, so a minimal selection needs fewer peer skills.
- **Adding, replacing, or removing an asset** is a file change plus a manifest change, never a code change: add or edit the skill directory, agent file, or rule file; add or edit its manifest entry; run `flowkit build` and `npm test`. `CONTRIBUTING.md` documents this recipe, and a test proves a new fixture asset installs without code edits.

## 5. Workflow circles and human gates

### 5.1 Router and escalation

At the start of a task, the router classifies the request by intent, size (files/subsystems), risk (data, public interfaces, releases), and whether acceptance criteria exist. It announces the chosen circle and why, then loads it. A user-named `flow-*` skill always wins over classification.

Cycles can escalate, but never silently:

| From | Trigger | To |
|---|---|---|
| `flow-quick` | More than 3 files, public API or data-schema change, migration, or unclear acceptance criteria | Stop; propose `flow-feature` |
| `flow-bugfix` | Root cause crosses subsystems or needs a contract/design change | Reproduce first; propose `flow-feature` (or `flow-refactor` when behavior must not change) |
| `flow-research` | User wants implementation, not an answer | Hand off to `flow-feature`, `flow-bugfix`, or `flow-quick` |
| `flow-refactor` | Refactor would change behavior, or the baseline tests cannot be made green | Split out a bug/feature or stop and report |
| `flow-release` | Preflight fails, rollback is required, or an irreversible action is not approved | Stop and report; do not proceed |
| `flow-feature` | Work exceeds the approved spec or a non-trivial ambiguity appears | Update the spec/plan and return to Human Gate 1 |

### 5.2 The six circles

| Skill | Chain (superpowers + flowkit + subagents) | Human input | Pilot board mapping |
|---|---|---|---|
| `flow-feature` | `brainstorming` → `using-git-worktrees` → `writing-plans` → `subagent-driven-development` with `implementer` + `test-driven-development` → `requesting-code-review` with `code-reviewer` → blind QA with `qa-verifier` → `verification-before-completion` → `finishing-a-development-branch` | Gate 1 (spec if ambiguous, plan approval) and Gate 2 (final review/merge); Exception Gate | Aligns with phases `spec` → `planning` → `implementing` → `local_review` → `qa` → `awaiting_review` |
| `flow-bugfix` | `systematic-debugging` with `debugger` (reproduce + isolate) → failing regression test → minimal fix (`implementer`) → `verification-before-completion` | No upfront gate; escalation question if the fix changes behavior/contract | Can run under a claimed task; record evidence via the board's own QA/delegation tools |
| `flow-quick` | Three-bullet micro-plan and blast-radius statement → targeted edit + tests → `verification-before-completion` | No upfront gate; result shown; escalates if scope grows | Suitable for small board tasks |
| `flow-research` | Frame questions → parallel `researcher` work (codebase and web) → synthesized options with trade-offs and citations; no production edits; read-only spike in a scratch branch/worktree if needed | Final report; may ask a focused question if the target is ambiguous | Useful before `master_propose_milestone_add` or during `spec` |
| `flow-refactor` | Lock baseline tests green → small behavior-preserving commits (`implementer`) → `requesting-code-review` / `receiving-code-review` → `verification-before-completion` | Plan approval for multi-file refactors; recorded behavior constraints | Maintenance and tech-debt tasks |
| `flow-release` | Preflight audit (`release-ops`: clean tree, full test/build, migrations, env checks) → changelog/version/tag plan → publication or rollout steps → post-release health check | Explicit approval before any irreversible step (publish, push tag, deploy) | Release/ops milestone task |

### 5.3 Feature E2E: start points, autonomy, and gates

**Start points:**

1. **Chat (any harness):** the rules make the router discoverable; a natural-language request is classified automatically. `/flow-feature <request>` is the explicit form (DSH and Claude Code expose skills as slash commands).
2. **Slash command directly:** `/flow-feature`, `/flow-bugfix`, `/flow-quick`, `/flow-research`, `/flow-refactor`, `/flow-release`.
3. **Board-driven:** the Board Master may use `flow-research`/`architect` to draft a milestone, the human confirms it, then a pilot starts on the milestone. The board remains the authority for its phases and gates.

**Feature lifecycle:**

| Stage | Who | What happens | Human input |
|---|---|---|---|
| 1. Discovery and spec | lead agent + `researcher` / `architect`, using `brainstorming` | Explore the codebase first; ask only genuinely blocking questions; draft a spec | Gate 1 (partial): spec sign-off in interactive chat; in a pilot, its `awaiting_approval` / asking phases are the gate |
| 2. Plan | lead agent + `architect`, using `writing-plans` | Dependency-ordered tasks with files, tests, and verification commands | Gate 1 (complete): plan approval before code |
| 3. Implementation | `implementer` subagents via worktree + TDD | Implement task by task, run tests, commit on the feature branch/worktree | No human input unless an external blocker arises (Exception Gate) |
| 4. Local review | `code-reviewer` | Review the whole branch against spec and rules; Critical/Important findings loop back to implementation, capped at 3 rounds, then escalate | No |
| 5. Blind QA | fresh `qa-verifier` | Verify only the acceptance/`Done when` criteria and evidence; failures loop back to implementation | No |
| 6. Finish | human + `finishing-a-development-branch` | Present diff summary and QA evidence; choose merge/PR/keep | Gate 2: approve finish/merge/ship |
| Exception | anyone | A concrete external blocker: missing credential, unavailable service, contradictory requirement, permission or environment failure | Exception Gate: report the blocker; continue only after human input |

**Definition of human gates:** Gate 1 and Gate 2 are the two planned human touchpoints for a feature. A question during discovery is limited to one concise question at a time and only when the answer materially changes the outcome. A gate is a wait for an answer, not a request for permission to follow an already-approved plan.

**Pilot board integration:**

- Flowkit installs agents to `.agent/agents/<name>.md` and skills to `.agent/skills/`. Both shapes are compatible with the board's directory/import/link features; flowkit does not use the board's internal storage and does not create model mappings.
- The board's own pilot phase prompts continue to drive the superpowers chain and its own gates. Flowkit does not alter board state, claims, QA reports, or phase transitions.
- Flowkit's rules and router make the `flow-*` skills available to board sessions too. The board's gates remain authoritative wherever the two overlap: for example, a pilot's plan approval is Gate 1, and its final review is Gate 2.
- Agents that the board must load need a model mapping selected by the user on the board. Installation reports this as a manual step; the CLI never edits board storage.

## 6. CLI, adapters, and installation

### 6.1 Commands

Package `agent-flowkit`; binary `flowkit`; Node ≥ 20; no runtime npm dependencies.

| Command | Purpose |
|---|---|
| `flowkit init` | Interactive first run or re-run: detect harnesses by existing directories, let the user pick scope, targets, and which skills/agents/rules to install (§6.6), offer to install missing superpowers, show a summary of additions/removals, write config, then run `sync`. |
| `flowkit sync` | Non-interactive install/update to the selected desired state. Flags: `--scope global\|project`, `--targets all\|<comma list>`, `--skills`, `--agents`, `--rules` (§6.6), `--copy`, `--dry-run`, `--with-deps`. No network access unless `--with-deps` is given. |
| `flowkit build` | Validate canonical assets and compile target artifacts into `dist/`. `--check` fails when `dist/` is missing or stale. |
| `flowkit doctor` | Verify the current installation: canonical validity, every managed link/copy, instruction blocks, and the superpowers skills required by the selected skills (§4.4), plus environment-override warnings (§6.2). `--json` for tooling. Exits non-zero on errors (including missing required peer skills unless `--no-deps` is used). |
| `flowkit unlink` | Remove only entries recorded as flowkit-managed. Never deletes user-modified copies; reports them. |

Targets for v1: `dsh`, `pilot-board`, `claude`, `codex`, `cursor`, `gemini`, `opencode`. `pilot-board` is project-scope only. For `cursor`, global scope installs skills only (Cursor user rules are settings-only and are reported as a manual step). The others support global and project scope at the verified user-level paths below. An adapter never writes to a path it cannot verify; unsupported target/scope combinations are reported, not guessed.

### 6.2 Target outputs (initial verified mapping)

| Target | Skills | Agents | Rules |
|---|---|---|---|
| `dsh` | `.agents/skills/<name>`; global `~/.agents/skills/<name>` (DSH also scans `.dsh/skills` at a higher rank; flowkit uses the shared `.agents` root) | — (DSH uses presets/subagents, not agent files) | `AGENTS.md`; global `~/.agents/AGENTS.md` |
| `pilot-board` | `.agent/skills/<name>` (project) | `.agent/agents/<name>.md`: regular-file copy of the canonical bytes | Project `AGENTS.md` (the board defines no rule file) |
| `claude` | `.claude/skills/<name>`; global `~/.claude/skills/<name>` | `.claude/agents/<name>.md`; global `~/.claude/agents/` (canonical + meta) | Project `CLAUDE.md` import of `AGENTS.md` (§6.3); global `~/.claude/CLAUDE.md` block |
| `codex` | `.agents/skills/<name>`; global `~/.agents/skills/<name>` | `.codex/agents/<name>.toml` with `name`, `description`, `developer_instructions` (+ meta such as `model`, `model_reasoning_effort`); global `~/.codex/agents/` | `AGENTS.md`; global `~/.codex/AGENTS.md` |
| `cursor` | `.agents/skills/<name>`; global `~/.agents/skills/<name>` | — (v1; Cursor also reads `.claude/agents/` when the `claude` target is installed) | Project `AGENTS.md` (Cursor reads it natively; no `.mdc` file, to avoid loading rules twice); global: manual step |
| `gemini` | `.agents/skills/<name>`; global `~/.agents/skills/<name>` | `.gemini/agents/<name>.md` (canonical + meta such as `tools`, `model`); global `~/.gemini/agents/` | `GEMINI.md` block; global `~/.gemini/GEMINI.md` block |
| `opencode` | `.agents/skills/<name>`; global `~/.agents/skills/<name>` | `.opencode/agents/<name>.md` with `description` and `mode: subagent` (+ meta); global `~/.config/opencode/agents/` | `AGENTS.md`; global `~/.config/opencode/AGENTS.md` |

Facts behind this table (verified 2026-12-21): DSH scans only `.dsh/skills` and `.agents/skills` (project and user), follows skill symlinks, and reads instructions from `AGENTS.md`/`CLAUDE.md` per directory plus `~/.dsh/AGENTS.md` and `~/.agents/AGENTS.md`. It does not support `@import` and does not read `~/.claude/CLAUDE.md`. Codex reads global instructions from `~/.codex/AGENTS.md`, not `~/.agents/AGENTS.md`. Cursor, Gemini CLI, and OpenCode all read `.agents/skills`.

**Environment overrides.** `DSH_HOME`/`DSH_AGENTS_HOME` and `CODEX_HOME` can move those harnesses' user roots. Flowkit writes only the default paths above; `doctor` warns when such a variable points elsewhere, naming the variable and both paths.

**Shared roots and aliasing.** Several targets share `.agents/skills` and `AGENTS.md`; the planner merges identical operations so each is written once. dsh-pilot-board may link `.agents/skills` → `../.agent/skills`. Then destinations that resolve to the same real path are written once, and the duplicate is reported as `shared`.

Every mapping is checked against the harness's current documentation and covered by a fixture test and a smoke-check guide before release. Where v1 does not install a component for a target, the adapter reports it instead of writing an unverified path.

### 6.3 Rule injection rules

- **Project GEMINI.md (Gemini target):** receives its own managed block (same rules as AGENTS.md).
- **Project AGENTS.md:** the fenced block is inserted (creating the file if absent). If flowkit created the file and later removes its block leaving it empty, unlink deletes the file; user content is never removed.
- **Exactly one managed block per file:** re-sync replaces the existing block between the markers. Duplicate or nested marker pairs, or an unclosed marker, are reported as a conflict instead of being rewired.
- **Project CLAUDE.md (Claude target):**
  - If it is absent, create `CLAUDE.md` containing `@AGENTS.md` so Claude imports the shared rules; DSH sees only that short import line, avoiding duplicate rule text.
  - If it already imports `AGENTS.md` (`@AGENTS.md` or equivalent), leave it alone.
  - If it exists and is byte-identical to `AGENTS.md`, write the same fenced block into both so the existing dedupe behavior is preserved; unlink removes both blocks.
  - Otherwise append one `@AGENTS.md` import line and record it as flowkit-managed; unlink removes only that line.
- **Global:** DSH does not load `~/.claude/CLAUDE.md` in its global chain, so global scope writes the block into each selected target's own global file (`~/.agents/AGENTS.md`, `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, `~/.gemini/GEMINI.md`, `~/.config/opencode/AGENTS.md`) without creating project-style imports. Targets with no file-based global rules (`cursor`) report a manual step.
- Code fences are respected when detecting an existing import. Import detection does not modify a user's existing imports.

### 6.4 Safety, ownership, and state

- **Config:** project `.flowkit/config.json`; user `~/.flowkit/config.json`, holding `version`, `targets`, default `mode` (`symlink` or `copy`), optional `select` (§6.6), and optional `overlays` (§6.7); CLI flags override it for that run. **State:** project `.flowkit/state.json`; user `~/.flowkit/state.json`. State records every created link, generated/copied file with a content hash, inserted rule block, appended import line, and created file. Config/state are pretty-printed JSON; writing uses temp-file + rename.
- **Preflight:** load config, validate canonical assets, resolve targets and paths, build a complete plan, then check conflicts before writing. If a destination exists and is not flowkit-managed, `sync` aborts with the exact path and leaves the system unchanged.
- **Symlink mode (default):** skill directories and canonical agent files are linked to the canonical source when the target accepts the canonical file verbatim. Pilot-board agents (the board rejects symlinks) and target-generated agent outputs (Codex TOML; Claude, Gemini, and OpenCode files enriched from meta) are written as regular files tracked by content hash, because an enriched file cannot be a symlink to its canonical source. Symlink targets are resolved and checked to stay within the repo/flowkit-managed roots; the CLI refuses to overwrite a real file or a directory it does not own. Copy mode (`--copy`) copies skills and unmodified canonical agents too and is for Windows or filesystems without symlink permission; copies are identified by state entries and content hashes.
- **Conflict on update:** if a managed item was modified by the user, `sync` reports it and does not overwrite it; `--force` is not provided for v1. The user removes the marker or the item to reinstall.
- **Unlink:** removes only flowkit-owned links/copies/blocks/import lines listed in state, is idempotent, and reports anything modified or already missing. It never removes unmanaged files. State is updated after each successful operation so an interrupted run can be cleaned up by re-running `unlink` or `sync`.
- **Rules markers:** fenced HTML comments delimit rule blocks; patching preserves all content outside markers. Markdown fences are scanned so a marker inside a code block is not treated as the managed block.
- **No execution from assets:** the CLI never executes scripts found in skills, agents, rules, or a superpowers checkout.
- **Superpowers install (`--with-deps`):** reads the required skill list and a tested superpowers tag from `flowkit.manifest.json`. If a suitable existing install is found in a standard skill root, it reuses it and never duplicates skills. If none exists, it clones the official repository into `~/.agents/vendor/obra-superpowers` (refusing a non-git or unexpected non-empty directory), checks out the pinned tag, and links missing harnesses to the same copy. `init` offers this explicitly; default `sync` and `doctor` are offline and report missing dependencies. The CLI does not run install scripts from the clone.
- **Duplicate prevention:** before linking a skill, the tool checks the skill roots each selected harness reads for a copy of the same name that flowkit does not manage (including symlinks) and reports it instead of creating a second copy. Flowkit's own copies of one canonical skill in different roots (for example `.agents/skills` for DSH and `.claude/skills` for Claude) are expected and not reported. This addresses the known duplicate-superpowers bloat (for example a legacy `~/.agents/skills/superpowers` symlink plus individually installed skills).
- **No telemetry, no network** except the explicit `--with-deps` clone.

### 6.5 Native distribution (no CLI)

- Root `.claude-plugin/plugin.json` + `.claude-plugin/marketplace.json` for Claude Code `/plugin`.
- Root `plugin.json` (Agent Plugins schema; Codex's preferred form, root `skills/` auto-discovered) + `.agents/plugins/marketplace.json` for Codex.
- `gemini-extension.json` (`name`, `version`, `description`) for Gemini CLI extensions; the root `skills/` and `agents/` directories are the extension's skills and subagents.
- DSH bundle: `package.json` declares `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }`; `cordis.patch.yml` inserts one row (`id: agent-flowkit`, `name: agent-flowkit`); `extensions/dsh/index.mjs` (the package's `exports["."]`) mounts DSH's filesystem skill provider (`@deepseek-ai/dsh-skill-filesystem`, declared as an **optional** peer dependency so CLI installs stay dependency-free) with `includeDefaultRoots: false`, a distinct `providerName`, and `bundledSkillDir` pointing at the package `skills/`. Bundled skills rank 600, so filesystem-synced copies override them. This is a convenience path with the same canonical files; filesystem sync remains the primary path.
- `npx skills add <owner>/agent-flowkit` is supported by the root `skills/` layout.
- The npm package exposes the CLI and canonical assets; release tooling validates each manifest.

### 6.6 Selective install

Users choose which skills, agents, and rules to install instead of always installing everything.

**Config `select`.** Each of `skills`, `agents`, `rules` takes exactly one form:

| Value | Meaning | Items added in a future flowkit version |
|---|---|---|
| `true` (or key absent) | Install all of this kind | Installed |
| `false` | Install none of this kind | Not installed |
| `{ "exclude": [names] }` | All except the listed names | Installed |
| `{ "include": [names] }` | Only the listed names | Not installed |

```json
{
  "version": 1,
  "targets": ["dsh", "pilot-board"],
  "mode": "symlink",
  "select": {
    "skills": { "exclude": ["flow-release"] },
    "agents": { "include": ["debugger", "implementer"] },
    "rules": true
  }
}
```

Rule items are rule filenames (for example `10-code-hygiene.md`). A missing `select` installs everything, so configs without it keep working. Names that no longer exist produce a warning and are ignored. A malformed `select` (unknown kind, both `include` and `exclude`, non-string names) is a validation error.

**Filtering.** `sync` filters the loaded assets by the selection before any adapter plans, so adapters are unaware of selection and one selection applies to all targets. The rules block is compiled from the selected rule files only; with no selected rules, no block is planned.

**Desired state and removal.** `sync` treats the selection plus targets as the complete desired state. Any state entry that is no longer planned (a deselected item, or a target no longer selected) is removed with the same rules as `unlink`: user-modified items are kept and reported, and empty flowkit-created directories are removed. `--dry-run` lists `would remove` items. `init` shows these removals in its summary before confirming.

**Flags.** `--skills`, `--agents`, `--rules` each accept `all`, `none`, a comma list of names to include (`a,b`), or a comma list of names to exclude prefixed with `-` (`-a,-b`); mixing included and excluded names in one flag is a usage error, and so is an unknown name in a flag (unlike config, where it is only a warning, because a flag typo should not silently install the wrong set). Flags override the saved selection for that kind for that run only and are never written to config; only `init` writes config.

**Dependencies.** Missing dependencies never block installation. Using `uses` from `flowkit.manifest.json`, `init` and `sync` warn when a selected skill uses an unselected agent or skill (for example `flow-feature: code-reviewer agent not installed → review runs inline`), and when rules are installed without the `using-flowkit` router. Skills rely on their inline fallbacks (§4.1).

**Wizard steps.** `init` asks, in order:

1. Scope (project or global).
2. Targets, with detected harnesses pre-ticked.
3. Kinds to install: Skills, Agents, Rules. The Agents step is skipped with a note when no selected target installs agents.
4. "Customize individual items?" (default no → all items of each ticked kind, saved as `true`).
5. If customizing: one numbered checklist per ticked kind, showing each item's name and description. Input toggles numbers (`2 7`), `a` selects all, `n` selects none, Enter accepts. First run starts all ticked; a re-run starts from the saved selection.
6. If customizing: "Install items added in future flowkit versions automatically?" Yes saves `exclude` lists; no saves `include` lists.
7. Dependency warnings for the chosen set.
8. Superpowers offer (§6.4).
9. Summary of items to add and to remove, plus warnings; confirm writes config and runs `sync`, or go back to step 3.

The wizard uses `node:readline` with numbered toggles (no raw-mode key handling), so it behaves the same in every terminal and on Windows. Without an interactive terminal, `init` exits with code 2 and suggests the equivalent `flowkit sync` flags. Prompts go through an injected question interface so tests can script answers.

### 6.7 Overlays: replacing or adding assets without forking

Teams can replace a flowkit skill, agent, or rule with their own, or add new ones, without forking the repository.

- Config `overlays`: an ordered list of directories, relative to the config file's scope root, each with the canonical layout (`skills/`, `agents/`, `rules/`, all optional). It may also contain an optional `flowkit.overlay.json` with `skills`/`agents` `uses` entries for new items.
- Loading: the canonical repo loads first, then each overlay in order. An item with the same name (skill directory, agent name, rule filename) **replaces** the earlier one; a new name is **added**. Every item passes the same validation as canonical assets.
- Overlay items need no manifest entry; new items without `uses` have no declared dependencies.
- `sync` notes each replacement (`overlay ./team-flowkit replaces agent code-reviewer`). Selection (§6.6) applies after overlays, by name.
- Symlink containment (§6.4) accepts the canonical root and the configured overlay roots.
- `--source <dir>` still replaces the whole canonical repo (for forks); overlays are the lightweight alternative.

## 7. Validation, error handling, and testing

### 7.1 Validation

- Skills: frontmatter name/description constraints, name==folder, unique skill names, body line limit, referenced local reference files exist, no unresolved template tokens in the body. Descriptions state what and when.
- Agents: pilot-board strictness (only `name`/`description` frontmatter, name regex and filename match, one-line description ≤ 1024, body ≤ 16 KB), unique names, meta keys valid and fields well-formed.
- Rules: non-empty, no unresolved template tokens, compiled block ≤ 8 KB, marker-safe content.
- Manifest pins: required superpowers skills and the compatible tag exist in the manifest; missing required names are a validation error.
- Manifest inventory and `uses` per §4.4: every asset has an entry and every entry has an asset; every referenced name exists.
- Overlays: each overlay directory exists and its items pass the asset rules; `flowkit.overlay.json` `uses` names exist after merging.
- Config `select`: well-formed per §6.6.
- `sync` aborts before writing on any validation error; messages identify the file and field.

### 7.2 Error handling

- Validation failure, unresolved target/scope, or a non-managed conflict: clear message with path, exit non-zero, no partial writes (preflight rules out conflicts before execution).
- Failure during execution: recorded completed items remain in state; the error names the failed operation; re-running the command is safe and continues idempotently. The CLI never silently overwrites a user file.
- Missing superpowers: warning in `sync`; `doctor` fails unless `--no-deps`; `flow-*` skills show fallback checklists when a required skill is unavailable. The fallback is visibly degraded, not simulated.
- Permission errors and broken symlinks: reported with the exact path; `doctor` exits non-zero.
- Windows without symlink permission: default symlink write fails with guidance to use `--copy`; copy mode is fully supported.

### 7.3 Testing and verification

- **Unit tests (`node:test`):** validators (including rejecting oversized agents and invalid skill names), compilers to Claude MD, Codex TOML, OpenCode MD, Cursor MDC, and Gemini; rule patching preserving outside bytes and ignoring markers inside fences; import detection; state/ownership logic; conflict and modified-file handling; superpowers requirement parsing; duplicate detection.
- **Integration tests with fixtures:** each target's planned file tree matches; `sync` is idempotent; a pre-existing user file causes an abort with no changes; `unlink` restores the fixture's original state byte-for-byte; copy-mode hashes and modifications behave as specified; `--dry-run` writes nothing; global scope uses a temporary HOME.
- **CLI tests:** exit codes, `doctor --json`, `build --check`, and `init` with a non-interactive fixture or mocked prompts.
- **Manifest and overlay tests:** inventory mismatches in both directions; unknown `uses` names; a fixture with a new skill installs with no code change; overlay replace/add/validation and containment.
- **Selective install tests:** each `select` form and flag form; rules block compiled from selected files only; deselected items removed on the next `sync` (user-modified ones kept); `--dry-run` lists removals; dependency warnings; wizard flows for default, customized include/exclude, re-run diff, and no-TTY exit.
- **Superpowers tests:** fixture skill roots for found/missing/duplicate layouts; clone behavior is not exercised against the network in unit tests (a local git fixture simulates the clone); manual smoke covers a real pin.
- **CI:** GitHub Actions on Node 20, 22, and 24 for Ubuntu and macOS, plus a Windows compatibility job (copy mode) running `npm test`, `flowkit build --check`, and an `npm pack` install smoke test. Tests do not require network access.
- **Manual smoke guides:** `tests/smoke/<harness>.md` for DSH, `dsh-pilot-board`, Claude Code, Codex, Cursor, Gemini CLI, and OpenCode: install in a scratch repo, confirm the harness lists the skills and agents, invoke the router, and test `unlink` cleanly. The v1 release is not complete until DSH, pilot-board, and Claude Code smoke checks pass.
- **Skill-quality checks:** validate structural rules; review each skill for action-based language, one responsibility, and ≤ 500 lines. Superpowers' own skill-writing discipline is used while authoring/reviewing, but tests assert only deterministic structure.

## 8. Documentation and open-source release

- README: what it is, quick start (`npx agent-flowkit init`), the six circles, superpowers relationship, per-harness install table (CLI, native manifests, `npx skills add`), human gates, and uninstall/`unlink`.
- Per-harness docs: paths written, verified scope, manual steps (for example, pilot board model mapping), and smoke verification.
- `CONTRIBUTING.md` (how to add a skill/agent/rule and run validation/tests), `CODE_OF_CONDUCT.md` (Contributor Covenant), `SECURITY.md` (reporting and the no-telemetry/network policy), `CHANGELOG.md` (Keep a Changelog), MIT `LICENSE`.
- npm package metadata: `name: agent-flowkit`, `bin: { "flowkit": "bin/flowkit.mjs" }`, `engines.node: ">=20"`, `files` allowlist, MIT license. Version semver; v1 begins at 0.x until the CLI and asset formats are stable. Releasing a new superpowers pin is a changelog item and requires re-running the smoke checks.
- Git repository on `main`; release tags `vX.Y.Z`; no secrets or credentials in the repo. The design spec (this file) lives in `docs/superpowers/specs/`.

## 9. Definition of done for v1

- Canonical skills (router + 6 circles), 7 agents, and 3 rules exist, are listed in `flowkit.manifest.json`, pass validation, and follow their format constraints. Adding or replacing an asset needs no code change (§4.4), and overlays work (§6.7).
- The CLI implements `init`, `sync`, `build`, `doctor`, and `unlink` with the scope/target flags, selective install (§6.6), symlink and copy modes, ownership/state, rule patching, conflict protection, and superpowers discovery/install behavior described above; it has no runtime npm dependencies.
- Native manifests and the DSH bundle reference the same canonical assets and are validated; `npx skills add` layouts are documented.
- All automated tests and CI jobs pass, including idempotent sync, non-destructive conflicts, and byte-for-byte unlink in fixture projects.
- On a fresh machine, `npx agent-flowkit init` correctly detects and configures the chosen targets; `flowkit doctor` reports green once dependencies are installed, or reports the exact missing-superpowers remediation otherwise.
- The DSH, `dsh-pilot-board`, and Claude Code smoke guides pass on the release candidate, including one gated feature flow in chat and one pilot-board milestone with human gates respected.
- README, per-harness docs, contributing/security/conduct/changelog/license files are complete and accurate.

## 10. Future work (not in v1)

- Additional harness adapters (Copilot, Windsurf, Devin, etc.) verified per their current docs.
- Additional cycles or user-selectable cycle packs, without changing the canonical format.
- Richer superpowers compatibility reporting (version matrix, per-harness plugin discovery).
- Optional command/prompt template generation for harnesses that need file-based slash commands.
- A machine-readable installation report for teams (inventory of installed skills/agents/rules).
