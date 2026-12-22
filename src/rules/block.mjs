import { START_MARKER, END_MARKER } from './compile.mjs';

export function nextFence(fence, line) {
  const run = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
  if (!fence) return run ?? null;
  return run?.startsWith(fence) && /^[`~]+$/.test(line.trim()) ? null : fence;
}

export function hasUnclosedFence(text) {
  return text.split('\n').reduce(nextFence, null) !== null;
}

/**
 * Locate flowkit-managed blocks outside Markdown code fences.
 * Returns { status: 'none' } | { status: 'one', block: { start, end } } | { status: 'conflict', message }.
 * start/end are character offsets: start of the start-marker line, end of the end-marker text.
 */
export function inspectBlock(text) {
  const blocks = [];
  let fence = null;
  let open = null;
  let offset = 0;
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\r$/, '');
    const lineStart = offset;
    offset += lines[i].length + 1;
    fence = nextFence(fence, line);
    if (fence) continue;
    if (line === START_MARKER) {
      if (open) return { status: 'conflict', message: `nested flowkit:start marker on line ${i + 1}` };
      open = { start: lineStart };
    } else if (line === END_MARKER) {
      if (!open) return { status: 'conflict', message: `flowkit:end marker without start on line ${i + 1}` };
      blocks.push({ start: open.start, end: lineStart + line.length });
      open = null;
    }
  }
  if (open) return { status: 'conflict', message: 'unclosed flowkit:start marker' };
  if (blocks.length > 1) return { status: 'conflict', message: `found ${blocks.length} flowkit blocks; expected one` };
  if (blocks.length === 0) return { status: 'none' };
  return { status: 'one', block: blocks[0] };
}

/**
 * Insert or replace the managed block. `text` is null when the file does not exist.
 * Returns { text, sep } where sep is the separator inserted before a new block (null when replaced).
 * Throws on conflicting markers.
 */
export function upsertBlock(text, block) {
  if (text === null) return { text: `${block}\n`, sep: '' };
  const found = inspectBlock(text);
  if (found.status === 'conflict') throw new Error(found.message);
  if (found.status === 'one') {
    return { text: text.slice(0, found.block.start) + block + text.slice(found.block.end), sep: null };
  }
  const sep = text === '' ? '' : text.endsWith('\n') ? '\n' : '\n\n';
  return { text: `${text}${sep}${block}\n`, sep };
}

/** Remove the managed block plus its trailing newline and the separator recorded at insert time. */
export function removeBlock(text, sep) {
  const found = inspectBlock(text);
  if (found.status !== 'one') return text;
  let { start, end } = found.block;
  if (text.startsWith('\r\n', end)) end += 2;
  else if (text[end] === '\n') end += 1;
  if (sep && text.slice(start - sep.length, start) === sep) start -= sep.length;
  return text.slice(0, start) + text.slice(end);
}

/** Text of the current managed block, or null. */
export function currentBlock(text) {
  const found = inspectBlock(text);
  return found.status === 'one' ? text.slice(found.block.start, found.block.end) : null;
}
