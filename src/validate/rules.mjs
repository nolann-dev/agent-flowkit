import fs from 'node:fs';
import path from 'node:path';
import { byName } from '../fsutil.mjs';
import { parseFrontmatter } from '../frontmatter.mjs';
import { hasUnclosedFence } from '../rules/block.mjs';
import { compileRules } from '../rules/compile.mjs';
import { TEMPLATE_TOKEN_RE } from './common.mjs';

export const MAX_RULES_BLOCK_BYTES = 8 * 1024;
const TRIGGERS = ['always_on', 'model_decision', 'glob', 'manual'];
const FRONTMATTER_RE = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;

/**
 * Split optional frontmatter from a rule. Harnesses that load rules/ natively need its
 * `trigger`; compiled blocks must not contain it.
 */
function readRule(rulesDir, name, issues) {
  const text = fs.readFileSync(path.join(rulesDir, name), 'utf8');
  if (!FRONTMATTER_RE.test(text)) return { name, content: text };
  const parsed = parseFrontmatter(text);
  if (!parsed.ok) {
    issues.push({ file: `rules/${name}`, field: 'frontmatter', message: parsed.error });
    return { name, content: text };
  }
  const { trigger } = parsed.data;
  if (trigger !== undefined && !TRIGGERS.includes(trigger)) {
    issues.push({ file: `rules/${name}`, field: 'trigger', message: `must be one of ${TRIGGERS.join(', ')}` });
  }
  return { name, content: parsed.body, trigger };
}

/** Load rules/*.md in filename order, validate, and compile. Returns { rules, block, issues }. */
export function loadRules(root) {
  const rulesDir = path.join(root, 'rules');
  const issues = [];
  if (!fs.existsSync(rulesDir)) {
    return { rules: [], block: null, issues: [{ file: 'rules', field: 'directory', message: 'rules/ directory is missing' }] };
  }
  const names = fs.readdirSync(rulesDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => entry.name).sort(byName);
  if (names.length === 0) issues.push({ file: 'rules', field: 'directory', message: 'must contain at least one .md file' });
  const rules = names.map((name) => readRule(rulesDir, name, issues));
  for (const rule of rules) {
    const rel = `rules/${rule.name}`;
    if (hasUnclosedFence(rule.content.trim())) {
      issues.push({ file: rel, field: 'content', message: 'has an unclosed code fence' });
    }
    if (rule.content.trim() === '') issues.push({ file: rel, field: 'content', message: 'must not be empty' });
    if (TEMPLATE_TOKEN_RE.test(rule.content)) {
      issues.push({ file: rel, field: 'content', message: 'contains an unresolved template token' });
    }
    if (/flowkit:(start|end)/.test(rule.content)) {
      issues.push({ file: rel, field: 'content', message: 'must not contain flowkit block markers' });
    }
  }
  if (issues.length > 0) return { rules, block: null, issues };
  const block = compileRules(rules);
  const bytes = Buffer.byteLength(block, 'utf8');
  if (bytes > MAX_RULES_BLOCK_BYTES) {
    issues.push({ file: 'rules', field: 'compiled', message: `block is ${bytes} bytes; limit is ${MAX_RULES_BLOCK_BYTES}` });
  }
  return { rules, block: issues.length ? null : block, issues };
}
