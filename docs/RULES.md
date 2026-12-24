# Flowkit rules

Rules are short instructions that stay in the agent's context for the whole session. Skills hold the detailed workflows and load only when needed. The rules make sure the agent looks for the right one.

## What they ask for

| Rule | The agent should | Why |
| --- | --- | --- |
| [Core](../rules/00-flowkit-core.md) | Pick and announce a workflow, run checks before claiming success, and stop at the human gates | You know how the work is being done, and "done" means tested |
| [Code hygiene](../rules/10-code-hygiene.md) | Follow existing patterns, test behavior changes, keep diffs focused, and never commit secrets | Changes stay easy to review and safe to merge |
| [Multi-agent work](../rules/20-multi-agent.md) | Delegate complete tasks, give each file one owner, and review delegated work | Parallel agents do not overwrite or misreport each other |

Your own instructions, such as a project `AGENTS.md`, sit alongside these rules. If they conflict, say in yours which one wins.

## How they load

All harnesses use the same source files in [`rules/`](../rules).

| Harness | How the plugin loads them | When |
| --- | --- | --- |
| Claude Code | A `SessionStart` hook prints the compiled rules | New session, `/clear`, and after compaction |
| Codex | The same hook, after you trust it in `/hooks` | New session, `/clear`, and after compaction |
| Antigravity | Native plugin rules with `trigger: always_on` | Every session |
| DSH | A section in the system prompt | Every session |
| Others | The CLI writes a marked block into the instruction file | Every session |

The hook is one command in [`hooks/session-start.json`](../hooks/session-start.json). It prints a file from the plugin. It does not run a script, use the network, or read your project.

## Check that they loaded

Start a new session and ask:

```text
Which flowkit rules are in your context? List their headings.
```

Expect *Flowkit core*, *Code hygiene*, and *Multi-agent work*. If they are missing:

- **Codex:** open `/hooks` and check that the flowkit hook is trusted.
- **Claude Code:** run `claude plugin details agent-flowkit` and check for 1 hook.
- **Antigravity:** run `agy plugin list` and check for 3 rules.
- **DSH:** check that the bundle is installed in the profile you are running.

## Turn them off or change them

- **Turn off the hook in Codex:** disable it in `/hooks`. The skills keep working.
- **Skills without rules:** uninstall the plugin and use the CLI: `npx github:nolann-dev/agent-flowkit sync --rules none --targets <target>`.
- **Your own version:** use the CLI with an [overlay](../README.md#overlays), which can replace a rule or add one.

Use the plugin or the CLI for a harness, not both, or the rules load twice. For Claude Code and Codex, `npx github:nolann-dev/agent-flowkit doctor` warns about this.
