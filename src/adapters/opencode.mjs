import { opencodeAgent } from '../compile/agents.mjs';

/**
 * OpenCode: skills in the shared .agents/skills root, compiled agents in
 * .opencode/agents/<name>.md (project) or ~/.config/opencode/agents/<name>.md, and rules in
 * AGENTS.md (project) or ~/.config/opencode/AGENTS.md.
 */
const skillsRoot = () => '.agents/skills';

export default {
  name: 'opencode',
  scopes: ['project', 'global'],
  reads: {
    project: ['.agents/skills', '.opencode/skills', '.claude/skills'],
    global: ['.agents/skills', '.config/opencode/skills', '.claude/skills'],
  },
  installsAgents: true,
  compilesAgents: true,
  skillsRoot,
  detect: { project: ['.opencode'], global: ['.config/opencode'] },
  envHomes: [],
  plan({ repo, scope }) {
    const ops = repo.skills.map((s) => ({ kind: 'install', src: s.dir, dest: `${skillsRoot(scope)}/${s.name}`, isDir: true }));
    const prefix = scope === 'global' ? '.config/opencode' : '.opencode';
    for (const a of repo.agents) {
      ops.push({ kind: 'file', dest: `${prefix}/agents/${a.name}.md`, content: opencodeAgent(a, repo.meta?.[a.name]?.opencode) });
    }
    if (repo.rulesBlock) {
      ops.push({ kind: 'block', dest: scope === 'global' ? '.config/opencode/AGENTS.md' : 'AGENTS.md', content: repo.rulesBlock });
    }
    return { ops, notes: [] };
  },
};
