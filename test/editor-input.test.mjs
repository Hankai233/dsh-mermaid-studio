import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

async function load() {
  const context = vm.createContext({ __MMS__: {} });
  for (const name of ['editor-input', 'styles']) {
    vm.runInContext(await readFile(new URL(`../src/client/${name}.js`, import.meta.url), 'utf8'), context);
  }
  return context.__MMS__;
}

test('syntax highlighting preserves every source character and keeps comments/strings intact', async () => {
  const { editorInput } = await load();
  const source = 'flowchart LR\n%% classDef --> 12\n  A["if --> <script>"] --> B\n  classDef node stroke-width:2\n';
  const tokens = Array.from(editorInput.tokenize(source));
  assert.equal(tokens.map(token => token.text).join(''), source);
  assert.ok(tokens.some(token => token.kind === 'keyword' && token.text === 'flowchart'));
  assert.ok(tokens.some(token => token.kind === 'comment' && token.text === '%% classDef --> 12'));
  assert.ok(tokens.some(token => token.kind === 'string' && token.text === '"if --> <script>"'));
  assert.ok(tokens.some(token => token.kind === 'operator' && token.text === '-->'));
  assert.ok(tokens.some(token => token.kind === 'number' && token.text === '2'));
});

test('completion suggests diagram types and context-specific keywords without intrusive label hints', async () => {
  const { editorInput } = await load();
  assert.equal(editorInput.completions('flow', 4, false).matches[0], 'flowchart');
  assert.equal(editorInput.completions('sequenceDiagram\n  par', 21, false).matches[0], 'participant');
  const flow = 'flowchart LR\n  sub';
  assert.equal(editorInput.completions(flow, flow.length, false).matches[0], 'subgraph');
  const label = 'flowchart LR\n A[part';
  assert.equal(editorInput.completions(label, label.length, false), null);
  assert.equal(editorInput.completions('f', 1, false), null);
  assert.ok(editorInput.completions('', 0, true).matches.includes('flowchart'));
});

test('completion replaces the full partial keyword at the cursor, not nearby source', async () => {
  const { editorInput } = await load();
  const source = 'flowchart LR\n  subgr\nend';
  const caret = source.indexOf('subgr') + 3;
  const suggestion = editorInput.completions(source, caret, false);
  assert.equal(source.slice(suggestion.start, suggestion.end), 'subgr');
  assert.equal(source.slice(0, suggestion.start) + suggestion.matches[0] + source.slice(suggestion.end),
    'flowchart LR\n  subgraph\nend');
});

test('all source layers share DSH code-font and non-wrapping line layout', async () => {
  const { styles } = await load();
  assert.match(styles.CSS, /\.mms-editor-code\{[^}]*font:13px\/1\.5 var\(--ds-font-family-code,ui-monospace,monospace\)/);
  assert.match(styles.CSS, /\.mms-editor-code :is\(\.mms-editor-numbers,\.mms-editor-mirror,\.mms-editor-input\)\{[^}]*font:inherit;[^}]*white-space:pre/);
});
