# pilot-board (dsh-pilot-board)

`flowkit sync --targets pilot-board` installs skills, strict canonical agents, and rules for the dsh-pilot-board project layout. The target supports project scope only.

## Paths

| Scope | Skills | Agents | Rules |
| --- | --- | --- | --- |
| Project | `.agent/skills/<name>` | `.agent/agents/<name>.md` | `AGENTS.md` |
| Global | — (not supported) | — | — |

Project paths are relative to the repository root. `--scope global --targets pilot-board` is rejected with an error.

## Scopes

Project only. `sync --targets all` skips this target in global scope.

## Native install

None. Install with the CLI.

## Manual steps

- [ ] Map a model to each installed agent on the board (`researcher`, `architect`, `implementer`, `code-reviewer`, `qa-verifier`, `debugger`, `release-ops`). Flowkit prints those names after sync and never edits board storage.
- [ ] If the board needs a skill root at `.agents/skills`, link it to `.agent/skills` yourself.

## Environment overrides

None. Flowkit always writes the project-relative paths above.

## Pitfalls

- Agent files are regular copies, never symlinks. The board rejects symlinked agent files, so flowkit writes the canonical bytes as a tracked file even in symlink mode.
- If `.agents/skills` is a symlink to `.agent/skills` (or the reverse), destinations resolve to the same real path. Flowkit writes the shared entry once and reports the duplicate as `shared`.
- The board defines no rule file other than the project `AGENTS.md`.
- Board phases and gates are authoritative during a milestone pilot: `awaiting_approval` is Gate 1 and `awaiting_review` is Gate 2.

## Verify

```sh
npx github:nolann-dev/agent-flowkit doctor
npx github:nolann-dev/agent-flowkit sync --targets pilot-board --dry-run
```

Expected: `doctor: ok`, and `sync --dry-run` lists `shared` or `unchanged` for already-installed shared entries. `unlink` removes only flowkit-managed entries.
