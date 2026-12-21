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
  return a.kind === b.kind && a.src === b.src && a.content === b.content && a.isDir === b.isDir;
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
      const prev = byDest.get(op.dest);
      if (!prev) byDest.set(op.dest, { ...op, owners: [adapter.name] });
      else if (!sameOp(prev, op)) {
        throw new FlowkitError(`targets ${prev.owners.join(', ')} and ${adapter.name} disagree about ${op.dest}`);
      } else prev.owners.push(adapter.name);
    }
  }
  return { ops: [...byDest.values()], notes };
}
