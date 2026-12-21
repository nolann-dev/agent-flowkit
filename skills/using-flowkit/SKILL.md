---
name: using-flowkit
description: Use when starting any coding task to pick the right workflow circle (feature, bugfix, quick change, research, refactor, release) and announce it before acting.
---

# Using Flowkit

At the start of every task, choose exactly one workflow circle, announce it, then load it. A circle named by the user always wins over classification. Do not begin implementation before the chosen circle is loaded.

This router does not replace the circles. It selects the right one and makes the choice visible so the work can be reviewed against it.

## Classify

Judge four things before selecting a circle:

- Intent: is the user asking for new behavior, a fix, an answer, a cleanup, or an operational outcome?
- Size: how many files and subsystems will likely change?
- Risk: are data, public interfaces, or releases affected?
- Criteria: do clear acceptance criteria already exist, or must they be shaped first?

| Signal | Circle |
| --- | --- |
| New capability, multi-file work, or unclear acceptance criteria | `flow-feature` |
| Defect or regression | `flow-bugfix` |
| ≤ 3 files, no public API or schema change, clear criteria | `flow-quick` |
| Question, comparison, or spike | `flow-research` |
| Behavior-preserving restructuring or maintenance | `flow-refactor` |
| Release, deploy, ops, or incident | `flow-release` |

Classify conservatively. If two circles fit, select the one with the stronger safety net and say why. Risk outweighs size: a one-line change to a schema or public contract is not a quick change.

A user-named circle overrides this table. Skip classification and load that circle.

When a request is too small to need a circle, such as a typo or a one-line answer, say so and proceed. Do not force a workflow onto a non-task.

After choosing, announce the chosen circle and why in one sentence, then load it. For example: "Using `flow-bugfix` because this is a regression in checkout totals with existing tests."

If no circle is named and the classification is not obvious, ask one short question. Do not start work while waiting for the answer.

Decide once and commit. Do not browse several circles looking for a lighter checklist; escalate later if the evidence calls for it.

## Circles

- `flow-feature` — new capability, multi-file change, or acceptance criteria that need shaping before code.
- `flow-bugfix` — a defect, regression, or failing behavior with an observable wrong result.
- `flow-quick` — a small, low-risk edit with clear criteria and no public contract change.
- `flow-research` — a question, comparison, spike, or investigation whose deliverable is understanding, not code.
- `flow-refactor` — behavior-preserving restructuring, cleanup, or maintenance with tests as the safety net.
- `flow-release` — release, deploy, operational change, or incident response.

Each circle owns its checklist, gates, and completion bar. Do not mix steps from different circles. If the work changes shape, escalate instead.

## Escalation

Escalate only by announcing it, never silently. Say which circle you are leaving, which you are entering, and why. Then load the new circle before continuing.

- `flow-quick` → `flow-feature` when the change exceeds 3 files, alters a public API or schema, needs a migration, or has unclear acceptance criteria.
- `flow-bugfix` → `flow-feature` or `flow-refactor` when the root cause crosses subsystems or needs a contract change. Use `flow-refactor` if behavior must stay identical.
- `flow-research` → hand off to an implementation circle when the user wants code. Summarize the findings first, then let the implementation circle own the plan and gates.
- `flow-refactor` → split out a bug or feature when behavior would change, or stop if the baseline tests cannot go green.
- `flow-release` → stop and report if preflight fails, rollback is required, or an irreversible step is not approved.
- `flow-feature` → update the spec and plan, then return to Gate 1 when the work exceeds the approved spec or a non-trivial ambiguity appears.

Escalation is not failure. It is the correct response to new evidence. If you are unsure which circle to enter, announce the pause and ask instead of guessing.

See `references/escalation.md` for detailed criteria and examples.

## Missing circle

If the chosen circle is not installed, say so plainly before doing anything else.

- Name the closest installed circle and what it would change about the approach.
- Offer two choices: proceed with the closest installed circle, or add the missing circle to the existing selection without removing the others — re-run `flowkit init` and tick the circle, or edit `select.skills` in `.flowkit/config.json` (remove the circle from an `exclude` list, or add it to an `include` list), then run `flowkit sync`.
- Wait for the user's choice when the difference matters. If they choose to proceed, announce the substitution and load the installed circle.

Never pretend a missing skill ran, and never silently follow remembered instructions from an uninstalled circle. If you find a circle under another name, confirm that name with the user before loading it.

If installation is unavailable or fails, report the failure and the exact command that failed. Do not improvise a replacement circle.

## Dependencies in use

Before starting the circle, list the superpowers skills and subagents it will use, including which are missing.

- Name each expected skill and subagent and where it fits in the circle.
- Mark missing dependencies explicitly. When one is missing, run it as an inline fallback and say that the result is visibly degraded.
- Do not skip a required skill or gate because a dependency is missing; record the gap in the final report.
- Recheck the list if the circle changes through escalation.

A missing dependency may change how thorough a step is, but it never changes what the circle requires. Keep the same gates and state the limitation.

Harness mechanics vary. See the tool map for your harness (for example `references/dsh-tools.md`; one per supported harness) for how it performs actions such as editing, testing, dispatching subagents, and asking questions. See `references/gates.md` for the human gates each circle must honor.

On dsh-pilot-board, the board's own phases and gates are authoritative. Follow them even where this router or the circle describes a different sequence, announce the conflict, and let the board's gates decide when work may proceed.
