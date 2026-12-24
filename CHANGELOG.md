# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.2.0] - 2026-12-24

### Added

- `INSTALL.md`, a guide an agent can follow to install, verify, update, and uninstall flowkit from the repository URL.
- `docs/WORKFLOW.md`, `docs/RULES.md`, and a Vietnamese README.
- Always-on rules in native installs: a `SessionStart` hook for Claude Code and Codex, native rules for Antigravity, and a system prompt section for DSH.
- An Antigravity plugin manifest, an icon, and richer metadata for every native manifest.
- A `doctor` warning when the plugin and the CLI both load the rules.
- Canonical Agent Skills: the `using-flowkit` router and six workflow circles (`flow-feature`, `flow-bugfix`, `flow-quick`, `flow-research`, `flow-refactor`, `flow-release`).
- Seven canonical subagents (`researcher`, `architect`, `implementer`, `code-reviewer`, `qa-verifier`, `debugger`, `release-ops`) and three rule files compiled into a marked rules block.
- A zero-runtime-dependency Node CLI (Node 20 or newer) with `init`, `sync`, `build`, `doctor`, and `unlink`.
- An interactive `init` wizard with harness detection and skill, agent, and rule selection.
- Targets for `dsh`, `pilot-board`, `claude`, `codex`, `cursor`, `gemini`, and `opencode`, with project and global scope where supported.
- Symlink and `--copy` modes, managed state, idempotent desired-state sync, conflict-safe writes, and byte-for-byte unlink.
- Selective install through config `select` and the `--skills`, `--agents`, and `--rules` flags.
- Overlays that replace or add skills, agents, and rules without forking.
- Superpowers peer discovery, dependency warnings, and `--with-deps` installation of the pinned `v7.1.0` tag.
- `doctor` checks for assets, managed links and copies, rule blocks, required superpowers skills, and environment overrides, with `--json` output.
- Native distribution: Claude Code plugin and marketplace manifests, a Codex/Agent Plugins manifest with a marketplace entry, a Gemini CLI extension manifest, and a DSH bundle.
- `dist/` build artifacts, including compiled per-target agents, and `build --check`.
- An npm pack smoke check and CI on Node 20, 22, and 24 for Ubuntu and macOS, plus a Windows copy-mode job.

### Changed

- Running the CLI through `npx` copies files by default. Links into the npx cache broke when npm cleared it.
- The CLI entry file moved from `bin/` to `cli/`. The `flowkit` command is unchanged.
