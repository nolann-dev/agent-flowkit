import { currentBlock, nextFence } from './block.mjs';

export const IMPORT_LINE = '@AGENTS.md';

const IMPORT_LINES = new Set([IMPORT_LINE, '@./AGENTS.md']);

/** Track backtick code-span state across a line. Returns the open run length, or 0. */
function inlineCodeOpen(open, line) {
  let i = 0;
  while (i < line.length) {
    if (line[i] !== '`') {
      i++;
      continue;
    }
    let run = 1;
    while (line[i + run] === '`') run++;
    if (open === 0) open = run;
    else if (open === run) open = 0;
    i += run;
  }
  return open;
}

/**
 * True when a line, trimmed, is exactly @AGENTS.md or @./AGENTS.md,
 * outside code fences and not inside an inline code span.
 */
export function hasImport(text) {
  const lines = text.split('\n');
  let fence = null;
  let open = 0;
  for (const raw of lines) {
    const line = raw.replace(/\r$/, '');
    fence = nextFence(fence, line);
    if (fence) {
      open = 0;
      continue;
    }
    if (line.trim() === '') {
      open = 0;
      continue;
    }
    if (open === 0 && IMPORT_LINES.has(line.trim())) return true;
    open = inlineCodeOpen(open, line);
  }
  return false;
}

/** Append the import line with the same separator rules as upsertBlock. */
export function addImportLine(text) {
  if (text === null) return { text: `${IMPORT_LINE}\n`, sep: '' };
  const sep = text === '' ? '' : text.endsWith('\n') ? '\n' : '\n\n';
  return { text: `${text}${sep}${IMPORT_LINE}\n`, sep };
}

/** Remove the last exact @AGENTS.md line outside fences, plus its newline and separator. */
export function removeImportLine(text, sep) {
  const lines = text.split('\n');
  let fence = null;
  let offset = 0;
  let target = null;
  for (const raw of lines) {
    const line = raw.replace(/\r$/, '');
    const lineStart = offset;
    offset += raw.length + 1;
    fence = nextFence(fence, line);
    if (fence) continue;
    if (line === IMPORT_LINE) target = { start: lineStart, end: lineStart + line.length };
  }
  if (!target) return text;
  let { start, end } = target;
  if (text.startsWith('\r\n', end)) end += 2;
  else if (text[end] === '\n') end += 1;
  if (sep && text.slice(start - sep.length, start) === sep) start -= sep.length;
  return text.slice(0, start) + text.slice(end);
}

/** Decide how the Claude target wires rules into the project. */
export function claudeRulesOp({ claudeText, agentsText, rulesBlock }) {
  if (rulesBlock === null || rulesBlock === undefined) return null;
  if (claudeText === null) return { kind: 'line', dest: 'CLAUDE.md', content: IMPORT_LINE };
  if (currentBlock(claudeText) !== null) {
    return { kind: 'block', dest: 'CLAUDE.md', content: rulesBlock };
  }
  if (hasImport(claudeText)) return null;
  if (claudeText !== '' && claudeText === agentsText) {
    return { kind: 'block', dest: 'CLAUDE.md', content: rulesBlock };
  }
  return { kind: 'line', dest: 'CLAUDE.md', content: IMPORT_LINE };
}
