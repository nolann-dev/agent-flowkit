import fs from 'node:fs';
import path from 'node:path';
import { loadSkills } from './validate/skills.mjs';
import { loadAgents } from './validate/agents.mjs';
import { loadRules, MAX_RULES_BLOCK_BYTES } from './validate/rules.mjs';
import { loadMeta } from './meta.mjs';
import { compileRules } from './rules/compile.mjs';
import { byName } from './fsutil.mjs';
import { NAME_RE, MAX_NAME } from './validate/common.mjs';

const CONFIG_FILE = 'flowkit.overlay.json';
const KINDS = ['skills', 'agents', 'superpowers'];

const validName = (name) => typeof name === 'string' && name.length <= MAX_NAME && NAME_RE.test(name);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const missingDirIssue = (name) => (issue) =>
  issue.field === 'directory' && issue.message === `${name}/ directory is missing`;

function prefixIssues(dir, issues, ignore) {
  return issues.filter((issue) => !ignore(issue)).map((issue) => ({
    ...issue,
    file: path.join(dir, issue.file),
  }));
}

function mergeItems(current, incoming, kind, dir, notes) {
  const items = new Map(current.map((item) => [item.name, item]));
  for (const item of incoming) {
    const exists = items.has(item.name);
    items.set(item.name, item);
    notes.push(`overlay ${dir} ${exists ? 'replaces' : 'adds'} ${kind} ${item.name}`);
  }
  return [...items.values()];
}

/** Read and validate flowkit.overlay.json; returns { file, skills, agents } or null. */
function readOverlayConfig(dir, issues) {
  const file = path.join(dir, CONFIG_FILE);
  let source;
  try {
    source = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    issues.push({ file, field: 'file', message: error.message });
    return null;
  }
  let raw;
  try {
    raw = JSON.parse(source);
  } catch (error) {
    issues.push({ file, field: 'file', message: `invalid JSON: ${error.message}` });
    return null;
  }
  if (!isObject(raw)) {
    issues.push({ file, field: 'root', message: 'must be an object' });
    return null;
  }
  const config = { file, skills: {}, agents: {}, skillNames: [] };
  for (const kind of ['skills', 'agents']) {
    if (raw[kind] === undefined) continue;
    if (!isObject(raw[kind])) {
      issues.push({ file, field: kind, message: 'must be an object' });
      continue;
    }
    for (const [name, entry] of Object.entries(raw[kind])) {
      const field = `${kind}.${name}`;
      if (!validName(name)) {
        issues.push({ file, field, message: 'must be a valid name' });
        continue;
      }
      if (!isObject(entry)) {
        issues.push({ file, field, message: 'must be an object' });
        continue;
      }
      if (kind === 'skills') config.skillNames.push(name);
      const cleaned = {};
      let ok = true;
      for (const [key, value] of Object.entries(entry)) {
        if (kind === 'skills' && key !== 'uses') {
          issues.push({ file, field: `${field}.${key}`, message: 'not allowed in overlays' });
          ok = false;
        } else if (kind === 'skills' && key === 'uses') {
          if (!isObject(value)) {
            issues.push({ file, field: `${field}.uses`, message: 'must be an object' });
            ok = false;
            continue;
          }
          const uses = {};
          for (const [depKind, list] of Object.entries(value)) {
            const depField = `${field}.uses.${depKind}`;
            if (!KINDS.includes(depKind)) {
              issues.push({ file, field: depField, message: 'unknown dependency kind' });
              ok = false;
              continue;
            }
            if (!Array.isArray(list)) {
              issues.push({ file, field: depField, message: 'must be an array' });
              ok = false;
              continue;
            }
            let listOk = true;
            for (const [index, ref] of list.entries()) {
              if (!validName(ref)) {
                issues.push({ file, field: `${depField}[${index}]`, message: 'must be a valid name' });
                listOk = false;
                ok = false;
              }
            }
            if (listOk) uses[depKind] = list;
          }
          cleaned.uses = uses;
        } else {
          cleaned[key] = value;
        }
      }
      if (ok) config[kind][name] = cleaned;
    }
  }
  return config;
}

/**
 * Merge overlay roots, in order, over a loaded canonical repo. Overlay items are
 * validated like canonical assets but need no manifest entry. Returns
 * { repo, notes, issues } where issues are the overlay issues only.
 */
