import fs from 'node:fs';
import path from 'node:path';

const FILE = 'agents/agents.meta.json';
const EFFORTS = ['low', 'medium', 'high', 'xhigh'];

// Allowed keys and their value kinds, in the fixed compiler order.
export const TARGETS = {
  claude: { tools: 'claude-tools', model: 'string', color: 'string', permissionMode: 'string', effort: 'string' },
  codex: { model: 'string', model_reasoning_effort: 'effort' },
  gemini: { tools: 'string-list', model: 'string', temperature: 'number', max_turns: 'integer' },
  opencode: { model: 'string', color: 'string', hidden: 'boolean', steps: 'integer' },
};
const isString = (value) => typeof value === 'string';
const isStringList = (value) => Array.isArray(value) && value.every(isString);
const CHECKS = {
  string: (value) => (isString(value) ? null : 'must be a string'),
  'claude-tools': (value) => (isString(value) || isStringList(value) ? null : 'must be a string or an array of strings'),
  'string-list': (value) => (isStringList(value) ? null : 'must be an array of strings'),
  number: (value) => (typeof value === 'number' && Number.isFinite(value) ? null : 'must be a number'),
  integer: (value) => (Number.isInteger(value) ? null : 'must be an integer'),
  boolean: (value) => (typeof value === 'boolean' ? null : 'must be a boolean'),
  effort: (value) => (isString(value) && EFFORTS.includes(value) ? null : `must be one of ${EFFORTS.join(', ')}`),
};
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const issue = (field, message) => ({ file: FILE, field, message });

function validateAgent(agent, entry, issues) {
  const meta = {};
  for (const [target, fields] of Object.entries(entry)) {
    if (!Object.hasOwn(TARGETS, target)) {
      issues.push(issue(`${agent}.${target}`, 'unknown target'));
      continue;
    }
    if (!isObject(fields)) {
      issues.push(issue(`${agent}.${target}`, 'must be an object'));
      continue;
    }
    const valid = {};
    for (const [key, value] of Object.entries(fields)) {
      const field = `${agent}.${target}.${key}`;
      if (!Object.hasOwn(TARGETS[target], key)) {
        issues.push(issue(field, 'unknown key'));
        continue;
      }
      const problem = CHECKS[TARGETS[target][key]](value);
      if (problem) issues.push(issue(field, problem));
      else valid[key] = value;
    }
    if (Object.keys(valid).length) meta[target] = valid;
  }
  return meta;
}

/** Load optional agents/agents.meta.json, keeping only agents that exist and valid keys. */
export function loadMeta(root, agentNames) {
  let source;
  try {
    source = fs.readFileSync(path.join(root, 'agents', 'agents.meta.json'), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return { meta: {}, issues: [] };
    return { meta: {}, issues: [issue('file', error.message)] };
  }
  let raw;
  try {
    raw = JSON.parse(source);
  } catch (error) {
    return { meta: {}, issues: [issue('file', `invalid JSON: ${error.message}`)] };
  }
  if (!isObject(raw)) return { meta: {}, issues: [issue('root', 'must be an object')] };
  const names = new Set(agentNames);
  const issues = [];
  const meta = {};
  for (const [agent, entry] of Object.entries(raw)) {
    if (!names.has(agent)) {
      issues.push(issue(agent, 'unknown agent'));
      continue;
    }
    if (!isObject(entry)) {
      issues.push(issue(agent, 'must be an object'));
      continue;
    }
    const before = issues.length;
    const agentMeta = validateAgent(agent, entry, issues);
    if (issues.length === before) meta[agent] = agentMeta;
  }
  return { meta, issues };
}
