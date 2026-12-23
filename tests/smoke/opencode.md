# OpenCode smoke guide

Run this in a throwaway git repository with a clean OpenCode session. Use a throwaway `HOME` if you do not want global installs or superpowers in your real environment.

## 1. Install

- [ ] `mkdir flowkit-smoke && cd flowkit-smoke && git init`
- [ ] `npx github:nolann-dev/agent-flowkit sync --targets opencode --with-deps`
- [ ] Confirm `.agents/skills/using-flowkit/SKILL.md`, `.opencode/agents/implementer.md`, and `AGENTS.md` exist.

## 2. Skills and agents

- [ ] Open OpenCode in the scratch repository and list skills and agents. The router, six circles, and seven agents are present.
- [ ] Confirm agent names come from `.opencode/agents/*.md`.

## 3. Router

- [ ] Invoke the `using-flowkit` router and send: `Fix the off-by-one in pagination`.
- [ ] Expect the response to announce `flow-bugfix` before any code change.

## 4. Doctor

- [ ] Run `npx github:nolann-dev/agent-flowkit doctor`.
- [ ] Expect `doctor: ok`, no broken links, and no modified managed files.

## 5. Unlink

- [ ] Run `npx github:nolann-dev/agent-flowkit unlink`.
- [ ] Run `git status --porcelain`; expect empty output.
