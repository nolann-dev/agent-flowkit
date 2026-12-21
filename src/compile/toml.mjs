const escapeBasic = (value) => value.replace(/\\/g, '\\\\').replace(/"""/g, '\\"\\"\\"');

/** Emit a TOML string: basic for one line, literal or escaped basic for many. */
export function tomlString(value) {
  if (!value.includes('\n')) return JSON.stringify(value);
  // A trailing quote would merge with the closing delimiter of a literal block.
  if (value.includes("'''") || /'$/.test(value)) return `"""\n${escapeBasic(value)}"""`;
  return `'''\n${value}'''`;
}
