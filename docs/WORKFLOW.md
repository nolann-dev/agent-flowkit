# How flowkit works

Flowkit gives your coding agent one habit: **choose the right workflow before starting, then follow it to a verified result.** A typo fix stays quick. A new feature gets a plan you approve. A release never publishes without your say-so.

You do not need to learn commands. Describe the task as usual, and the agent announces the workflow it chose and why.

New here? [Install flowkit](../INSTALL.md) first.

## The big picture

```mermaid
flowchart TD
  R[Your request] --> U{using-flowkit<br/>picks one}
  U -->|new capability| F[flow-feature]
  U -->|something is broken| B[flow-bugfix]
  U -->|small and clear| Q[flow-quick]
  U -->|a question| S[flow-research]
  U -->|clean up, same behavior| X[flow-refactor]
  U -->|ship or operate| L[flow-release]
  F --> G1[/You approve the plan/] --> W[Build, review, QA] --> G2[/You choose how to integrate/]
  L --> A[/You approve each irreversible step/]
  B & Q & X --> V[Verified result]
  S --> P[Report]
```

Each workflow is called a **circle**. The [`using-flowkit`](../skills/using-flowkit/SKILL.md) router picks one by looking at four things: what you want, how big the change is, how risky it is, and whether "done" is already clear. When two circles fit, it picks the safer one.

## Which circle do I need?

