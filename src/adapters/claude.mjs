import fs from 'node:fs';
import path from 'node:path';
import { claudeAgent } from '../compile/agents.mjs';
import { IMPORT_LINE, claudeRulesOp, hasImport } from '../rules/imports.mjs';

function readOrNull(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

/**
 * Claude Code: skills in .claude/skills, compiled agents in .claude/agents/<name>.md,
 * and rules wired through CLAUDE.md (project) or ~/.claude/CLAUDE.md (global).
 */
const skillsRoot = () => '.claude/skills';

export default {
  name: 'claude',
  scopes: ['project', 'global'],
  reads: { project: ['.claude/skills'], global: ['.claude/skills'] },
  installsAgents: true,
  compilesAgents: true,
  skillsRoot,
  detect: { project: ['.claude'], global: ['.claude'] },
  envHomes: [],
  plan({ repo, scope, root }) {
    const ops = repo.skills.map((s) => ({ kind: 'install', src: s.dir, dest: `${skillsRoot(scope)}/${s.name}`, isDir: true }));
    for (const a of repo.agents) {
      ops.push({ kind: 'file', dest: `.claude/agents/${a.name}.md`, content: claudeAgent(a, repo.meta?.[a.name]?.claude) });
    }
    if (repo.rulesBlock) {
      if (scope === 'global') {
        ops.push({ kind: 'block', dest: '.claude/CLAUDE.md', content: repo.rulesBlock });
      } else if (root !== null) {
        const claudeText = root ? readOrNull(path.join(root, 'CLAUDE.md')) : null;
        const agentsText = root ? readOrNull(path.join(root, 'AGENTS.md')) : null;
        const op = claudeRulesOp({ claudeText, agentsText, rulesBlock: repo.rulesBlock });
        if (op) ops.push(op);
        // Once the managed line is present, claudeRulesOp returns null. Keep the line planned
        // so a repeated sync sees an unchanged managed line instead of dropping it as stale.
        else if (claudeText !== null && hasImport(claudeText)) {
          ops.push({ kind: 'line', dest: 'CLAUDE.md', content: IMPORT_LINE });
        }
        ops.push({ kind: 'block', dest: 'AGENTS.md', content: repo.rulesBlock });
      }
    }
    return { ops, notes: [] };
  },
};
