# agent-flowkit

English | [Tiếng Việt](README.vi.md)

**The right workflow for every coding task.** Flowkit gives your coding agent a set of skills, subagents, and rules. It plans features before coding, reproduces bugs before fixing them, and asks before anything irreversible.

It installs as a plugin in Claude Code, Codex, Antigravity, and DeepSeek Harness (DSH). A CLI covers Cursor, Gemini CLI, OpenCode, and dsh-pilot-board.

**Start here: [How flowkit works](docs/WORKFLOW.md)** · [Install guide](INSTALL.md) · [Rules](docs/RULES.md)

## Install with a prompt

Paste this into your agent. It finds the right steps for its harness, asks for your approval, installs, and checks the result.

```text
Install https://github.com/nolann-dev/agent-flowkit by following its INSTALL.md.
```

To update or remove it later:

```text
Update agent-flowkit by following https://github.com/nolann-dev/agent-flowkit/blob/main/INSTALL.md.
```

```text
Uninstall agent-flowkit by following https://github.com/nolann-dev/agent-flowkit/blob/main/INSTALL.md.
```

Start a new session afterwards. In Codex, also open `/hooks` and trust the flowkit hook; the rules do not load until you do.

## Install with commands

Claude Code:

```sh
claude plugin marketplace add nolann-dev/agent-flowkit
claude plugin install agent-flowkit@agent-flowkit
```

Codex:

```sh
codex plugin marketplace add nolann-dev/agent-flowkit
codex plugin add agent-flowkit@agent-flowkit
```

Antigravity:

```sh
agy plugin install https://github.com/nolann-dev/agent-flowkit
```

DSH, with your profile name such as `web` or `tui`:

```sh
dsh plugin --profile <profile> add github:nolann-dev/agent-flowkit
```

