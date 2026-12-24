---
trigger: always_on
---

## Flowkit core

At task start, load the circle the user named. Otherwise, load `using-flowkit` to choose a circle, then load it. Announce the circle and why it fits.

Before claiming success, run the relevant checks and report the results. State what remains unverified. Never claim a skill, subagent, or gate ran when it did not.

- Feature Gate 1: Resolve spec ambiguities and wait for human approval of the plan before coding.
- Feature Gate 2: Present the diff summary and QA evidence, then wait for the human to decide whether to merge, ship, or keep the branch.
- Exception Gate: If blocked by missing access, an unavailable service, or conflicting requirements, report the blocker and wait for human input.
