import dsh from './dsh.mjs';
import pilotBoard from './pilot-board.mjs';
import claude from './claude.mjs';
import codex from './codex.mjs';
import cursor from './cursor.mjs';
import gemini from './gemini.mjs';
import opencode from './opencode.mjs';

/** Registry order is the order targets are planned in. */
export const ADAPTERS = [dsh, pilotBoard, claude, codex, cursor, gemini, opencode];

export function adapterNames() {
  return ADAPTERS.map((a) => a.name);
}

/** "all" → 'all'; "a, b" → ['a', 'b']. */
export function parseTargetList(value) {
  if (value === 'all') return 'all';
  return value.split(',').map((s) => s.trim()).filter(Boolean);
}

/**
 * Resolve requested targets for a scope. 'all' silently skips adapters without that scope;
 * an explicit name that is unknown or lacks the scope is an issue.
 * Returns { adapters, issues: string[] }.
 */
export function resolveTargets(requested, scope) {
  if (requested === 'all') return { adapters: ADAPTERS.filter((a) => a.scopes.includes(scope)), issues: [] };
  const adapters = [];
  const issues = [];
  for (const name of requested) {
    const adapter = ADAPTERS.find((a) => a.name === name);
    if (!adapter) issues.push(`unknown target "${name}" (known: ${adapterNames().join(', ')})`);
    else if (!adapter.scopes.includes(scope)) issues.push(`target "${name}" does not support ${scope} scope`);
    else if (!adapters.includes(adapter)) adapters.push(adapter);
  }
  if (requested.length === 0) issues.push('no targets given');
  return { adapters, issues };
}
