# Plugin distribution, rule hooks, and install docs — Design

- **Date:** 2026-12-24
- **Status:** Approved, with a Vietnamese README added on request.
- **Extends:** [2026-12-21-agent-flowkit-design.md](2026-12-21-agent-flowkit-design.md). It replaces that spec's "no runtime hooks" non-goal.

## 1. Goal

A person gives an agent the repository URL and says "install this". The agent finds the right steps, installs the plugin, and proves it works. This must hold for DSH, Claude Code, Codex, and Antigravity, with the rules always on.

### Success criteria

1. Each of the four harnesses installs from the GitHub repository through its own plugin channel.
2. A new session has the flowkit rules in context without a CLI run.
3. `INSTALL.md` alone is enough for an agent to install, verify, update, and uninstall.
4. `docs/WORKFLOW.md` explains the whole workflow to someone who has never seen the repository.

### Non-goals

- Submitting to the Anthropic, OpenAI, or Antigravity public directories.
- Publishing to npm.
- Bundling superpowers. It stays a separate install per harness.
- An `antigravity` CLI target. The plugin already delivers skills, agents, and rules there.
- Changing what the rules or circles say.

## 2. Approach

One repository root is the plugin for every harness. `skills/`, `agents/`, and `rules/` stay canonical; each harness gets a thin manifest. Per-harness packages were rejected because they commit copies that drift. CLI-only was rejected because it has no native install, update, or removal.

| Harness | Manifest | Skills | Agents | Rules |
| --- | --- | --- | --- | --- |
| Claude Code | `.claude-plugin/` | native | native | `SessionStart` hook |
| Codex | `plugin.json`, `.agents/plugins/marketplace.json` | native | CLI | `SessionStart` hook, after user trust |
| Antigravity | `.antigravity-plugin/plugin.json` | native | native | native `rules/` |
| DSH | `package.json`, `cordis.patch.yml` | native | none; DSH uses presets | `systemPrompt.section` |

## 3. Rules

### 3.1 Hook for Claude Code and Codex

Both set `CLAUDE_PLUGIN_ROOT` and add plain `SessionStart` stdout to the context. One file, `hooks/session-start.json`, serves both:

```json
{
  "hooks": {
    "SessionStart": [
      {
        "matcher": "startup|clear|compact",
        "hooks": [
          { "type": "command", "command": "cat \"${CLAUDE_PLUGIN_ROOT}/dist/rules/AGENTS.block.md\"" }
        ]
      }
    ]
  }
}
```

- It prints a generated file that `build --check` already guards. There is no script, network access, or Node requirement.
- Each manifest names the file explicitly. The default `hooks/hooks.json` is avoided because other harnesses, such as Gemini CLI, also look there and do not set `CLAUDE_PLUGIN_ROOT`.
- `resume` and `fork` are left out because the transcript already holds the rules. `compact` is included because compaction can drop them.
- If the file is missing, `cat` fails, the session continues without rules, and the harness reports the hook failure.
- Codex skips the hook until the user reviews it in `/hooks`. Docs state this, and never suggest bypassing trust.
- On Windows, Claude Code runs the command in Git Bash or PowerShell; both have `cat`. Codex on Windows is unverified. If `cat` fails there, add `commandWindows`.

### 3.2 Antigravity

Antigravity ignores a rule without a `trigger`. Every canonical rule gains this frontmatter:

```yaml
---
trigger: always_on
---
```

`loadRules` strips frontmatter before compiling, so `dist/rules/AGENTS.block.md` stays byte-identical. A content test requires `trigger: always_on` on canonical rules. Overlay rules may omit frontmatter; an invalid trigger is an error.

Antigravity does not read the Claude and Codex hook file, so rules load once.

### 3.3 DSH

`extensions/dsh/index.mjs` declares `inject = ['systemPrompt']` and registers one section named `agent-flowkit:rules`. It uses order 100, `interpolate: false`, and the text of `dist/rules/AGENTS.block.md`. The skills provider is unchanged.

### 3.4 Plugin and CLI together

Using both for one harness loads the rules twice. Docs say to choose one, with one exception: Codex agents need the CLI.

```sh
flowkit sync --targets codex --skills none --rules none
```

`doctor` warns, without failing, when a selected `claude` or `codex` target has CLI-installed rules and the native plugin is also installed. Detection only reads the harness's local plugin records under the current home directory. A missing or unreadable record means no warning.

## 4. Manifests

- **Antigravity:** new `.antigravity-plugin/plugin.json` with the native schema, display name, logo, and up to three suggested prompts. It takes precedence over root `plugin.json`.
- **Claude Code:** add `author`, `homepage`, `repository`, and `keywords`, plus a marketplace `description`.
- **Codex:** root `plugin.json` gains shared metadata and `extensions.com.openai.interface`. The marketplace entry stays as it is: Codex 0.180.0 installs it.
- **DSH:** export `./icon` and `./locale/*.json`, with `en` and `vi` locale files.
- **Icon:** one original `assets/icon.svg`.
- **CLI entry:** move `bin/flowkit.mjs` to `cli/flowkit.mjs`. claude.ai refuses plugins with a `bin/` directory, and Claude Code puts it on `PATH`. The `flowkit` command name does not change.
- **Package files:** `hooks/`, `assets/`, `locale/`, `cli/`, `.antigravity-plugin/`, `docs/WORKFLOW.md`, `docs/RULES.md`, and `INSTALL.md` ship in the npm package.

