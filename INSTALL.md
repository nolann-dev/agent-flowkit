# Install agent-flowkit

This guide is written for a coding agent whose user asked it to install, update, or uninstall this repository. People can follow it too.

## Procedure for the agent

1. **Identify the harness you are running in.** Follow only that section: [Claude Code](#claude-code), [Codex](#codex), [Antigravity](#antigravity), [DSH](#dsh-deepseek-harness), or [another harness](#other-harnesses). If you cannot tell, ask.
2. **Get approval.** Tell the user what will change:
   - 7 workflow skills;
   - 7 subagents in Claude Code and Antigravity. In Codex they are an optional extra step that writes to `~/.codex/agents`; ask about it separately;
   - the flowkit rules, loaded into every new session;
   - in Claude Code and Codex, one `SessionStart` hook that prints the rules file from the plugin. It does nothing else.
3. **Install** with the commands in that section. Do not edit config files by hand or install for other harnesses.
4. **Check superpowers.** Flowkit uses skills from [obra/superpowers](https://github.com/obra/superpowers). If `brainstorming` and `writing-plans` are not in your skill list, offer the install from that section. Do not install it without approval. Flowkit works without it, in a reduced form.
5. **Verify** and compare the result with what this guide expects.
6. **Report** what you installed, what you verified, and what the user must do. A new session is always needed.

If a command fails, stop and report the command and its error. Do not work around permissions, trust prompts, or sign-in. Steps marked **User step** need the user.

After installing, point the user to [docs/WORKFLOW.md](docs/WORKFLOW.md).

## Claude Code

### Install

```sh
claude plugin marketplace add nolann-dev/agent-flowkit
claude plugin install agent-flowkit@agent-flowkit
```

Superpowers, if missing:

```sh
claude plugin marketplace add obra/superpowers-marketplace
claude plugin install superpowers@superpowers-marketplace
```

### Verify

```sh
claude plugin details agent-flowkit
```

Expect 7 skills, 7 agents, and 1 hook. In a new session, ask "Which flowkit rules are in your context?"; the answer should name the core, code hygiene, and multi-agent rules.

### Update

```sh
claude plugin marketplace update agent-flowkit
claude plugin update agent-flowkit@agent-flowkit
```

### Uninstall

```sh
claude plugin uninstall agent-flowkit@agent-flowkit
claude plugin marketplace remove agent-flowkit
```

## Codex

### Install

```sh
codex plugin marketplace add nolann-dev/agent-flowkit
codex plugin add agent-flowkit@agent-flowkit
```

**User step:** start a new session, open `/hooks`, review the flowkit hook, and trust it. Codex skips the rules until then.

Codex plugins do not carry subagents. The CLI can add the 7 subagents to `~/.codex/agents` (needs Node.js 20 or newer). First check for `~/.flowkit/state.json`. If it exists, the CLI already manages a global install and this command would replace it, so stop and ask the user. Otherwise run:

```sh
npx github:nolann-dev/agent-flowkit sync --scope global --targets codex --skills none --rules none
```

Superpowers, if missing:

```sh
codex plugin marketplace add obra/superpowers
codex plugin add superpowers@superpowers-dev
```

### Verify

```sh
codex plugin list
```

Expect `agent-flowkit@agent-flowkit` with status `installed, enabled`. In a new session, `/hooks` should list the hook as trusted.

### Update

```sh
codex plugin marketplace upgrade agent-flowkit
codex plugin add agent-flowkit@agent-flowkit
```

**User step:** if the update changed the hook or its files, review it again in `/hooks`.

### Uninstall

```sh
codex plugin remove agent-flowkit@agent-flowkit
codex plugin marketplace remove agent-flowkit
```

If you added the subagents:

```sh
npx github:nolann-dev/agent-flowkit unlink --scope global
```

`unlink` removes everything the flowkit CLI installed in global scope, for every harness.

## Antigravity

### Install

```sh
agy plugin install https://github.com/nolann-dev/agent-flowkit
```

Superpowers, if missing:

```sh
agy plugin install https://github.com/obra/superpowers
```

### Verify

```sh
agy plugin list
```

Expect `agent-flowkit (enabled, …)` with 7 skills, 7 agents, and 3 rules.

### Update

Run the install command again. It replaces the existing copy.

### Uninstall

```sh
agy plugin uninstall agent-flowkit
```

## DSH (DeepSeek Harness)

### Install

If you have the DSH plugin manager tool, use it to install the bundle `github:nolann-dev/agent-flowkit`. Otherwise use the command line with the user's profile name, such as `web` or `tui`:

```sh
dsh plugin --profile <profile> add github:nolann-dev/agent-flowkit
```

The bundle has no build script, so there is nothing to allow. DSH uses presets instead of agent files, so no subagents are installed.

Superpowers, if missing (needs Node.js). This writes to `~/.agents/skills`, which other harnesses also read:

```sh
npx skills add obra/superpowers --global --agent universal --skill '*' --yes
```

### Verify

```sh
dsh plugin --profile <profile> list
```

Expect `agent-flowkit`. In a new session, the skill list should include `using-flowkit` and the six `flow-*` skills.

### Update

Run the install command again.

### Uninstall

```sh
dsh plugin --profile <profile> remove agent-flowkit
```

## Other harnesses

- **Cursor, Gemini CLI, OpenCode, and dsh-pilot-board:** use the CLI. It installs skills, the subagents each harness supports, and rules into the current project. See [docs/harnesses](docs/harnesses).

  ```sh
  npx github:nolann-dev/agent-flowkit sync --targets <cursor|gemini|opencode|pilot-board>
  ```

- **Any harness that reads Agent Skills:** `npx skills add nolann-dev/agent-flowkit` installs the skills only.

## Install a fixed version

Clone the repository, check out a commit you reviewed, and use the local path in place of `nolann-dev/agent-flowkit` or the GitHub URL:

```sh
git clone https://github.com/nolann-dev/agent-flowkit
git -C agent-flowkit checkout <commit>
```

For DSH, `github:nolann-dev/agent-flowkit#<commit>` works directly.

## Plugin or CLI

Use one of them per harness. Using both loads the rules twice. The Codex subagent command above is safe because it installs no skills or rules.
