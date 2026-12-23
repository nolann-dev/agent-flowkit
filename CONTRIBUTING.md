# Contributing to agent-flowkit

Thanks for helping improve agent-flowkit. This guide covers setup, the asset recipe, authoring constraints, overlays, target adapters, and commit style.

## Setup

Requires Node.js 20 or newer. There are no runtime npm dependencies and the tests use Node's built-in test runner, so no install step is needed. Clone the repository and run commands from its root.

## Tests

- `npm test` runs the `node:test` suites.
- `npm run check` runs the full verification: the tests, `flowkit build --check`, the manifest check, and the npm pack smoke check.

Run `npm run check` before opening a pull request.

## Add or change an asset

The asset inventory is data, not code: adding, replacing, or removing a skill, agent, or rule is a file change plus a manifest change. No code change is needed.

1. Add or edit the asset:
   - a skill is `skills/<name>/SKILL.md`, plus optional `references/`;
   - an agent is `agents/<name>.md`;
   - a rule is `rules/<name>.md`.
2. Add or edit its entry in `flowkit.manifest.json`, including `uses` dependencies.
3. Run `node cli/flowkit.mjs build` to validate assets and regenerate `dist/`, then run `npm test`.
4. Mention a new skill in README and explain it in `docs/WORKFLOW.md`; explain a new rule in `docs/RULES.md`. The docs tests require both.

Manifest rules:

- Every directory under `skills/`, every `agents/*.md`, and every `rules/*.md` has exactly one manifest entry, and every entry has its asset.
- `uses.skills`, `uses.agents`, and `uses.superpowers` must name existing assets or superpowers skills. Superpowers names come from `superpowers.skills` at the pinned tag.
- Exactly one skill may set `"router": true`.
- A new skill or agent name uses lowercase letters, digits, and single hyphens, is at most 64 characters, and equals its directory or file name.

A skill entry looks like this:

```json
"flow-feature": {
  "uses": {
    "skills": [],
    "agents": ["implementer", "code-reviewer", "qa-verifier"],
    "superpowers": ["brainstorming", "writing-plans"]
  }
}
```

Rules are listed by filename in the manifest's `rules` array.

## Authoring rules

### Skills

- The `description` is at most 500 characters and starts with `Use when`. It says what the skill does and when to use it.
- The name uses lowercase letters, digits, and single hyphens, is at most 64 characters, and equals the skill directory name.
- The body is at most 500 lines. Put detailed maps, checklists, and examples in `references/` and link them locally; every referenced local file must exist.
- Circles (every non-router skill) use these exact `##` headings in this order: `## When to use`, `## Steps`, `## Human gates`, `## Escalation`, `## Without superpowers`, `## Without subagents`.
- The router uses `## Classify`, `## Circles`, `## Missing circle`, and `## Dependencies in use`, and mentions every circle by name.
- Every superpowers skill and agent listed in `uses` appears in the skill body.
- Bodies contain no unresolved `{{...}}` template tokens.

### Agents

- Frontmatter contains only `name` and a one-line `description`.
- The body is at most 16 KB.
- The body contains `## Role`, `## Inputs`, `## Process`, `## Output`, and `## Boundaries`.

### Rules

- Each canonical rule starts with `trigger: always_on` frontmatter. Antigravity ignores rules without it; the compiler removes it from the shared block.
- Each rule file is non-empty Markdown with a `##` heading and no unresolved template tokens.
- Rule files compile in filename order into one block enclosed by `<!-- flowkit:start -->` and `<!-- flowkit:end -->`. A rule file must not contain those markers itself.
- The compiled block is at most 8 KB (8192 bytes). Rule content covers routing triggers, verification-first behavior, and delegation etiquette, not project-specific advice.

### Harness-neutral wording

- Describe actions, not tool names: "dispatch a subagent", "load the `brainstorming` skill", "run the test suite". Harness-specific command equivalents belong in `skills/using-flowkit/references/<harness>-tools.md`.
- Canonical skills and agents avoid tool-name tokens such as `Bash(`, `apply_patch`, `send_message`, `TodoWrite`, and `Read tool`.
- When a harness has no subagents or worktree facility, keep the same gates and perform the step inline. State the limitation; never claim a step ran when it did not.

