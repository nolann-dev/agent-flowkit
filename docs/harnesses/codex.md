# Codex

`flowkit sync --targets codex` installs shared skills, compiled agents, and rules for Codex.

## Paths

| Scope | Skills | Agents | Rules |
| --- | --- | --- | --- |
| Project | `.agents/skills/<name>` | `.codex/agents/<name>.toml` | `AGENTS.md` |
| Global | `.agents/skills/<name>` | `.codex/agents/<name>.toml` | `.codex/AGENTS.md` |

Project paths are relative to the repository root; global paths are relative to your home directory.

## Scopes

Project and global.

## Native install

Codex's marketplace can install the root assets: `plugin.json` uses the Agent Plugins schema and `.agents/plugins/marketplace.json` lists the local `./` source. The root `skills/` directory is auto-discovered. Run the CLI to install agent files and rules and for global scope.

## Manual steps

None.

## Environment overrides

- `CODEX_HOME` moves the Codex user root. Flowkit still writes `~/.codex/agents` and `~/.codex/AGENTS.md`.
- In global scope, `doctor` warns when `CODEX_HOME` points away from the default, naming the variable and both paths.

## Pitfalls

- Codex reads global instructions from `~/.codex/AGENTS.md`, not `~/.agents/AGENTS.md`. Flowkit writes the Codex path; do not move the global rules block to the shared root.
- Agent files are `.toml` with `name`, `description`, `developer_instructions`, and optional meta such as `model` and `model_reasoning_effort`. They cannot be symlinks.
- `.agents/skills` is shared with dsh, cursor, and opencode; identical skill destinations are written once.

## Verify

```sh
npx agent-flowkit doctor
npx agent-flowkit sync --targets codex --dry-run
```

Confirm `.codex/agents/*.toml` exists, `AGENTS.md` or `.codex/AGENTS.md` contains the managed block, and `doctor` reports `doctor: ok`. Use `doctor --no-deps` to skip the superpowers check.
