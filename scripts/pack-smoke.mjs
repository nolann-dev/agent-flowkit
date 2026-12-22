import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const isWindows = process.platform === 'win32';
const pkg = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));

class SmokeError extends Error {
  constructor(step, detail) {
    super(detail);
    this.step = step;
  }
}

const tempDirs = [];

function makeTempDir(prefix) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  tempDirs.push(dir);
  return dir;
}

function cleanup() {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
}

function run(command, args, { cwd } = {}) {
  return spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    shell: isWindows,
  });
}

function check(step, result) {
  if (result.error) throw new SmokeError(step, result.error.message);
  if (result.status !== 0) {
    const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
    throw new SmokeError(step, `exit code ${result.status}${output ? `\n${output}` : ''}`);
  }
  return result;
}

/** Every entry under root except node_modules, files by content and symlinks by target. */
function snapshot(root) {
  const out = {};
  const walk = (rel) => {
    const base = rel ? path.join(root, rel) : root;
    const entries = fs.readdirSync(base, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (!rel && entry.name === 'node_modules') continue;
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      const abs = path.join(root, relPath);
      if (entry.isSymbolicLink()) out[relPath] = `symlink:${fs.readlinkSync(abs)}`;
      else if (entry.isDirectory()) {
        out[`${relPath}/`] = 'dir';
        walk(relPath);
      } else out[relPath] = fs.readFileSync(abs, 'utf8');
    }
  };
  walk('');
  return out;
}

async function main() {
  const packDir = makeTempDir('flowkit-pack-');
  const project = makeTempDir('flowkit-pack-project-');

  try {
    const pack = check(
      'npm pack --json',
      run('npm', ['pack', '--json', '--pack-destination', packDir], { cwd: projectRoot }),
    );
    let info;
    try {
      [info] = JSON.parse(pack.stdout);
    } catch (error) {
      throw new SmokeError('npm pack --json', `could not parse output: ${error.message}`);
    }
    if (!info?.filename) throw new SmokeError('npm pack --json', 'output did not name a tarball');
    const tarball = path.join(packDir, info.filename);
    if (!fs.existsSync(tarball)) throw new SmokeError('npm pack --json', `tarball not found: ${tarball}`);

    fs.writeFileSync(
      path.join(project, 'package.json'),
      `${JSON.stringify({ name: 'flowkit-pack-smoke', private: true, version: '0.0.0' }, null, 2)}\n`,
    );
    check(
      'npm install',
      run('npm', ['install', '--no-audit', '--no-fund', '--omit=peer', tarball], { cwd: project }),
    );

    const installed = path.join(project, 'node_modules', pkg.name);
    if (!fs.existsSync(installed)) {
      throw new SmokeError('npm install', `installed package not found at ${installed}`);
    }
    const bin = path.join(project, 'node_modules', '.bin', isWindows ? 'flowkit.cmd' : 'flowkit');
    const binArgs = (args) => check(
      `flowkit ${args[0]}`,
      spawnSync(bin, args, { cwd: project, encoding: 'utf8', shell: isWindows }),
    );

    const version = binArgs(['--version']);
    if (version.stdout.trim() !== pkg.version) {
      throw new SmokeError(
        'flowkit --version',
        `expected ${pkg.version}, got ${JSON.stringify(version.stdout.trim())}`,
      );
    }

    binArgs(['build', '--check', '--source', installed]);

    const before = snapshot(project);
    binArgs(['sync', '--copy', '--targets', 'dsh']);
    binArgs(['doctor', '--targets', 'dsh', '--no-deps']);
    binArgs(['unlink']);
    const after = snapshot(project);
    if (!isDeepStrictEqual(after, before)) {
      throw new SmokeError('flowkit unlink', `project was not restored\nbefore: ${JSON.stringify(before)}\nafter: ${JSON.stringify(after)}`);
    }

    console.log(`pack smoke: flowkit@${pkg.version} installs and round-trips from the npm tarball`);
  } catch (error) {
    if (error instanceof SmokeError) {
      console.error(`pack smoke failed at ${error.step}: ${error.message}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  } finally {
    cleanup();
  }
}

await main();
