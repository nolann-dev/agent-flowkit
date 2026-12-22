import fs from 'node:fs';
import path from 'node:path';
import { NAME_RE, MAX_NAME } from './validate/common.mjs';

const file = 'flowkit.manifest.json';
const kinds = ['skills', 'agents', 'superpowers'];
const issue = (field, message) => ({ file, field, message });
const validName = (name) => typeof name === 'string' && name.length <= MAX_NAME && NAME_RE.test(name);

function checkObject(issues, field, value) {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) return true;
  issues.push(issue(field, 'must be an object'));
  return false;
}

function checkList(issues, field, list) {
  if (!Array.isArray(list)) {
    issues.push(issue(field, 'must be an array'));
    return;
  }
  const seen = new Set();
  for (const [index, name] of list.entries()) {
    const item = `${field}[${index}]`;
    if (field === 'rules') {
      if (typeof name !== 'string' || !/^[^/\\]+\.md$/.test(name)) issues.push(issue(item, 'must be a .md filename'));
      else if (seen.has(name)) issues.push(issue(item, `duplicate rule "${name}"`));
      seen.add(name);
    } else if (!validName(name)) issues.push(issue(item, 'must be a valid name'));
  }
}

function checkEntries(issues, kind, entries) {
  if (!checkObject(issues, kind, entries)) return;
  let routers = 0;
  for (const [name, entry] of Object.entries(entries)) {
    const field = `${kind}.${name}`;
    if (!validName(name)) issues.push(issue(field, 'must be a valid name'));
    if (!checkObject(issues, field, entry) || kind !== 'skills') continue;
    if (Object.hasOwn(entry, 'router') && typeof entry.router !== 'boolean') {
      issues.push(issue(`${field}.router`, 'must be a boolean'));
    }
    if (entry.router === true) routers++;
    if (!Object.hasOwn(entry, 'uses') || !checkObject(issues, `${field}.uses`, entry.uses)) continue;
    for (const [key, list] of Object.entries(entry.uses)) {
      const target = `${field}.uses.${key}`;
      if (!kinds.includes(key)) issues.push(issue(target, 'unknown dependency kind'));
      else checkList(issues, target, list);
    }
  }
  if (routers > 1) issues.push(issue('skills', 'at most one skill may set "router"'));
}

function validate(manifest) {
  const issues = [];
  if (!checkObject(issues, 'root', manifest)) return issues;
  if (manifest.version !== 1) issues.push(issue('version', 'must be 1'));
  const peer = manifest.superpowers;
  if (checkObject(issues, 'superpowers', peer)) {
    for (const key of ['repo', 'tag']) {
      if (typeof peer[key] !== 'string' || !peer[key].trim()) {
        issues.push(issue(`superpowers.${key}`, 'must be a non-empty string'));
      }
    }
    checkList(issues, 'superpowers.skills', peer.skills);
  }
  checkEntries(issues, 'skills', manifest.skills);
  checkEntries(issues, 'agents', manifest.agents);
  checkList(issues, 'rules', manifest.rules);
  return issues;
}

export function loadManifest(root) {
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  } catch (error) {
    const message = error.code === 'ENOENT' ? 'is missing' : error.message;
    const problem = error instanceof SyntaxError ? `invalid JSON: ${message}` : message;
    return { manifest: null, issues: [issue('file', problem)] };
  }
  const issues = validate(manifest);
  return { manifest: issues.length ? null : manifest, issues };
}

function compare(issues, kind, found, listed, assetPath) {
  const expected = new Set(listed);
  for (const name of found) {
    if (!expected.has(name)) {
      issues.push({ file: assetPath(name), field: 'manifest', message: `missing entry in ${file} ${kind}` });
    }
  }
  for (const name of expected) {
    if (found.has(name)) continue;
    issues.push(kind === 'rules'
      ? issue(kind, `lists ${name} but ${assetPath(name)} does not exist`)
      : issue(`${kind}.${name}`, `has no ${assetPath(name)}`));
  }
}

export function checkInventory(manifest, { skills, agents, rules }) {
  const issues = [];
  const names = (assets) => new Set(assets.map((asset) => asset.name));
  const available = { skills: names(skills), agents: names(agents), superpowers: new Set(manifest.superpowers.skills) };
  compare(issues, 'skills', available.skills, Object.keys(manifest.skills), (n) => `skills/${n}/SKILL.md`);
  compare(issues, 'agents', available.agents, Object.keys(manifest.agents), (n) => `agents/${n}.md`);
  compare(issues, 'rules', names(rules), manifest.rules, (n) => `rules/${n}`);
  for (const [name, entry] of Object.entries(manifest.skills)) {
    for (const kind of kinds) {
      for (const ref of entry.uses?.[kind] ?? []) {
        if (!available[kind].has(ref)) issues.push(issue(`skills.${name}.uses.${kind}`, `unknown ${kind} "${ref}"`));
      }
    }
  }
  return issues;
}
