---
name: flow-refactor
description: Use when review, refactoring, or maintenance work must improve the code while keeping all behavior unchanged.
---

## When to use

- Use when the code needs restructuring, cleanup, or maintenance and observable behavior must not change.
- Use when the user asks for a review that leads to behavior-preserving changes.
- Use when the baseline can be made green and used as the safety net.
- Use when the change stays within the existing contracts and tests.
- Skip when behavior must change; use `flow-feature` or `flow-bugfix` instead.

## Steps

Keep each step's output visible to the next step. Do not start a step until the previous step's exit condition is met.

1. **Lock the baseline.**
   - Run the full test suite and confirm it is green before any edit.
   - Record the behavior constraints: public API, outputs, formats, performance, and observable side effects.
   - Exit only when the baseline is green and the constraints are written down.
2. **Refactor — `implementer`.**
   - Make small, behavior-preserving commits.
   - Run the tests after each commit and keep them green before starting the next change.
   - Do not change behavior, widen scope, or mix in fixes and features.
3. **Review — `code-reviewer` with `requesting-code-review`.**
   - Request review of the diff against the recorded constraints.
   - Handle every comment with `receiving-code-review`; verify the claim before acting on it.
4. **Verify — `verification-before-completion`.**
   - Run the verification commands yourself and read their output.
   - Confirm each recorded behavior constraint still holds.
5. **Report — lead.**
   - Report what changed, the evidence that behavior is unchanged, and any deferred findings.

## Human gates

- Get plan approval for multi-file refactors before the first edit.
- Confirm the recorded behavior constraints before restructuring.
- **Exception Gate — external blockers.** State the blocker, what was tried, and the exact input needed when missing credentials, unavailable infrastructure, or a decision owned by another party stops the work.
- **Use the board as authority on dsh-pilot-board.** Under a dsh-pilot-board task, record evidence with the board's own QA and delegation tools; do not substitute chat summaries.
- **A gate waits for an answer.** Do not treat an escalation question as permission to continue.
- **Shared gate definitions.** If the `using-flowkit` router is installed, its gates reference has the shared definitions.

## Escalation

- Stop when a refactor would change behavior; split out the bug or feature into `flow-bugfix` or `flow-feature`.
- Stop when the baseline cannot be made green; report the failing tests instead of refactoring on a red baseline.
- Announce the escalation to the human with the evidence and the reason the workflow no longer fits.
- Record the escalation and its outcome in the final report.

## Without superpowers

If a superpowers skill is unavailable, use its minimal inline fallback and state that the run is degraded. Never claim a missing skill ran.

- `requesting-code-review` / `receiving-code-review` — review the diff yourself against the recorded constraints and verify each finding before acting.
- `verification-before-completion` — before claiming success, run verification and inspect the actual output.
- Say in the report that the run is degraded and which fallbacks you used.

## Without subagents

If subagents are unavailable, perform the `implementer` and `code-reviewer` roles inline, in that order. Keep the refactoring and review passes separate; do not collapse them into one pass.

- Lock the baseline and record constraints before editing.
- Review the diff against the constraints and run verification yourself; state that the result is limited by having no independent implementer or reviewer.
- If the `using-flowkit` router is installed, its gates reference has the shared definitions.
