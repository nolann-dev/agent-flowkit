import { codexAgent } from '../compile/agents.mjs';

/**
 * Codex: skills in the shared .agents/skills root, compiled agents in
 * .codex/agents/<name>.toml, and rules in AGENTS.md (project) or ~/.codex/AGENTS.md.
 */
const skillsRoot = () => '.agents/skills';

export default {
  name: 'codex',
  scopes: ['project', 'global'],
  reads: { project: ['.agents/skills'], global: ['.agents/skills'] },
  installsAgents: true,
  compilesAgents: true,
  skillsRoot,
  detect: { project: ['.codex'], global: ['.codex'] },
  envHomes: [{ variable: 'CODEX_HOME', defaultPath: '.codex' }],
  plan({ repo, scope }) {
    const ops = repo.skills.map((s) => ({ kind: 'install', src: s.dir, dest: `${skillsRoot(scope)}/${s.name}`, isDir: true }));
    for (const a of repo.agents) {
      ops.push({ kind: 'file', dest: `.codex/agents/${a.name}.toml`, content: codexAgent(a, repo.meta?.[a.name]?.codex) });
    }
    if (repo.rulesBlock) {
      ops.push({ kind: 'block', dest: scope === 'global' ? '.codex/AGENTS.md' : 'AGENTS.md', content: repo.rulesBlock });
    }
    return { ops, notes: [] };
  },
};
