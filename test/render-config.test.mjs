/**
 * Cache identity must cover what the renderer actually does:
 *  - the full baseConfig (line colour, spacing, maxEdges, ...), not just a marker;
 *  - the font the diagram really renders with (flowcharts override the host family);
 *  - a pipeline version bumped when post-render algorithms change.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHUNKS = path.join(HERE, '..', 'src', 'client');

async function load() {
  const sandbox = { console, TextEncoder, Math, Date, JSON };
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);
  for (const name of ['config.js', 'key.js', 'render.js']) {
    vm.runInContext(await readFile(path.join(CHUNKS, name), 'utf8'), context, { filename: name });
  }
  return context.__MMS__;
}

const BASE = {
  mermaidVersion: '11.17.2',
  theme: 'default',
  scopeHash: 'deadbeef',
  themeRevision: 'default@font',
  fontCode: 'font',
  renderConfig: 'cfg',
  source: 'flowchart TD\n A --> B'
};

test('configToken covers the whole baseConfig and changes with every appearance input', async () => {
  const MMS = await load();
  const { configToken, effectiveFontFamily, FLOWCHART_FONT } = MMS.renderConfig;
  const light = configToken('default', effectiveFontFamily('flowchart TD\n A --> B', 'HostMono'));
  assert.ok(light.includes('maxEdges=2000'));
  assert.ok(light.includes('maxTextSize=' + MMS.CONFIG.MAX_SOURCE_CHARS));
  assert.ok(light.includes('flowchart=nodeSpacing32,rankSpacing32,padding14'));
  assert.ok(light.includes('themeLineColor=none'));
  assert.ok(light.includes('font=' + FLOWCHART_FONT));
  assert.notEqual(light, configToken('dark', effectiveFontFamily('flowchart TD\n A --> B', 'HostMono')));
  assert.ok(configToken('dark', FLOWCHART_FONT).includes('themeLineColor=#b6c6d9'));
  assert.notEqual(light, configToken('default', 'OtherFont'));
});

test('flowchart font identity ignores the host font; other diagrams key on it', async () => {
  const MMS = await load();
  const { effectiveFontFamily, FLOWCHART_FONT } = MMS.renderConfig;
  assert.equal(effectiveFontFamily('flowchart LR\n A --> B', 'HostA'), FLOWCHART_FONT);
  assert.equal(effectiveFontFamily('flowchart LR\n A --> B', 'HostB'), FLOWCHART_FONT);
  assert.equal(effectiveFontFamily('graph TD\n A --> B', 'HostA'), FLOWCHART_FONT);
  assert.equal(effectiveFontFamily('sequenceDiagram\n A->>B: hi', 'HostA'), 'HostA');
  assert.equal(effectiveFontFamily('sequenceDiagram\n A->>B: hi', 'HostB'), 'HostB');
  assert.equal(effectiveFontFamily('%% note\nstateDiagram-v2\n A --> B', 'HostA'), 'HostA', 'comments before the type still work');
});

test('PIPELINE_VERSION is part of the cache key', async () => {
  const MMS = await load();
  const before = MMS.key.buildKey(BASE);
  const original = MMS.CONFIG.PIPELINE_VERSION;
  MMS.CONFIG.PIPELINE_VERSION = original + 1;
  const after = MMS.key.buildKey(BASE);
  MMS.CONFIG.PIPELINE_VERSION = original;
  assert.notEqual(before, after, 'bumping the post-render pipeline version invalidates old keys');
  assert.ok(MMS.key.debugKey(BASE).parts.includes('pipe:' + original));
});
