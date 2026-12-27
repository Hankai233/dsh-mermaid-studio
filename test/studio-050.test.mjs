import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

async function load(options = {}) {
  const state = new Map();
  const events = new Map();
  const runtime = vm.createContext({
    localStorage: {
      getItem: (key) => state.get(key) ?? null,
      setItem: (key, value) => state.set(key, value),
      removeItem: (key) => state.delete(key)
    },
    addEventListener: (name, callback) => events.set(name, callback),
    removeEventListener: (name) => events.delete(name),
    ...options
  });
  for (const name of ['palette', 'config', 'fence', 'repair', 'diagram', 'reading']) {
    vm.runInContext(await readFile(new URL(`../src/client/${name}.js`, import.meta.url), 'utf8'), runtime);
  }
  return { runtime, api: runtime.__MMS__, state, events };
}

test('node matches rank exact names, prefixes, substrings and ordered characters without merging duplicates', async () => {
  const { api } = await load();
  const names = ['新订单', '订货单', '订单服务', '订单', '订单', '[定单]', 'ＡＢ', 'A\\B'];
  const rows = names.map((name, id) => ({ id, text: api.diagram.normalize(name) }));
  const ids = (query) => Array.from(api.diagram.matchNodes(rows, query), (row) => row.id);
  assert.deepEqual(ids('订单'), [3, 4, 2, 0, 1]);
  assert.deepEqual(ids('ab'), [6, 7]);
  assert.deepEqual(ids('['), [5]);
  assert.deepEqual(ids('\\'), [7]);
  assert.deepEqual(ids(''), []);
  const root = { id: 'mms-copy-3' };
  assert.equal(api.diagram.bareId(api.diagram.localId(root, 'mms-copy-3-flowchart-service-1-5')), 'service-1');
  const idsByName = new Set(['a', 'b_c', 'a_b', 'c']);
  assert.equal(api.diagram.endpoints('L_a_b_c_0', 'flowchart-link', idsByName), null);
  assert.deepEqual(Array.from(api.diagram.endpoints('L_a_b_c_0', 'flowchart-link LS-a LE-b_c', idsByName)), ['a', 'b_c']);
});

test('minimap projects the clipped view through scaled content coordinates', async () => {
  const { api } = await load();
  const state = { w: 2000, h: 1000, vw: 800, vh: 400, s: 1, x: -600, y: -300 };
  const view = api.reading.visibleRect(state);
  assert.deepEqual({ ...view }, { x: 600, y: 300, w: 800, h: 400 });
  const map = api.reading.mapLayout(state);
  assert.ok(Math.abs((map.x + view.x * map.k - map.x) / map.k - view.x) < 1);
  assert.equal(api.reading.mapLayout({ w: 0, h: 1, s: 1 }), null);
  assert.deepEqual({ ...api.reading.visibleRect({ ...state, x: 200, y: 300, s: 0.1 }) },
    { x: 0, y: 0, w: 2000, h: 1000 });
});

test('repair keeps exact source bytes outside a unique single label and refuses ambiguous locations', async () => {
  const { api } = await load();
  const raw = '\uFEFF\r\n---\r\ntitle: Demo\r\n---\r\n%% note\r\nflowchart TD\r\n A[服务(v2)] --> B \r\n';
  const source = api.fence.stripGovernanceKeys(raw).source;
  const parsed = api.repair.classify({ message: 'Parse error on line 2:', hash: { token: 'PS', text: '(', loc: {} } }, source);
  const located = api.repair.locate(parsed, raw);
  assert.equal(located.line, 7);
  assert.equal(located.candidate.text, raw.replace('[服务(v2)]', '["服务(v2)"]'));
  assert.equal(api.repair.locate(parsed, raw + ' A[服务(v2)] --> B').candidate, null);
  const multi = 'flowchart TD\n A[服务(v2)] --> B[备份(v2)]';
  assert.equal(api.repair.locate({ ...parsed, source: multi }, multi).candidate, null);
  assert.equal(api.repair.classify(new Error('layout failed'), source), null);
});

test('preferences validate fields independently, observe storage updates and respect explicit host values', async () => {
  const { api, state, events } = await load({ __DSH_MMS_CONFIG__: { explicit: ['cacheMB'], cacheEnabled: true, cacheMB: 64 } });
  state.set('mms:config:cacheEnabled', 'false');
  state.set('mms:preferences', JSON.stringify({ schema: 1, values: { theme: 'dark', fontSize: 99, cacheMB: 16 } }));
  const config = api.resolveConfig();
  const preferences = api.createPreferences(config);
  assert.equal(config.cacheEnabled, false);
  assert.equal(config.theme, 'dark');
  assert.equal(config.fontSize, 0);
  assert.equal(config.cacheMB, 64);
  assert.equal(preferences.sources.cacheMB, '宿主');
  assert.equal(preferences.set('cacheMB', 32), false);
  assert.equal(preferences.set('fontSize', 18), true);
  assert.equal(config.fontSize, 18);
  state.set('mms:preferences', JSON.stringify({ schema: 1, values: { fontSize: 20, highlight: false } }));
  events.get('storage')({ key: 'mms:preferences' });
  assert.equal(config.highlight, false);
  assert.equal(config.fontSize, 20);
  preferences.reset();
  assert.equal(config.cacheEnabled, true);
  assert.equal(config.cacheMB, 64);
  preferences.dispose();
  assert.equal(events.has('storage'), false);
});

test('denied storage leaves the preference usable for this window', async () => {
  const { api } = await load({ localStorage: { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } } });
  const config = api.resolveConfig();
  const preferences = api.createPreferences(config);
  assert.equal(preferences.set('minimap', 'always'), false);
  assert.equal(config.minimap, 'always');
  assert.equal(preferences.sources.minimap, '本窗口');
  assert.equal(preferences.reset(), false);
  assert.equal(config.minimap, 'auto');
});
