import path from 'node:path';

const OVERRIDES = [
  { variable: 'DSH_HOME', target: 'dsh', dir: '.dsh' },
  { variable: 'DSH_AGENTS_HOME', target: 'dsh', dir: '.agents' },
  { variable: 'CODEX_HOME', target: 'codex', dir: '.codex' },
];

/**
 * Warn when a harness home override would hide flowkit's global installs.
 * Returns one message per selected target override pointing away from the default.
 */
export function envWarnings({ env = {}, home, targets = [], scope }) {
  if (scope !== 'global') return [];
  const selected = new Set(targets);
  const warnings = [];
  for (const { variable, target, dir } of OVERRIDES) {
    if (!selected.has(target)) continue;
    const value = env[variable];
    if (typeof value !== 'string' || value === '') continue;
    const fallback = path.join(home, dir);
    if (path.resolve(value) === path.resolve(fallback)) continue;
    warnings.push(`${variable} is set to ${value}; flowkit writes ${fallback} — ${target} will not see global installs`);
  }
  return warnings;
}
