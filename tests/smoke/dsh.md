# DSH smoke guide

Run this in a throwaway git repository with a clean DSH session. Use a throwaway `HOME` if you do not want global installs or superpowers in your real environment.

## 1. Install

- [ ] `mkdir flowkit-smoke && cd flowkit-smoke && git init`
- [ ] `npx github:nolann-dev/agent-flowkit sync --targets dsh --with-deps`
- [ ] Confirm `.agents/skills/using-flowkit/SKILL.md` and `AGENTS.md` exist.

## 2. Skills and agents

- [ ] Open DSH in the scratch repository and list skills. `using-flowkit`, `flow-feature`, `flow-bugfix`, `flow-quick`, `flow-research`, `flow-refactor`, and `flow-release` are present.
- [ ] Confirm this target installed no agent files (DSH uses presets/subagents), so no `.agent/agents` directory appears.

## 3. Router

- [ ] Invoke the `using-flowkit` router and send: `Fix the off-by-one in pagination`.
- [ ] Expect the response to announce `flow-bugfix` before any code change.

## 4. Doctor

- [ ] Run `npx github:nolann-dev/agent-flowkit doctor`.
- [ ] Expect `doctor: ok`, no broken links, and no modified managed files.

## 5. Gated feature flow

- [ ] Start `/flow-feature Add a --limit option to the pagination endpoint` (or ask for the feature through the router).
- [ ] Gate 1: confirm the spec/plan is presented and the agent waits for approval before any implementation edit.
- [ ] Approve the plan. Confirm implementation, review, and QA run, then pause for the next human decision.
- [ ] Gate 2: confirm the agent presents the diff summary and QA evidence, then waits for merge, PR, or keep. It must not integrate on its own.

## 6. Unlink

- [ ] Run `npx github:nolann-dev/agent-flowkit unlink`.
- [ ] Run `git status --porcelain`; expect empty output.
