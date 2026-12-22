function unquote(value) {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  return value;
}

/**
 * Parse a leading `---` frontmatter block. Supports `key: value` scalars (optionally
 * quoted) and `key:` followed by indented lines, which become an array of trimmed lines.
 * Returns { ok: true, data, keys, body } or { ok: false, error }.
 */
export function parseFrontmatter(text) {
  const src = text.replace(/^\uFEFF/, '');
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(src);
  if (!match) return { ok: false, error: 'missing frontmatter: file must start with a --- block' };
  const data = Object.create(null);
  const keys = [];
  let last = null;
  for (const line of match[1].split(/\r?\n/)) {
    if (line.trim() === '' || /^\s*#/.test(line)) continue;
    if (/^\s/.test(line)) {
      if (last === null || !(data[last] === '' || Array.isArray(data[last]))) {
        return { ok: false, error: `unexpected indented line "${line.trim()}"` };
      }
      if (!Array.isArray(data[last])) data[last] = [];
      data[last].push(line.trim());
      continue;
    }
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!kv) return { ok: false, error: `invalid frontmatter line "${line}"` };
    const [, key, raw] = kv;
    if (key in data) return { ok: false, error: `duplicate key "${key}"` };
    keys.push(key);
    data[key] = unquote(raw.trim());
    last = key;
  }
  return { ok: true, data, keys, body: src.slice(match[0].length) };
}
