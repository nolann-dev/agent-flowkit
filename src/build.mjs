import fs from 'node:fs';
import path from 'node:path';
import { listFiles, writeFileAtomic } from './fsutil.mjs';
import { ADAPTERS } from './adapters/index.mjs';

/** Compiled artifacts keyed by POSIX path relative to dist/. */
export function buildArtifacts(repo) {
  const inventory = {
    skills: repo.skills.map((s) => s.name),
    agents: repo.agents.map((a) => a.name),
    rules: repo.rules.map((r) => r.name),
  };
  const artifacts = new Map([
    ['inventory.json', `${JSON.stringify(inventory, null, 2)}\n`],
    ['rules/AGENTS.block.md', `${repo.rulesBlock}\n`],
  ]);
  for (const adapter of ADAPTERS) {
    if (!adapter.installsAgents || !adapter.compilesAgents) continue;
    const { ops } = adapter.plan({ repo, scope: 'project', root: null });
    for (const op of ops) {
      if (op.kind === 'file') artifacts.set(`${adapter.name}/${op.dest}`, op.content);
    }
  }
  return artifacts;
}

/** Replace dist/ under root with exactly the given artifacts. */
export function writeDist(root, artifacts) {
  const dist = path.join(root, 'dist');
  fs.rmSync(dist, { recursive: true, force: true });
  for (const [rel, content] of artifacts) {
    const file = path.join(dist, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeFileAtomic(file, content);
  }
}

/** Problems that make dist/ differ from a fresh build; empty means up to date. */
export function checkDist(root, artifacts) {
  const dist = path.join(root, 'dist');
  if (!fs.existsSync(dist)) return ['dist/ is missing; run flowkit build'];
  const problems = [];
  for (const [rel, content] of artifacts) {
    const file = path.join(dist, rel);
    if (!fs.existsSync(file)) problems.push(`dist/${rel} is missing`);
    else if (fs.readFileSync(file, 'utf8') !== content) problems.push(`dist/${rel} is stale`);
  }
  for (const rel of listFiles(dist)) {
    if (!artifacts.has(rel)) problems.push(`dist/${rel} is not produced by flowkit build`);
  }
  return problems;
}
