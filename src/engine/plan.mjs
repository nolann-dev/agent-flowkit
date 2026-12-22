import path from 'node:path';
import { FlowkitError } from '../errors.mjs';

/** Refuse to link or copy anything that is not inside one of the allowed asset roots. */
export function assertInside(roots, p) {
  const allowed = Array.isArray(roots) ? roots : [roots];
  for (const root of allowed) {
    const rel = path.relative(root, p);
    if (rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)) return;
  }
  throw new FlowkitError(`refusing to install ${p}: it is outside ${allowed.join(', ')}`);
}

function sameOp(a, b) {
  return a.kind === b.kind && a.src === b.src && a.content === b.content
    && a.isDir === b.isDir && a.dependency === b.dependency;
}

function mergeOp(byDest, op, owner) {
  const prev = byDest.get(op.dest);
  if (!prev) byDest.set(op.dest, { ...op, owners: [owner] });
  else if (!sameOp(prev, op)) {
    throw new FlowkitError(`targets ${prev.owners.join(', ')} and ${owner} disagree about ${op.dest}`);
  } else prev.owners.push(owner);
}

/**
 * Merge every adapter's ops into one list keyed by dest. Identical ops from several
 * adapters (e.g. the shared AGENTS.md block) merge their `owners`; differing ops for the
 * same dest are an error. Returns { ops, notes }.
 */
export function buildPlan({ repo, adapters, scope, root }) {
  const byDest = new Map();
  const notes = [];
  for (const adapter of adapters) {
    const result = adapter.plan({ repo, scope, root });
    notes.push(...result.notes);
    for (const op of result.ops) {
      if (op.kind === 'install') assertInside(repo.roots ?? [repo.root], op.src);
      mergeOp(byDest, op, adapter.name);
    }
  }
  return { ops: [...byDest.values()], notes };
}

/**
 * Merge extra install ops into an existing plan, allowing sources under `allowedRoots`
 * only for these ops. Dedupes by dest with the same conflict rules as buildPlan.
 */
export function addPlanOps(plan, { ops, owner, allowedRoots }) {
  const byDest = new Map(plan.ops.map((op) => [op.dest, op]));
  for (const op of ops) {
    if (op.kind === 'install') assertInside(allowedRoots, op.src);
    mergeOp(byDest, op, owner);
  }
  plan.ops = [...byDest.values()];
}
