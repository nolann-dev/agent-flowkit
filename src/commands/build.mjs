import path from 'node:path';
import { loadRepo, formatIssue } from '../repo.mjs';
import { buildArtifacts, writeDist, checkDist } from '../build.mjs';

export function cmdBuild(values, ctx, log, logErr) {
  const repo = loadRepo(ctx.sourceRoot);
  if (repo.issues.length > 0) {
    for (const issue of repo.issues) logErr(formatIssue(issue));
    return 1;
  }
  const artifacts = buildArtifacts(repo);
  if (values.check) {
    const problems = checkDist(repo.root, artifacts);
    for (const p of problems) logErr(p);
    if (problems.length === 0) log('dist/ is up to date');
    return problems.length === 0 ? 0 : 1;
  }
  writeDist(repo.root, artifacts);
  log(`built ${artifacts.size} artifact(s) into ${path.join(repo.root, 'dist')}`);
  return 0;
}
