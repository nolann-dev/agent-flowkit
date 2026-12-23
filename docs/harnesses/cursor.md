# Cursor

`flowkit sync --targets cursor` installs shared skills and project rules for Cursor. Cursor agents are not installed in v1.

## Paths

| Scope | Skills | Agents | Rules |
| --- | --- | --- | --- |
| Project | `.agents/skills/<name>` | — (v1) | `AGENTS.md` |
| Global | `.agents/skills/<name>` | — (v1) | — (manual, Settings → Rules) |

Project paths are relative to the repository root; global paths are relative to your home directory.

## Scopes

Project and global. Global scope installs skills only.

## Native install

None. Install with the CLI.

## Manual steps

- [ ] Project scope: Cursor reads `AGENTS.md` natively, so flowkit adds no `.mdc` file and avoids loading rules twice.
- [ ] Global scope: Cursor user rules are settings-only. Paste the compiled block from `dist/rules/AGENTS.block.md` into Cursor Settings → Rules if you want global rules. `sync` reports this as a note.
- [ ] Cursor reads skills from `.agents/skills`; flowkit installs there. To use the role agents, select the `claude` target, whose `.claude/agents` directory Cursor also reads.

## Environment overrides

None.

## Pitfalls

- Global scope installs skills only; it writes no rules file. Do not expect a global `AGENTS.md` from this target.
- No agent files are installed for cursor in v1.
- Skills are shared with dsh, codex, and opencode; merge behavior writes each identical destination once.

## Verify

```sh
npx github:nolann-dev/agent-flowkit doctor
npx github:nolann-dev/agent-flowkit sync --targets cursor --dry-run
```

In global scope, expect a note about Cursor user rules being settings-only. `doctor` reports `doctor: ok` when the managed skills are present. Use `doctor --no-deps` to skip the superpowers check.
