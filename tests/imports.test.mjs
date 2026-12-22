import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  IMPORT_LINE,
  hasImport,
  addImportLine,
  removeImportLine,
  claudeRulesOp,
} from '../src/rules/imports.mjs';

test('hasImport finds bare and ./ import lines outside fences', () => {
  assert.equal(hasImport(`${IMPORT_LINE}\n`), true);
  assert.equal(hasImport('@./AGENTS.md\n'), true);
  assert.equal(hasImport(`# Title\n\n  ${IMPORT_LINE}  \n\ntext\n`), true);
  assert.equal(hasImport('# Title\n\n```md\nnot an import\n```\n\n@./AGENTS.md'), true);
});

test('hasImport rejects fenced, inline-code, and trailing-comment forms', () => {
  assert.equal(hasImport('```md\n@AGENTS.md\n```\n'), false);
  assert.equal(hasImport('~~~\n@AGENTS.md\n~~~\n'), false);
  assert.equal(hasImport('`@AGENTS.md`\n'), false);
  assert.equal(hasImport('Use `\n@AGENTS.md\n` here\n'), false);
  assert.equal(hasImport('@AGENTS.md # mine\n'), false);
  assert.equal(hasImport('@AGENTS.md more\n'), false);
  assert.equal(hasImport('mention @AGENTS.md inline\n'), false);
});

test('addImportLine mirrors upsertBlock separator rules', () => {
  assert.deepEqual(addImportLine(null), { text: '@AGENTS.md\n', sep: '' });
  assert.deepEqual(addImportLine(''), { text: '@AGENTS.md\n', sep: '' });
  assert.deepEqual(addImportLine('x\n'), { text: `x\n\n${IMPORT_LINE}\n`, sep: '\n' });
  assert.deepEqual(addImportLine('x'), { text: `x\n\n${IMPORT_LINE}\n`, sep: '\n\n' });
});

test('removeImportLine restores the original bytes after addImportLine', () => {
  for (const original of ['', 'x', 'x\n', '# A\r\n\r\ntext\r\n']) {
    const { text, sep } = addImportLine(original);
    assert.equal(removeImportLine(text, sep), original, JSON.stringify(original));
  }
});

test('removeImportLine removes the last exact line and ignores fenced lines', () => {
  assert.equal(removeImportLine('```md\n@AGENTS.md\n```\n', ''), '```md\n@AGENTS.md\n```\n');
  assert.equal(
    removeImportLine(`a\n${IMPORT_LINE}\n${IMPORT_LINE}\n`, ''),
    `a\n${IMPORT_LINE}\n`,
  );
  assert.equal(removeImportLine('nothing here\n', '\n'), 'nothing here\n');
  assert.equal(removeImportLine(`${IMPORT_LINE}\r\n`, ''), '');
});

test('removeImportLine removes only flowkit\'s exact line and keeps the user\'s equivalent import', () => {
  assert.equal(removeImportLine('mine\n\n@AGENTS.md\n@./AGENTS.md\n', '\n'), 'mine\n@./AGENTS.md\n');
  assert.equal(removeImportLine('mine\n\n@./AGENTS.md\n', '\n'), 'mine\n\n@./AGENTS.md\n');
});

test('removeImportLine ignores import lines inside inline code spans', () => {
  assert.equal(
    removeImportLine('@AGENTS.md\nUse `\n@AGENTS.md\n` here\n', ''),
    'Use `\n@AGENTS.md\n` here\n',
  );
});

test('claudeRulesOp chooses the Claude target wiring', () => {
  const rulesBlock = '<!-- flowkit:start -->\nrules\n<!-- flowkit:end -->';
  assert.deepEqual(
    claudeRulesOp({ claudeText: null, agentsText: null, rulesBlock }),
    { kind: 'line', dest: 'CLAUDE.md', content: '@AGENTS.md' },
  );
  assert.equal(
    claudeRulesOp({ claudeText: `# C\n\n${IMPORT_LINE}\n`, agentsText: null, rulesBlock }),
    null,
  );
  assert.deepEqual(
    claudeRulesOp({ claudeText: '# Same\n', agentsText: '# Same\n', rulesBlock }),
    { kind: 'block', dest: 'CLAUDE.md', content: rulesBlock },
  );
  assert.deepEqual(
    claudeRulesOp({ claudeText: '# C\n', agentsText: '# A\n', rulesBlock }),
    { kind: 'line', dest: 'CLAUDE.md', content: '@AGENTS.md' },
  );
  assert.deepEqual(
    claudeRulesOp({ claudeText: '', agentsText: '', rulesBlock }),
    { kind: 'line', dest: 'CLAUDE.md', content: '@AGENTS.md' },
  );
});

test('claudeRulesOp returns null when no rules are selected', () => {
  assert.equal(claudeRulesOp({ claudeText: null, agentsText: null, rulesBlock: null }), null);
  assert.equal(claudeRulesOp({ claudeText: '# C\n', agentsText: '# C\n', rulesBlock: null }), null);
  assert.equal(
    claudeRulesOp({ claudeText: `# C\n\n${IMPORT_LINE}\n`, agentsText: null, rulesBlock: null }),
    null,
  );
});
