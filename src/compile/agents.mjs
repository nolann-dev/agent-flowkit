import { yamlFrontmatter } from './yaml.mjs';
import { tomlString } from './toml.mjs';

const TARGET_KEYS = {
  claude: ['tools', 'model', 'color', 'permissionMode', 'effort'],
  codex: ['model', 'model_reasoning_effort'],
  gemini: ['tools', 'model', 'temperature', 'max_turns'],
  opencode: ['model', 'color', 'hidden', 'steps'],
};

function canonicalBody(body) {
  const trimmed = body.replace(/^(?:\r?\n)+/, '').replace(/(?:\r?\n)*$/, '');
  return `${trimmed}\n`;
}

function metaFields(meta, target) {
  const source = meta?.[target];
  if (!source || typeof source !== 'object') return [];
  return TARGET_KEYS[target].filter((key) => source[key] !== undefined).map((key) => [key, source[key]]);
}

function markdown(agent, fields) {
  return `${yamlFrontmatter(fields)}\n${canonicalBody(agent.body)}`;
}

export function claudeAgent(agent, meta) {
  return markdown(agent, [
    ['name', agent.name],
    ['description', agent.description],
    ...metaFields(meta, 'claude'),
  ]);
}

export function codexAgent(agent, meta) {
  const fields = [
    ['name', agent.name],
    ['description', agent.description],
    ...metaFields(meta, 'codex'),
  ];
  let out = '';
  for (const [key, value] of fields) out += `${key} = ${tomlString(String(value))}\n`;
  out += `developer_instructions = ${tomlString(canonicalBody(agent.body))}\n`;
  return out;
}

export function geminiAgent(agent, meta) {
  return markdown(agent, [
    ['name', agent.name],
    ['description', agent.description],
    ...metaFields(meta, 'gemini'),
  ]);
}

export function opencodeAgent(agent, meta) {
  return markdown(agent, [
    ['description', agent.description],
    ['mode', 'subagent'],
    ...metaFields(meta, 'opencode'),
  ]);
}
