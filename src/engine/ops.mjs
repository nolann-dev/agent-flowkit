/** Kinds of operation a plan can contain. */
export const OP_KINDS = ['install', 'file', 'block', 'line'];

/** Kinds of state entry flowkit records: planned kinds plus installed copies and links. */
export const ENTRY_KINDS = ['link', 'copy', ...OP_KINDS];

export function assertOpKind(kind) {
  if (!OP_KINDS.includes(kind)) throw new Error(`unknown op kind: ${kind}`);
}

export function assertEntryKind(kind) {
  if (!ENTRY_KINDS.includes(kind)) throw new Error(`unknown op kind: ${kind}`);
}
