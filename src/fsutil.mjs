import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

/** Deterministic name ordering that does not depend on the locale. */
export function byName(a, b) {
  const x = typeof a === 'string' ? a : a.name;
  const y = typeof b === 'string' ? b : b.name;
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Relative POSIX paths of every regular file under dir, sorted. */
export function listFiles(dir) {
  const out = [];
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(r);
      else if (entry.isFile()) out.push(r);
    }
  };
  walk('');
  return out.sort(byName);
}

/** Content hash of a file, or of a directory tree (relative paths + contents). */
export function hashPath(p) {
  if (fs.statSync(p).isFile()) return sha256(fs.readFileSync(p));
  const h = createHash('sha256');
  for (const rel of listFiles(p)) {
    h.update(rel).update('\0').update(fs.readFileSync(path.join(p, rel))).update('\0');
  }
  return h.digest('hex');
}

export function lstatOrNull(p) {
  return fs.lstatSync(p, { throwIfNoEntry: false }) ?? null;
}

/** True when the symlink at linkPath resolves to target. */
export function linkPointsTo(linkPath, target) {
  return path.resolve(path.dirname(linkPath), fs.readlinkSync(linkPath)) === target;
}

/** Write via temp file + rename so readers never see a partial file. */
export function writeFileAtomic(file, content) {
  const tmp = `${file}.flowkit-tmp-${process.pid}`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
}

/**
 * Path to write when updating a file in place: a symlink to an existing file resolves to
 * its target, so the user's link survives (rename would replace the link with a file).
 */
export function writeTarget(p) {
  const st = lstatOrNull(p);
  return st?.isSymbolicLink() && fs.existsSync(p) ? fs.realpathSync(p) : p;
}

export function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const rel of listFiles(src)) {
    const to = path.join(dest, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(src, rel), to);
  }
}
