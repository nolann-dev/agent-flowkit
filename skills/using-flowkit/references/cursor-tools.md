# Cursor tool map

How flowkit actions map to the Cursor harness.

| Action | Native | How |
| --- | --- | --- |
| Load a skill | yes | Skills load from `.agents/skills` and `~/.agents/skills` (also `.cursor/skills`). |
| Dispatch a subagent | yes | Use `.cursor/agents/*.md` (also reads `.claude/agents`). flowkit v1 installs no Cursor agents, so dispatch only when the claude target installed them. Otherwise, do the step inline. |
| Run parallel subagents | emulated | Dispatch them one after another. |
| Create a worktree | emulated | Create a git worktree with approval. |
| Ask the human a question | yes | Use the native question to the user. |
| Track todos | yes | Use the native todo list. |
| Record QA evidence | emulated | Put the evidence in the final report. |

Notes:
- Rules: Cursor reads `AGENTS.md` natively.
- User rules are settings-only.
- flowkit v1 installs no Cursor agents; dispatch only when the claude target installed them, otherwise do the step inline.
- Todos are native; QA evidence goes in the final report.
