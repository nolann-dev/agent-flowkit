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

Codex's marketplace can install the root assets: `plugin.json` uses the Agent Plugins schema and `.agents/plugins/marketplace.json` lists the local `./` source. This path delivers skills and rules. The rules come from the `SessionStart` hook in `hooks/session-start.json`. See [INSTALL.md](../../INSTALL.md#codex).

Plugins do not carry agent files. The CLI can add them; follow [INSTALL.md](../../INSTALL.md#codex), because the command replaces an existing global CLI install.

## Manual steps

- [ ] Plugin only: open `/hooks` and trust the flowkit hook. Codex skips it until then, and again after an update changes it.

## Environment overrides

- `CODEX_HOME` moves the Codex user root. Flowkit still writes `~/.codex/agents` and `~/.codex/AGENTS.md`.
- In global scope, `doctor` warns when `CODEX_HOME` points away from the default, naming the variable and both paths.

## Pitfalls

- Codex reads global instructions from `~/.codex/AGENTS.md`, not `~/.agents/AGENTS.md`. Flowkit writes the Codex path; do not move the global rules block to the shared root.
- Agent files are `.toml` with `name`, `description`, `developer_instructions`, and optional meta such as `model` and `model_reasoning_effort`. They cannot be symlinks.
- `.agents/skills` is shared with dsh, cursor, and opencode; identical skill destinations are written once.

## Verify

```sh
npx github:nolann-dev/agent-flowkit doctor
npx github:nolann-dev/agent-flowkit sync --targets codex --dry-run
```

Confirm `.codex/agents/*.toml` exists, `AGENTS.md` or `.codex/AGENTS.md` contains the managed block, and `doctor` reports `doctor: ok`. Use `doctor --no-deps` to skip the superpowers check.
