import os from 'node:os';
import path from 'node:path';
import { FlowkitError } from '../errors.mjs';
import { loadRepo, formatIssue } from '../repo.mjs';
import { resolveTargets } from '../adapters/index.mjs';
import { applySelection } from '../select.mjs';
import { dependencyWarnings, requiredSuperpowers } from '../deps.mjs';
import {
  discoverSkills, lackingSkillsByAdapter, superpowersStatus, missingSuperpowersMessage,
} from '../deps/discover.mjs';
import { ensureSuperpowers } from '../deps/install.mjs';
import { loadState, saveState, dropEntry } from '../state.mjs';
import { buildPlan, addPlanOps } from './plan.mjs';
import { preflight } from './preflight.mjs';
import { applyPlan } from './apply.mjs';
import { realDest } from './locate.mjs';
import { removeManaged, pruneEmptyDirs } from './remove.mjs';

/**
 * Validate, select, resolve targets, and build the merged plan. Throws FlowkitError on any
 * problem. `strictKinds` lists kinds whose selection came from CLI flags (unknown names fail).
 * Returns { repo (selected), plan, warnings (selection), dependencyWarnings }.
 */
export function preparePlan({ sourceRoot, scope, targets, select = {}, strictKinds = [], root, overlays = [] }) {
  const loaded = loadRepo(sourceRoot, { overlays });
  if (loaded.issues.length > 0) {
    throw new FlowkitError(['validation failed:', ...loaded.issues.map((i) => `  ${formatIssue(i)}`)].join('\n'));
  }
  const { repo, warnings } = applySelection(loaded, select, { strictKinds });
  const { adapters, issues } = resolveTargets(targets, scope);
  if (issues.length > 0) {
    const unsupported = issues.every((issue) => /^target ".*" does not support .* scope$/.test(issue));
    throw new FlowkitError(issues.join('\n'), unsupported ? 1 : 2);
  }
  return {
    repo, plan: buildPlan({ repo, adapters, scope, root }), warnings,
    dependencyWarnings: dependencyWarnings(loaded.manifest, repo),
    overlayNotes: loaded.overlayNotes,
    adapters,
    manifest: loaded.manifest,
  };
}

/**
 * Dependency state entries that are still required and targeted by a selected adapter,
 * matched by real location (symlinked parents resolve).
 * These destinations survive a sync even when the current plan does not list them.
 */
export function keptDependencyDests({ state, root, required = [], adapters = [], scope }) {
  const keep = new Set();
  if (scope === undefined) return keep;
  const candidates = [];
  for (const name of required) {
    for (const adapter of adapters) {
      const skillsRoot = adapter.skillsRoot?.(scope);
      if (skillsRoot) candidates.push(`${skillsRoot}/${name}`);
    }
  }
  for (const entry of state.entries ?? []) {
    if (entry.dependency !== true) continue;
    // Compare real locations, so an entry recorded under an aliased dest still matches.
    const real = realDest(root, entry.dest, entry.kind);
    if (candidates.some((dest) => realDest(root, dest, entry.kind) === real)) keep.add(entry.dest);
  }
  return keep;
}

/**
 * State entries that the plan no longer wants (deselected items or dropped targets).
 * Dependency entries stay while their skill is required and a selected adapter still
 * targets their destination; otherwise they become stale like any other entry.
 */
export function staleEntries(state, plan, { root, required = [], adapters = [], scope } = {}) {
  const planned = new Set(plan.ops.map((op) => realDest(root, op.dest, op.kind)));
  const keepDependencies = keptDependencyDests({ state, root, required, adapters, scope });
  return state.entries.filter((e) => !planned.has(realDest(root, e.dest, e.kind))
    && !keepDependencies.has(e.dest));
}

const REMOVE_STATUS = { removed: 'removed', missing: 'already-missing', modified: 'kept-modified' };

/**
 * Bring root to the desired state: install/update planned items, then remove stale managed
 * items with unlink's safety rules. Aborts before any write on validation errors or conflicts.
 * Returns { results: [{ dest, status, reason? }], notes, warnings }.
 */
export function runSync({
  sourceRoot, root, scope, targets, mode, dryRun = false, select = {}, strictKinds = [], overlays = [],
  home = os.homedir(), withDeps = false, runGit,
}) {
  const { plan, warnings, dependencyWarnings: dependencies, overlayNotes, repo, adapters, manifest } = preparePlan({
    sourceRoot, scope, targets, select, strictKinds, root, overlays,
  });
  const state = loadState(root);
  const managedPaths = new Set(state.entries.map((entry) => path.resolve(root, entry.dest)));
  const required = requiredSuperpowers(manifest, repo);
  const found = discoverSkills({ root, home, adapters, scope, managedPaths });
  const { missing, missingFor } = superpowersStatus({ required, found, adapters, scope, root, home });
  const installed = new Set();
  if (withDeps) {
    const neededByAdapter = lackingSkillsByAdapter({
      required, adapters, root, home, scope, found,
    });
    const needed = new Set();
    for (const names of neededByAdapter.values()) {
      for (const name of names) needed.add(name);
    }
    if (needed.size > 0) {
      const { sourceRoot: depsRoot, sources } = ensureSuperpowers({
        home, manifest, missing: [...needed].sort(), runGit, managedPaths, dryRun,
      });
      const { repo: depsRepo, tag: depsTag } = manifest.superpowers;
      for (const adapter of adapters) {
        const names = neededByAdapter.get(adapter);
        if (!names) continue;
        const skillRoot = (name) => sources?.get(name) ?? depsRoot;
        const ops = names.map((name) => ({
          kind: 'install', src: path.join(skillRoot(name), 'skills', name),
          dest: `${adapter.skillsRoot(scope)}/${name}`, isDir: true, dependency: true,
          dryRunReason: `would install superpowers ${name} from ${depsRepo}@${depsTag}`,
        }));
        addPlanOps(plan, {
          ops, owner: adapter.name, allowedRoots: [...new Set(names.map(skillRoot))],
        });
        for (const name of names) installed.add(name);
      }
    }
  }
  const missingWarnings = missing
    .filter((name) => !installed.has(name))
    .map((name) => missingSuperpowersMessage(manifest, name, missingFor[name]));
  const items = preflight({ root, plan, state, mode, home, scope, adapters });
  const conflicts = items.filter((i) => i.status === 'conflict');
  if (conflicts.length > 0) {
    throw new FlowkitError([
      'sync aborted; nothing was written. Conflicts:',
      ...conflicts.map((c) => `  ${path.join(root, c.op.dest)}: ${c.reason}`),
    ].join('\n'));
  }
  const stale = staleEntries(state, plan, { root, required, adapters, scope });
  const results = applyPlan({ root, items, state, mode, dryRun });
  for (const entry of stale) {
    if (dryRun) {
      results.push({ dest: entry.dest, status: 'remove' });
      continue;
    }
    results.push({ dest: entry.dest, status: REMOVE_STATUS[removeManaged(root, entry)] });
    dropEntry(state, entry.dest);
    saveState(root, state);
  }
  if (!dryRun && stale.length > 0) {
    pruneEmptyDirs(root, state);
    saveState(root, state);
  }
  if (!dryRun) {
    state.lastSync = {
      targets: adapters.map((adapter) => adapter.name),
      select,
      scope,
    };
    saveState(root, state);
  }
  return { results, notes: [...overlayNotes, ...plan.notes], warnings: [...warnings, ...dependencies, ...missingWarnings] };
}
