---
name: flow-bugfix
description: Use when a reported bug, failing test, or regression needs reproduction, root-cause isolation, a minimal fix, and a failing regression test before the fix lands.
---

## When to use

- Use when a reported bug, failing test, or regression needs a reproducible root cause before any fix.
- Use when the expected behavior is already clear and only the implementation is wrong.
- Use when the fix can stay small and local to one subsystem.
- Use when existing green behavior must not change except for the bug.
- Skip for new capabilities, multi-subsystem failures, or behavior changes that need a spec; use `flow-feature` instead.

## Steps

Keep each step's output visible to the next step. Do not start a step until the previous step's exit condition is met.

1. **Reproduce and isolate — `debugger` with `systematic-debugging`.**
   - Reproduce the bug with a concrete command, input, or test, and record the exact observed result.
   - Isolate the root cause with evidence: logs, failing assertions, or a narrowed input. Do not guess.
   - State the root cause, the evidence, and the smallest viable fix before editing.
2. **Write the failing regression test — `test-driven-development`.**
   - Write a test that captures the bug exactly and fails for the intended reason before any fix.
   - Confirm the failure output; do not proceed on an assumed failure.
3. **Fix — `implementer`.**
   - Make the minimal change that addresses the root cause.
   - Run the regression test and confirm it passes.
   - Do not widen scope, refactor unrelated code, or change behavior beyond the bug.
4. **Run the full suite.**
   - Run the project's full test suite yourself and inspect the actual output.
   - Any new failure is a regression you must address before continuing.
5. **Verify — `verification-before-completion`.**
   - Run the verification commands yourself and read their output.
   - Do not claim a fix from memory, an earlier run, or another agent's summary.
6. **Report — lead.**
   - Report the root cause, the fix, the regression test, and the verification evidence.
   - Name any pre-existing failures that remain and why they are out of scope.

## Human gates

- No upfront gate: reproduce, test, and fix without asking permission first.
- Ask an escalation question when the fix would change user-visible behavior, a public contract, a data format, or tested expectations beyond the bug.
- **Exception Gate — external blockers.** State the blocker, what was tried, and the exact input needed when missing credentials, unavailable infrastructure, or a decision owned by another party stops the work.
- **Use the board as authority on dsh-pilot-board.** Under a dsh-pilot-board task, record evidence with the board's own QA and delegation tools; do not substitute chat summaries.
- **A gate waits for an answer.** Do not treat an escalation question as permission to continue.
- **Shared gate definitions.** If the `using-flowkit` router is installed, its gates reference has the shared definitions.

## Escalation

- Stop when the root cause crosses subsystems or needs a contract, public API, or design change.
- Reproduce the bug first, then propose `flow-feature`, or `flow-refactor` when behavior must not change.
- Announce the escalation to the human with the evidence and the reason the workflow no longer fits.
- Do not keep iterating on a fix that is growing beyond the bug.
- Record the escalation and its outcome in the final report.

## Without superpowers

If a superpowers skill is unavailable, use its minimal inline fallback and state that the run is degraded. Never claim a missing skill ran.

- `systematic-debugging` — reproduce before fixing; form one hypothesis at a time, test it, and discard it on evidence.
- `test-driven-development` — write a failing test before the fix, then make it pass.
- `verification-before-completion` — before claiming success, run verification and inspect the actual output.
- Say in the report that the run is degraded and which fallbacks you used.

## Without subagents

If subagents are unavailable, perform the `debugger` and `implementer` roles inline, in that order. Keep the reproduction, test, fix, and verification steps separate; do not collapse them into one pass.

- Reproduce and isolate before writing the test; write the test before the fix.
- Run the full suite and verification yourself, and state that the result is limited by having no independent debugger or implementer.
- If the `using-flowkit` router is installed, its gates reference has the shared definitions.
