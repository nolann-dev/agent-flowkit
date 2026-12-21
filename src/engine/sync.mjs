import path from 'node:path';
import { FlowkitError } from '../errors.mjs';
import { loadRepo, formatIssue } from '../repo.mjs';
import { resolveTargets } from '../adapters/index.mjs';
import { applySelection } from '../select.mjs';
import { dependencyWarnings } from '../deps.mjs';
import { loadState, saveState, dropEntry } from '../state.mjs';
import { buildPlan } from './plan.mjs';
import { preflight } from './preflight.mjs';
import { applyPlan } from './apply.mjs';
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
  if (issues.length > 0) throw new FlowkitError(issues.join('\n'));
  return {
    repo, plan: buildPlan({ repo, adapters, scope, root }), warnings,
    dependencyWarnings: dependencyWarnings(loaded.manifest, repo),
    overlayNotes: loaded.overlayNotes,
  };
}

/** State entries that the plan no longer wants (deselected items or dropped targets). */
export function staleEntries(state, plan) {
  const planned = new Set(plan.ops.map((op) => op.dest));
  return state.entries.filter((e) => !planned.has(e.dest));
}

const REMOVE_STATUS = { removed: 'removed', missing: 'already-missing', modified: 'kept-modified' };

/**
 * Bring root to the desired state: install/update planned items, then remove stale managed
 * items with unlink's safety rules. Aborts before any write on validation errors or conflicts.
 * Returns { results: [{ dest, status, reason? }], notes, warnings }.
 */
export function runSync({ sourceRoot, root, scope, targets, mode, dryRun = false, select = {}, strictKinds = [], overlays = [] }) {
  const { plan, warnings, dependencyWarnings: dependencies, overlayNotes } = preparePlan({
    sourceRoot, scope, targets, select, strictKinds, root, overlays,
  });
  const state = loadState(root);
  const items = preflight({ root, plan, state, mode });
  const conflicts = items.filter((i) => i.status === 'conflict');
  if (conflicts.length > 0) {
    throw new FlowkitError([
      'sync aborted; nothing was written. Conflicts:',
      ...conflicts.map((c) => `  ${path.join(root, c.op.dest)}: ${c.reason}`),
    ].join('\n'));
  }
  const stale = staleEntries(state, plan);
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
  return { results, notes: [...overlayNotes, ...plan.notes], warnings: [...warnings, ...dependencies] };
}
