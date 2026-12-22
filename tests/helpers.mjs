import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { byName } from '../src/fsutil.mjs';

export const SYMLINKS = process.platform !== 'win32';

export function issueMessages(r) {
  return r.issues.map((i) => `${i.file}: ${i.field}: ${i.message}`);
}

/** Create a real (symlink-resolved) temp dir that is removed after the test. */
export function tmpDir(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flowkit-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Write { 'rel/path': 'content' } under root. */
export function writeTree(root, tree) {
  for (const [rel, content] of Object.entries(tree)) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
}

/** Snapshot every entry under root: files by content, symlinks by target, dirs as 'dir'. */
export function snapshot(root) {
  const out = {};
  const walk = (rel) => {
    const entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
    for (const entry of entries.sort(byName)) {
      const r = rel ? `${rel}/${entry.name}` : entry.name;
      const abs = path.join(root, r);
      if (entry.isSymbolicLink()) out[r] = `symlink:${fs.readlinkSync(abs)}`;
      else if (entry.isDirectory()) {
        out[`${r}/`] = 'dir';
        walk(r);
      } else out[r] = fs.readFileSync(abs, 'utf8');
    }
  };
  walk('');
  return out;
}

/** Minimal valid canonical asset repo used across tests. */
export const VALID_REPO = {
  'flowkit.manifest.json': `${JSON.stringify({
    version: 1,
    superpowers: { repo: 'https://github.com/obra/superpowers.git', tag: 'v7.1.0', skills: ['brainstorming', 'writing-plans'] },
    skills: {
      'demo-skill': { uses: { skills: ['other-skill'], agents: ['demo-agent'], superpowers: ['brainstorming'] } },
      'other-skill': {},
    },
    agents: { 'demo-agent': {} },
    rules: ['00-core.md', '10-extra.md'],
  }, null, 2)}\n`,
  'skills/demo-skill/SKILL.md':
    '---\nname: demo-skill\ndescription: Use when testing flowkit fixtures.\n---\n\n# Demo\n\nSee [guide](references/guide.md).\n',
  'skills/demo-skill/references/guide.md': '# Guide\n',
  'skills/other-skill/SKILL.md':
    '---\nname: other-skill\ndescription: Use when a second fixture skill is needed.\n---\n\n# Other\n',
  'agents/demo-agent.md':
    '---\nname: demo-agent\ndescription: Fixture agent used by tests.\n---\n\nYou are a fixture agent.\n',
  'rules/00-core.md': '# Core\n\nAlways verify before claiming success.\n',
  'rules/10-extra.md': '# Extra\n\nDelegate politely.\n',
};

export function withManifest(overrides, edit) {
  const manifest = JSON.parse(VALID_REPO['flowkit.manifest.json']);
  edit(manifest);
  return { ...overrides, 'flowkit.manifest.json': `${JSON.stringify(manifest, null, 2)}\n` };
}

/** Write VALID_REPO (plus overrides; a null value deletes a file) into a fresh temp dir. */
export function makeRepo(t, overrides = {}) {
  const dir = tmpDir(t);
  const tree = { ...VALID_REPO, ...overrides };
  writeTree(dir, Object.fromEntries(Object.entries(tree).filter(([, v]) => v !== null)));
  return dir;
}

/** Temp home whose standard skill root contains the given superpowers skill names. */
export function makeHome(t, names = ['brainstorming']) {
  const home = tmpDir(t);
  for (const name of names) {
    writeTree(home, {
      [`.agents/skills/${name}/SKILL.md`]: `---\nname: ${name}\ndescription: Fixture superpowers skill ${name}.\n---\n\n# ${name}\n`,
    });
  }
  return home;
}
