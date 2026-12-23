import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pick = (shared, keys) => Object.fromEntries(keys.map((key) => [key, shared[key]]));
const all = (manifest, shared) => ({ ...manifest, ...shared });

/** Each manifest, and how the shared package.json metadata applies to it. */
const MANIFESTS = {
  '.antigravity-plugin/plugin.json': all,
  '.claude-plugin/plugin.json': all,
  '.claude-plugin/marketplace.json': (manifest, { author, description }) => ({
    ...manifest,
    owner: { ...manifest.owner, name: author.name },
    description,
    plugins: manifest.plugins.map((plugin) => ({ ...plugin, description })),
  }),
  'gemini-extension.json': (manifest, shared) => ({ ...manifest, ...pick(shared, ['version', 'description']) }),
  'plugin.json': (manifest, shared) => {
    const { 'com.openai': openai, ...others } = manifest.extensions;
    return {
      ...all(manifest, shared),
      extensions: {
        ...others,
        'com.openai': { ...openai, interface: { ...openai.interface, developerName: shared.author.name } },
      },
    };
  },
};

/**
 * Copy shared metadata from package.json into every native manifest, leaving
 * harness-specific fields alone. Returns the manifests that differed; with
 * `check`, nothing is written.
 */
export function syncManifests(root, { check = false } = {}) {
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
  const pkg = JSON.parse(read('package.json'));
  const shared = {
    ...pick(pkg, ['version', 'description', 'author', 'homepage', 'license', 'keywords']),
    repository: pkg.repository.url.replace(/^git\+/, '').replace(/\.git$/, ''),
  };
  const changed = [];
  for (const [rel, apply] of Object.entries(MANIFESTS)) {
    const current = read(rel);
    const next = `${JSON.stringify(apply(JSON.parse(current), shared), null, 2)}\n`;
    if (next === current) continue;
    changed.push(rel);
    if (!check) fs.writeFileSync(path.join(root, rel), next);
  }
  return changed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const check = process.argv.includes('--check');
  const changed = syncManifests(fileURLToPath(new URL('..', import.meta.url)), { check });
  for (const rel of changed) console.log(check ? `${rel} is stale; run node scripts/sync-manifests.mjs` : `updated ${rel}`);
  if (changed.length === 0) console.log('manifests are up to date');
  if (check && changed.length > 0) process.exitCode = 1;
}
