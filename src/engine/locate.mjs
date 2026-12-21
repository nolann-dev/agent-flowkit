import fs from 'node:fs';
import path from 'node:path';

/**
 * Where dest would really live. Symlinked parent directories always resolve, so two
 * dests that alias through one (e.g. .agents/skills → ../.agent/skills) share a location.
 * For block/line targets the final component resolves too, because those ops edit the
 * file a symlink points at (GEMINI.md → AGENTS.md). Install/file dests keep their final
 * component: an install's dest is itself the link flowkit creates.
 */
export function realDest(root, dest, kind) {
  const abs = path.join(root, dest);
  if (kind === 'block' || kind === 'line') {
    const st = fs.lstatSync(abs, { throwIfNoEntry: false });
    if (st?.isSymbolicLink()) {
      try {
        return fs.realpathSync(abs);
      } catch {
        // Broken link: fall through and resolve the parent only.
      }
    }
  }
  let dir = path.dirname(abs);
  const rest = [path.basename(dest)];
  while (!fs.existsSync(dir)) {
    rest.unshift(path.basename(dir));
    dir = path.dirname(dir);
  }
  return path.join(fs.realpathSync(dir), ...rest);
}

/**
 * The state entry for dest: the exact dest key first, then any entry whose real location
 * matches dest's real location. When kind is omitted, each candidate entry's own kind
 * decides whether its final component resolves.
 */
export function entryFor(state, root, dest, kind) {
  const exact = state.entries.find((e) => e.dest === dest);
  if (exact) return exact;
  if (kind !== undefined) {
    const target = realDest(root, dest, kind);
    return state.entries.find((e) => realDest(root, e.dest, e.kind) === target) ?? null;
  }
  return state.entries.find((e) => realDest(root, e.dest, e.kind) === realDest(root, dest, e.kind)) ?? null;
}
