# Escalation between flowkit circles

Escalate only by announcing it. Never switch circles silently: name the circle you are
leaving, the target circle, and the reason. Stop the current work before handoff. Do not
begin the new circle's work until the human confirms the move. If no target circle fits,
stop and report the gap. Carry evidence (reproduction, spec, failing check) into the handoff.

| From | Trigger | To |
|---|---|---|
| flow-quick | More than 3 files, public API or data-schema change, migration, or unclear acceptance criteria | Stop; propose flow-feature |
| flow-bugfix | Root cause crosses subsystems or needs a contract/design change | Reproduce first; propose flow-feature (or flow-refactor when behavior must not change) |
| flow-research | User wants implementation, not an answer | Hand off to flow-feature, flow-bugfix, or flow-quick |
| flow-refactor | Refactor would change behavior, or baseline tests cannot be made green | Split out a bug/feature or stop and report |
| flow-release | Preflight fails, rollback is required, or an irreversible action is not approved | Stop and report; do not proceed |
| flow-feature | Work exceeds the approved spec or a non-trivial ambiguity appears | Update the spec/plan and return to Gate 1 |

## Before you escalate

- Announce the move before doing any work in the new circle.
- Leave the current work in a state that can be resumed or discarded.
- List the evidence the target circle needs.
- Wait for the human to confirm the handoff.

## Worked examples

- **flow-quick to flow-feature (scope).** A copy fix grows to touch four files, a public response field, and a migration. Stop before editing. Say: "This exceeds flow-quick: four files, a public API change, and a migration. Propose flow-feature." Wait for confirmation.
- **flow-bugfix to flow-feature or flow-refactor (root cause).** A retry bug comes from the shared queue contract. Reproduce it first and save the failing case. Say: "Root cause is in the shared contract. Propose flow-feature; if behavior must stay identical, flow-refactor." Wait for the choice.
- **flow-research to flow-feature, flow-bugfix, or flow-quick (intent).** After asking where a setting lives, the user says "and change it to 30 seconds." Stop the answer. Say: "You now want an implementation. This looks like flow-quick; confirm, or I route to flow-feature if it spreads." Hand off on reply.
- **flow-refactor to split or stop (behavior).** The refactor needs a new error response, or baseline tests are red and cannot be made green without a behavior change. Stop. Say which condition applies, then propose splitting out the bug or feature, or report and wait.
- **flow-release to stop and report (release).** Preflight fails, a partial publish needs rollback, or a deploy lacks approval. Stop. Do not retry, publish, or roll back on your own. Report the failing check or action and wait for the human.
- **flow-feature to Gate 1 (spec or ambiguity).** Implementation reveals a needed public option absent from the approved spec, or two requirements contradict. Stop coding. Update the spec and plan, then return to Gate 1 and wait for approval before continuing.
