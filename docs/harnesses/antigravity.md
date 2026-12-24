# Antigravity

Antigravity installs flowkit as a native plugin with skills, subagents, and rules. There is no CLI target because the plugin already delivers everything.

## Native install

```sh
agy plugin install https://github.com/nolann-dev/agent-flowkit
```

See [INSTALL.md](../../INSTALL.md#antigravity) for verify, update, and uninstall.

## What loads

| Asset | Source | Result |
| --- | --- | --- |
| Manifest | `.antigravity-plugin/plugin.json` | Takes precedence over the root `plugin.json` |
| Skills | `skills/` | 7 skills, available as `/<skill-name>` |
| Agents | `agents/` | 7 subagents |
| Rules | `rules/` | 3 rules, always on |

The plugin is copied to `~/.gemini/config/plugins/agent-flowkit`.

## Pitfalls

- A rule without a `trigger` in its frontmatter installs but never applies. `agy plugin install` still counts it; only `agy plugin validate` reports the problem.
- `agy plugin validate .` warns that the root `plugin.json` and `AGENTS.md` are ignored. This is expected: they are for Codex and for agents working on this repository.
- Antigravity does not run the Claude Code and Codex session hook.

## Verify

```sh
agy plugin list
```

Expect 7 skills, 7 agents, and 3 rules.
