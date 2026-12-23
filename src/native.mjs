import fs from 'node:fs';
import path from 'node:path';

const PLUGIN = 'agent-flowkit';

function claudeInstalled({ home, root }) {
  const file = path.join(home, '.claude/plugins/installed_plugins.json');
  const installs = JSON.parse(fs.readFileSync(file, 'utf8')).plugins[`${PLUGIN}@${PLUGIN}`];
  return installs.some(({ projectPath }) => projectPath === undefined || path.resolve(projectPath) === path.resolve(root));
}

function codexInstalled({ home }) {
  return fs.readdirSync(path.join(home, '.codex/plugins/cache', PLUGIN, PLUGIN)).length > 0;
}

const DETECTORS = { claude: claudeInstalled, codex: codexInstalled };

/**
 * Whether the harness's own records show the native flowkit plugin, which loads the
 * rules itself. These records belong to the harness, so any that is missing or has an
 * unexpected shape counts as not installed.
 */
export function nativePluginInstalled(target, { home, root }) {
  try {
    return DETECTORS[target]?.({ home, root }) ?? false;
  } catch {
    return false;
  }
}
