/** Kinds of operation a plan can contain. */
export const OP_KINDS = ['install', 'file', 'block', 'line'];

/** Kinds of state entry flowkit records: installs become links or copies; other ops keep their kind. */
export const ENTRY_KINDS = ['link', 'copy', 'file', 'block', 'line'];

export function assertOpKind(kind) {
  if (!OP_KINDS.includes(kind)) throw new Error(`unknown op kind: ${kind}`);
}

export function assertEntryKind(kind) {
  if (!ENTRY_KINDS.includes(kind)) throw new Error(`unknown entry kind: ${kind}`);
}
