import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from '../frontmatter.mjs';
import { byName } from '../fsutil.mjs';
import { checkName, checkDescription, TEMPLATE_TOKEN_RE } from './common.mjs';

export const SKILL_KEYS = new Set(['name', 'description', 'whenToUse', 'metadata', 'license']);
export const MAX_SKILL_BODY_LINES = 500;
const REFERENCE_RE = /(?:\]\(|`)(references\/[^)`\s#]+)/g;

/** Load validated skills and inventory every skill directory. */
export function loadSkills(root) {
  const skillsDir = path.join(root, 'skills');
  const skills = [];
  const inventory = [];
  const issues = [];
  if (!fs.existsSync(skillsDir)) {
    return { skills, inventory, issues: [{ file: 'skills', field: 'directory', message: 'skills/ directory is missing' }] };
  }
  for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true }).sort(byName)) {
    if (!entry.isDirectory()) continue;
    inventory.push({ name: entry.name });
    const dir = path.join(skillsDir, entry.name);
    const rel = `skills/${entry.name}/SKILL.md`;
    const file = path.join(dir, 'SKILL.md');
    if (!fs.existsSync(file)) {
      issues.push({ file: rel, field: 'file', message: 'SKILL.md is missing' });
      continue;
    }
    const before = issues.length;
    const fm = parseFrontmatter(fs.readFileSync(file, 'utf8'));
    if (!fm.ok) {
      issues.push({ file: rel, field: 'frontmatter', message: fm.error });
      continue;
    }
    const { data, keys, body } = fm;
    for (const key of keys) {
      if (!SKILL_KEYS.has(key)) issues.push({ file: rel, field: key, message: 'unknown frontmatter key' });
    }
    checkName(issues, rel, data.name, entry.name);
    checkDescription(issues, rel, data.description);
    const lines = body.replace(/\r?\n$/, '').split(/\r?\n/).length;
    if (lines > MAX_SKILL_BODY_LINES) {
      issues.push({ file: rel, field: 'body', message: `has ${lines} lines; limit is ${MAX_SKILL_BODY_LINES}` });
    }
    if (TEMPLATE_TOKEN_RE.test(body)) {
      issues.push({ file: rel, field: 'body', message: 'contains an unresolved template token' });
    }
    for (const [, ref] of body.matchAll(REFERENCE_RE)) {
      if (!fs.existsSync(path.join(dir, ref))) {
        issues.push({ file: rel, field: 'body', message: `references missing file ${ref}` });
      }
    }
    if (issues.length === before) skills.push({ name: data.name, dir, description: data.description });
  }
  return { skills, issues, inventory };
}