| | Skills | Subagents | Rules |
| --- | --- | --- | --- |
| Claude Code | Yes | Yes | Session hook |
| Codex | Yes | [One extra command](INSTALL.md#codex) | Session hook, after you trust it |
| Antigravity | Yes | Yes | Native |
| DSH | Yes | No; DSH uses presets | System prompt |

Flowkit builds on [obra/superpowers](https://github.com/obra/superpowers), a separate install. Without it, workflows still run in a reduced form and say so. The install guide covers it.

## Install with the CLI

Use the CLI for other harnesses, for choosing individual skills or rules, or for team overlays. It requires Node.js 20 or newer. Do not combine it with the plugin in the same harness, or the rules load twice.

```sh
npx github:nolann-dev/agent-flowkit init
```

`init` detects harnesses from existing directories, asks for scope, targets, and which skills, agents, and rules to install, offers to install missing superpowers, shows a summary, writes config, and runs `sync`.

The non-interactive form uses `sync`:

```sh
npx github:nolann-dev/agent-flowkit sync --targets dsh,claude --skills -flow-release --agents none
```

The rest of this page writes `flowkit` for `npx github:nolann-dev/agent-flowkit`.

With no saved `select`, that installs every skill except `flow-release`, no agents, and all rules for the DSH and Claude Code targets in the current project. `--skills`, `--agents`, and `--rules` each accept `all`, `none`, an include list (`a,b`), or an exclusion list prefixed with `-` (`-a,-b`). Flags override the saved selection for that run, and a successful `sync` records the effective targets and selection so `doctor` can check them later and the next plain `sync` reuses the targets. Without an interactive terminal, `init` exits with code 2 and prints the equivalent `sync` command.

## How it works

At the start of a task, the `using-flowkit` router classifies the request by intent, size, risk, and existing acceptance criteria, announces the chosen circle and why, then loads it. A circle named by the user always wins over classification. Every circle can also be invoked directly, including without the router. DSH, Antigravity, and Claude Code expose skills as slash commands, so `/flow-feature <request>` is the explicit form. With the Claude Code plugin, add its name: `/agent-flowkit:flow-feature <request>`.

When work changes shape, cycles escalate explicitly. For example, `flow-quick` stops and proposes `flow-feature` when more than 3 files, a public API or data-schema change, a migration, or unclear acceptance criteria appear. `flow-release` stops if preflight fails or an irreversible step lacks approval.

## Workflow circles

See [How flowkit works](docs/WORKFLOW.md) for a friendlier guide with examples.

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

## CLI targets

| Target | CLI | Native channel |
| --- | --- | --- |
| [dsh](docs/harnesses/dsh.md) | `flowkit sync --targets dsh` | DSH bundle (`dsh.bundle` in `package.json`, `cordis.patch.yml`) |
| [pilot-board](docs/harnesses/pilot-board.md) | `flowkit sync --targets pilot-board` | — |
| [claude](docs/harnesses/claude-code.md) | `flowkit sync --targets claude` | Claude Code `/plugin` marketplace (`.claude-plugin/marketplace.json`) |
| [codex](docs/harnesses/codex.md) | `flowkit sync --targets codex` | Codex marketplace (`.agents/plugins/marketplace.json`, root `plugin.json`) |
| [cursor](docs/harnesses/cursor.md) | `flowkit sync --targets cursor` | — |
| [antigravity](docs/harnesses/antigravity.md) | — | Antigravity plugin (`.antigravity-plugin/plugin.json`) |
| [gemini](docs/harnesses/gemini.md) | `flowkit sync --targets gemini` | Gemini CLI extension (`gemini extensions install`, `gemini-extension.json`) |
| [opencode](docs/harnesses/opencode.md) | `flowkit sync --targets opencode` | — |

`flowkit sync --targets all` installs every target that supports the chosen scope. `pilot-board` is project-scope only. For `cursor`, global scope installs skills only because Cursor user rules are settings-only; flowkit reports that as a manual step. A target with no native channel is installed with the CLI.

Two more channels work without the CLI:

- **Agent Skills:** `npx skills add nolann-dev/agent-flowkit` installs the skills directly from the root `skills/` layout.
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

## Verify and uninstall CLI installs

```sh
flowkit doctor
flowkit unlink
```

`doctor` verifies canonical assets, every managed link and copy, instruction blocks, the superpowers skills required by the selected skills, and environment overrides that move a harness user root. It exits non-zero on errors. `--json` prints a tooling-friendly report; `--no-deps` skips the superpowers dependency check.

`unlink` removes every link, generated or copied file, rule block, and import line that flowkit recorded as managed for the selected scope (project by default; use `--scope global`). It is idempotent, reports entries that are already missing, and keeps user-modified items while reporting them.

## Safety

- **Never overwrites unmanaged files.** `sync` builds a complete plan and checks conflicts before writing. If a destination exists and is not flowkit-managed, it aborts with the exact path and leaves the system unchanged.
- **Preserves user edits.** If a managed item was modified, `sync` reports it and does not overwrite it. There is no `--force` in v1.
- **Byte-for-byte unlink.** State records every created link, copied or generated file, rule block, import line, and created file. Tests verify that `unlink` restores a fixture's original state byte-for-byte and that rule patching preserves bytes outside the managed markers.
- **Scoped ownership.** State lives in `.flowkit/state.json` per scope. Symlink mode is the default, except when run through `npx`, which copies because its cache is temporary; `--copy` always copies files and works on Windows and filesystems without symlink permission. `doctor` reports broken links and modified copies with exact paths.

## Privacy and network policy

- No telemetry.
- Zero runtime npm dependencies; Node 20+ built-ins only.
- The installed CLI makes no network access except the explicit `--with-deps` path, which runs `git clone` against `https://github.com/obra/superpowers.git` at the pinned tag. Default `sync` and `doctor` are offline. Fetching the package itself through `npx` is normal npm behavior.
- The Claude Code and Codex plugins include one local `SessionStart` hook. It prints the compiled rules file from the plugin and does nothing else. See [Rules](docs/RULES.md#how-they-load).
- Flowkit never executes scripts found in skills, agents, rules, or a superpowers checkout.

## License

MIT. See [LICENSE](LICENSE).
