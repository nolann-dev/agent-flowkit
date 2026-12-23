import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from './fsutil.mjs';
import { validateSelect } from './select.mjs';

export const MODES = ['symlink', 'copy'];

/** Links into the npx cache break when npm clears it, so installs run from there are copied. */
export function defaultMode(sourceRoot) {
  return sourceRoot.split(/[\\/]/).includes('_npx') ? 'copy' : 'symlink';
}

export function flowkitDir(root) {
  return path.join(root, '.flowkit');
}

function emptyState() {
  return { version: 1, entries: [], dirs: [] };
}

/** Parse a JSON object file; errors name the file. */
function readJsonObject(file) {
  let value;
  try {
    value = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file}: invalid JSON: ${error.message}`);
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${file}: must contain a JSON object`);
  }
  return value;
}

/**
 * State lists everything flowkit created under `root`:
 *  entries: { kind: 'link', dest, src } | { kind: 'copy', dest, src, hash } | { kind: 'file', dest, hash }
 *         | { kind: 'block', dest, hash, sep, createdFile, target }
 *         | { kind: 'line', dest, sep, createdFile, target }
 *         (target is the absolute path actually written; block and line entries only)
 *         (entries installed by --with-deps also carry dependency: true)
 *         (dest is POSIX, relative to root)
 *  dirs: directories flowkit created, in creation order (POSIX, relative to root)
 *  lastSync: { targets, select, scope } from the last non-dry-run sync, where targets are
 *         resolved adapter names; used as the fallback for plain sync and doctor
 */
export function loadState(root) {
  const file = path.join(flowkitDir(root), 'state.json');
  if (!fs.existsSync(file)) return emptyState();
  const state = readJsonObject(file);
  if (state.version !== 1 || !Array.isArray(state.entries) || !Array.isArray(state.dirs)) {
    throw new Error(`${file}: unsupported or corrupt state file`);
  }
  return state;
}

/**
 * Persist state; entries and dirs are content. lastSync alone is not content, so a state
 * with no entries and no dirs removes state.json and an empty .flowkit directory.
 */
export function saveState(root, state) {
  const dir = flowkitDir(root);
  const file = path.join(dir, 'state.json');
  if (state.entries.length === 0 && state.dirs.length === 0) {
    fs.rmSync(file, { force: true });
    if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
    return;
  }
  fs.mkdirSync(dir, { recursive: true });
  writeFileAtomic(file, `${JSON.stringify(state, null, 2)}\n`);
}

export function putEntry(state, entry) {
  const i = state.entries.findIndex((e) => e.dest === entry.dest);
  if (i >= 0) state.entries[i] = entry;
  else state.entries.push(entry);
}

export function dropEntry(state, dest) {
  state.entries = state.entries.filter((e) => e.dest !== dest);
}

/** Read .flowkit/config.json under root: { version?, targets?, mode?, select? }. Missing file → {}. */
export function loadConfig(root) {
  const file = path.join(flowkitDir(root), 'config.json');
  if (!fs.existsSync(file)) return {};
  const config = readJsonObject(file);
  if (config.mode !== undefined && !MODES.includes(config.mode)) {
    throw new Error(`${file}: mode must be one of ${MODES.join(', ')}`);
  }
  const t = config.targets;
  if (t !== undefined && t !== 'all' && !(Array.isArray(t) && t.every((x) => typeof x === 'string'))) {
    throw new Error(`${file}: targets must be "all" or an array of target names`);
  }
  if (config.overlays !== undefined && !(Array.isArray(config.overlays) && config.overlays.every((x) => typeof x === 'string'))) {
    throw new Error(`${file}: overlays must be an array of strings`);
  }
  const problems = validateSelect(config.select);
  if (problems.length > 0) throw new Error(`${file}: ${problems.join('; ')}`);
  return config;
}
