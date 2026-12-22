import path from 'node:path';
import { ADAPTERS } from './adapters/index.mjs';

/**
 * Warn when a harness home override would hide flowkit's global installs.
 * Returns one message per selected target override pointing away from the default.
 */
export function envWarnings({ env = {}, home, targets = [], scope }) {
  if (scope !== 'global') return [];
  const selected = new Set(targets);
  const warnings = [];
  for (const adapter of ADAPTERS) {
    if (!selected.has(adapter.name)) continue;
    for (const { variable, defaultPath } of adapter.envHomes) {
      const value = env[variable];
      if (typeof value !== 'string' || value === '') continue;
      const fallback = path.join(home, defaultPath);
      if (path.resolve(value) === path.resolve(fallback)) continue;
      warnings.push(`${variable} is set to ${value}; flowkit writes ${fallback} — ${adapter.name} will not see global installs`);
    }
  }
  return warnings;
}
