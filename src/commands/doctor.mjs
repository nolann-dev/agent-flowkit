import { runDoctor } from '../engine/doctor.mjs';
import { defaultMode } from '../state.mjs';

export function cmdDoctor(values, ctx, log) {
  const mode = ctx.config.mode ?? defaultMode(ctx.sourceRoot);
  const report = runDoctor({
    sourceRoot: ctx.sourceRoot, root: ctx.root, scope: ctx.scope, targets: ctx.targets,
    mode, select: ctx.select, strictKinds: ctx.strictKinds, overlays: ctx.overlays,
    env: ctx.env, home: ctx.home, noDeps: values['no-deps'] ?? false,
  });
  if (values.json) {
    log(JSON.stringify(report, null, 2));
  } else {
    for (const c of report.checks) log(`[${c.level}] ${c.path ? `${c.path}: ` : ''}${c.message}`);
    if (ctx.targets === null) log('note: no targets selected; only recorded installs were checked');
    log(report.ok ? 'doctor: ok' : `doctor: ${report.checks.filter((c) => c.level === 'error').length} error(s)`);
  }
  return report.ok ? 0 : 1;
}
