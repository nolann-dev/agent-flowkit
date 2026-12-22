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

/** Every entry under dir: kind, relative POSIX path, and symlink target; sorted deterministically. */
function treeEntries(dir) {
  const out = [];
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) out.push({ type: 'l', rel: r, link: fs.readlinkSync(path.join(dir, r)) });
      else if (entry.isDirectory()) {
        out.push({ type: 'd', rel: r });
        walk(r);
      } else if (entry.isFile()) out.push({ type: 'f', rel: r });
    }
  };
  walk('');
  return out.sort((a, b) => byName(a.rel, b.rel));
}

/** Content hash of a file, or of a directory tree (every entry's path, symlink target, content). */
export function hashPath(p) {
  if (fs.statSync(p).isFile()) return sha256(fs.readFileSync(p));
  const h = createHash('sha256');
  for (const entry of treeEntries(p)) {
    if (entry.type === 'd') h.update(`d:${entry.rel}`).update('\0');
    else if (entry.type === 'l') h.update(`l:${entry.rel}->${entry.link}`).update('\0');
    else h.update(`f:${entry.rel}`).update('\0').update(fs.readFileSync(path.join(p, entry.rel))).update('\0');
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

/** Copy a tree so that hashPath(dest) === hashPath(src): files, empty dirs, and symlinks (same link text). */
export function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of treeEntries(src)) {
    const to = path.join(dest, entry.rel);
    if (entry.type === 'd') fs.mkdirSync(to, { recursive: true });
    else {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      if (entry.type === 'l') fs.symlinkSync(entry.link, to);
      else fs.copyFileSync(path.join(src, entry.rel), to);
    }
  }
}
