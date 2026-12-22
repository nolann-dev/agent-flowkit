# DSH tool map

How flowkit actions map to the DSH harness.

| Action | Native | How |
| --- | --- | --- |
| Load a skill | yes | Agent Skills load from `.agents/skills/<name>/SKILL.md` (project) and `~/.agents/skills` (user); invoke as `/<skill-name>`. |
| Dispatch a subagent | yes | Use native subagent support. |
| Run parallel subagents | yes | Start several native subagents in parallel. |
| Create a worktree | yes | Use native git worktree support. |
| Ask the human a question | yes | Use DSH's native questions to the user. |
| Track todos | yes | Use the native todo list. |
| Record QA evidence | emulated | Write the evidence (commands + output) into the final report. |

Notes:
- Instructions come from `AGENTS.md`/`CLAUDE.md` per directory plus `~/.agents/AGENTS.md`.
- DSH does not support `@import`.
- Skills are invoked as `/<skill-name>`.
- Subagents are native, including running several in parallel.
- QA evidence is written into the final report.
