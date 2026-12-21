import { geminiAgent } from '../compile/agents.mjs';

/**
 * Gemini CLI: skills in the shared .agents/skills root, compiled agents in
 * .gemini/agents/<name>.md, and rules in GEMINI.md (project) or ~/.gemini/GEMINI.md.
 */
export default {
  name: 'gemini',
  scopes: ['project', 'global'],
  reads: { project: ['.agents/skills', '.gemini/skills'], global: ['.agents/skills', '.gemini/skills'] },
  installsAgents: true,
  compilesAgents: true,
  plan({ repo, scope }) {
    const ops = repo.skills.map((s) => ({ kind: 'install', src: s.dir, dest: `.agents/skills/${s.name}`, isDir: true }));
    for (const a of repo.agents) {
      ops.push({ kind: 'file', dest: `.gemini/agents/${a.name}.md`, content: geminiAgent(a, repo.meta?.[a.name]?.gemini) });
    }
    if (repo.rulesBlock) {
      ops.push({ kind: 'block', dest: scope === 'global' ? '.gemini/GEMINI.md' : 'GEMINI.md', content: repo.rulesBlock });
    }
    return { ops, notes: [] };
  },
};
