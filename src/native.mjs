import fs from 'node:fs';
import path from 'node:path';

const PLUGIN = 'agent-flowkit';

function claudeInstalled({ home, root, env }) {
  const file = path.join(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'plugins/installed_plugins.json');
  const installs = JSON.parse(fs.readFileSync(file, 'utf8')).plugins[`${PLUGIN}@${PLUGIN}`];
  return installs.some(({ projectPath }) => projectPath === undefined || path.resolve(projectPath) === path.resolve(root));
}

function codexInstalled({ home, env }) {
  const cache = path.join(env.CODEX_HOME || path.join(home, '.codex'), 'plugins/cache', PLUGIN, PLUGIN);
  return fs.readdirSync(cache).length > 0;
}

const DETECTORS = { claude: claudeInstalled, codex: codexInstalled };

/**
 * Whether the harness's own records show the native flowkit plugin, which loads the
 * rules itself. These records belong to the harness, so any that is missing or has an
 * unexpected shape counts as not installed.
 */
export function nativePluginInstalled(target, { home, root, env = {} }) {
  try {
    return DETECTORS[target]?.({ home, root, env }) ?? false;
  } catch {
    return false;
  }
}
