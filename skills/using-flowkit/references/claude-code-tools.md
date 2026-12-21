# Claude Code tool map

How flowkit actions map to the Claude Code harness.

| Action | Native | How |
| --- | --- | --- |
| Load a skill | yes | Skills come from `.claude/skills/<name>/SKILL.md` and `~/.claude/skills`, invokable as `/<skill-name>`. |
| Dispatch a subagent | yes | Use native subagents from `.claude/agents/<name>.md`. |
| Run parallel subagents | yes | Native subagents can run in parallel. |
| Create a worktree | emulated | Create a git worktree with git, but only after the human approves. |
| Ask the human a question | yes | Use native questions to the user. |
| Track todos | yes | Use the native todo list. |
| Record QA evidence | emulated | Write the evidence in the final report. |

Notes:
- Memory comes from `CLAUDE.md` with `@AGENTS.md` imports.
- Subagents live in `.claude/agents/<name>.md` and can run in parallel.
- A worktree is created with git only after the human approves.
- Skills are invokable as `/<skill-name>`.
- QA evidence goes in the final report.
