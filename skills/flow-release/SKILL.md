---
name: flow-release
description: Use when cutting a release, running deployment or operations work, or handling an incident, where the work reaches production and irreversible actions need approval.
---

## When to use

- Use when the user asks to release, publish, tag, deploy, or roll out a change.
- Use when the task is operational: migrations, environment checks, or production configuration.
- Use when an incident needs a controlled fix and recovery path in production.
- Use when every action can be verified before moving to the next one.
- Skip for code changes that do not reach an environment; use the matching development flow instead.

## Steps

Keep each step's output visible to the next step. Do not start a step until the previous step's exit condition is met.

1. **Preflight — `release-ops`.**
   - Audit the clean tree, full test and build, migrations, and environment checks.
   - List every irreversible step the release will take and the evidence preflight produced.
   - Stop on any failure; do not continue to publication with a failed preflight.
2. **Prepare the release — lead.**
   - Write the changelog, version, and tag plan.
   - Show the plan to the human before any irreversible step.
3. **Publish or roll out.**
   - Run the publication or rollout steps only after the required approval for each step.
   - Record the exact command, target, and output for each step.
4. **Post-release health check.**
   - Verify the deployed artifact, run smoke checks, and inspect logs or monitoring.
   - On a failed health check, stop and escalate before attempting recovery.
5. **Verify — `verification-before-completion`.**
   - Run the verification commands yourself and read their output.
   - Do not claim a release from memory, an earlier run, or another agent's summary.
6. **Report — lead.**
   - Report the version, tag, steps executed, health check evidence, and rollback plan.

## Human gates

- Get explicit human approval before every irreversible step, listed by name: publish, push tag, and deploy. Approval for one step does not cover the next.
- State the exact target and command for the step being approved.
- **Exception Gate — external blockers.** State the blocker, what was tried, and the exact input needed when missing credentials, unavailable infrastructure, or a decision owned by another party stops the work.
- **Use the board as authority on dsh-pilot-board.** Under a dsh-pilot-board task, record evidence with the board's own QA and delegation tools; do not substitute chat summaries.
- **A gate waits for an answer.** Do not treat an escalation question as permission to continue.
- **Shared gate definitions.** If the `using-flowkit` router is installed, its gates reference has the shared definitions.

## Escalation

- Stop when preflight fails and report the failing evidence; do not proceed.
- Stop when rollback is required and report the state, the reason, and the proposed recovery.
- Stop when an irreversible action is not approved; do not proceed or retry.
- Announce the escalation to the human and record it in the final report.

## Without superpowers

If a superpowers skill is unavailable, use its minimal inline fallback and state that the run is degraded. Never claim a missing skill ran.

- `verification-before-completion` — verify each step's evidence before moving on, running the commands yourself and reading the output.
- Say in the report that the run is degraded and which fallbacks you used.

## Without subagents

If subagents are unavailable, perform the `release-ops` role inline, keeping the same approval stops.

- Run preflight, publish, and health checks yourself in order; state that the result is limited by having no independent release operator.
- Keep every irreversible step gated on explicit human approval.
- If the `using-flowkit` router is installed, its gates reference has the shared definitions.
