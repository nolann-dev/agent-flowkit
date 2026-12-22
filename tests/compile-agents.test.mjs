import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFrontmatter } from '../src/frontmatter.mjs';
import { yamlFrontmatter } from '../src/compile/yaml.mjs';
import { tomlString } from '../src/compile/toml.mjs';
import { claudeAgent, codexAgent, geminiAgent, opencodeAgent } from '../src/compile/agents.mjs';

const DESCRIPTION = 'Fixture agent with "quotes" and a C:\\temp path.';
const BODY = [
  '# Demo agent',
  '',
  "Keeps ''' literal, \"\"\" basic, and a backslash \\ exactly.",
  'It also includes a fenced code block:',
  '',
  '```js',
  'const greeting = "hello";',
  'console.log(greeting);',
  '```',
  '',
].join('\n');
// Agent bodies start with a newline after the canonical frontmatter.
const agent = { name: 'demo-agent', description: DESCRIPTION, body: `\n${BODY}` };
const BASIC_BODY = BODY.replace(/\\/g, '\\\\').replace(/"""/g, '\\"\\"\\"');

function yamlValue(raw) {
  if (typeof raw !== 'string') return raw;
  if (raw.startsWith('[') || raw === 'true' || raw === 'false' || /^-?\d/.test(raw)) return JSON.parse(raw);
  return raw;
}

function parseYaml(text) {
  const fm = parseFrontmatter(text);
  assert.equal(fm.ok, true);
  return fm;
}

/** Test-only reader for the TOML fields these compilers emit. */
function readToml(text) {
  const out = {};
  let i = 0;
  const skipNewline = () => {
    if (text[i] === '\n') i++;
  };
  while (i < text.length) {
    if (text[i] === '\n') { i++; continue; }
    const eq = text.indexOf(' = ', i);
    assert.notEqual(eq, -1, `expected an assignment at offset ${i}`);
    const key = text.slice(i, eq);
    let j = eq + 3;
    if (text.startsWith("'''", j)) {
      j += 3;
      if (text[j] === '\r' && text[j + 1] === '\n') j += 2;
      else if (text[j] === '\n') j += 1;
      const end = text.indexOf("'''", j);
      assert.notEqual(end, -1, `unterminated literal string for ${key}`);
      out[key] = text.slice(j, end);
      i = end + 3;
    } else if (text.startsWith('"""', j)) {
      j += 3;
      if (text[j] === '\r' && text[j + 1] === '\n') j += 2;
      else if (text[j] === '\n') j += 1;
      let value = '';
      for (;;) {
        assert.ok(j < text.length, `unterminated basic string for ${key}`);
        if (text.startsWith('"""', j)) { j += 3; break; }
        const ch = text[j];
        if (ch !== '\\') { value += ch; j++; continue; }
        const next = text[j + 1];
        const escapes = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\' };
        assert.ok(next in escapes, `unsupported escape \\${next} for ${key}`);
        value += escapes[next];
        j += 2;
      }
      out[key] = value;
      i = j;
    } else if (text[j] === '"') {
      let k = j + 1;
      while (text[k] !== '"') {
        if (text[k] === '\\') k++;
        k++;
      }
      out[key] = JSON.parse(text.slice(j, k + 1));
      i = k + 1;
    } else {
      assert.fail(`unsupported TOML value for ${key}`);
    }
    skipNewline();
  }
  return out;
}

test('yamlFrontmatter quotes strings, lists strings in flow style, and leaves scalars bare', () => {
  assert.equal(
    yamlFrontmatter([['name', 'demo'], ['tools', ['Bash', 'Read']], ['temperature', 0.2], ['hidden', true]]),
    '---\nname: "demo"\ntools: ["Bash", "Read"]\ntemperature: 0.2\nhidden: true\n---\n',
  );
  assert.equal(
    yamlFrontmatter([['description', DESCRIPTION]]),
    `---\ndescription: ${JSON.stringify(DESCRIPTION)}\n---\n`,
  );
});

