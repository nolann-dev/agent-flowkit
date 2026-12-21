---
name: flow-research
description: Use when a question, spike, or technical decision needs evidence, options, and a recommendation rather than production code.
---

## When to use

- Use when the user asks a question, requests a spike, or needs a technical decision before any code is written.
- Use when the answer needs evidence from the codebase, documentation, or external sources.
- Use when the deliverable is a report, not a change to the repository.
- Use when several independent questions can be investigated in parallel.
- Skip for work whose deliverable is code; use `flow-feature`, `flow-bugfix`, or `flow-quick` instead.

## Steps

Keep each step's output visible to the next step. Do not start a step until the previous step's exit condition is met.

1. **Frame the questions.**
   - Restate the decision or uncertainty as a small set of specific questions.
   - Decide what evidence would answer each question and how to recognize a sufficient answer.
2. **Run parallel research — `dispatching-parallel-agents` with `researcher`.**
   - Dispatch one `researcher` per independent question, covering codebase and web sources as the question needs.
   - Give each researcher the scope, the sources to check, and the format to return.
3. **Synthesize — lead.**
   - Present the options with trade-offs, evidence, and a recommendation.
   - Cite every claim with a `file:line` reference or a URL; do not leave assertions unsupported.
4. **Stay read-only.**
   - Make no production edits.
   - Use a read-only spike in a scratch branch or worktree only if a question cannot be answered from reading.
5. **Report — lead.**
   - Deliver the final report as the outcome of the task.
   - State open questions, unresolved evidence, and the recommended next step.

## Human gates

- No upfront gate: frame and research the questions without asking permission first.
- Deliver a final report as the outcome; do not ask for review of intermediate findings.
- Ask one focused question only when the target of the research is ambiguous.
- **Exception Gate — external blockers.** State the blocker, what was tried, and the exact input needed when missing credentials, unavailable infrastructure, or a decision owned by another party stops the work.
- **Use the board as authority on dsh-pilot-board.** Under a dsh-pilot-board task, record evidence with the board's own QA and delegation tools; do not substitute chat summaries.
- **A gate waits for an answer.** Do not treat an escalation question as permission to continue.
- **Shared gate definitions.** If the `using-flowkit` router is installed, its gates reference has the shared definitions.

## Escalation

- When the user wants the answer implemented, hand off to `flow-feature`, `flow-bugfix`, or `flow-quick`, whichever fits the work.
- Announce the handoff to the human with the report and the reason the research ends here.
- Do not begin implementation yourself; the research deliverable remains the report.
- Record the handoff and its outcome in the final report.

## Without superpowers

If a superpowers skill is unavailable, use its minimal inline fallback and state that the run is degraded. Never claim a missing skill ran.

- `dispatching-parallel-agents` — research the questions one by one, still citing every claim with `file:line` or URL.
- Say in the report that the run is degraded and which fallbacks you used.

## Without subagents

If subagents are unavailable, perform the `researcher` role inline. Keep the questions separate and cite every claim with `file:line` or URL.

- State that the result is limited by having no independent researchers.
