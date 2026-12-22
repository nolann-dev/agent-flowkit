import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PACKAGE_ROOT } from '../src/cli.mjs';
import { loadSkills } from '../src/validate/skills.mjs';
import { loadAgents } from '../src/validate/agents.mjs';
import { loadRules } from '../src/validate/rules.mjs';

test('source modules do not hard-code asset names', (t) => {
  const names = new Set();
  for (const { name } of loadSkills(PACKAGE_ROOT).inventory) names.add(name);
  for (const { name } of loadAgents(PACKAGE_ROOT).inventory) {
    names.add(name);
    names.add(`${name}.md`);
  }
  for (const { name } of loadRules(PACKAGE_ROOT).rules) names.add(name);
  if (!names.size) return t.skip('no canonical assets yet');

  const src = path.join(PACKAGE_ROOT, 'src');
  for (const file of fs.readdirSync(src, { recursive: true })) {
    if (!file.endsWith('.mjs')) continue;
    const text = fs.readFileSync(path.join(src, file), 'utf8');
    for (const name of names) {
      for (const quote of ["'", '"', '`']) {
        assert.ok(!text.includes(`${quote}${name}${quote}`), `${file}: hard-coded asset ${name}`);
      }
    }
  }
});