test('tomlString emits basic single-line strings, literal blocks, and escaped basic blocks', () => {
  assert.equal(tomlString('gpt-5'), '"gpt-5"');
  assert.equal(tomlString('a "quote" and a \\ slash'), `"a \\"quote\\" and a \\\\ slash"`);
  assert.equal(tomlString('line one\nline two\n'), "'''\nline one\nline two\n'''");
  const tricky = "first ''' line\nsecond \"\"\" and a \\ slash\n";
  assert.equal(tomlString(tricky), '"""\nfirst \'\'\' line\nsecond \\"\\"\\" and a \\\\ slash\n"""');
});

test('claudeAgent emits golden output without meta', () => {
  assert.equal(
    claudeAgent(agent),
    `---\nname: "demo-agent"\ndescription: ${JSON.stringify(DESCRIPTION)}\n---\n\n${BODY}`,
  );
});

test('claudeAgent emits meta in the fixed key order', () => {
  const meta = {
    claude: { effort: 'high', permissionMode: 'acceptEdits', color: 'blue', tools: ['Bash', 'Read'], model: 'sonnet' },
  };
  const out = claudeAgent(agent, meta);
  assert.equal(
    out,
    `---\nname: "demo-agent"\ndescription: ${JSON.stringify(DESCRIPTION)}\ntools: ["Bash", "Read"]\nmodel: "sonnet"\ncolor: "blue"\npermissionMode: "acceptEdits"\neffort: "high"\n---\n\n${BODY}`,
  );
  const fm = parseYaml(out);
  assert.deepEqual(fm.keys, ['name', 'description', 'tools', 'model', 'color', 'permissionMode', 'effort']);
  assert.equal(fm.data.name, 'demo-agent');
  assert.equal(fm.data.description, DESCRIPTION);
  assert.deepEqual(JSON.parse(fm.data.tools), meta.claude.tools);
  assert.equal(fm.data.model, 'sonnet');
  assert.equal(fm.data.color, 'blue');
  assert.equal(fm.data.permissionMode, 'acceptEdits');
  assert.equal(fm.data.effort, 'high');
  assert.equal(fm.body, `\n${BODY}`);
});

test('claudeAgent re-parses without meta and ignores other targets', () => {
  const out = claudeAgent(agent, { codex: { model: 'gpt-5' } });
  const fm = parseYaml(out);
  assert.deepEqual(fm.keys, ['name', 'description']);
  assert.equal(fm.data.name, 'demo-agent');
  assert.equal(fm.data.description, DESCRIPTION);
  assert.equal(fm.body, `\n${BODY}`);
});

test('geminiAgent emits golden output and re-parses with typed scalars', () => {
  const meta = { gemini: { max_turns: 12, tools: ['Read', 'Bash'], temperature: 0.2, model: 'gemini-2.5-pro' } };
  const out = geminiAgent(agent, meta);
  assert.equal(
    out,
    `---\nname: "demo-agent"\ndescription: ${JSON.stringify(DESCRIPTION)}\ntools: ["Read", "Bash"]\nmodel: "gemini-2.5-pro"\ntemperature: 0.2\nmax_turns: 12\n---\n\n${BODY}`,
  );
  const fm = parseYaml(out);
  assert.deepEqual(fm.keys, ['name', 'description', 'tools', 'model', 'temperature', 'max_turns']);
  assert.deepEqual(JSON.parse(fm.data.tools), meta.gemini.tools);
  assert.equal(yamlValue(fm.data.model), 'gemini-2.5-pro');
  assert.equal(yamlValue(fm.data.temperature), 0.2);
  assert.equal(yamlValue(fm.data.max_turns), 12);
  assert.equal(fm.body, `\n${BODY}`);
  assert.equal(geminiAgent(agent), `---\nname: "demo-agent"\ndescription: ${JSON.stringify(DESCRIPTION)}\n---\n\n${BODY}`);
});

