# OpenCode

`flowkit sync --targets opencode` installs shared skills, compiled agents, and rules for OpenCode.

## Paths

| Scope | Skills | Agents | Rules |
| --- | --- | --- | --- |
| Project | `.agents/skills/<name>` | `.opencode/agents/<name>.md` | `AGENTS.md` |
| Global | `.agents/skills/<name>` | `.config/opencode/agents/<name>.md` | `.config/opencode/AGENTS.md` |

Project paths are relative to the repository root; global paths are relative to your home directory.

## Scopes

Project and global.

## Native install

None. Install with the CLI.

## Manual steps

None.

## Environment overrides

None documented. Flowkit writes `~/.config/opencode/agents` and `~/.config/opencode/AGENTS.md` for global scope.

## Pitfalls

- The global prefix is `.config/opencode`, not `.opencode`; project agents live in `.opencode/agents`.
- Agent files are Markdown with `description` and `mode: subagent`, plus optional meta. They cannot be symlinks.
- `.agents/skills` is shared with dsh, codex, cursor, and gemini; identical skill destinations are written once.
- OpenCode reads `AGENTS.md` at the project root; project rules are not written to a separate rules file.

## Verify

```sh
npx github:nolann-dev/agent-flowkit doctor
npx github:nolann-dev/agent-flowkit sync --targets opencode --dry-run
```

Confirm the agent files exist, `AGENTS.md` (project) or `.config/opencode/AGENTS.md` (global) contains the managed block, and `doctor` reports `doctor: ok`. Use `doctor --no-deps` to skip the superpowers check.
