import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const sandbox = vm.createContext({});
vm.runInContext(await readFile(new URL('../src/client/cost.js', import.meta.url), 'utf8'), sandbox);
const observer = () => sandbox.__MMS__.createCostObserver(() => 0);

test('counts chained and labelled Chinese edges without reading arrows in labels and directives', () => {
  const { estimateCost } = observer();
  const source = `---
title: 中文
---
%%{init: {"theme": "plain", "other": "Z-->Q"}}%%
graph TD
subgraph 集合
  开始["节点 \\"带引号\\" --> 假节点"] -->|箭头 ==>| 中间 --> 结束{需要判断}
  linkStyle 0 stroke:#000
  %% 假节点 --> 假终点
end`;
  const result = estimateCost(source, 'a', '11');
  assert.equal(result.type, 'flowchart');
  assert.equal(result.nodes, 3);
  assert.equal(result.edges, 2);
  assert.equal(result.depth, 1);
  assert.equal(result.tier, 'light');
  assert.ok(result.labelMax > 10);
});

test('distinguishes dense edges from long labels and treats ambiguous syntax conservatively', () => {
  const { estimateCost } = observer();
  const sparse = 'graph TD; A["' + '字'.repeat(1000) + '"]-->B';
  const dense = 'graph TD; ' + Array(121).fill('A-->B').join(';');
  assert.equal(estimateCost(sparse, 'a', '11').tier, 'light');
  assert.equal(estimateCost(dense, 'b', '11').tier, 'heavy');
  assert.equal(estimateCost('flowchart TD\nA & B --> C', 'c', '11').tier, 'unknown');
  assert.equal(estimateCost('flowchart TD\nA["' + '字'.repeat(49980), 'd', '11').tier, 'unknown');
  assert.equal(estimateCost('stateDiagram-v2\nA --> B', 'e', '11').type, 'other');
});

test('counts sequence messages, implicit participants and nested blocks', () => {
  const { estimateCost } = observer();
  const result = estimateCost('sequenceDiagram\nactor A as 中文\nalt yes\nloop every\nA->>B: hello --> world\nB-->>A: ok\nend\nend', 's', '11');
  assert.equal(result.type, 'sequence');
  assert.equal(result.nodes, 2);
  assert.equal(result.edges, 2);
  assert.equal(result.depth, 2);
  assert.equal(result.tier, 'medium');
});

test('reports timings from earlier warm layouts, raises risk only, and keeps samples anonymous', () => {
  const cost = observer();
  const source = 'flowchart TD\nInternalName --> OtherName';
  const first = cost.estimateCost(source, 'private-revision', '11');
  cost.observe(first, 'ready', 990, true, false);
  cost.observe(first, 'error', 2000, false, false);
  for (const ms of [9, 152, 160, 190]) cost.observe(first, 'ready', ms, false, false);
  assert.equal(cost.estimateCost(source, 'private-revision', '11').predictedMs, undefined);
  cost.observe(first, 'ready', 170, false, false);
  const calibrated = cost.estimateCost(source, 'private-revision', '11');
  assert.equal(calibrated.tier, 'heavy');
  assert.equal(calibrated.predictedMs, 160);
  cost.observe(calibrated, 'timeout');
  assert.equal(cost.estimateCost(source, 'private-revision', '11').backgroundTimedOut, true);
  assert.equal(cost.estimateCost(source, 'later-revision', '12').tier, 'light');
  for (let i = 0; i < 300; i++) cost.observe(calibrated, 'ready', 1, false, false);
  assert.equal(cost.samples.length, 256);
  const serialized = JSON.stringify(cost.samples);
  assert.doesNotMatch(serialized, /InternalName|OtherName|private-revision/);
  const heavy = 'flowchart TD\n' + Array(121).fill('A-->B').join('\n');
  const heavyEstimate = cost.estimateCost(heavy, 'dense', '11');
  for (let i = 0; i < 5; i++) cost.observe(heavyEstimate, 'ready', 2, false, false);
  assert.equal(cost.estimateCost(heavy, 'dense', '11').tier, 'heavy');
});
