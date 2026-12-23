# Cursor smoke guide

Run this in a throwaway git repository with a clean Cursor workspace. Use a throwaway `HOME` if you do not want global installs or superpowers in your real environment.

## 1. Install

- [ ] `mkdir flowkit-smoke && cd flowkit-smoke && git init`
- [ ] `npx github:nolann-dev/agent-flowkit sync --targets cursor --with-deps`
- [ ] Confirm `.agents/skills/using-flowkit/SKILL.md` and `AGENTS.md` exist.

## 2. Skills and agents

- [ ] Open Cursor in the scratch repository and list skills. The router and six `flow-*` circles are present.
- [ ] Confirm this target installed no agent files in v1.

## 3. Router

- [ ] Invoke the `using-flowkit` router and send: `Fix the off-by-one in pagination`.
- [ ] Expect the response to announce `flow-bugfix` before any code change.

## 4. Doctor

- [ ] Run `npx github:nolann-dev/agent-flowkit doctor`.
- [ ] Expect `doctor: ok`, no broken links, and no modified managed files.

## 5. Unlink

- [ ] Run `npx github:nolann-dev/agent-flowkit unlink`.
- [ ] Run `git status --porcelain`; expect empty output.
