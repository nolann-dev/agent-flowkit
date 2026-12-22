import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { envWarnings } from '../src/env.mjs';
import { runDoctor } from '../src/engine/doctor.mjs';
import { main } from '../src/cli.mjs';
import { makeHome, makeRepo, tmpDir } from './helpers.mjs';

const HOME = '/home/tester';

test('envWarnings ignores unset variables and variables equal to the default', () => {
  assert.deepEqual(envWarnings({ env: {}, home: HOME, targets: ['dsh', 'codex'], scope: 'global' }), []);
  assert.deepEqual(
    envWarnings({
      env: {
        DSH_HOME: `${HOME}/.dsh`,
        DSH_AGENTS_HOME: path.join(HOME, '.agents'),
        CODEX_HOME: `${HOME}/.codex/`,
      },
      home: HOME,
      targets: ['dsh', 'codex'],
      scope: 'global',
    }),
    [],
  );
});

test('envWarnings warns for each selected harness variable that points elsewhere', () => {
  const env = { DSH_HOME: '/elsewhere/dsh', DSH_AGENTS_HOME: '/elsewhere/agents', CODEX_HOME: '/elsewhere/codex' };
  assert.deepEqual(envWarnings({ env, home: HOME, targets: ['dsh', 'codex'], scope: 'global' }), [
    `DSH_HOME is set to /elsewhere/dsh; flowkit writes ${path.join(HOME, '.dsh')} — dsh will not see global installs`,
    `DSH_AGENTS_HOME is set to /elsewhere/agents; flowkit writes ${path.join(HOME, '.agents')} — dsh will not see global installs`,
    `CODEX_HOME is set to /elsewhere/codex; flowkit writes ${path.join(HOME, '.codex')} — codex will not see global installs`,
  ]);
});

test('envWarnings stays quiet outside global scope', () => {
  const env = { DSH_HOME: '/elsewhere/dsh', DSH_AGENTS_HOME: '/elsewhere/agents', CODEX_HOME: '/elsewhere/codex' };
  assert.deepEqual(envWarnings({ env, home: HOME, targets: ['dsh', 'codex'], scope: 'project' }), []);
});

test('envWarnings stays quiet when the target is not selected', () => {
  const env = { DSH_HOME: '/elsewhere/dsh', DSH_AGENTS_HOME: '/elsewhere/agents', CODEX_HOME: '/elsewhere/codex' };
  assert.deepEqual(envWarnings({ env, home: HOME, targets: ['codex'], scope: 'global' }), [
    `CODEX_HOME is set to /elsewhere/codex; flowkit writes ${path.join(HOME, '.codex')} — codex will not see global installs`,
  ]);
  assert.deepEqual(envWarnings({ env, home: HOME, targets: ['dsh'], scope: 'global' }), [
    `DSH_HOME is set to /elsewhere/dsh; flowkit writes ${path.join(HOME, '.dsh')} — dsh will not see global installs`,
    `DSH_AGENTS_HOME is set to /elsewhere/agents; flowkit writes ${path.join(HOME, '.agents')} — dsh will not see global installs`,
  ]);
});

test('runDoctor reports environment overrides as warnings with code env', (t) => {
  const sourceRoot = makeRepo(t);
  const root = tmpDir(t);
  const home = makeHome(t);
  const env = { DSH_HOME: path.join(home, 'alt-dsh'), CODEX_HOME: path.join(home, 'alt-codex') };
  const report = runDoctor({ sourceRoot, root, scope: 'global', targets: ['dsh'], env, home });
  assert.deepEqual(
    report.checks.filter((c) => c.code === 'env'),
    [{
      level: 'warn',
      code: 'env',
      message: `DSH_HOME is set to ${env.DSH_HOME}; flowkit writes ${path.join(home, '.dsh')} — dsh will not see global installs`,
    }],
  );
});

test('doctor CLI receives the environment from io', async (t) => {
  const sourceRoot = makeRepo(t);
  const home = makeHome(t);
  const env = { DSH_HOME: path.join(home, 'alt-dsh') };
  let stdout = '';
  const code = await main(
    ['doctor', '--scope', 'global', '--targets', 'dsh', '--source', sourceRoot, '--json'],
    { home, env, stdout: (s) => { stdout += s; }, stderr: () => {} },
  );
  assert.equal(code, 1);
  const report = JSON.parse(stdout);
  assert.deepEqual(report.checks.filter((c) => c.code === 'env'), [{
    level: 'warn',
    code: 'env',
    message: `DSH_HOME is set to ${env.DSH_HOME}; flowkit writes ${path.join(home, '.dsh')} — dsh will not see global installs`,
  }]);
});