test('opencodeAgent emits mode subagent, no name, and re-parses', () => {
  const meta = { opencode: { steps: 20, hidden: true, color: '#7dd3fc', model: 'anthropic/claude-sonnet-4' } };
  const out = opencodeAgent(agent, meta);
  assert.equal(
    out,
    `---\ndescription: ${JSON.stringify(DESCRIPTION)}\nmode: "subagent"\nmodel: "anthropic/claude-sonnet-4"\ncolor: "#7dd3fc"\nhidden: true\nsteps: 20\n---\n\n${BODY}`,
  );
  const fm = parseYaml(out);
  assert.deepEqual(fm.keys, ['description', 'mode', 'model', 'color', 'hidden', 'steps']);
  assert.equal(fm.data.description, DESCRIPTION);
  assert.equal(fm.data.mode, 'subagent');
  assert.equal(fm.data.model, 'anthropic/claude-sonnet-4');
  assert.equal(fm.data.color, '#7dd3fc');
  assert.equal(yamlValue(fm.data.hidden), true);
  assert.equal(yamlValue(fm.data.steps), 20);
  assert.equal(fm.body, `\n${BODY}`);
  assert.equal(opencodeAgent(agent), `---\ndescription: ${JSON.stringify(DESCRIPTION)}\nmode: "subagent"\n---\n\n${BODY}`);
});

test('codexAgent emits golden TOML without meta', () => {
  assert.equal(
    codexAgent(agent),
    `name = "demo-agent"\ndescription = ${JSON.stringify(DESCRIPTION)}\ndeveloper_instructions = """\n${BASIC_BODY}"""\n`,
  );
});

test('codexAgent golden output with meta, parsed back by the test-only reader', () => {
  const meta = { codex: { model_reasoning_effort: 'high', model: 'gpt-5' } };
  const out = codexAgent(agent, meta);
  assert.equal(
    out,
    `name = "demo-agent"\ndescription = ${JSON.stringify(DESCRIPTION)}\nmodel = "gpt-5"\nmodel_reasoning_effort = "high"\ndeveloper_instructions = """\n${BASIC_BODY}"""\n`,
  );
  assert.deepEqual(readToml(out), {
    name: 'demo-agent',
    description: DESCRIPTION,
    model: 'gpt-5',
    model_reasoning_effort: 'high',
    developer_instructions: BODY,
  });
  assert.deepEqual(readToml(codexAgent(agent)), {
    name: 'demo-agent',
    description: DESCRIPTION,
    developer_instructions: BODY,
  });
  assert.deepEqual(Object.keys(readToml(out)), ['name', 'description', 'model', 'model_reasoning_effort', 'developer_instructions']);
});

test('codexAgent uses a literal block when the body has no triple single quotes', () => {
  const simple = { ...agent, body: '\n# Simple\n\n```sh\necho \"hi\"\n```\n' };
  const out = codexAgent(simple);
  assert.match(out, /developer_instructions = '''\n# Simple\n/);
  assert.deepEqual(readToml(out).developer_instructions, '# Simple\n\n```sh\necho "hi"\n```\n');
});

test('compilers trim leading body newlines and emit exactly one trailing newline', () => {
  const messy = { ...agent, body: '\n\n\n# Body\n\n\n' };
  assert.equal(claudeAgent(messy), `---\nname: "demo-agent"\ndescription: ${JSON.stringify(DESCRIPTION)}\n---\n\n# Body\n`);
  assert.equal(geminiAgent(messy), `---\nname: "demo-agent"\ndescription: ${JSON.stringify(DESCRIPTION)}\n---\n\n# Body\n`);
  assert.equal(opencodeAgent(messy), `---\ndescription: ${JSON.stringify(DESCRIPTION)}\nmode: "subagent"\n---\n\n# Body\n`);
  assert.equal(codexAgent(messy), 'name = "demo-agent"\ndescription = ' + JSON.stringify(DESCRIPTION) + "\ndeveloper_instructions = '''\n# Body\n'''\n");
});
