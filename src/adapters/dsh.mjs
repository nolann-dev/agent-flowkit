/**
 * DeepSeek Harness: skills in the shared .agents/skills root; rules in AGENTS.md
 * (project) or ~/.agents/AGENTS.md (global). DSH uses presets, not agent files.
 */
const skillsRoot = () => '.agents/skills';

export default {
  name: 'dsh',
  scopes: ['project', 'global'],
  reads: { project: ['.dsh/skills', '.agents/skills'], global: ['.dsh/skills', '.agents/skills'] },
  installsAgents: false,
  compilesAgents: false,
  skillsRoot,
  detect: { project: ['.dsh'], global: ['.dsh'] },
  envHomes: [
    { variable: 'DSH_HOME', defaultPath: '.dsh' },
    { variable: 'DSH_AGENTS_HOME', defaultPath: '.agents' },
  ],
  plan({ repo, scope }) {
    const ops = repo.skills.map((s) => ({ kind: 'install', src: s.dir, dest: `${skillsRoot(scope)}/${s.name}`, isDir: true }));
    if (repo.rulesBlock) {
      ops.push({ kind: 'block', dest: scope === 'global' ? '.agents/AGENTS.md' : 'AGENTS.md', content: repo.rulesBlock });
    }
    return { ops, notes: [] };
  },
};
