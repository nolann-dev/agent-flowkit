import fs from 'node:fs';
import path from 'node:path';
import { listFiles, writeFileAtomic } from './fsutil.mjs';

/** Compiled artifacts keyed by POSIX path relative to dist/. Plan 3 adds per-target outputs. */
export function buildArtifacts(repo) {
  const inventory = {
    skills: repo.skills.map((s) => s.name),
    agents: repo.agents.map((a) => a.name),
    rules: repo.rules.map((r) => r.name),
  };
  return new Map([
    ['inventory.json', `${JSON.stringify(inventory, null, 2)}\n`],
    ['rules/AGENTS.block.md', `${repo.rulesBlock}\n`],
  ]);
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