export function applyOverlays(base, overlayRoots) {
  const issues = [];
  const notes = [];
  let skills = [...base.skills];
  let agents = [...base.agents];
  let rules = [...base.rules];
  const meta = structuredClone(base.meta ?? {});
  const manifest = base.manifest ? structuredClone(base.manifest) : null;
  const usesSources = new Map();
  const overlaySkillSources = new Map();
  const overlaySkillNames = new Set();
  const present = [];

  for (const dir of overlayRoots) {
    let isDirectory = false;
    try {
      isDirectory = fs.statSync(dir).isDirectory();
    } catch {
      isDirectory = false;
    }
    if (!isDirectory) {
      issues.push({ file: dir, field: 'overlay', message: 'directory does not exist' });
      continue;
    }
    present.push(dir);

    const s = loadSkills(dir);
    const a = loadAgents(dir);
    const r = loadRules(dir);
    for (const skill of s.inventory) overlaySkillNames.add(skill.name);
    issues.push(...prefixIssues(dir, s.issues, missingDirIssue('skills')));
    issues.push(...prefixIssues(dir, a.issues, missingDirIssue('agents')));
    issues.push(...prefixIssues(dir, r.issues, missingDirIssue('rules')));

    skills = mergeItems(skills, s.skills, 'skill', dir, notes);
    agents = mergeItems(agents, a.agents, 'agent', dir, notes);
    const ruleMap = new Map(rules.map((rule) => [rule.name, rule]));
    for (const rule of r.rules) {
      const exists = ruleMap.has(rule.name);
      ruleMap.set(rule.name, rule);
      notes.push(`overlay ${dir} ${exists ? 'replaces' : 'adds'} rule ${rule.name}`);
    }
    rules = [...ruleMap.values()].sort(byName);

    const config = readOverlayConfig(dir, issues);
    if (config) {
      for (const name of config.skillNames) {
        if (!overlaySkillSources.has(name)) overlaySkillSources.set(name, config.file);
      }
    }
    if (config && manifest) {
      for (const [name, entry] of Object.entries(config.skills)) {
        manifest.skills[name] = { ...(manifest.skills[name] ?? {}), ...entry };
        if (Object.hasOwn(entry, 'uses')) usesSources.set(name, config.file);
      }
      for (const [name, entry] of Object.entries(config.agents)) {
        manifest.agents[name] = { ...(manifest.agents[name] ?? {}), ...entry };
      }
    }
  }

  const rulesBlock = rules.length > 0 ? compileRules(rules) : null;
  const bytes = rulesBlock === null ? 0 : Buffer.byteLength(rulesBlock, 'utf8');
  if (rulesBlock !== null && bytes > MAX_RULES_BLOCK_BYTES) {
    issues.push({
      file: 'rules', field: 'compiled', message: `block is ${bytes} bytes; limit is ${MAX_RULES_BLOCK_BYTES}`,
    });
  }

  const agentNames = agents.map((agent) => agent.name);
  for (const dir of present) {
    const m = loadMeta(dir, agentNames);
    issues.push(...prefixIssues(dir, m.issues, () => false));
    for (const [name, entry] of Object.entries(m.meta)) {
      meta[name] = { ...(meta[name] ?? {}), ...entry };
    }
  }

  if (manifest) {
    const available = {
      skills: new Set(skills.map((skill) => skill.name)),
      agents: new Set(agents.map((agent) => agent.name)),
      superpowers: new Set(manifest.superpowers.skills),
    };
    for (const [name, file] of overlaySkillSources) {
      if (!available.skills.has(name) && !overlaySkillNames.has(name)) {
        issues.push({ file, field: `skills.${name}`, message: 'has no skill' });
        delete manifest.skills[name];
      }
    }
    for (const [name, file] of usesSources) {
      const uses = manifest.skills[name]?.uses;
      if (!isObject(uses)) continue;
      for (const kind of KINDS) {
        for (const ref of uses[kind] ?? []) {
          if (!available[kind].has(ref)) {
            issues.push({ file, field: `skills.${name}.uses.${kind}`, message: `unknown ${kind} "${ref}"` });
          }
        }
      }
    }
  }

  const repo = {
    ...base,
    manifest,
    skills,
    agents,
    rules,
    rulesBlock,
    meta,
    roots: [base.root, ...overlayRoots],
    overlayNotes: notes,
    issues: [...base.issues, ...issues],
  };
  return { repo, notes, issues };
}
