---
name: flow-quick
description: Use when a small, low-risk edit or hotfix with clear acceptance criteria needs a lightweight plan, tests, and visible verification without the full workflow.
---

## When to use

- Use for a small, low-risk change or hotfix with obvious acceptance criteria.
- Use when the change stays within a few files and one subsystem.
- Use when the diff can be reviewed in one sitting.
- Skip for new capabilities, multi-file or design-level changes, and public contract or schema changes; use `flow-feature` instead.

## Steps

Keep each step's output visible to the next step. Do not start a step until the previous step's exit condition is met.

1. **Plan.**
   - Write a three-bullet micro-plan: the goal, the change, and how you will verify it.
   - Write a blast-radius statement: files touched, users affected, and risks.
2. **Edit.**
   - Make the targeted edit and add or update tests for it.
   - Keep the diff minimal and within the blast radius you stated.
3. **Test.**
   - Run the relevant tests and inspect the actual output.
   - Any failure is resolved before you continue.
4. **Verify — `verification-before-completion`.**
   - Run the verification commands yourself and read their output.
   - Do not claim success from memory, an earlier run, or a summary.
5. **Show the result.**
   - Show the diff summary and the test output.
   - State what remains untested or out of scope.

## Human gates

- No upfront gate: plan, edit, and test without asking permission first; show the result when done.
- Ask an escalation question if the work grows past the stated blast radius.
- **Exception Gate — external blockers.** State the blocker, what was tried, and the exact input needed when missing credentials, unavailable infrastructure, or a decision owned by another party stops the work.
- **Use the board as authority on dsh-pilot-board.** Under a dsh-pilot-board task, record evidence with the board's own QA and delegation tools.
- **A gate waits for an answer.** Do not treat an escalation question as permission to continue.
- **Shared gate definitions.** If the `using-flowkit` router is installed, its gates reference has the shared definitions.

## Escalation

- Stop and propose `flow-feature`, announced, when the change exceeds 3 files, touches a public API or data schema, needs a migration, or the acceptance criteria are unclear.
- State the reason and the evidence before continuing.
- Do not widen scope to make a small change fit.
- Record the escalation and its outcome in the final report.

## Without superpowers

If a superpowers skill is unavailable, use its minimal inline fallback and state that the run is degraded. Never claim a missing skill ran.

- `verification-before-completion` — before claiming success, run the tests and show their output; inspect the actual result.
- Say in the report that the run is degraded and which fallback you used.

## Without subagents

This circle runs inline anyway; say so.

- State in the result that the work was performed inline with no subagents.
- No subagent role is required for a quick change; do not add one.
