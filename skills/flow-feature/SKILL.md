---
name: flow-feature
description: Use when a new capability, multi-file change, or unclear acceptance criteria requires agent-flowkit's full spec-driven workflow circle with discovery, planning, isolated implementation, review, blind QA, and verified delivery.
---

## When to use

- Use for a new capability, behavior, or component that changes the product.
- Use for multi-file work that needs coordinated design, implementation, and verification.
- Use when acceptance criteria are unclear, disputed, incomplete, or not yet written.
- Use when the change is too large or risky for an unplanned single pass.
- Use when several reviewers or verification passes are needed before integration.
- Use when the work touches shared interfaces, migrations, or user-visible behavior.
- Skip for trivial, single-file, low-risk edits with obvious acceptance criteria; use a lighter workflow for those.

## Steps

Keep each step's output visible to the next step. Do not start a step until the previous step's exit condition is met.

1. **Discovery and spec — lead with `researcher` and `architect`.**
   - Invoke `brainstorming` and explore existing behavior, constraints, users, and affected code before proposing a design.
   - Ask one blocking question at a time; wait for the answer before moving on.
   - Write the spec and acceptance criteria so each criterion can be tested. Use Gate 1 for spec sign-off if anything remains ambiguous.
2. **Plan — `architect` with `writing-plans`.**
   - Split the spec into dependency-ordered tasks that a single implementer can finish and commit independently.
   - Give each task the files it touches, the tests it needs, and the verification commands.
   - Keep tasks ordered so each one can be implemented and tested on its own.
   - Submit the plan for Gate 1 approval before any code is written.
3. **Isolate — lead with `using-git-worktrees`.**
   - Create or enter an isolated worktree, or an equivalent isolated branch, before making edits.
   - Keep the main workspace and unrelated changes untouched.
   - Record the branch and workspace used for the run.
4. **Implement — `implementer` through `subagent-driven-development` and `test-driven-development`.**
   - Work one plan task at a time; do not batch tasks into one unverified pass.
   - Write the failing test first, confirm it fails for the intended reason, implement the smallest change, and confirm the test passes.
   - Commit each completed task with a focused message. Start the next task only when the current task passes its tests.
   - Debug unexpected failures before continuing; do not weaken or skip tests to make a task look complete.
5. **Local review — `code-reviewer` through `requesting-code-review`.**
   - Review each task diff and the accumulated branch against the approved spec.
   - Check correctness, scope, test quality, regressions, and maintainability.
   - Loop Critical or Important findings back to Implement, at most 3 rounds. If findings remain after round 3, stop and escalate to the human.
6. **Blind QA — a fresh `qa-verifier`.**
   - Give the verifier only the acceptance criteria, the build, and the verification instructions; withhold the spec, plan, implementation rationale, and earlier conversation.
   - Require a verdict with evidence for every criterion.
   - Loop any failure back to Implement. After fixes, use a fresh `qa-verifier` for the recheck.
7. **Verify — lead with `verification-before-completion`.**
   - Run the plan's verification commands yourself and inspect the actual output.
   - Compare the evidence with every acceptance criterion and confirm the branch is ready for handoff.
   - Do not claim completion from memory, earlier runs, or another agent's summary.
8. **Finish — lead with `finishing-a-development-branch`.**
   - After Gate 2 supplies the human's decision, follow the skill to merge, open a PR, or keep the branch.
   - Report what was verified, where the work lives, and what remains for the human.

## Human gates

- **Gate 1 — spec and plan.** Hold the work for spec sign-off whenever anything is ambiguous, and always get plan approval before any implementation code. Do not proceed on an assumption or an unapproved plan.
- **Gate 2 — integration.** Present a concise diff summary and the QA evidence: criteria, verdict, and command output. Ask the human to choose merge, PR, or keep the branch. Wait for that choice before integrating.
- **Exception Gate — external blockers.** Use this gate only for blockers the team cannot remove, such as missing credentials, unavailable infrastructure, or a decision owned by another party. State the blocker, what was tried, and the exact input needed.
- **A gate waits for an answer.** Do not treat a gate as permission to continue an already-approved plan or to skip a check.
- **Use the board as authority on dsh-pilot-board.** Gate 1 is the pilot's asking phase and `awaiting_approval`; `awaiting_review` is Gate 2. Do not advance while the board shows a waiting state.
- **Record each gate decision.** Keep the human's answer, the date, and any conditions attached to it in the run record.
- **Shared gate definitions.** If the `using-flowkit` router is installed, its gates reference has the shared definitions.

## Escalation

- Stop when requested work exceeds the approved spec or a non-trivial ambiguity appears.
- Announce the issue to the human, explain why the current plan no longer fits, and update the spec and plan.
- Return to Gate 1 with the revised artifacts. Resume implementation only after the revision is approved.
- Do not widen scope, change acceptance criteria, or weaken tests without explicit approval.
- Treat repeated review or QA failures after the allowed rounds as escalation, not as permission to keep iterating.
- Record the escalation and its outcome in the final report.

## Without superpowers

If a superpowers skill is unavailable, use its minimal inline fallback and state that the run is degraded. Never claim a missing skill ran.

- `brainstorming` — explore existing behavior, constraints, and user intent before deciding; ask blocking questions first.
- `using-git-worktrees` — create an isolated branch or workspace manually, record its path and branch, and leave unrelated changes untouched.
- `writing-plans` — write a dependency-ordered plan before editing, with touched files, a test per task, and verification commands.
- `subagent-driven-development` — execute the plan task by task, track each task's status, and stop for review after each committed unit.
- `test-driven-development` — write a failing test for the behavior first, implement until it passes, then refactor with tests green.
- `requesting-code-review` — review every diff against the approved spec and acceptance criteria, including scope, tests, and regressions.
- `verification-before-completion` — run the verification commands and inspect the actual output before claiming success.
- `finishing-a-development-branch` — confirm tests pass, present the integration choices, and perform only the human-selected merge, PR, or keep action.

## Without subagents

If subagents are unavailable, perform the `researcher`, `architect`, `implementer`, `code-reviewer`, and `qa-verifier` roles inline in the same order. Keep the same gates and approval points; do not collapse them into one pass.

- Ask the human at each gate directly; do not self-approve a gate or infer an answer.
- Re-read the acceptance criteria at each role handoff to limit drift.
- Write the QA acceptance checklist and the expected evidence before checking the implementation.
- Perform blind QA as a distinct pass: judge only against the written criteria before revisiting implementation details.
- If the `using-flowkit` router is installed, its gates reference has the shared definitions.
- State in the final report that roles were performed inline and that independent review and QA were limited.
- State this limitation alongside every completion claim, including when QA passes.
