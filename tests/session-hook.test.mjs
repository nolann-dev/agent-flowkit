import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PACKAGE_ROOT } from '../src/cli.mjs';
import { tmpDir } from './helpers.mjs';

const RULES = 'dist/rules/AGENTS.block.md';
const COMMAND = `cat "\${CLAUDE_PLUGIN_ROOT}/${RULES}"`;

test('the session hook only prints the compiled rules', () => {
  const hook = JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'hooks/session-start.json'), 'utf8'));
  assert.deepEqual(hook, {
    hooks: {
      SessionStart: [{
        matcher: 'startup|clear|compact',
        hooks: [{ type: 'command', command: COMMAND }],
      }],
    },
  });
});

test('the hook command outputs the block from a plugin path with spaces', { skip: process.platform === 'win32' }, (t) => {
  const root = path.join(tmpDir(t), 'plugin root');
  fs.mkdirSync(path.join(root, 'dist/rules'), { recursive: true });
  fs.copyFileSync(path.join(PACKAGE_ROOT, RULES), path.join(root, RULES));
  const run = spawnSync('sh', ['-c', COMMAND], { encoding: 'utf8', env: { ...process.env, CLAUDE_PLUGIN_ROOT: root } });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout, fs.readFileSync(path.join(PACKAGE_ROOT, RULES), 'utf8'));
});
