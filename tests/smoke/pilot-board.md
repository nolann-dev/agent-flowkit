# pilot-board smoke guide

Run this in a throwaway git repository with a board you can discard. Use a throwaway `HOME` if you do not want global installs or superpowers in your real environment.

## 1. Install

- [ ] `mkdir flowkit-smoke && cd flowkit-smoke && git init`
- [ ] `npx github:nolann-dev/agent-flowkit sync --targets pilot-board --with-deps`
- [ ] Confirm `.agent/skills/using-flowkit/SKILL.md`, `.agent/agents/implementer.md`, and `AGENTS.md` exist.
- [ ] Map a model to each installed agent on the board. Flowkit prints the agent names; it never edits board storage.

## 2. Skills and agents

- [ ] Open the board for the scratch repository and list skills. The router and six `flow-*` circles are present.
- [ ] Confirm the seven agents (`researcher`, `architect`, `implementer`, `code-reviewer`, `qa-verifier`, `debugger`, `release-ops`) are listed under `.agent/agents`.

## 3. Router

- [ ] Invoke the `using-flowkit` router and send: `Fix the off-by-one in pagination`.
- [ ] Expect the board/agent to announce `flow-bugfix` before any code change.

## 4. Doctor

- [ ] Run `npx github:nolann-dev/agent-flowkit doctor`.
- [ ] Expect `doctor: ok`, no broken links, and no modified managed files.

## 5. Gated feature flow

- [ ] Ask for a small feature and expect `flow-feature`.
- [ ] Gate 1: confirm the plan waits while the board shows `awaiting_approval`; no implementation edit happens before approval.
- [ ] Approve the plan. Confirm implementation, review, and QA proceed.
- [ ] Gate 2: confirm the board shows `awaiting_review` and the agent waits for the human decision instead of integrating on its own.

## 6. Milestone pilot

- [ ] Create a milestone with at least one task on the board, then start its pilot.
- [ ] Confirm the pilot respects the board's `awaiting_approval` gate before implementation and its `awaiting_review` gate before completion.
- [ ] Confirm the pilot does not advance while a gate is waiting, and that flowkit modified no board storage (only `.agent/`, `AGENTS.md`, and `.flowkit/` in the repo).

## 7. Unlink

- [ ] Run `npx github:nolann-dev/agent-flowkit unlink`.
- [ ] If board storage is in the repo and was written by the board, clean those board-owned files separately.
- [ ] Run `git status --porcelain`; expect empty output.