## Write an overlay

An overlay replaces or adds assets without forking the repository. Create a directory with the canonical layout (all subdirectories optional) and list it in the config `overlays` array.

```text
team-flowkit/
├── skills/team-review/SKILL.md
├── agents/code-reviewer.md
├── rules/30-team-conventions.md
└── flowkit.overlay.json
```

The optional `flowkit.overlay.json` declares dependencies for new items:

```json
{
  "skills": {
    "team-review": {
      "uses": {
        "skills": [],
        "agents": ["code-reviewer"],
        "superpowers": []
      }
    }
  }
}
```

Reference it from `.flowkit/config.json` (project) or `~/.flowkit/config.json` (global):

```json
{
  "version": 1,
  "targets": ["dsh"],
  "overlays": ["./team-flowkit"]
}
```

- Overlay paths are relative to the config file's scope root.
- An item with an existing name replaces the earlier one; a new name is added. Items pass the same validation as canonical assets.
- Overlay items need no manifest entry. Only new overlay items without `uses` have no declared dependencies; a replaced skill keeps the canonical `uses` unless `flowkit.overlay.json` overrides it.
- Selection applies after overlays, by name.
- `sync` notes each replacement, for example `note: overlay /path/to/team-flowkit replaces agent code-reviewer`. The printed path is the resolved absolute overlay path.
- `--source <dir>` still replaces the whole canonical repo; overlays are the lightweight alternative.

## Add a target adapter

An adapter is one module in `src/adapters/`. Follow the existing modules, such as `src/adapters/dsh.mjs`.

1. Default-export an object with the target `name`, supported `scopes` (`project` and/or `global`), the skill roots the harness `reads`, `installsAgents`, `compilesAgents`, `skillsRoot(scope)`, detection markers `detect` (`{ project, global }` arrays of marker directories relative to the project root or home), environment overrides `envHomes` (`[{ variable, defaultPath }]` with `defaultPath` relative to home), and a `plan({ repo, scope, root })` function. Use empty arrays where a field does not apply. `plan` returns `{ ops, notes }` using the engine's op kinds (for example `install`, `file`, `block`, and `line`). Adapter notes report manual steps.
2. Add the module to the `ADAPTERS` array in `src/adapters/index.mjs`. The CLI target list, harness detection (`src/init/detect.mjs`), and environment warnings (`src/env.mjs`) are all derived from that registry, so no other table needs updating. When the target generates agent files, also add the target's meta keys to `TARGETS` in `src/meta.mjs` and a compiler in `src/compile/agents.mjs`.
3. Add tests: planned paths for each supported scope against fixtures, conflict handling, `sync` idempotence, and an `unlink` round-trip. Update the tests that list adapters, such as `tests/adapters.test.mjs` and `tests/adapters-more.test.mjs`. Document the harness paths in `docs/harnesses/` and add a smoke guide in `tests/smoke/`.
4. Only add paths verified against the harness's current documentation. A target with no verified write path reports a manual step instead of guessing.

Adapters do not know about selection: selection is applied before any adapter plans.

## Native plugin manifests

`package.json` owns the version, description, author, links, license, and keywords. After changing any of them, run `node scripts/sync-manifests.mjs` to update every manifest. Edit harness-specific fields in the manifest itself.

Before a release:

1. Bump the version. Installed plugins may not update while it stays the same.
2. Run `claude plugin validate . --strict` and `agy plugin validate .`. Antigravity warns that root `plugin.json` and `AGENTS.md` are ignored; that is expected.
3. Install the commit in each plugin harness using a throwaway home, and compare with the Verify sections in `INSTALL.md`.

Keep `hooks/session-start.json` limited to printing the rules file. Do not add `hooks/hooks.json` or a root `bin/`: other harnesses auto-load the first, and claude.ai refuses the second.

## Commit style

Use an imperative subject with a short type prefix, as in the existing history:

- `feat:` a capability or asset
- `fix:` a defect
- `test:` test-only changes
- `docs:` documentation
- `ci:` CI configuration

Keep each commit focused on one change, and run `npm run check` before committing.
