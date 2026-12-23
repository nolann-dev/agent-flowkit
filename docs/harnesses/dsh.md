# DeepSeek Harness (DSH)

`flowkit sync --targets dsh` installs the shared skills and rules for DeepSeek Harness (DSH). DSH scans `.dsh/skills` and `.agents/skills`; flowkit writes only the shared `.agents` root.

## Paths

| Scope | Skills | Agents | Rules |
| --- | --- | --- | --- |
| Project | `.agents/skills/<name>` | — (DSH uses presets/subagents, not agent files) | `AGENTS.md` |
| Global | `.agents/skills/<name>` | — | `.agents/AGENTS.md` |

Project paths are relative to the repository root; global paths are relative to your home directory.

## Scopes

Project and global.

## Native install

The package is also a DSH bundle. `package.json` declares `dsh.bundle.patch` pointing at `./cordis.patch.yml`, which inserts the `agent-flowkit` row. `extensions/dsh/index.mjs` (the package export) mounts DSH's filesystem skill provider with `includeDefaultRoots: false` over the package `skills/` directory. Bundled skills rank below filesystem-synced skills. It also registers the compiled rules as the `agent-flowkit:rules` system prompt section. See [INSTALL.md](../../INSTALL.md#dsh-deepseek-harness). Use the bundle or the CLI, not both.

## Manual steps

None. DSH does not install agent files, so choose the DSH presets/subagents you want for the workflow roles.

## Environment overrides

- `DSH_HOME` moves the DSH user root; flowkit still writes `~/.agents/skills` and `~/.agents/AGENTS.md`.
- `DSH_AGENTS_HOME` moves the agents user root; flowkit still writes `~/.agents/skills` and `~/.agents/AGENTS.md`.
- In global scope, `doctor` warns when either variable points away from the default, naming the variable and both paths.

## Pitfalls

- DSH does not support `@import`. Flowkit writes the rules block directly to `AGENTS.md` (project) or `~/.agents/AGENTS.md` (global); DSH does not read `~/.claude/CLAUDE.md`.
- `.dsh/skills` ranks above `.agents/skills`. A skill installed there can shadow flowkit's copy, and flowkit never writes that root.
- `.agents/skills` and `AGENTS.md` are shared with codex, cursor, and opencode. The planner merges identical destination files so each is written once.
- Passing `--agents` has no effect for this target.

## Verify

```sh
npx github:nolann-dev/agent-flowkit doctor
npx github:nolann-dev/agent-flowkit sync --targets dsh --dry-run
```

`doctor` checks canonical assets, every managed link and copy, the rules block, and required superpowers. It exits non-zero on errors. Use `--no-deps` to skip the superpowers check.
