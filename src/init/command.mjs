import fs from 'node:fs';
import path from 'node:path';
import { FlowkitError } from '../errors.mjs';
import { loadRepo, formatIssue } from '../repo.mjs';
import { defaultMode, loadConfig, loadState, flowkitDir } from '../state.mjs';
import { writeFileAtomic } from '../fsutil.mjs';
import { preparePlan, keptDependencyDests } from '../engine/sync.mjs';
import { requiredSuperpowers } from '../deps.mjs';
import { discoverSkills, lackingSkillsByAdapter, superpowersStatus } from '../deps/discover.mjs';
import { detectTargets } from './detect.mjs';
import { createPrompt } from './prompt.mjs';
import { runWizard } from './wizard.mjs';
import { cmdSync } from '../commands/sync.mjs';

/** Install root for scope: home for global, the project directory otherwise. */
function rootFor(ctx, scope) {
  return scope === 'global' ? ctx.home : ctx.projectRoot;
}

/** Builders for the wizard's plan and missing-superpowers callbacks; cached per selection. */
function initPlanner(ctx) {
  const cache = new Map();
  const compute = (config, scope) => {
    const root = rootFor(ctx, scope);
    const overlays = (config.overlays ?? []).map((dir) => path.resolve(root, dir));
    const key = JSON.stringify({
      scope, targets: config.targets, select: config.select, overlays,
    });
    if (!cache.has(key)) {
      const prepared = preparePlan({
        sourceRoot: ctx.sourceRoot, scope, targets: config.targets, select: config.select,
        overlays, root,
      });
      const state = loadState(root);
      const managedPaths = new Set(state.entries.map((entry) => path.resolve(root, entry.dest)));
      const found = discoverSkills({
        root, home: ctx.home, adapters: prepared.adapters, scope, managedPaths,
      });
      const required = requiredSuperpowers(prepared.manifest, prepared.repo);
      const { missing } = superpowersStatus({
        required, found, adapters: prepared.adapters, scope, root, home: ctx.home,
      });
      cache.set(key, {
        prepared,
        missing,
        keepDependencies: keptDependencyDests({
          state, root, required, adapters: prepared.adapters, scope,
        }),
        neededDependencies: lackingSkillsByAdapter({
          required, adapters: prepared.adapters, root, home: ctx.home, scope, found,
        }),
      });
    }
    return cache.get(key);
  };
  return {
    planFor(config, scope, withDeps = false) {
      const {
        prepared, keepDependencies, neededDependencies,
      } = compute(config, scope);
      const dests = new Set(prepared.plan.ops.map((op) => op.dest));
      for (const dest of keepDependencies) dests.add(dest);
      if (withDeps) {
        for (const [adapter, names] of neededDependencies) {
          for (const name of names) dests.add(`${adapter.skillsRoot(scope)}/${name}`);
        }
      }
      return {
        dests: [...dests],
        warnings: [...prepared.warnings, ...prepared.dependencyWarnings],
      };
    },
    superpowersMissing(config, scope) {
      return compute(config, scope).missing;
    },
  };
}

export async function cmdInit(values, ctx, log, logErr, io) {
  if (!(io?.isTTY ?? process.stdin.isTTY)) {
    const detected = detectTargets({ root: ctx.root, home: ctx.home, scope: ctx.scope });
    const suggested = detected.length > 0 ? detected.join(',') : 'all';
    const scopeFlag = ctx.scope === 'global' ? ' --scope global' : '';
    logErr(`flowkit: init needs an interactive terminal; run: flowkit sync${scopeFlag} --targets ${suggested} [--skills …]`);
    return 2;
  }

  const detected = {
    project: detectTargets({ root: ctx.projectRoot, home: ctx.home, scope: 'project' }),
    global: detectTargets({ root: ctx.home, home: ctx.home, scope: 'global' }),
  };

  const planner = initPlanner(ctx);
  const existingConfigFor = (scope) => {
    if (scope === ctx.scope) return ctx.config;
    try {
      return loadConfig(rootFor(ctx, scope));
    } catch (error) {
      throw new FlowkitError(error.message);
    }
  };
  const repos = new Map();
  /** The validated asset repo for scope, with that scope's own overlays applied. */
  const repoFor = (scope) => {
    if (!repos.has(scope)) {
      const overlays = scope === ctx.scope
        ? ctx.overlays
        : (existingConfigFor(scope).overlays ?? []).map((dir) => path.resolve(rootFor(ctx, scope), dir));
      const repo = loadRepo(ctx.sourceRoot, { overlays });
      if (repo.issues.length > 0) {
        throw new FlowkitError(['validation failed:', ...repo.issues.map((issue) => `  ${formatIssue(issue)}`)].join('\n'));
      }
      repos.set(scope, repo);
    }
    return repos.get(scope);
  };
  repoFor(ctx.scope);
  const ownPrompt = !io?.prompt;
  const ask = io?.prompt ?? createPrompt({
    input: io?.input ?? process.stdin,
    output: io?.output ?? process.stdout,
  });
  let result;
  try {
    result = await runWizard({
      defaultMode: defaultMode(ctx.sourceRoot),
      ask,
      repoFor,
      detected,
      existingConfig: ctx.config,
      existingConfigFor,
      state: (scope) => loadState(rootFor(ctx, scope)),
      scope: ctx.scope,
      superpowersMissing: planner.superpowersMissing,
      planFor: planner.planFor,
    });
  } finally {
    if (ownPrompt) ask.close?.();
  }
  if (result.cancelled) {
    log('nothing changed');
    return 0;
  }

  const scope = result.scope ?? ctx.scope;
  const root = rootFor(ctx, scope);
  const { config, summary } = result;
  const overlays = (config.overlays ?? []).map((dir) => path.resolve(root, dir));
  log(`summary: ${summary.add.length} item(s) to add, ${summary.remove.length} item(s) to remove`);
  for (const dest of summary.add) log(`  add ${dest}`);
  for (const dest of summary.remove) log(`  remove ${dest}`);
  for (const warning of summary.warnings) log(`warning: ${warning}`);

  const dir = flowkitDir(root);
  fs.mkdirSync(dir, { recursive: true });
  writeFileAtomic(path.join(dir, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);

  const syncCtx = {
    ...ctx,
    scope,
    root,
    config,
    targets: config.targets,
    select: { ...config.select },
    overlays,
    strictKinds: [],
  };
  return cmdSync(
    { copy: config.mode === 'copy', 'with-deps': result.withDeps === true },
    syncCtx,
    log,
    logErr,
    io,
  );
}