`scripts/sync-manifests.mjs` copies the shared fields (`version`, `description`, `author`, `homepage`, `repository`, `license`) from `package.json` into every manifest that supports them, and leaves harness-specific fields alone. `--check` fails on drift and runs in `npm run check`.

## 5. Documentation

Docs are in English. The one exception is `README.vi.md`, a Vietnamese README.

### 5.1 `INSTALL.md` — written for an agent

1. Identify the harness you are running in. Ask if unsure.
2. Tell the user what will be installed, including the hook, and get approval.
3. Run the commands for that harness only.
4. Check for superpowers. Offer that harness's install; do not install it silently.
5. Verify with the listed command and expected result.
6. Tell the user to start a new session. For Codex, also tell them to review `/hooks`.
7. Report what was installed, what was verified, and what the user must still do.

Each harness section has install, verify, update, and uninstall. An "other harness" section uses `npx skills add` or the CLI. Steps an agent cannot do itself, such as an interactive menu, are marked **User step**.

### 5.2 `docs/WORKFLOW.md` — the main user document

- What flowkit does, in a few sentences.
- A Mermaid diagram from request, through the router, to the six circles and gates.
- A "which circle do I use?" table.
- One section per circle: when to use it, steps, where the human decides, the result, and an example prompt.
- The gates and escalation paths.
- One complete `flow-feature` example from request to merge.
- What happens when superpowers or subagents are missing.

The skills remain the source of truth. Each section links to its `SKILL.md`.

### 5.3 `docs/RULES.md`

What each rule file asks for and why, how rules load in each harness, how to confirm they loaded, and how to turn them off or replace them.

### 5.4 Entry points

- **`README.md`:** opens with an "Install with a prompt" section holding copyable prompts to install, update, and uninstall. A four-row command table and links to the three docs follow.
- **`README.vi.md`:** a Vietnamese README with the same prompts, commands, workflow table, and links. Each README links to the other.
- **`AGENTS.md`:** a short new root file. It sends install requests to `INSTALL.md` and contributors to `CONTRIBUTING.md`.
- **`docs/harnesses/antigravity.md`:** new. The other harness docs gain the hook and plugin details.

## 6. Security

- The hook command is visible in one file and only prints a file from the plugin.
- `INSTALL.md` asks for approval first and never requests credentials or elevated permissions.
- Docs show how to pin a commit or tag where the harness supports it.
- README's privacy section states that plugins ship one local, read-only hook.

## 7. Testing

**Automated, in `npm run check`:**

- Manifests match `package.json`, and every path they name exists.
- The hook file has the exact expected command, and running it prints the compiled block.
- Stripping frontmatter leaves the compiled block unchanged; a canonical rule without a trigger fails.
- The DSH entry registers the section and the skill provider.
- `WORKFLOW.md` covers every circle, `RULES.md` covers every rule, and `INSTALL.md` covers all four harnesses.
- Local links in the new docs resolve.
- `doctor` warns on a double install and stays quiet otherwise.

**CI:** a separate job runs `claude plugin validate . --strict` and `agy plugin validate .`. Antigravity runs without `--strict` because it warns about files meant for other harnesses. If a CLI cannot be installed or run without sign-in on a runner, that check moves to the release checklist.

**Real installs before release, in a throwaway home or profile:**

| Harness | Evidence |
| --- | --- |
| Claude Code | 7 skills, 7 agents, 1 hook; debug log shows the rules |
| Codex | Marketplace resolves, 7 skills listed, hook runs after trust |
| Antigravity | 7 skills, 7 agents, 3 rules |
| DSH | Bundle active, 7 skills, rules section in the prompt |

A harness that could not be tested is documented as unverified.

## 8. Evidence so far

Tested on 2026-12-24 in temporary homes and profiles:

- Claude Code 2.1.340 installed the current plugin from a local clone. With the changes above, strict validation passed and the hook put the rules into the session log.
- `agy` 1.5.27 reported all three current rules as never applying. With the changes above, validation passed with 3 rules and two expected multi-tool warnings.
- Codex 0.180.0 installed the plugin, listed 7 skills, and found the hook as untrusted, as its [plugin](https://developers.openai.com/plugins/build/plugins.md) and [hook](https://learn.chatgpt.com/docs/hooks.md) docs describe.
- DSH 0.3.0-rc.2 booted a temporary profile with the bundle installed from Git: 7 skills and the rules section were present.
- Not tested: Codex running the hook after a user trusts it, and Codex on Windows.

## 9. Trade-off

OpenAI's public plugin directory does not accept plugins with lifecycle hooks. Listing there later would need a hook-free variant. Installing from this repository's marketplace is unaffected.