| Your situation | Circle | Will it stop for you? |
| --- | --- | --- |
| New capability, many files, or unclear requirements | [`flow-feature`](#build-a-feature-flow-feature) | Yes: before coding and before merging |
| Something is broken | [`flow-bugfix`](#fix-a-bug-flow-bugfix) | Only if the fix changes other behavior |
| Three files or fewer, low risk, clear goal | [`flow-quick`](#make-a-small-change-flow-quick) | Only if it grows |
| You want an answer, not code | [`flow-research`](#answer-a-question-flow-research) | Only if the question is unclear |
| Better code, same behavior | [`flow-refactor`](#improve-existing-code-flow-refactor) | Before the first edit, if it spans files |
| Release, deploy, or incident | [`flow-release`](#ship-or-operate-flow-release) | Before every irreversible step |

To choose yourself, name the circle: "Use `flow-quick` to rename this label." Your choice always wins. You can also type `/flow-quick`, or `/agent-flowkit:flow-quick` with the Claude Code plugin. In Codex, name the circle in your message.

## The circles

These are summaries. The linked skill is the full instruction the agent follows.

### Build a feature: `flow-feature`

- **Use it when** you want new behavior, the work touches several files, or requirements are still fuzzy.
- **Steps**
  1. Discover: explore the code, ask one question at a time, and write a spec.
  2. Plan: split the work into small, testable tasks.
  3. Isolate: work on a separate branch or worktree.
  4. Build: write a failing test, make it pass, and commit, one task at a time.
  5. Review: check the changes against the spec, for at most three rounds of fixes.
  6. Blind QA: a fresh agent tests the result knowing only the acceptance criteria.
  7. Verify: run the checks again and read the real output.
  8. Finish: merge, open a pull request, or keep the branch.
- **You decide** on the plan before any code (Gate 1), and on how to integrate at the end (Gate 2).
- **You get** a reviewed, tested branch with evidence for each acceptance criterion.
- **Try:** "Add CSV export to the reports page."

[Full skill](../skills/flow-feature/SKILL.md)

### Fix a bug: `flow-bugfix`

- **Use it when** something is broken and the correct behavior is known.
- **Steps**
  1. Reproduce the bug and find its root cause with evidence.
  2. Write a test that fails because of the bug.
  3. Make the smallest fix that passes the test.
  4. Run the full test suite.
  5. Verify, then report.
- **You decide** only if the fix would change other behavior, a public contract, or a data format.
- **You get** the root cause, the fix, and a test that stops the bug from returning.
- **Try:** "Checkout totals are wrong when a coupon is applied twice."

[Full skill](../skills/flow-bugfix/SKILL.md)

### Make a small change: `flow-quick`

- **Use it when** the change is small, low risk, and clear.
- **Steps**
  1. Write a three-line plan and state what the change could affect.
  2. Make the edit and its test.
  3. Run the relevant tests.
  4. Verify, then show the result.
- **You decide** only if the work grows past three files, a public API, a data schema, or a migration.
- **You get** a small diff with test output.
- **Try:** "Change the session timeout from 15 to 30 minutes."

[Full skill](../skills/flow-quick/SKILL.md)

### Answer a question: `flow-research`

- **Use it when** you need an answer, a comparison, or a recommendation instead of code.
- **Steps**
  1. Turn the request into a few specific questions.
  2. Research independent questions in parallel.
  3. Compare the options, citing a file or URL for each claim.
  4. Stay read-only; no production code changes.
  5. Report.
- **You decide** what to do with the answer. The agent asks one question at most, if the target is unclear.
- **You get** options, trade-offs, a recommendation, and what is still unknown.
- **Try:** "Should we use WebSockets or server-sent events for live updates?"

[Full skill](../skills/flow-research/SKILL.md)

### Improve existing code: `flow-refactor`

- **Use it when** the code should get better and nothing should behave differently.
- **Steps**
  1. Confirm the tests pass and write down what must not change.
  2. Refactor in small commits, running tests after each one.
  3. Review the changes against that list.
  4. Verify that every item still holds.
  5. Report.
- **You decide** on the plan first when the refactor spans several files.
- **You get** cleaner code and evidence that behavior is unchanged.
- **Try:** "Split the 900-line order service into smaller modules."

[Full skill](../skills/flow-refactor/SKILL.md)

### Ship or operate: `flow-release`

- **Use it when** work reaches production: a release, deployment, migration, or incident.
- **Steps**
  1. Preflight: check the working tree, tests, build, migrations, and environment.
  2. Prepare the changelog, version, and tag plan.
  3. Publish or roll out, one approved step at a time.
  4. Check the health of what was released.
  5. Verify, then report with a rollback plan.
- **You decide** on every irreversible step by name. Approving a tag push does not approve the deploy.
- **You get** a record of each command, its output, and the health checks.
- **Try:** "Release version 1.4.0."

[Full skill](../skills/flow-release/SKILL.md)

## When the agent stops for you

A gate is a full stop. The agent waits for your answer, and silence is not approval.

| Gate | When | What you see | What you answer |
| --- | --- | --- | --- |
| Gate 1 | `flow-feature`, before code | Spec and plan | Approve, or say what to change |
| Gate 2 | `flow-feature`, at the end | Diff summary and QA evidence | Merge, open a pull request, or keep the branch |
| Release approval | `flow-release`, each irreversible step | Exact target and command | Approve or decline that step |
| Exception Gate | Any circle | What is blocked and what was tried | The missing access, decision, or information |

On dsh-pilot-board, the board's own approval steps replace Gate 1 and Gate 2.

## When the work changes shape

The agent does not quietly turn a small fix into a big project. It stops, explains what changed, proposes another circle, and waits for you.

| From | What happened | Next |
| --- | --- | --- |
| `flow-quick` | Too many files, an API or schema change, or unclear goal | `flow-feature` |
| `flow-bugfix` | The cause crosses subsystems or needs a contract change | `flow-feature` or `flow-refactor` |
| `flow-research` | You now want it built | The circle that fits |
| `flow-refactor` | Behavior would change, or tests cannot pass first | Split out a bug or feature, or stop |
| `flow-release` | A check fails or an approval is missing | Stop and report |
| `flow-feature` | The work no longer matches the approved plan | Update the plan, back to Gate 1 |

## A complete example

> **You:** Add CSV export to the reports page.
>
> **Agent:** Using `flow-feature` because this is a new capability with open requirements. Should the export include all rows, or only the filtered ones?
>
> **You:** Only the filtered ones.
>
> **Agent:** Here are the spec and a three-task plan: the CSV writer, the download endpoint, and the button. Shall I start? *(Gate 1)*
>
> **You:** Approved.
>
> *The agent creates a branch and builds each task test-first. A reviewer finds that commas are not escaped, and the agent fixes it. A fresh QA agent then tests the result against the acceptance criteria.*
>
> **Agent:** All five criteria pass; here are the diff summary and test output. Merge, open a pull request, or keep the branch? *(Gate 2)*
>
> **You:** Open a pull request.

## When something is missing

Flowkit builds on [superpowers](https://github.com/obra/superpowers) skills and on subagents. If either is missing, the circle still runs: the agent does those steps itself, keeps the same gates, and tells you the run was reduced. It never claims that a missing skill or reviewer ran.

## Learn more

- [What the rules say and how they load](RULES.md)
- [Install, update, or uninstall](../INSTALL.md)
- [Change or replace skills and rules for your team](../README.md#overlays)
