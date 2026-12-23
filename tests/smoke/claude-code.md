# Claude Code smoke guide

Run this in a throwaway git repository with a clean Claude Code session. Use a throwaway `HOME` if you do not want global installs or superpowers in your real environment.

## 1. Install

- [ ] `mkdir flowkit-smoke && cd flowkit-smoke && git init`
- [ ] `npx github:nolann-dev/agent-flowkit sync --targets claude --with-deps`
- [ ] Confirm `.claude/skills/using-flowkit/SKILL.md`, `.claude/agents/implementer.md`, and `CLAUDE.md` exist.
- [ ] Confirm `CLAUDE.md` contains `@AGENTS.md`.

## 2. Skills and agents

- [ ] Open Claude Code in the scratch repository and list skills and agents. The router, six circles, and seven agents are present.
- [ ] Alternatively install the native plugin with `/plugin` from `.claude-plugin/marketplace.json`, then confirm the skills and agents appear.

## 3. Router

- [ ] Invoke the `using-flowkit` router and send: `Fix the off-by-one in pagination`.
- [ ] Expect the response to announce `flow-bugfix` before any code change.

## 4. Doctor

- [ ] Run `npx github:nolann-dev/agent-flowkit doctor`.
- [ ] Expect `doctor: ok`, no broken links, and no modified managed files.

## 5. Gated feature flow

- [ ] Start `/flow-feature Add a --limit option to the pagination endpoint`.
- [ ] Gate 1: confirm the plan is presented and Claude waits for approval before any implementation edit.
- [ ] Approve the plan. Confirm implementation, review, and QA run, then pause for the next human decision.
- [ ] Gate 2: confirm Claude presents the diff summary and QA evidence, then waits for merge, PR, or keep. It must not integrate on its own.

## 6. Unlink

- [ ] Run `npx github:nolann-dev/agent-flowkit unlink`.
- [ ] Run `git status --porcelain`; expect empty output.
