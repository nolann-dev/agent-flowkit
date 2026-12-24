import { FlowkitError } from '../errors.mjs';
import { runSync } from '../engine/sync.mjs';
import { defaultMode } from '../state.mjs';

const SYNC_VERBS = {
  create: 'created', update: 'updated', unchanged: 'unchanged', modified: 'skipped (modified)', shared: 'shared',
  duplicate: 'skipped (duplicate)',
  removed: 'removed', 'already-missing': 'already missing', 'kept-modified': 'kept (modified by user)',
};
const DRY_VERBS = {
  create: 'would create', update: 'would update', unchanged: 'unchanged', modified: 'would skip (modified)', shared: 'shared',
  duplicate: 'would skip (duplicate)',
  remove: 'would remove',
};

export function cmdSync(values, ctx, log, logErr, io) {
  if (ctx.targets === null) {
    throw new FlowkitError('no targets selected; pass --targets all|<list> or create .flowkit/config.json with "targets"');
  }
  const mode = values.copy ? 'copy' : ctx.config.mode ?? defaultMode(ctx.sourceRoot);
  const dryRun = values['dry-run'] ?? false;
  const { results, notes, warnings } = runSync({
    sourceRoot: ctx.sourceRoot, root: ctx.root, scope: ctx.scope, targets: ctx.targets,
    mode, dryRun, select: ctx.select, strictKinds: ctx.strictKinds, overlays: ctx.overlays, home: ctx.home,
    withDeps: values['with-deps'] ?? false, runGit: io?.runGit,
  });
  const verbs = dryRun ? DRY_VERBS : SYNC_VERBS;
  for (const r of results) log(`${verbs[r.status]} ${r.dest}${r.reason ? ` — ${r.reason}` : ''}`);
  for (const warning of warnings) log(`warning: ${warning}`);
  for (const note of notes) log(`note: ${note}`);
  const modified = results.filter((r) => r.status === 'modified' || r.status === 'kept-modified').length;
  log(`${dryRun ? 'dry run: ' : ''}${results.length} item(s) in ${ctx.root} (${mode})${modified ? `; ${modified} modified item(s) left untouched` : ''}`);
  return 0;
}
