# Gemini CLI tool map

How flowkit actions map to the Gemini CLI harness.

| Action | Native | How |
| --- | --- | --- |
| Load a skill | yes | Skills load from `.agents/skills` and `~/.agents/skills` (also `.gemini/skills`). |
| Dispatch a subagent | yes | Define subagents in `.gemini/agents/*.md`. |
| Run parallel subagents | emulated | Dispatch them one after another. |
| Create a worktree | emulated | Create a git worktree with approval. |
| Ask the human a question | yes | Use the native question to the user. |
| Track todos | emulated | Keep a checklist in the conversation. |
| Record QA evidence | emulated | Put the evidence in the final report. |

Notes:
- Context comes from `GEMINI.md`, with the global `~/.gemini/GEMINI.md`.
- Subagents are dispatchable one after another.
- Worktrees are created with git after human approval.
- Todos are a checklist in the conversation; QA evidence goes in the final report.
