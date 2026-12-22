import fs from 'node:fs';
import path from 'node:path';
import { ADAPTERS } from '../adapters/index.mjs';

/** Names of adapters whose marker directory exists for the scope, in registry order. */
export function detectTargets({ root, home, scope }) {
  const base = scope === 'global' ? home : root;
  return ADAPTERS.filter((adapter) => (adapter.detect[scope] ?? []).some((marker) => {
    const stat = fs.statSync(path.join(base, marker), { throwIfNoEntry: false });
    return Boolean(stat?.isDirectory());
  })).map((adapter) => adapter.name);
}
