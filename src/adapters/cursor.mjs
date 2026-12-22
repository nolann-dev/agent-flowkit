/**
 * Cursor: skills in the shared .agents/skills root; project rules in AGENTS.md.
 * Cursor user rules live only in settings, so global sync only leaves a note.
 */
const skillsRoot = () => '.agents/skills';

export default {
  name: 'cursor',
  scopes: ['project', 'global'],
  reads: {
    project: ['.agents/skills', '.cursor/skills', '.claude/skills', '.codex/skills'],
    global: ['.agents/skills', '.cursor/skills', '.claude/skills', '.codex/skills'],
  },
  installsAgents: false,
  compilesAgents: false,
  skillsRoot,
  detect: { project: ['.cursor'], global: ['.cursor'] },
  envHomes: [],
  plan({ repo, scope }) {
    const ops = repo.skills.map((s) => ({ kind: 'install', src: s.dir, dest: `${skillsRoot(scope)}/${s.name}`, isDir: true }));
    const notes = [];
    if (repo.rulesBlock) {
      if (scope === 'global') {
        notes.push('cursor: user rules are settings-only; paste dist/rules/AGENTS.block.md into Cursor Settings → Rules if wanted');
      } else {
        ops.push({ kind: 'block', dest: 'AGENTS.md', content: repo.rulesBlock });
      }
    }
    return { ops, notes };
  },
};
