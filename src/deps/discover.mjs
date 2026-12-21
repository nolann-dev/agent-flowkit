import fs from 'node:fs';
import path from 'node:path';

const HOME_SKILL_ROOTS = ['.agents/skills', '.claude/skills'];

function baseForScope({ root, home, scope }) {
  return scope === 'global' ? home : root;
}

/** Absolute, deduped skill read roots for the given adapters and scope. */
export function readRoots({ adapters = [], scope, root, home }) {
  const base = baseForScope({ root, home, scope });
  const roots = [];
  for (const adapter of adapters) {
    for (const rel of adapter.reads?.[scope] ?? []) roots.push(path.resolve(base, rel));
  }
  return [...new Set(roots)];
}

/** Absolute skill roots: every selected adapter's roots for the scope, plus standard home roots. */
function skillRoots({ root, home, adapters, scope }) {
  return [...new Set([
    ...readRoots({ adapters: adapters ?? [], scope, root, home }),
    ...HOME_SKILL_ROOTS.map((rel) => path.resolve(home, rel)),
  ])];
}

function adapterRoots({ adapter, root, home, scope }) {
  return readRoots({ adapters: [adapter], scope, root, home });
}

/**
 * Direct skill directories found in the selected adapters' read roots plus the standard
 * home roots. Returns Map<name, [{ path, realPath, managed }]>; a broken symlink keeps
 * its name with realPath null.
 */
export function discoverSkills({ root, home, adapters = [], scope, managedPaths = new Set() }) {
  const managed = new Set([...managedPaths].map((p) => path.resolve(p)));
  const found = new Map();
  for (const dir of skillRoots({ root, home, adapters, scope })) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') continue;
      throw error;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(dir, entry.name);
      let realPath = null;
      if (entry.isSymbolicLink()) {
        try {
          const real = fs.realpathSync(abs);
          if (!fs.statSync(real).isDirectory()) continue;
          if (!fs.existsSync(path.join(real, 'SKILL.md'))) continue;
          realPath = real;
        } catch {
          realPath = null;
        }
      } else if (entry.isDirectory()) {
        if (!fs.existsSync(path.join(abs, 'SKILL.md'))) continue;
        realPath = fs.realpathSync(abs);
      } else continue;
      if (!found.has(entry.name)) found.set(entry.name, []);
      found.get(entry.name).push({ path: abs, realPath, managed: managed.has(path.resolve(abs)) });
    }
  }
  return found;
}

function duplicatesAmong(entries) {
  const fresh = entries.filter((entry) => !entry.managed && entry.realPath !== null);
  return new Set(fresh.map((entry) => entry.realPath)).size >= 2 ? fresh : null;
}

/**
 * Superpowers dependency state for a selection. A name is present when any readable copy
 * exists. A duplicate is one name with two or more distinct real paths inside a single
 * adapter's read roots; flowkit-managed copies are ignored.
 */
export function superpowersStatus({ required, found, adapters = [], scope, root, home }) {
  const missing = required.filter((name) => !(found.get(name) ?? []).some((entry) => entry.realPath !== null));
  const duplicatePaths = new Map();
  const scoped = adapters.length > 0 && scope !== undefined
    && (scope !== 'global' || home !== undefined) && (scope !== 'project' || root !== undefined);
  if (!scoped) {
    for (const [name, entries] of found) {
      const fresh = duplicatesAmong(entries);
      if (fresh) duplicatePaths.set(name, new Set(fresh.map((entry) => entry.path)));
    }
  } else {
    for (const adapter of adapters) {
      const roots = new Set(adapterRoots({ adapter, root, home, scope }));
      if (roots.size === 0) continue;
      for (const [name, entries] of found) {
        const inRoots = entries.filter((entry) => roots.has(path.dirname(path.resolve(entry.path))));
        const fresh = duplicatesAmong(inRoots);
        if (!fresh) continue;
        if (!duplicatePaths.has(name)) duplicatePaths.set(name, new Set());
        for (const entry of fresh) duplicatePaths.get(name).add(entry.path);
      }
    }
  }
  const duplicates = [...duplicatePaths]
    .map(([name, paths]) => ({ name, paths: [...paths].sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const brokenLinks = [...new Set(
    [...found.values()].flat().filter((entry) => entry.realPath === null).map((entry) => entry.path),
  )].sort();
  return { missing, duplicates, brokenLinks };
}

/** The remediation shown by both sync warnings and doctor errors for one missing skill. */
export function missingSuperpowersMessage(manifest, name) {
  const { repo, tag } = manifest.superpowers;
  return `missing superpowers skill ${name}; run flowkit sync --with-deps (pinned ${tag}) or clone ${repo} at ${tag}`;
}
