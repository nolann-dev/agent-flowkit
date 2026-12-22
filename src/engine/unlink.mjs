import { loadState, saveState, dropEntry } from '../state.mjs';
import { removeManaged, pruneEmptyDirs } from './remove.mjs';

/**
 * Remove everything recorded in state under root, newest first, then the directories
 * flowkit created (only if empty). Modified items are left in place and reported; they
 * stop being tracked. Returns [{ dest, outcome }].
 */
export function runUnlink({ root }) {
  const state = loadState(root);
  delete state.lastSync;
  const results = [];
  for (const entry of [...state.entries].reverse()) {
    results.push({ dest: entry.dest, outcome: removeManaged(root, entry) });
    dropEntry(state, entry.dest);
    saveState(root, state);
  }
  pruneEmptyDirs(root, state);
  state.dirs = [];
  saveState(root, state);
  return results;
}
