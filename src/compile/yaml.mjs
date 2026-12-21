function yamlValue(value) {
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => JSON.stringify(String(item))).join(', ')}]`;
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return String(value);
  throw new TypeError(`unsupported frontmatter value: ${typeof value}`);
}

/** Emit a `---` frontmatter block from ordered [key, value] pairs. */
export function yamlFrontmatter(fields) {
  const lines = ['---'];
  for (const [key, value] of fields) {
    if (value !== undefined) lines.push(`${key}: ${yamlValue(value)}`);
  }
  lines.push('---');
  return `${lines.join('\n')}\n`;
}
