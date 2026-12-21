# dsh-pilot-board tool map

How flowkit actions map to the dsh-pilot-board plugin.

| Action | Native | How |
| --- | --- | --- |
| Load a skill | yes | Skills come from `.agent/skills`. |
| Dispatch a subagent | yes | Delegate through the board's delegate tool for a claimed task, using a project agent. |
| Run parallel subagents | emulated | Delegate independent tasks one at a time unless the board runs them. |
| Create a worktree | yes | The board owns the task worktree. |
| Ask the human a question | yes | Use the board's blocked/needs-input flow or the pilot's asking phase. |
| Track todos | emulated | Use the board's task notes. |
| Record QA evidence | yes | Use the board's QA report tool, per criterion with evidence. |

Notes:
- Skills come from `.agent/skills`.
- Agents are `.agent/agents/<name>.md` and need a model mapping chosen by the human on the board.
- Flowkit never edits board state, claims, QA reports, phases, or model mappings; the board's gates are authoritative.
- Delegation runs through the board's delegate tool for a claimed task, using a project agent.
- QA evidence is filed through the board's QA report tool, per criterion with evidence.
