import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { FlowkitError } from './errors.mjs';
import { adapterNames, parseTargetList } from './adapters/index.mjs';
import { loadRepo, formatIssue } from './repo.mjs';
import { buildArtifacts, writeDist, checkDist } from './build.mjs';
import { loadConfig, loadState, flowkitDir } from './state.mjs';
import { writeFileAtomic } from './fsutil.mjs';
import { KINDS, parseSelectFlag } from './select.mjs';
import { preparePlan, runSync, keptDependencyDests } from './engine/sync.mjs';
import { requiredSuperpowers } from './deps.mjs';
import { discoverSkills, lackingSkillsByAdapter, superpowersStatus } from './deps/discover.mjs';
import { detectTargets } from './init/detect.mjs';
import { createPrompt } from './init/prompt.mjs';
import { runWizard } from './init/wizard.mjs';
import { runUnlink } from './engine/unlink.mjs';
import { runDoctor } from './engine/doctor.mjs';

export const PACKAGE_ROOT = fileURLToPath(new URL('..', import.meta.url));

const USAGE = `Usage: flowkit <command> [options]

Commands:
  init     Interactive setup wizard: detect targets, choose items, write config, sync
  sync     Install or update flowkit assets for the selected targets
  build    Validate assets and compile dist/ (--check verifies without writing)
  doctor   Verify assets and the current installation (--json for tooling)
  unlink   Remove everything flowkit installed in the selected scope

Options:
  --scope project|global   Install scope (default: project)
  --targets all|<list>     Comma-separated targets: ${adapterNames().join(', ')}
  --skills <sel>           Which skills: all | none | a,b | -a,-b (exclude)
  --agents <sel>           Which agents: same forms as --skills
  --rules <sel>            Which rule files: same forms as --skills
  --copy                   Copy files instead of creating symlinks
  --with-deps              sync: install missing superpowers (pinned tag)
  --dry-run                Show what sync would change; write nothing
  --check                  build: fail if dist/ is missing or stale
  --json                   doctor: print a JSON report
  --no-deps                doctor: skip the superpowers dependency check
  --project <dir>          Project directory (default: current directory)
  --source <dir>           Canonical asset root (default: this package)
  -h, --help               Show this help
  -v, --version            Show the version`;

