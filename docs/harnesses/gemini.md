# Gemini CLI

`flowkit sync --targets gemini` installs shared skills, compiled agents, and rules for Gemini CLI.

## Paths

| Scope | Skills | Agents | Rules |
| --- | --- | --- | --- |
| Project | `.agents/skills/<name>` | `.gemini/agents/<name>.md` | `GEMINI.md` |
| Global | `.agents/skills/<name>` | `.gemini/agents/<name>.md` | `.gemini/GEMINI.md` |

Project paths are relative to the repository root; global paths are relative to your home directory. Agent files are compiled from the canonical agent plus optional meta such as `tools` and `model`.

## Scopes

Project and global.

## Native install

Gemini CLI extensions can install the root assets with `gemini extensions install`. `gemini-extension.json` names the extension, and the root `skills/` and `agents/` directories are exposed as its skills and subagents. This path delivers skills and agents. Run the CLI for rules and global scope.

## Manual steps

None.

## Environment overrides

None documented. Flowkit writes `~/.gemini/agents` and `~/.gemini/GEMINI.md` for global scope.

## Pitfalls

- Gemini rules go into `GEMINI.md` (project) and `~/.gemini/GEMINI.md` (global), separate from the shared `AGENTS.md` used by other targets.
- Agent files are compiled Markdown. They cannot be symlinks and are tracked by content hash.
- `.agents/skills` is shared with dsh, codex, cursor, and opencode; identical skill destinations are written once.

## Verify

```sh
npx github:nolann-dev/agent-flowkit doctor
npx github:nolann-dev/agent-flowkit sync --targets gemini --dry-run
```

Confirm `.gemini/agents/*.md` exists, `GEMINI.md` or `.gemini/GEMINI.md` contains the managed block, and `doctor` reports `doctor: ok`. Use `doctor --no-deps` to skip the superpowers check.
