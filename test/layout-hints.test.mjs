/**
 * Layout hints: a wide flowchart that auto-switched to TD should not pay for a
 * throw-away horizontal render on the next mount, and a manual choice must
 * survive card rebuilds. Pure store helpers are tested with a small in-memory
 * localStorage sandbox (no DOM needed to load config/key/card).
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHUNKS = path.join(HERE, '..', 'src', 'client');

async function loadHints() {
  const store = new Map();
  const localStorage = {
    get length() { return store.size; },
    key: (i) => Array.from(store.keys())[i] ?? null,
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); }
  };
  const sandbox = { console, localStorage, Date, Math, JSON, Map, isFinite, Number };
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);
  for (const name of ['palette.js', 'viewport.js', 'config.js', 'key.js', 'card.js']) {
    vm.runInContext(await readFile(path.join(CHUNKS, name), 'utf8'), context, { filename: name });
  }
  return { MMS: sandbox.__MMS__, store };
}

const LR = 'flowchart LR\n  A[输入] --> B[处理] --> C[输出]';

test('an auto-vertical hint makes the first source computation use the TD form', async () => {
  const { MMS, store } = await loadHints();
  assert.equal(MMS.layoutHints.initialSource(LR), LR, 'no hint yet → original source');
  MMS.layoutHints.write(LR, { vert: true, manual: false, width: 640, w: 1580, h: 158 });
  const hit = MMS.layoutHints.read(LR);
  assert.equal(hit.vert, true);
  assert.equal(hit.manual, false);
  assert.equal(hit.w, 1580);
  assert.equal(hit.h, 158);
  assert.equal(MMS.layoutHints.initialSource(LR), LR.replace('LR', 'TD'));
  assert.equal(store.size, 1);
  assert.ok(Array.from(store.keys())[0].startsWith('mms:layout:'));
});

test('a manual horizontal pin wins over the auto-vertical rule', async () => {
  const { MMS } = await loadHints();
  MMS.layoutHints.write(LR, { vert: true, manual: false, width: 640, w: 1580, h: 158 });
  MMS.layoutHints.write(LR, { vert: false, manual: true, width: 640, w: 1580, h: 158 });
  const hint = MMS.layoutHints.read(LR);
  assert.equal(hint.manual, true);
  assert.equal(hint.vert, false);
  assert.equal(MMS.layoutHints.initialSource(LR), LR, 'manual horizontal is not rewritten');
});

test('a non-rotatable source ignores a stale vertical hint', async () => {
  const { MMS } = await loadHints();
  const sequence = 'sequenceDiagram\n  Alice->>Bob: hi';
  MMS.layoutHints.write(sequence, { vert: true, manual: false });
  assert.equal(MMS.layoutHints.initialSource(sequence), sequence);
});
