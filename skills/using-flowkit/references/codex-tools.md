# Codex CLI tool map

How flowkit actions map to the Codex CLI harness.

| Action | Native | How |
| --- | --- | --- |
| Load a skill | yes | Skills load from `.agents/skills/<name>/SKILL.md` (repo) and `~/.agents/skills`. |
| Dispatch a subagent | yes | Define custom subagents in `.codex/agents/<name>.toml` (fields `name`, `description`, `developer_instructions`). |
| Run parallel subagents | emulated | Dispatch them one after another unless the session supports concurrent subagents. |
| Create a worktree | emulated | Create a git worktree after human approval. |
| Ask the human a question | yes | Use the native question to the user. |
| Track todos | emulated | Keep a checklist in the conversation. |
| Record QA evidence | emulated | Put the evidence in the final report. |

Notes:
- Instructions come from `AGENTS.md` per directory plus `~/.codex/AGENTS.md`.
- Subagents are dispatchable one after another unless the session supports concurrent subagents.
- Worktrees are created with git after human approval.
- Todos are a checklist in the conversation; QA evidence goes in the final report.
