import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from '../frontmatter.mjs';
import { byName } from '../fsutil.mjs';
import { checkName, checkDescription } from './common.mjs';

export const MAX_AGENT_BODY_BYTES = 16 * 1024;
const AGENT_KEYS = ['name', 'description'];

/**
 * Load and validate agents/<name>.md in the strict dsh-pilot-board shape.
 * Inventory includes invalid files; agents contains validated entries with raw content.
 */
export function loadAgents(root) {
  const agentsDir = path.join(root, 'agents');
  const agents = [];
  const inventory = [];
  const issues = [];
  if (!fs.existsSync(agentsDir)) {
    return { agents, inventory, issues: [{ file: 'agents', field: 'directory', message: 'agents/ directory is missing' }] };
  }
  for (const entry of fs.readdirSync(agentsDir, { withFileTypes: true }).sort(byName)) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    const name = entry.name.slice(0, -'.md'.length);
    inventory.push({ name });
    const rel = `agents/${entry.name}`;
    const file = path.join(agentsDir, entry.name);
    const before = issues.length;
    const content = fs.readFileSync(file, 'utf8');
    const fm = parseFrontmatter(content);
    if (!fm.ok) {
      issues.push({ file: rel, field: 'frontmatter', message: fm.error });
      continue;
    }
    const { data, keys, body } = fm;
    for (const key of keys) {
      if (!AGENT_KEYS.includes(key)) {
        issues.push({ file: rel, field: key, message: 'only name and description are allowed in agent frontmatter' });
      }
    }
    checkName(issues, rel, data.name, name);
    checkDescription(issues, rel, data.description);
    const bytes = Buffer.byteLength(body, 'utf8');
    if (body.trim() === '') issues.push({ file: rel, field: 'body', message: 'must not be empty' });
    if (bytes > MAX_AGENT_BODY_BYTES) {
      issues.push({ file: rel, field: 'body', message: `is ${bytes} bytes; limit is ${MAX_AGENT_BODY_BYTES}` });
    }
    if (issues.length === before) agents.push({ name: data.name, file, description: data.description, body, content });
  }
  return { agents, issues, inventory };
}
