import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const context = vm.createContext({});
for (const name of ['palette', 'viewport', 'diagram', 'card']) {
  const path = new URL(`../src/client/${name}.js`, import.meta.url);
  vm.runInContext(await readFile(path, 'utf8'), context);
}
const { inlineLayout, flowInternals } = context.__MMS__;
const { flowColors, flowRole, flowHints, flowEndpoints, bareId, clusterGroup, verticalSource, preferVertical } = flowInternals;

test('inline fit contains tall and wide diagrams with padding', () => {
  for (const width of [290, 640, 960, 1800]) {
    for (const [w, h] of [[1580, 158], [338, 879], [130, 50], [1100, 16900]]) {
      const { scale, height } = inlineLayout(width, { w, h });
      assert(scale > 0 && scale <= 1 && height <= 8184);
      assert(scale * w <= width - 23.99 && scale * h <= height - 23.99);
    }
  }
});

test('LR layout has hysteresis and only changes a simple flowchart header', () => {
  const wide = { w: 1580, h: 158 };
  assert(preferVertical(640, wide, false));
  assert(!preferVertical(1800, wide, true));
  assert(preferVertical(1290, wide, true));
  assert(!preferVertical(1290, wide, false));
  assert.equal(verticalSource('%% note\ngraph LR;A-->B'), '%% note\ngraph TD;A-->B');
  // mermaid 11 allows a YAML frontmatter block before the diagram: it is kept
  // verbatim and only the body is rewritten.
  assert.equal(verticalSource('---\ntitle: 实验\n---\nflowchart LR\n A-->B'), '---\ntitle: 实验\n---\nflowchart TD\n A-->B');
  assert.equal(verticalSource('---\ntitle: 实验\n---\nflowchart TD\n A-->B'), '---\ntitle: 实验\n---\nflowchart TD\n A-->B');
  for (const source of ['flowchart TD\nA-->B', 'sequenceDiagram\nA->>B: LR', 'flowchart LR\n subgraph A\n end']) {
    assert.equal(verticalSource(source), source);
  }
});

test('label semantics take precedence over connections and groups', () => {
  const cases = { 配置: 'input', 训练运行: 'work', 训练日志: 'aux', 分片检验: 'check', 评分记录: 'output',
    下一轮实验: 'end', 日志输出: 'output', 'Training failed': 'error', Validation: 'check' };
  for (const [label, expected] of Object.entries(cases)) {
    assert.equal(flowRole(label, 2, 1, false, 'work'), expected, label);
  }
  assert.equal(flowRole('X', 1, 2, false), 'check');
  assert.equal(flowRole('Y', 1, 1, false, 'input'), 'input');
  assert.equal(flowRole('Z', 2, 1, false), 'output');
});

test('recognise explicit styles, groups and edge IDs with underscores', () => {
  const hints = flowHints('graph TD\nsubgraph G\n A-->B\nend\nstyle A fill:red;class B,C tag;classDef tag fill:blue;classDef default color:red');
  assert.deepEqual([...hints.custom], ['A', 'B', 'C']);
  assert.deepEqual([...hints.classes], ['tag', 'default']);
  assert.equal(hints.groups.get('A'), 'input');
  assert.deepEqual([...flowEndpoints('L_a_1_b_2_0', '', new Set(['a_1', 'b_2']))], ['a_1', 'b_2']);
});

test('node and cluster ids lose mermaid\u2019s diagram prefix', () => {
  assert.equal(bareId('flowchart-A-1'), 'A');
  assert.equal(bareId('flowchart-node_1-12'), 'node_1');
  assert.equal(bareId('flowchart-sg1'), 'sg1');
  assert.equal(bareId('sg1'), 'sg1');
  assert.equal(bareId(''), '');
  assert.equal(bareId(undefined), '');
});

test('a cluster finds its group through its own id or the nodes it holds', () => {
  const hints = flowHints('graph TD\nsubgraph sg1\n A-->B\nend');
  // mermaid renders the cluster as `<g id="flowchart-sg1">`; the hint is keyed `sg1`.
  assert.equal(clusterGroup(['flowchart-sg1'], hints), 'input');
  assert.equal(clusterGroup(['sg1'], hints), 'input');
  // An id mermaid changed shape still resolves through a node inside the cluster.
  assert.equal(clusterGroup(['flowchart-unknown-0', 'flowchart-A-1'], hints), 'input');
  assert.equal(clusterGroup(['flowchart-unknown-0'], hints), null);
  assert.equal(clusterGroup([], hints), null);
});

test('a too-tall diagram keeps its scale, caps the card and scrolls', () => {
  const tall = inlineLayout(640, { w: 338, h: 1800 }, 420);
  assert.equal(tall.clipped, true);
  assert.equal(tall.height, 420);
  assert.equal(tall.scrollHeight, 1824);
  assert.equal(tall.scale, 1);
  // No ceiling (no window) and a ceiling above the natural height both keep the old shape.
  assert.equal(inlineLayout(640, { w: 338, h: 1800 }, 0).clipped, false);
  assert.equal(inlineLayout(640, { w: 338, h: 1800 }, 4000).clipped, false);
  assert.equal(inlineLayout(640, { w: 338, h: 1800 }, 4000).height, 1824);
});

function luminance(hex) {
  return hex.slice(1).match(/../g).reduce((sum, value, i) => {
    const x = parseInt(value, 16) / 255;
    const linear = x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    return sum + [0.2126, 0.7152, 0.0722][i] * linear;
  }, 0);
}

test('both palettes keep text and outline contrast against node fills', () => {
  for (const theme of Object.values(flowColors)) {
    for (const [fill, border, text] of Object.values(theme)) {
      for (const [color, minimum] of [[border, 3], [text, 4.5]]) {
        const x = luminance(fill) + 0.05, y = luminance(color) + 0.05;
        assert(Math.max(x / y, y / x) >= minimum);
      }
    }
  }
});
