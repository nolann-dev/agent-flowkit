# Claude Code

`flowkit sync --targets claude` installs skills, compiled agents, and rules for Claude Code.

## Paths

| Scope | Skills | Agents | Rules |
| --- | --- | --- | --- |
| Project | `.claude/skills/<name>` | `.claude/agents/<name>.md` | `CLAUDE.md` imports `AGENTS.md` |
| Global | `.claude/skills/<name>` | `.claude/agents/<name>.md` | `.claude/CLAUDE.md` block |

Project paths are relative to the repository root; global paths are relative to your home directory. Agent files are compiled from the canonical agent plus optional meta (`agents.meta.json`).

## Scopes

Project and global.

## Native install

Claude Code's `/plugin` marketplace can install the root assets: `.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json` point at the repository root, where `skills/` and `agents/` are discovered by default. This path delivers skills, agents, and rules. The rules come from the `SessionStart` hook in `hooks/session-start.json`. See [INSTALL.md](../../INSTALL.md#claude-code). Use the plugin or the CLI, not both.

## Manual steps

None.

## Environment overrides

None documented. Flowkit writes `~/.claude/skills`, `~/.claude/agents`, and `~/.claude/CLAUDE.md` for global scope.

## Pitfalls

- Project rule wiring follows the `CLAUDE.md` import rules:
  - Absent `CLAUDE.md`: flowkit creates it with `@AGENTS.md`.
  - Existing `CLAUDE.md` that already imports `AGENTS.md`: left untouched.
  - `CLAUDE.md` byte-identical to `AGENTS.md`: the fenced rules block goes into both files, and unlink removes both blocks.
  - Any other existing `CLAUDE.md`: flowkit appends one managed `@AGENTS.md` line; unlink removes only that line.
- Only a standalone `@AGENTS.md` or `@./AGENTS.md` line outside code fences counts as an existing import.
- Global rules are written as a block to `~/.claude/CLAUDE.md` rather than using the project import pattern.
- `.claude/skills` is separate from the shared `.agents/skills`; the same skill can appear in both when dsh and claude are selected together.

## Verify

```sh
npx github:nolann-dev/agent-flowkit doctor
npx github:nolann-dev/agent-flowkit sync --targets claude --dry-run
```

Confirm `CLAUDE.md` has the managed import or block, `.claude/agents/*.md` exists, and `doctor` reports `doctor: ok`. Use `doctor --no-deps` to skip the superpowers check.
