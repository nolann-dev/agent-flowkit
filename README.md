# agent-flowkit

`agent-flowkit` is an open-source toolkit of agent **skills**, **subagents**, and **rules** that helps an AI coding agent pick the right workflow for a task and follow it. It installs into DeepSeek Harness (DSH), the `dsh-pilot-board` bundle, Claude Code, Codex, Cursor, Gemini CLI, OpenCode, and other harnesses that read Agent Skills or `AGENTS.md`.

The toolkit is built on top of [obra/superpowers](https://github.com/obra/superpowers.git). Superpowers is a peer dependency pinned at `v7.1.0`, not vendored. Flowkit declares the peer skills it uses in `flowkit.manifest.json`, installs them only when asked with `--with-deps`, and reports them when they are missing. Circles include an inline fallback for a missing superpowers skill, and the run is marked degraded instead of pretending the skill ran.

The repository has two layers:

- Canonical assets at the repo root: `skills/`, `agents/`, and `rules/`.
- A zero-runtime-dependency Node CLI (`agent-flowkit`) that validates assets and links or copies them into each harness's expected paths.

Thin native manifests and a DSH bundle make the same assets available through normal plugin channels without the CLI. The CLI and tests use only Node 20+ built-in modules.

## Quick start

Requires Node.js 20 or newer.

```sh
npx agent-flowkit init
```

Until the package is published to npm, run it straight from GitHub:

```sh
npx github:nolann-dev/agent-flowkit init
```

`init` detects harnesses from existing directories, asks for scope, targets, and which skills, agents, and rules to install, offers to install missing superpowers, shows a summary, writes config, and runs `sync`.

The non-interactive form uses `sync`:

```sh
flowkit sync --targets dsh,claude --skills -flow-release --agents none
```

With no saved `select`, that installs every skill except `flow-release`, no agents, and all rules for the DSH and Claude Code targets in the current project. `--skills`, `--agents`, and `--rules` each accept `all`, `none`, an include list (`a,b`), or an exclusion list prefixed with `-` (`-a,-b`). Flags override the saved selection for that run, and a successful `sync` records the effective targets and selection so `doctor` can check them later and the next plain `sync` reuses the targets. Without an interactive terminal, `init` exits with code 2 and prints the equivalent `sync` command.

## How it works

At the start of a task, the `using-flowkit` router classifies the request by intent, size, risk, and existing acceptance criteria, announces the chosen circle and why, then loads it. A circle named by the user always wins over classification. Every circle can also be invoked directly, including without the router. DSH and Claude Code expose skills as slash commands, so `/flow-feature <request>` is the explicit form.

When work changes shape, cycles escalate explicitly. For example, `flow-quick` stops and proposes `flow-feature` when more than 3 files, a public API or data-schema change, a migration, or unclear acceptance criteria appear. `flow-release` stops if preflight fails or an irreversible step lacks approval.

## Workflow circles

| Circle | What it does | Human input |
| --- | --- | --- |
| `using-flowkit` (router) | Classifies the task into one of the six circles and announces the choice before acting. | None. |
| `flow-feature` | Full spec-driven flow: `brainstorming` → `writing-plans` → `using-git-worktrees` → `subagent-driven-development` with `implementer` and `test-driven-development` → review with `code-reviewer` → blind QA with `qa-verifier` → `verification-before-completion` → `finishing-a-development-branch`. | Gate 1 (spec if ambiguous, plan approval), Gate 2 (final review/merge), Exception Gate. |
| `flow-bugfix` | `systematic-debugging` with `debugger` to reproduce and isolate, a failing regression test, a minimal fix with `implementer`, then verification. | No upfront gate; asks an escalation question if the fix changes behavior or a contract. |
| `flow-quick` | Three-bullet micro-plan and blast-radius statement, a targeted edit with tests, then `verification-before-completion`. | No upfront gate; shows the result and escalates if scope grows. |
| `flow-research` | Frames questions, runs parallel `researcher` work, and reports options with trade-offs and citations; no production edits. | Final report; may ask one focused question if the target is ambiguous. |
| `flow-refactor` | Locks baseline tests green, makes small behavior-preserving commits with `implementer`, runs code review, then verification. | Plan approval for multi-file refactors; records behavior constraints. |
| `flow-release` | Preflight audit with `release-ops`, changelog/version/tag plan, publication or rollout steps, then a post-release health check. | Explicit approval before any irreversible step (publish, push tag, deploy). |

## Human gates

Feature work has two planned human touchpoints and one exception gate. Every circle stops at the Exception Gate: `flow-bugfix` and `flow-quick` have no upfront gate, `flow-refactor` requires plan approval for multi-file work, `flow-release` requires approval before every irreversible step, and `flow-research` delivers a report.

- **Gate 1 — spec and plan.** Resolve spec ambiguities and get plan approval before any implementation code. A discovery question is limited to one concise question at a time and only when the answer materially changes the outcome.
- **Gate 2 — finish.** Present the diff summary and QA evidence, then wait for a decision to merge, open a PR, or keep the branch.
- **Exception Gate — external blockers.** Report a concrete blocker, such as a missing credential, unavailable service, contradictory requirement, or permission or environment failure, and continue only after human input.

A gate is a wait for an answer, not permission to follow an already approved plan. On `dsh-pilot-board`, the board's phases and gates are authoritative: Gate 1 is the pilot's asking phase and `awaiting_approval`; `awaiting_review` is Gate 2.

## Install per harness

| Target | CLI | Native channel |
| --- | --- | --- |
| [dsh](docs/harnesses/dsh.md) | `flowkit sync --targets dsh` | DSH bundle (`dsh.bundle` in `package.json`, `cordis.patch.yml`) |
| [pilot-board](docs/harnesses/pilot-board.md) | `flowkit sync --targets pilot-board` | — |
| [claude](docs/harnesses/claude-code.md) | `flowkit sync --targets claude` | Claude Code `/plugin` marketplace (`.claude-plugin/marketplace.json`) |
| [codex](docs/harnesses/codex.md) | `flowkit sync --targets codex` | Codex marketplace (`.agents/plugins/marketplace.json`, root `plugin.json`) |
| [cursor](docs/harnesses/cursor.md) | `flowkit sync --targets cursor` | — |
| [gemini](docs/harnesses/gemini.md) | `flowkit sync --targets gemini` | Gemini CLI extension (`gemini extensions install`, `gemini-extension.json`) |
| [opencode](docs/harnesses/opencode.md) | `flowkit sync --targets opencode` | — |

`flowkit sync --targets all` installs every target that supports the chosen scope. `pilot-board` is project-scope only. For `cursor`, global scope installs skills only because Cursor user rules are settings-only; flowkit reports that as a manual step. A target with no native channel is installed with the CLI.

Without the CLI:

- **Agent Skills:** `npx skills add nolann-dev/agent-flowkit` installs the skills directly from the root `skills/` layout.
- **Claude Code:** `/plugin marketplace add nolann-dev/agent-flowkit`, then `/plugin install agent-flowkit@agent-flowkit`.
- **Gemini CLI:** `gemini extensions install https://github.com/nolann-dev/agent-flowkit`.

## Selective install

Config lives in `.flowkit/config.json` for project scope and `~/.flowkit/config.json` for global scope. A `select` entry accepts one form per kind:

| Value | Meaning |
| --- | --- |
| `true`, or the key absent | Install all of this kind |
| `false` | Install none of this kind |
| `{ "include": [names] }` | Only the listed names |
| `{ "exclude": [names] }` | All except the listed names |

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

Rule names are filenames such as `10-code-hygiene.md`. A missing `select` installs everything. Unknown names in config produce a warning and are ignored; unknown names in a CLI flag are a usage error. `sync` treats the selection plus targets as the complete desired state, so items no longer selected are removed with the same safety rules as `unlink`.

Dependencies from `uses` never block installation. `init` and `sync` warn when a selected skill needs an unselected agent or skill, or when rules are installed without the router. Inline fallbacks keep the workflow usable and visibly degraded.

## Overlays

Teams can replace or add skills, agents, and rules without forking the repository. List overlay directories in config; paths are relative to the config file's scope root.

```json
{
  "version": 1,
  "targets": ["dsh"],
  "overlays": ["./team-flowkit"]
}
```

Each overlay has the canonical layout (`skills/`, `agents/`, `rules/`, all optional). An item with an existing name replaces it; a new name is added. Every item passes the same validation as canonical assets. Overlay items need no manifest entry; add an optional `flowkit.overlay.json` to declare `uses` for new items. `sync` notes each replacement, for example `note: overlay /path/to/team-flowkit replaces agent code-reviewer`; the printed path is the resolved absolute overlay path. Selection applies after overlays by name.

## Superpowers dependencies

`flowkit.manifest.json` pins `obra/superpowers` at `v7.1.0` and lists the superpowers skills flowkit may reference. The required peer set is the union of `uses.superpowers` over the selected skills.

- Default `sync` and `doctor` are offline and report missing required skills. `doctor` exits non-zero unless `--no-deps` is used. Without configured or flagged targets, `doctor` reuses the targets and selection from the last sync, and plain `sync` reuses those targets.
- `sync --with-deps` installs missing peers. It reuses a suitable existing install in a standard skill root when one is found; otherwise it clones the official repository into `~/.agents/vendor/obra-superpowers`, checks out the pinned tag, and links the missing harnesses to that copy.
- `init` offers the same install explicitly.
- Missing peers never block installation. Circles fall back inline and state the limitation.

## Verify and uninstall

```sh
npx agent-flowkit doctor
npx agent-flowkit unlink
```

`doctor` verifies canonical assets, every managed link and copy, instruction blocks, the superpowers skills required by the selected skills, and environment overrides that move a harness user root. It exits non-zero on errors. `--json` prints a tooling-friendly report; `--no-deps` skips the superpowers dependency check.

`unlink` removes every link, generated or copied file, rule block, and import line that flowkit recorded as managed for the selected scope (project by default; use `--scope global`). It is idempotent, reports entries that are already missing, and keeps user-modified items while reporting them.

## Safety

- **Never overwrites unmanaged files.** `sync` builds a complete plan and checks conflicts before writing. If a destination exists and is not flowkit-managed, it aborts with the exact path and leaves the system unchanged.
- **Preserves user edits.** If a managed item was modified, `sync` reports it and does not overwrite it. There is no `--force` in v1.
- **Byte-for-byte unlink.** State records every created link, copied or generated file, rule block, import line, and created file. Tests verify that `unlink` restores a fixture's original state byte-for-byte and that rule patching preserves bytes outside the managed markers.
- **Scoped ownership.** State lives in `.flowkit/state.json` per scope. Symlink mode is the default; `--copy` copies files instead and works on Windows and filesystems without symlink permission. `doctor` reports broken links and modified copies with exact paths.

## Privacy and network policy

- No telemetry.
- Zero runtime npm dependencies; Node 20+ built-ins only.
- The installed CLI makes no network access except the explicit `--with-deps` path, which runs `git clone` against `https://github.com/obra/superpowers.git` at the pinned tag. Default `sync` and `doctor` are offline. Fetching the package itself through `npx agent-flowkit` is normal npm behavior.
- Flowkit never executes scripts found in skills, agents, rules, or a superpowers checkout.

## License

MIT. See [LICENSE](LICENSE).
