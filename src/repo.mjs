import fs from 'node:fs';
import { loadManifest, checkInventory } from './manifest.mjs';
import { loadSkills } from './validate/skills.mjs';
import { loadAgents } from './validate/agents.mjs';
import { loadRules } from './validate/rules.mjs';

/** Load and validate all canonical assets under sourceRoot. */
export function loadRepo(sourceRoot) {
  const root = fs.realpathSync(sourceRoot);
  const s = loadSkills(root);
  const a = loadAgents(root);
  const r = loadRules(root);
  const { manifest, issues } = loadManifest(root);
  // Invalid assets still occupy a directory or file and need a manifest entry.
  if (manifest) issues.push(...checkInventory(manifest, {
    skills: s.inventory, agents: a.inventory, rules: r.rules,
  }));
  return {
    root,
    manifest,
    skills: s.skills,
    agents: a.agents,
    rules: r.rules,
    rulesBlock: r.block,
    issues: [...s.issues, ...a.issues, ...r.issues, ...issues],
  };
}

export function formatIssue(issue) {
  return `${issue.file}: ${issue.field}: ${issue.message}`;
}
