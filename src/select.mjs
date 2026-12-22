import { FlowkitError } from './errors.mjs';
import { compileRules } from './rules/compile.mjs';

/** Selectable asset kinds and how to read an item's selectable name. */
export const KINDS = {
  skills: (s) => s.name,
  agents: (a) => a.name,
  rules: (r) => r.name,
};

/**
 * Selector forms (spec §6.6): true | false | { include: string[] } | { exclude: string[] }.
 * Returns a problem string, or null when the selector is well-formed.
 */
export function selectorProblem(selector) {
  if (selector === true || selector === false) return null;
  if (selector === null || typeof selector !== 'object' || Array.isArray(selector)) {
    return 'must be true, false, { "include": [...] }, or { "exclude": [...] }';
  }
  const keys = Object.keys(selector);
  if (keys.length !== 1 || !['include', 'exclude'].includes(keys[0])) {
    return 'must have exactly one key: "include" or "exclude"';
  }
  const names = selector[keys[0]];
  if (!Array.isArray(names) || !names.every((n) => typeof n === 'string' && n !== '')) {
    return `"${keys[0]}" must be an array of names`;
  }
  return null;
}

/** Validate a config `select` object. Returns problem strings. */
export function validateSelect(select) {
  if (select === undefined) return [];
  if (select === null || typeof select !== 'object' || Array.isArray(select)) return ['select must be an object'];
  const problems = [];
  for (const [kind, selector] of Object.entries(select)) {
    if (!Object.hasOwn(KINDS, kind)) problems.push(`select.${kind}: unknown kind (expected ${Object.keys(KINDS).join(', ')})`);
    else {
      const problem = selectorProblem(selector);
      if (problem) problems.push(`select.${kind}: ${problem}`);
    }
  }
  return problems;
}

/** Parse --skills/--agents/--rules: all | none | a,b | -a,-b. Throws a usage FlowkitError. */
export function parseSelectFlag(kind, value) {
  value = value.trim();
  if (value === 'all') return true;
  if (value === 'none') return false;
  const parts = value.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) throw new FlowkitError(`--${kind} needs all, none, or a comma list of names`, 2);
  const excluded = parts.filter((p) => p.startsWith('-'));
  if (excluded.includes('-')) throw new FlowkitError(`--${kind} has an empty name`, 2);
  if (excluded.length > 0 && excluded.length < parts.length) {
    throw new FlowkitError(`--${kind} cannot mix included and -excluded names`, 2);
  }
  return excluded.length > 0 ? { exclude: excluded.map((p) => p.slice(1)) } : { include: parts };
}

function isSelected(selector, name) {
  if (selector === undefined || selector === true) return true;
  if (selector === false) return false;
  return 'include' in selector ? selector.include.includes(name) : !selector.exclude.includes(name);
}

/**
 * Filter a loaded repo by `select`. Unknown names warn, except for kinds listed in
 * `strictKinds` (names from CLI flags), where they are a usage error.
 * Returns { repo, warnings }; repo.rulesBlock is null when no rules are selected.
 */
export function applySelection(repo, select = {}, { strictKinds = [] } = {}) {
  const warnings = [];
  const filtered = { ...repo };
  for (const [kind, nameOf] of Object.entries(KINDS)) {
    const selector = select[kind];
    const known = new Set(repo[kind].map(nameOf));
    const listed = selector && typeof selector === 'object' ? selector.include ?? selector.exclude : [];
    for (const name of listed) {
      if (known.has(name)) continue;
      const message = `select.${kind}: "${name}" does not exist (known: ${[...known].join(', ') || 'none'})`;
      if (strictKinds.includes(kind)) throw new FlowkitError(message, 2);
      warnings.push(`${message}; ignored`);
    }
    filtered[kind] = repo[kind].filter((item) => isSelected(selector, nameOf(item)));
  }
  filtered.rulesBlock = filtered.rules.length > 0 ? compileRules(filtered.rules) : null;
  return { repo: filtered, warnings };
}
