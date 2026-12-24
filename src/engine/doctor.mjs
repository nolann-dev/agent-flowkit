import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hashPath, sha256, lstatOrNull, linkPointsTo, writeTarget } from '../fsutil.mjs';
import { currentBlock } from '../rules/block.mjs';
import { hasImport } from '../rules/imports.mjs';
import { loadRepo, formatIssue } from '../repo.mjs';
import { loadState } from '../state.mjs';
import { FlowkitError } from '../errors.mjs';
import { preparePlan, staleEntries } from './sync.mjs';
import { preflight } from './preflight.mjs';
import { resolveTargets } from '../adapters/index.mjs';
import { envWarnings } from '../env.mjs';
import { nativePluginInstalled } from '../native.mjs';
import { requiredSuperpowers } from '../deps.mjs';
import { discoverSkills, superpowersStatus, missingSuperpowersMessage } from '../deps/discover.mjs';
import { assertEntryKind } from './ops.mjs';

/** Integrity of one state entry. Returns null when healthy, else { code, message }. */
export function checkEntry(root, entry) {
  assertEntryKind(entry.kind);
  const abs = path.join(root, entry.dest);
  const st = lstatOrNull(abs);
  if (!st) return { code: 'missing', message: 'managed item is missing; run flowkit sync' };
  if (entry.target !== undefined && writeTarget(abs) !== entry.target) {
    return { code: 'modified', message: 'instruction file now points elsewhere' };
  }
  if (entry.kind === 'link') {
    if (!st.isSymbolicLink() || !linkPointsTo(abs, entry.src)) return { code: 'modified', message: 'managed link was replaced or retargeted' };
    if (!fs.existsSync(abs)) return { code: 'broken-link', message: `link target ${entry.src} does not exist` };
    return null;
  }
  if (entry.kind === 'copy' || entry.kind === 'file') {
    return st.isSymbolicLink() || hashPath(abs) !== entry.hash ? { code: 'modified', message: 'managed copy was edited' } : null;
  }
  if (entry.kind === 'line') {
    return hasImport(fs.readFileSync(abs, 'utf8'))
      ? null
      : { code: 'modified', message: 'managed import line was edited' };
  }
  const block = currentBlock(fs.readFileSync(abs, 'utf8'));
  if (block === null) return { code: 'missing', message: 'flowkit block is missing or its markers are broken' };
  return sha256(block) !== entry.hash ? { code: 'modified', message: 'managed block was edited' } : null;
}

/**
 * Selected targets that load the rules twice: from a managed block and from the native
 * plugin. A target that reads the block through an import counts only if the import exists.
 */
function duplicateRules({ adapters, repo, state, scope, root, home, env }) {
  const managed = new Set(state.entries.map((entry) => entry.dest));
  const imported = (op) => {
    const file = path.join(root, op.dest);
    return fs.existsSync(file) && hasImport(fs.readFileSync(file, 'utf8'));
  };
  return adapters.filter((adapter) => {
    const ops = adapter.plan({ repo, scope, root }).ops.filter((op) => op.kind === 'block' || op.kind === 'line');
    return ops.length > 0
      && ops.every((op) => (op.kind === 'line' ? imported(op) : managed.has(op.dest)))
      && nativePluginInstalled(adapter.name, { home, root, env });
  });
}

const PREFLIGHT_CHECKS = {
  create: { level: 'error', code: 'not-installed', message: 'not installed; run flowkit sync' },
  update: { level: 'warn', code: 'outdated', message: 'out of date; run flowkit sync' },
};

/**
 * Verify assets and the installation under root against the desired state (targets +
 * select). When targets is null only recorded state is checked.
 * Returns { ok, checks: [{ level: 'error'|'warn', code, path?, message }] }.
 */
export function runDoctor({ sourceRoot, root, scope, targets, mode = 'symlink', select = {}, strictKinds = [], overlays = [], env = {}, home = os.homedir(), noDeps = false }) {
  const checks = [];
  const repo = loadRepo(sourceRoot, { overlays });
  for (const issue of repo.issues) checks.push({ level: 'error', code: 'invalid-asset', message: formatIssue(issue) });
  const reported = new Set();
  const state = loadState(root);
  for (const entry of state.entries) {
    const problem = checkEntry(root, entry);
    if (problem) {
      checks.push({ level: 'error', path: entry.dest, ...problem });
      reported.add(entry.dest);
    }
  }
  if (targets !== null) {
    const { adapters } = resolveTargets(targets, scope);
    for (const message of envWarnings({ env, home, targets: adapters.map((a) => a.name), scope })) {
      checks.push({ level: 'warn', code: 'env', message });
    }
  }
  if (targets !== null && repo.issues.length === 0) {
    try {
      const { plan, warnings, dependencyWarnings, repo: selectedRepo, adapters, manifest } = preparePlan({
        sourceRoot, root, scope, targets, select, strictKinds, overlays,
      });
      for (const message of warnings) checks.push({ level: 'warn', code: 'selection', message });
      for (const message of dependencyWarnings) checks.push({ level: 'warn', code: 'dependency', message });
      for (const { name } of duplicateRules({ adapters, repo: selectedRepo, state, scope, root, home, env })) {
        checks.push({
          level: 'warn',
          code: 'duplicate-rules',
          message: `${name}: the native plugin also loads the rules, so they load twice; use the plugin or the CLI for this harness, not both (see INSTALL.md)`,
        });
      }
      const managedPaths = new Set(state.entries.map((entry) => path.resolve(root, entry.dest)));
      const found = discoverSkills({ root, home, adapters, scope, managedPaths });
      const required = requiredSuperpowers(manifest, selectedRepo);
      const status = superpowersStatus({
        required: noDeps ? [] : required, found, adapters, scope, root, home,
      });
      for (const name of status.missing) {
        checks.push({
          level: 'error',
          code: 'dependency-missing',
          message: missingSuperpowersMessage(manifest, name, status.missingFor[name]),
        });
      }
      for (const duplicate of status.duplicates) {
        checks.push({ level: 'warn', code: 'duplicate', message: `duplicate skill ${duplicate.name}: ${duplicate.paths.join(', ')}` });
      }
      for (const link of status.brokenLinks) {
        checks.push({ level: 'warn', code: 'broken-skill-link', path: link, message: `broken skill link ${link}` });
      }
      for (const item of preflight({ root, plan, state, mode, home, scope, adapters })) {
        if (reported.has(item.op.dest)) continue;
        if (item.status === 'conflict') {
          checks.push({ level: 'error', code: 'conflict', path: item.op.dest, message: item.reason });
        } else if (item.status === 'modified') {
          checks.push({ level: 'error', code: 'modified', path: item.op.dest, message: item.reason });
        } else if (PREFLIGHT_CHECKS[item.status]) {
          checks.push({ path: item.op.dest, ...PREFLIGHT_CHECKS[item.status] });
        }
      }
      for (const entry of staleEntries(state, plan, { root, required, adapters, scope })) {
        if (reported.has(entry.dest)) continue;
        checks.push({ level: 'warn', code: 'not-selected', path: entry.dest, message: 'installed but no longer selected; run flowkit sync to remove' });
      }
    } catch (error) {
      // Usage errors (unknown target or selection name) exit 2 instead of becoming a report error.
      if (!(error instanceof FlowkitError) || error.exitCode === 2) throw error;
      checks.push({ level: 'error', code: 'plan', message: error.message });
    }
  }
  return { ok: checks.every((c) => c.level !== 'error'), checks };
}
