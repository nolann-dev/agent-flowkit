import fs from 'node:fs';
import { loadManifest, checkInventory } from './manifest.mjs';
import { loadSkills } from './validate/skills.mjs';
import { loadAgents } from './validate/agents.mjs';
import { loadRules } from './validate/rules.mjs';
import { loadMeta } from './meta.mjs';
import { applyOverlays } from './overlays.mjs';
import { FlowkitError } from './errors.mjs';

function resolveSourceRoot(sourceRoot) {
  try {
    const root = fs.realpathSync(sourceRoot);
    if (!fs.statSync(root).isDirectory()) throw new Error('not a directory');
    fs.accessSync(root, fs.constants.R_OK | fs.constants.X_OK);
    return root;
  } catch (error) {
    if (error.code === 'ENOENT') throw new FlowkitError(`${sourceRoot}: source directory does not exist`);
    throw new FlowkitError(`${sourceRoot}: source is not a readable directory`);
  }
}

/** Load and validate all canonical assets under sourceRoot, then merge overlays in order. */
export function loadRepo(sourceRoot, { overlays = [] } = {}) {
  const root = resolveSourceRoot(sourceRoot);
  const s = loadSkills(root);
  const a = loadAgents(root);
  const r = loadRules(root);
  const { manifest, issues } = loadManifest(root);
  const m = loadMeta(root, a.inventory.map((agent) => agent.name));
  // Invalid assets still occupy a directory or file and need a manifest entry.
  if (manifest) issues.push(...checkInventory(manifest, {
    skills: s.inventory, agents: a.inventory, rules: r.rules,
  }));
  const base = {
    root,
    manifest,
    skills: s.skills,
    agents: a.agents,
    rules: r.rules,
    rulesBlock: r.block,
    meta: m.meta,
    issues: [...s.issues, ...a.issues, ...r.issues, ...issues, ...m.issues],
  };
  return applyOverlays(base, overlays).repo;
}

export function formatIssue(issue) {
  return `${issue.file}: ${issue.field}: ${issue.message}`;
}
