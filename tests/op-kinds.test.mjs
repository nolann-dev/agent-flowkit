import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OP_KINDS, ENTRY_KINDS } from '../src/engine/ops.mjs';
import { classify } from '../src/engine/preflight.mjs';
import { applyPlan } from '../src/engine/apply.mjs';
import { removeManaged } from '../src/engine/remove.mjs';
import { checkEntry } from '../src/engine/doctor.mjs';
import { tmpDir } from './helpers.mjs';

test('OP_KINDS lists every planned op kind', () => {
  assert.deepEqual(OP_KINDS, ['install', 'file', 'block', 'line']);
});

test('ENTRY_KINDS lists every recorded state entry kind', () => {
  assert.deepEqual(ENTRY_KINDS, ['link', 'copy', 'file', 'block', 'line']);
});

test('every kind dispatch refuses an unknown op kind', (t) => {
  const root = tmpDir(t);
  const kind = 'bogus';
  const expected = { name: 'Error', message: 'unknown op kind: bogus' };
  assert.throws(
    () => classify({ root, op: { kind, dest: 'x' }, entry: null, mode: 'copy' }),
    expected,
  );
  assert.throws(
    () => applyPlan({
      root,
      items: [{ op: { kind, dest: 'x' }, status: 'create' }],
      state: { version: 1, entries: [], dirs: [] },
      mode: 'copy',
    }),
    expected,
  );
  const entryError = { name: 'Error', message: 'unknown entry kind: bogus' };
  assert.throws(() => removeManaged(root, { kind, dest: 'x', hash: 'h' }), entryError);
  assert.throws(() => checkEntry(root, { kind, dest: 'x' }), entryError);
});
