import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { FlowkitError } from './errors.mjs';
import { adapterNames, parseTargetList } from './adapters/index.mjs';
import { loadConfig, loadState } from './state.mjs';
import { KINDS, parseSelectFlag } from './select.mjs';
import { cmdInit } from './init/command.mjs';
import { cmdSync } from './commands/sync.mjs';
import { cmdBuild } from './commands/build.mjs';
import { cmdDoctor } from './commands/doctor.mjs';
import { cmdUnlink } from './commands/unlink.mjs';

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
      if (command === 'doctor' && config.select === undefined && lastSync.select && typeof lastSync.select === 'object' && !Array.isArray(lastSync.select)) {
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
