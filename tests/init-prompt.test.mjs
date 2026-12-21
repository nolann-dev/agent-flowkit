import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { parseToggleInput, createPrompt } from '../src/init/prompt.mjs';

test('parseToggleInput parses numbers, a, n, and an empty line', () => {
  assert.deepEqual(parseToggleInput('2 7', 7), { action: 'toggle', indexes: [2, 7] });
  assert.deepEqual(parseToggleInput('2,7', 7), { action: 'toggle', indexes: [2, 7] });
  assert.deepEqual(parseToggleInput('  2 , 7  ', 7), { action: 'toggle', indexes: [2, 7] });
  assert.deepEqual(parseToggleInput('a', 7), { action: 'all' });
  assert.deepEqual(parseToggleInput('N', 7), { action: 'none' });
  assert.deepEqual(parseToggleInput('', 7), { action: 'done' });
});

test('parseToggleInput rejects out-of-range and non-number tokens with a helpful message', () => {
  const outOfRange = parseToggleInput('9', 7);
  assert.equal(outOfRange.action, 'invalid');
  assert.match(outOfRange.message, /9/);
  assert.match(outOfRange.message, /1-7/);

  const nonNumber = parseToggleInput('x', 7);
  assert.equal(nonNumber.action, 'invalid');
  assert.match(nonNumber.message, /x/);
  assert.match(nonNumber.message, /1-7/);
});

/** Feed scripted lines whenever the prompt writes a question ending in a space. */
function scripted(lines) {
  const input = new PassThrough();
  let text = '';
  const output = {
    isTTY: false,
    write(chunk) {
      const s = String(chunk);
      text += s;
      if (s.endsWith(' ')) {
        const next = lines.shift() ?? '';
        queueMicrotask(() => input.write(`${next}\n`));
      }
      return true;
    },
  };
  const ask = createPrompt({ input, output });
  return { ask, text: () => text };
}

test('toggle prints a numbered checklist, re-asks after invalid input, and returns selections', async () => {
  const { ask, text } = scripted(['2', 'x', '']);
  const result = await ask.toggle('Skills', [
    { name: 'alpha', description: 'first skill', selected: true },
    { name: 'beta', description: 'second skill', selected: false },
  ]);
  assert.deepEqual(result, [true, true]);

  const out = text();
  assert.match(out, /Skills \(1\/2 selected\)/);
  assert.ok(out.includes('  1 [x] alpha   first skill'));
  assert.ok(out.includes('  2 [ ] beta   second skill'));
  assert.ok(out.includes('  2 [x] beta   second skill'));
  assert.match(out, /Skills \(2\/2 selected\)/);
  assert.match(out, /"x"/);
  assert.match(out, /1-2/);
  ask.close();
});

test('toggle accepts a and n before accepting an empty line', async () => {
  const { ask } = scripted(['n', 'a', '']);
  const result = await ask.toggle('Rules', [
    { name: 'one', description: 'first', selected: true },
    { name: 'two', description: 'second', selected: false },
  ]);
  assert.deepEqual(result, [true, true]);
  ask.close();
});

test('choose returns the default index on Enter', async () => {
  const { ask, text } = scripted(['']);
  assert.equal(await ask.choose('Scope?', ['project', 'global'], 1), 1);
  assert.ok(text().includes('  1) project'));
  assert.ok(text().includes('  2) global'));
  ask.close();
});

test('choose returns the explicit option and re-asks on an invalid answer', async () => {
  const { ask, text } = scripted(['9', '2']);
  assert.equal(await ask.choose('Scope?', ['project', 'global'], 0), 1);
  assert.match(text(), /out of range/);
  ask.close();
});

test('confirm defaults on Enter and accepts y/yes/n/no in any case', async () => {
  const cases = [
    ['', true, true],
    ['', false, false],
    ['y', false, true],
    ['YES', false, true],
    ['n', true, false],
    ['No', true, false],
  ];
  for (const [answer, defaultYes, expected] of cases) {
    const { ask, text } = scripted([answer]);
    assert.equal(await ask.confirm('Proceed?', defaultYes), expected, `answer ${JSON.stringify(answer)}`);
    assert.ok(text().includes(defaultYes ? '[Y/n]' : '[y/N]'));
    ask.close();
  }
});

test('confirm re-asks after an invalid answer', async () => {
  const { ask, text } = scripted(['maybe', 'n']);
  assert.equal(await ask.confirm('Proceed?', true), false);
  assert.match(text(), /yes or no/);
  ask.close();
});

test('info prints its text', () => {
  const { ask, text } = scripted([]);
  ask.info('hello there');
  assert.match(text(), /hello there\n/);
  ask.close();
});
