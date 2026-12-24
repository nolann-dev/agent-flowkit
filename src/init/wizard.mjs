import { ADAPTERS } from '../adapters/index.mjs';
import { KINDS } from '../select.mjs';

const KIND_ORDER = ['skills', 'agents', 'rules'];
const KIND_LABELS = { skills: 'Skills', agents: 'Agents', rules: 'Rules' };

function selectorIncludes(selector, name) {
  if (selector === undefined || selector === true) return true;
  if (selector === false) return false;
  return 'include' in selector ? selector.include.includes(name) : !selector.exclude.includes(name);
}

function detectedForScope(detected, scope) {
  if (Array.isArray(detected)) return detected;
  if (Array.isArray(detected?.[scope])) return detected[scope];
  return [];
}

function itemsFor(kind, repo) {
  return (repo[kind] ?? []).map((item) => ({
    name: KINDS[kind](item),
    description: kind === 'rules' ? '' : item.description ?? '',
  }));
}

/**
 * Interactive init flow (spec §6.6). Pure: asks questions, calls repoFor(scope) for the
 * chosen scope's items (its overlays apply), planFor(config, scope) for the planned
 * destinations and warnings, and returns the config to write plus a summary.
 * Returns { config, summary, withDeps, scope } or { cancelled: true }.
 */
export async function runWizard({
  defaultMode = 'symlink',
  ask,
  repoFor,
  detected = [],
  existingConfig = {},
  existingConfigFor,
  state,
  existingState,
  scope = 'project',
  superpowersMissing,
  planFor,
}) {
  const stateFor = (chosenScope) => {
    const value = typeof state === 'function' ? state(chosenScope) : state ?? existingState;
    return value ?? { entries: [] };
  };

  const startConfig = existingConfig ?? {};
  const savedScope = startConfig.scope;
  const defaultScope = savedScope === 'global' || savedScope === 'project'
    ? savedScope
    : scope === 'global' ? 'global' : 'project';
  const scopeIndex = await ask.choose('Install scope', ['project', 'global'], defaultScope === 'global' ? 1 : 0);
  const chosenScope = scopeIndex === 1 ? 'global' : 'project';
  const scopeConfig = typeof existingConfigFor === 'function'
    ? existingConfigFor(chosenScope) ?? {}
    : startConfig;
  const repo = await repoFor(chosenScope);

  const adapters = ADAPTERS.filter((adapter) => adapter.scopes.includes(chosenScope));
  const savedTargets = scopeConfig.targets;
  let preTicked;
  if (savedTargets === 'all') preTicked = adapters.map((adapter) => adapter.name);
  else if (Array.isArray(savedTargets)) preTicked = savedTargets;
  else preTicked = detectedForScope(detected, chosenScope);

  const targetSelections = await ask.toggle('Install targets', adapters.map((adapter) => ({
    name: adapter.name,
    description: '',
    selected: preTicked.includes(adapter.name),
  })));
  const chosenAdapters = adapters.filter((_, index) => targetSelections[index]);
  const targets = chosenAdapters.map((adapter) => adapter.name);

  let currentSelect = null;
  while (true) {
    const baseSelect = currentSelect ?? scopeConfig.select ?? {};
    const kindSelections = await ask.toggle('Install kinds', KIND_ORDER.map((kind) => ({
      name: KIND_LABELS[kind],
      description: '',
      selected: baseSelect[kind] !== false,
    })));
    const ticked = {
      skills: Boolean(kindSelections[0]),
      agents: Boolean(kindSelections[1]),
      rules: Boolean(kindSelections[2]),
    };
    if (!chosenAdapters.some((adapter) => adapter.installsAgents)) {
      ticked.agents = false;
      ask.info('Agents step skipped: none of the selected targets installs agents.');
    }

    const customize = await ask.confirm('Customize individual items?', false);
    const select = {};
    if (!customize) {
      for (const kind of KIND_ORDER) select[kind] = ticked[kind];
    } else {
      const picked = {};
      for (const kind of KIND_ORDER) {
        if (!ticked[kind]) continue;
        const items = itemsFor(kind, repo);
        const selector = baseSelect[kind];
        const toggled = await ask.toggle(KIND_LABELS[kind], items.map((item) => ({
          ...item,
          // A newly enabled kind starts with every item ticked; a saved false means none.
          selected: selectorIncludes(selector, item.name),
        })));
        picked[kind] = items.filter((_, index) => toggled[index]).map((item) => item.name);
      }
      const future = await ask.confirm('Install items added in future flowkit versions automatically?', true);
      for (const kind of KIND_ORDER) {
        if (!ticked[kind]) {
          select[kind] = false;
          continue;
        }
        if (future) {
          const chosen = new Set(picked[kind]);
          select[kind] = { exclude: itemsFor(kind, repo).map((item) => item.name).filter((name) => !chosen.has(name)) };
        } else {
          select[kind] = { include: picked[kind] };
        }
      }
    }

    currentSelect = select;
    const config = {
      ...scopeConfig,
      version: 1,
      targets,
      mode: scopeConfig.mode ?? defaultMode,
      select,
    };
    const missing = typeof superpowersMissing === 'function'
      ? (await superpowersMissing(config, chosenScope)) ?? []
      : superpowersMissing ?? [];
    let withDeps = false;
    if (missing.length > 0) {
      withDeps = await ask.confirm(`Install missing superpowers skills (${missing.join(', ')})?`, true);
    }

    const plan = (await planFor(config, chosenScope, withDeps)) ?? {};
    const dests = Array.isArray(plan.dests) ? plan.dests : [];
    const warnings = Array.isArray(plan.warnings) ? plan.warnings : [];
    for (const warning of warnings) ask.info(`warning: ${warning}`);

    const stateDests = (stateFor(chosenScope).entries ?? []).map((entry) => entry.dest);
    const planned = new Set(dests);
    const installed = new Set(stateDests);
    const summary = {
      add: [...new Set(dests)].filter((dest) => !installed.has(dest)),
      remove: [...new Set(stateDests)].filter((dest) => !planned.has(dest)),
      warnings,
    };
    ask.info('Summary:');
    if (summary.add.length === 0 && summary.remove.length === 0) ask.info('  no changes');
    for (const dest of summary.add) ask.info(`  add ${dest}`);
    for (const dest of summary.remove) ask.info(`  remove ${dest}`);
    for (const warning of warnings) ask.info(`  warning: ${warning}`);

    const proceed = await ask.choose('Proceed?', ['Install', 'Back', 'Cancel'], 0);
    if (proceed === 2) return { cancelled: true };
    if (proceed === 1) continue;
    return { config, summary, withDeps, scope: chosenScope };
  }
}
