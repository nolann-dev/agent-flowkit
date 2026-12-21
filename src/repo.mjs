import fs from 'node:fs';
import { loadSkills } from './validate/skills.mjs';
import { loadAgents } from './validate/agents.mjs';
import { loadRules } from './validate/rules.mjs';

/** Load and validate all canonical assets under sourceRoot. */
export function loadRepo(sourceRoot) {
  const root = fs.realpathSync(sourceRoot);
  const s = loadSkills(root);
  const a = loadAgents(root);
  const r = loadRules(root);
  return {
    root,
    skills: s.skills,
    agents: a.agents,
    rules: r.rules,
    rulesBlock: r.block,
    issues: [...s.issues, ...a.issues, ...r.issues],
  };
}

export function formatIssue(issue) {
  return `${issue.file}: ${issue.field}: ${issue.message}`;
}
