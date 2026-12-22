# OpenCode tool map

How flowkit actions map to the OpenCode harness.

| Action | Native | How |
| --- | --- | --- |
| Load a skill | yes | Skills load from `.agents/skills`, `.opencode/skills`, and `~/.agents/skills`. |
| Dispatch a subagent | yes | Define subagents in `.opencode/agents/<name>.md` with `mode: subagent`. |
| Run parallel subagents | emulated | Dispatch them one after another. |
| Create a worktree | emulated | Create a git worktree with approval. |
| Ask the human a question | yes | Use the native question to the user. |
| Track todos | yes | Use the native todo list. |
| Record QA evidence | emulated | Put the evidence in the final report. |

Notes:
- Rules come from `AGENTS.md`, with the global `~/.config/opencode/AGENTS.md`.
- Subagents are dispatchable one after another.
- Worktrees are created with git after human approval.
- Todos are native; QA evidence goes in the final report.
