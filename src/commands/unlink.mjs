import { runUnlink } from '../engine/unlink.mjs';

export function cmdUnlink(values, ctx, log) {
  const results = runUnlink({ root: ctx.root });
  const words = { removed: 'removed', missing: 'already missing', modified: 'kept (modified by user)' };
  for (const r of results) log(`${words[r.outcome]} ${r.dest}`);
  log(results.length === 0 ? 'nothing to unlink' : `unlinked ${results.filter((r) => r.outcome === 'removed').length} item(s)`);
  return 0;
}
