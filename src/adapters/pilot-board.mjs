/**
 * dsh-pilot-board (project only): skills in .agent/skills, strict canonical agents in
 * .agent/agents/<name>.md, shared rules in the project AGENTS.md.
 * The board rejects symlinked agent files, so agents are always written as regular,
 * hash-tracked files (op kind 'file') carrying the canonical bytes, even in symlink mode.
 */
const skillsRoot = () => '.agent/skills';

export default {
  name: 'pilot-board',
  scopes: ['project'],
  reads: { project: ['.agent/skills'], global: [] },
  installsAgents: true,
  compilesAgents: false,
  skillsRoot,
  detect: { project: ['.agent'], global: [] },
  envHomes: [],
  plan({ repo }) {
    const ops = repo.skills.map((s) => ({ kind: 'install', src: s.dir, dest: `${skillsRoot()}/${s.name}`, isDir: true }));
    for (const a of repo.agents) {
      ops.push({ kind: 'file', dest: `.agent/agents/${a.name}.md`, content: a.content });
    }
    if (repo.rulesBlock) ops.push({ kind: 'block', dest: 'AGENTS.md', content: repo.rulesBlock });
    const notes = repo.agents.length === 0 ? [] : [
      `pilot-board: map a model to each agent on the board (${repo.agents.map((a) => a.name).join(', ')}); flowkit never edits board storage.`,
    ];
    return { ops, notes };
  },
};
