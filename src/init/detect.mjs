import fs from 'node:fs';
import path from 'node:path';
import { ADAPTERS } from '../adapters/index.mjs';

/** Marker directory per adapter and scope, relative to root (project) or home (global). */
const MARKERS = {
  dsh: { project: '.dsh', global: '.dsh' },
  'pilot-board': { project: '.agent' },
  claude: { project: '.claude', global: '.claude' },
  codex: { project: '.codex', global: '.codex' },
  cursor: { project: '.cursor', global: '.cursor' },
  gemini: { project: '.gemini', global: '.gemini' },
  opencode: { project: '.opencode', global: '.config/opencode' },
};

/** Names of adapters whose marker directory exists for the scope, in registry order. */
export function detectTargets({ root, home, scope }) {
  const base = scope === 'global' ? home : root;
  return ADAPTERS.map((adapter) => adapter.name).filter((name) => {
    const marker = MARKERS[name]?.[scope];
    if (!marker) return false;
    const stat = fs.statSync(path.join(base, marker), { throwIfNoEntry: false });
    return Boolean(stat?.isDirectory());
  });
}
