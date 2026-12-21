/**
 * DeepSeek Harness: skills in the shared .agents/skills root; rules in AGENTS.md
 * (project) or ~/.agents/AGENTS.md (global). DSH uses presets, not agent files.
 */
export default {
  name: 'dsh',
  scopes: ['project', 'global'],
  reads: { project: ['.dsh/skills', '.agents/skills'], global: ['.dsh/skills', '.agents/skills'] },
  installsAgents: false,
  compilesAgents: false,
  plan({ repo, scope }) {
    const ops = repo.skills.map((s) => ({ kind: 'install', src: s.dir, dest: `.agents/skills/${s.name}`, isDir: true }));
    if (repo.rulesBlock) {
      ops.push({ kind: 'block', dest: scope === 'global' ? '.agents/AGENTS.md' : 'AGENTS.md', content: repo.rulesBlock });
    }
    return { ops, notes: [] };
  },
};
