import readline from 'node:readline/promises';

/**
 * Parse a checklist answer: numbers to toggle (1-based, whitespace- or comma-separated),
 * "a" for all, "n" for none, or an empty line to accept.
 */
export function parseToggleInput(line, count) {
  const trimmed = String(line).trim();
  const lower = trimmed.toLowerCase();
  const range = `1-${count}`;

  if (trimmed === '') return { action: 'done' };
  if (lower === 'a') return { action: 'all' };
  if (lower === 'n') return { action: 'none' };

  const indexes = [];
  for (const token of trimmed.split(/[\s,]+/).filter(Boolean)) {
    if (!/^\d+$/.test(token)) {
      return {
        action: 'invalid',
        message: `"${token}" is not a number; enter numbers ${range}, "a" for all, "n" for none, or Enter to accept`,
      };
    }
    const n = Number(token);
    if (n < 1 || n > count) {
      return {
        action: 'invalid',
        message: `"${token}" is out of range; enter numbers ${range}, "a" for all, "n" for none, or Enter to accept`,
      };
    }
    if (!indexes.includes(n)) indexes.push(n);
  }
  return { action: 'toggle', indexes };
}

/** Interactive question interface backed by readline/promises. */
export function createPrompt({ input, output }) {
  const rl = readline.createInterface({
    input,
    output,
    terminal: Boolean(input.isTTY && output.isTTY),
    crlfDelay: Infinity,
  });
  const say = (text) => output.write(`${text}\n`);

  async function choose(question, options, defaultIndex = 0) {
    say(question);
    options.forEach((option, i) => say(`  ${i + 1}) ${option}`));
    while (true) {
      const answer = (await rl.question(`Choose 1-${options.length} [${defaultIndex + 1}]: `)).trim();
      if (answer === '') return defaultIndex;
      if (/^\d+$/.test(answer)) {
        const n = Number(answer);
        if (n >= 1 && n <= options.length) return n - 1;
        say(`"${answer}" is out of range; choose 1-${options.length}.`);
      } else {
        say(`"${answer}" is not a number; choose 1-${options.length}.`);
      }
    }
  }

  async function confirm(question, defaultYes = true) {
    const hint = defaultYes ? '[Y/n]' : '[y/N]';
    while (true) {
      const answer = (await rl.question(`${question} ${hint} `)).trim().toLowerCase();
      if (answer === '') return defaultYes;
      if (answer === 'y' || answer === 'yes') return true;
      if (answer === 'n' || answer === 'no') return false;
      say('Please answer yes or no.');
    }
  }

  async function toggle(title, items) {
    if (items.length === 0) return [];
    const selected = items.map((item) => Boolean(item.selected));
    const count = items.length;

    while (true) {
      say(`${title} (${selected.filter(Boolean).length}/${count} selected)`);
      items.forEach((item, i) => {
        const description = item.description ? `   ${item.description}` : '';
        say(`  ${i + 1} [${selected[i] ? 'x' : ' '}] ${item.name}${description}`);
      });
      const answer = await rl.question('Toggle numbers, "a" for all, "n" for none, or Enter to accept: ');
      const parsed = parseToggleInput(answer, count);
      if (parsed.action === 'done') return selected;
      if (parsed.action === 'all') {
        selected.fill(true);
      } else if (parsed.action === 'none') {
        selected.fill(false);
      } else if (parsed.action === 'invalid') {
        say(parsed.message);
      } else {
        for (const n of parsed.indexes) selected[n - 1] = !selected[n - 1];
      }
    }
  }

  function info(text) {
    say(text);
  }

  return {
    choose,
    confirm,
    toggle,
    info,
    close() {
      rl.close();
    },
  };
}
