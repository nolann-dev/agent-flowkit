# Human gates

A gate is a wait for an answer, not a request for permission to follow an already-approved
plan. Stop at the gate, ask, and proceed only after the human replies. Never treat silence
as approval.

## Gate 1: feature spec and plan

- Get spec sign-off when requirements are ambiguous. Ask one concise question during
  discovery, and only when the answer materially changes the outcome.
- Get plan approval before any code. Present the plan, the files it touches, and how it
  will be verified. Wait for approval.
- If work later exceeds the approved spec or a non-trivial ambiguity appears, update the
  spec and plan and return to Gate 1.

## Gate 2: feature delivery

When the work is done, present the diff summary and QA evidence (checks run, results, and
anything not verified). The human chooses merge, open a PR, or keep the branch. Do not
merge or open a PR before that choice.

## Exception Gate: any circle

For a concrete external blocker, missing credential, unavailable service, contradictory
requirement, or permission or environment failure: stop and report what is blocked, what
you tried, and what you need. Continue only after human input. Do not work around it
silently.

## Rules

- State the one decision needed; do not batch unrelated questions into a gate.
- Ask nothing whose answer cannot change what you build.
- Stop work before the gate; never write code past an unapproved gate.
- Record the human's choice so later work respects it.

## Per-circle summary

- flow-bugfix: no upfront gate. Ask an escalation question if the fix changes behavior or
  a contract.
- flow-quick: no upfront gate. Ask an escalation question if scope, behavior, or a contract
  changes.
- flow-refactor: plan approval is required for multi-file refactors.
- flow-release: get explicit approval before every irreversible step (publish, push tag,
  deploy).
- flow-research: deliver a final report; ask at most one focused question.
- flow-feature: Gate 1 before code, Gate 2 before integration.

## dsh-pilot-board mapping

- Gate 1 is the pilot's asking phase and `awaiting_approval`.
- A pilot's final review (awaiting_review) is Gate 2.
- The board's gates are authoritative. flowkit never edits board state, claims, QA reports,
  or model mappings; it reports progress and asks for the human's decision.