const OPTIONS = {
  scope: { type: 'string' },
  targets: { type: 'string' },
  skills: { type: 'string' },
  agents: { type: 'string' },
  rules: { type: 'string' },
  copy: { type: 'boolean' },
  'with-deps': { type: 'boolean' },
  'dry-run': { type: 'boolean' },
  check: { type: 'boolean' },
  json: { type: 'boolean' },
  'no-deps': { type: 'boolean' },
  project: { type: 'string' },
  source: { type: 'string' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
};

const ALLOWED = {
  init: ['scope', 'project', 'source'],
  sync: ['scope', 'targets', 'skills', 'agents', 'rules', 'copy', 'with-deps', 'dry-run', 'project', 'source'],
  build: ['check', 'source'],
  doctor: ['scope', 'targets', 'skills', 'agents', 'rules', 'json', 'no-deps', 'project', 'source'],
  unlink: ['scope', 'project'],
};

function readVersion() {
  return JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8')).version;
}

function resolveContext(values, { cwd, home, env }, command) {
  const scope = values.scope ?? 'project';
  if (scope !== 'project' && scope !== 'global') {
    throw new FlowkitError(`--scope must be project or global, got "${scope}"`, 2);
  }
  if (scope === 'global' && values.project !== undefined) {
    throw new FlowkitError('--project cannot be combined with --scope global', 2);
  }
  const projectRoot = path.resolve(cwd, values.project ?? '.');
  const root = scope === 'global' ? home : projectRoot;
  let config;
  try {
    config = loadConfig(root);
  } catch (error) {
    throw new FlowkitError(error.message);
  }
  const sourceRoot = path.resolve(cwd, values.source ?? PACKAGE_ROOT);
  const rawTargets = values.targets ?? config.targets;
  let targets = rawTargets === undefined ? null : Array.isArray(rawTargets) ? rawTargets : parseTargetList(rawTargets);
  let select = { ...config.select };
  if (rawTargets === undefined && (command === 'sync' || command === 'doctor')) {
    let lastSync;
    try {
      ({ lastSync } = loadState(root));
    } catch (error) {
      throw new FlowkitError(error.message);
    }
    if (lastSync && Array.isArray(lastSync.targets) && lastSync.targets.every((name) => typeof name === 'string')) {
      targets = lastSync.targets;
      if (command === 'doctor' && lastSync.select && typeof lastSync.select === 'object' && !Array.isArray(lastSync.select)) {
        select = { ...lastSync.select };
      }
    }
  }
  const strictKinds = [];
  for (const kind of Object.keys(KINDS)) {
    if (values[kind] === undefined) continue;
    select[kind] = parseSelectFlag(kind, values[kind]);
    strictKinds.push(kind);
  }
  const overlays = (config.overlays ?? []).map((dir) => path.resolve(root, dir));
  return {
    scope, root, projectRoot, config, sourceRoot, targets, select, strictKinds, overlays, home, env,
  };
}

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

function cmdSync(values, ctx, log, logErr, io) {
  if (ctx.targets === null) {
    throw new FlowkitError('no targets selected; pass --targets all|<list> or create .flowkit/config.json with "targets"');
  }
  const mode = values.copy ? 'copy' : ctx.config.mode ?? 'symlink';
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

function cmdBuild(values, ctx, log, logErr) {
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

function cmdDoctor(values, ctx, log) {
  const mode = ctx.config.mode ?? 'symlink';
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

function cmdUnlink(values, ctx, log) {
  const results = runUnlink({ root: ctx.root });
  const words = { removed: 'removed', missing: 'already missing', modified: 'kept (modified by user)' };
  for (const r of results) log(`${words[r.outcome]} ${r.dest}`);
  log(results.length === 0 ? 'nothing to unlink' : `unlinked ${results.filter((r) => r.outcome === 'removed').length} item(s)`);
  return 0;
}

/** Builders for the wizard's plan and missing-superpowers callbacks; cached per selection. */
function initPlanner(ctx) {
  const cache = new Map();
  const rootFor = (scope) => (scope === 'global' ? ctx.home : ctx.projectRoot);
  const compute = (config, scope) => {
    const root = rootFor(scope);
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
          state, required, adapters: prepared.adapters, scope,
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

async function cmdInit(values, ctx, log, logErr, io) {
  if (!(io?.isTTY ?? process.stdin.isTTY)) {
    const detected = detectTargets({ root: ctx.root, home: ctx.home, scope: ctx.scope });
    const suggested = detected.length > 0 ? detected.join(',') : 'all';
    const scopeFlag = ctx.scope === 'global' ? ' --scope global' : '';
    logErr(`flowkit: init needs an interactive terminal; run: flowkit sync${scopeFlag} --targets ${suggested} [--skills …]`);
    return 2;
  }

  const repo = loadRepo(ctx.sourceRoot, { overlays: ctx.overlays });
  if (repo.issues.length > 0) {
    throw new FlowkitError(['validation failed:', ...repo.issues.map((issue) => `  ${formatIssue(issue)}`)].join('\n'));
  }
  const detected = {
    project: detectTargets({ root: ctx.projectRoot, home: ctx.home, scope: 'project' }),
    global: detectTargets({ root: ctx.home, home: ctx.home, scope: 'global' }),
  };

  const planner = initPlanner(ctx);
  const rootFor = (scope) => (scope === 'global' ? ctx.home : ctx.projectRoot);
  const existingConfigFor = (scope) => {
    if (scope === ctx.scope) return ctx.config;
    try {
      return loadConfig(rootFor(scope));
    } catch (error) {
      throw new FlowkitError(error.message);
    }
  };
  const ownPrompt = !io?.prompt;
  const ask = io?.prompt ?? createPrompt({
    input: io?.input ?? process.stdin,
    output: io?.output ?? process.stdout,
  });
  let result;
  try {
    result = await runWizard({
      ask,
      repo,
      detected,
      existingConfig: ctx.config,
      existingConfigFor,
      state: (scope) => loadState(scope === 'global' ? ctx.home : ctx.projectRoot),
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
  const root = scope === 'global' ? ctx.home : ctx.projectRoot;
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

const COMMANDS = { init: cmdInit, sync: cmdSync, build: cmdBuild, doctor: cmdDoctor, unlink: cmdUnlink };

const SELECTION_FLAGS = new Set(Object.keys(KINDS).map((kind) => `--${kind}`));

/**
 * parseArgs treats `--skills -foo` as an ambiguous option argument. Selection
 * flags document `-name` exclusions, so join those pairs into `--skills=-foo`
 * before parsing.
 */
function joinSelectionValues(argv) {
  const out = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (SELECTION_FLAGS.has(arg) && typeof next === 'string' && next.length > 1 && next[0] === '-' && next[1] !== '-') {
      out.push(`${arg}=${next}`);
      i++;
    } else {
      out.push(arg);
    }
  }
  return out;
}

/** Run the CLI. io: { stdout(text), stderr(text), cwd, home }. Resolves to the exit code. */
export async function main(argv, io = {}) {
  const stdout = io.stdout ?? ((s) => process.stdout.write(s));
  const stderr = io.stderr ?? ((s) => process.stderr.write(s));
  const env = { cwd: io.cwd ?? process.cwd(), home: io.home ?? os.homedir(), env: io.env ?? process.env };
  const log = (line) => stdout(`${line}\n`);
  const logErr = (line) => stderr(`${line}\n`);
  let parsed;
  try {
    parsed = parseArgs({ args: joinSelectionValues(argv), options: OPTIONS, allowPositionals: true, strict: true });
  } catch (error) {
    logErr(`flowkit: ${error.message}\n\n${USAGE}`);
    return 2;
  }
  const { values, positionals } = parsed;
  if (values.version) {
    log(readVersion());
    return 0;
  }
  if (values.help) {
    log(USAGE);
    return 0;
  }
  const [command, ...extra] = positionals;
  if (!command || !(command in COMMANDS)) {
    logErr(`${command ? `flowkit: unknown command "${command}"\n\n` : ''}${USAGE}`);
    return 2;
  }
  if (extra.length > 0) {
    logErr(`flowkit ${command}: unexpected argument "${extra[0]}"`);
    return 2;
  }
  for (const key of Object.keys(values)) {
    if (!ALLOWED[command].includes(key)) {
      logErr(`flowkit ${command}: option --${key} is not supported`);
      return 2;
    }
  }
  try {
    const ctx = resolveContext(values, env, command);
    return await COMMANDS[command](values, ctx, log, logErr, io);
  } catch (error) {
    if (!(error instanceof FlowkitError)) throw error;
    logErr(`flowkit: ${error.message}`);
    return error.exitCode;
  }
}
