/**
 * Logging contract for rendering and exporting.
 *
 * The browser half must use DSH's Cordis logger when present, keep a bounded
 * inspectable ring for the desktop GUI, never let a log sink break a render or
 * export, and never put diagram source / SVG text into a record.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { apply as applyHost } from '../src/host/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHUNKS = path.join(HERE, '..', 'src', 'client');

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

async function load(names, extra = {}) {
  const sandbox = { console, TextEncoder, Math, Date, JSON, Promise, setTimeout, clearTimeout, isFinite, ...extra };
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);
  for (const name of names) {
    vm.runInContext(await readFile(path.join(CHUNKS, name), 'utf8'), context, { filename: name });
  }
  return { MMS: sandbox.__MMS__, sandbox };
}

function fakeCordis() {
  const calls = [];
  const names = [];
  const ctx = {
    logger(name) {
      names.push(name);
      return {
        debug: (...args) => calls.push(['debug', ...args]),
        info: (...args) => calls.push(['info', ...args]),
        warn: (...args) => calls.push(['warn', ...args]),
        error: (...args) => calls.push(['error', ...args])
      };
    }
  };
  return { ctx, calls, names };
}

function fakeConsole() {
  const lines = [];
  const sink = {};
  for (const level of ['debug', 'info', 'warn', 'error']) {
    sink[level] = (...args) => lines.push([level, ...args]);
  }
  return { sink, lines };
}

test('uses the named Cordis logger and keeps errors with stack, cause and code', async () => {
  const { MMS } = await load(['config.js', 'logger.js']);
  const cordis = fakeCordis();
  const log = MMS.createLogger(cordis.ctx, { now: () => 1700000000000 });

  assert.equal(log.name, 'dsh-mermaid-studio');
  assert.equal(log.backend, 'cordis');
  assert.deepEqual(cordis.names, ['dsh-mermaid-studio']);

  log.debug('render.start', '开始渲染', { uid: 1, key: 'abc', background: false });
  const error = new TypeError('bad %s diagram');
  error.code = 'E_DIAGRAM';
  error.cause = new Error('parser root');
  log.error('render.error', '渲染失败 %s', { key: 'abc', uid: 1 }, error);

  assert.equal(cordis.calls[0][0], 'debug');
  assert.equal(cordis.calls[0][1], '%s', 'Cordis must receive the line as an argument so % inside messages stays literal');
  assert.equal(cordis.calls[0][2], '[mms] render.start 开始渲染 uid=1 key=abc background=false');
  assert.equal(cordis.calls[1][0], 'error');
  assert.equal(cordis.calls[1][1], '%s');
  assert.match(cordis.calls[1][2], /^\[mms\] render\.error 渲染失败 %s key=abc uid=1\nTypeError: bad %s diagram/);

  const entries = log.entries();
  assert.equal(entries.length, 2);
  assert.equal(entries[0].time, '2023-11-14T22:13:20.000Z');
  assert.deepEqual(plain(entries[1].error), {
    name: 'TypeError',
    message: 'bad %s diagram',
    stack: error.stack,
    code: 'E_DIAGRAM',
    cause: 'parser root'
  });
  assert.equal(log.tail(1)[0].event, 'render.error');

  const copy = log.entries();
  copy[0].data.key = 'mutated';
  assert.equal(log.entries()[0].data.key, 'abc', 'callers get snapshots, not the live records');
});

test('falls back to console without Cordis and a throwing sink cannot escape', async () => {
  const { MMS } = await load(['config.js', 'logger.js']);
  const plain = fakeConsole();
  const log = MMS.createLogger(null, { console: plain.sink });
  assert.equal(log.backend, 'console');
  log.warn('export.skipped', '尚未渲染完成', { surface: 'card', key: 'k1' });
  assert.deepEqual(plain.lines, [['warn', '[mms] export.skipped 尚未渲染完成 surface=card key=k1']]);

  const noisy = { debug() {}, info() {}, warn() { throw new Error('sink down'); }, error() { throw new Error('sink down'); } };
  const resilient = MMS.createLogger({ logger: noisy }, { console: plain.sink });
  assert.equal(resilient.backend, 'cordis');
  assert.doesNotThrow(() => resilient.error('render.error', 'still records', { key: 'k2' }, new Error('render failed')));
  assert.equal(resilient.entries().length, 1);
  assert.equal(resilient.entries()[0].error.message, 'render failed');

  const silent = MMS.createLogger(null, { console: null });
  assert.equal(silent.backend, 'none');
  silent.info('stats.summary', 'ok');
  assert.equal(silent.entries().length, 1);
});

test('the in-memory ring is bounded, ordered and supports dump/clear', async () => {
  const { MMS } = await load(['config.js', 'logger.js']);
  const log = MMS.createLogger(null, { console: null, maxEntries: 3 });
  for (let i = 1; i <= 6; i += 1) log.info('render.event', 'n=' + i, { i });
  const all = log.entries();
  assert.deepEqual(plain(all.map((entry) => entry.seq)), [4, 5, 6]);
  assert.deepEqual(plain(all.map((entry) => entry.data.i)), [4, 5, 6]);
  assert.deepEqual(plain(log.tail(2).map((entry) => entry.seq)), [5, 6]);
  assert.equal(log.tail(99).length, 3);
  assert.match(log.dump(), /\[mms\] render\.event n=5 i=5\n\[mms\] render\.event n=6 i=6$/);
  log.clear();
  assert.equal(log.entries().length, 0);
  log.debug('after.clear', 'works');
  assert.equal(log.entries()[0].seq, 7, 'sequence numbers stay monotonic after clear');
});

test('record data is normalised and cannot retain circular objects', async () => {
  const { MMS } = await load(['config.js', 'logger.js']);
  const log = MMS.createLogger(null, { console: null });
  const cyclic = {};
  cyclic.self = cyclic;
  log.info('debug.sample', 'hello\nworld', {
    cyclic,
    long: 'x'.repeat(1000),
    skipped: undefined,
    nan: NaN,
    list: [1, 2]
  });
  const entry = log.entries()[0];
  assert.equal(entry.message, 'hello world');
  assert.equal(entry.data.cyclic, '[unserializable]');
  assert.equal(entry.data.long.length, 501);
  assert.equal(entry.data.skipped, undefined);
  assert.equal(entry.data.nan, 'NaN');
  assert.equal(entry.data.list, '[1,2]');
});

test('queue debug records and render failures flow through the logger without source text', async () => {
  const { MMS } = await load(['config.js', 'logger.js', 'stats.js', 'queue.js']);
  const log = MMS.createLogger(null, { console: null });
  const stats = MMS.createStats();
  const secret = 'flowchart TD\nSECRET_SOURCE_TEXT';
  let mode = 'ok';
  const queue = MMS.createQueue({
    renderer: {
      render() {
        if (mode === 'fail') return Promise.reject(new Error('Parse error: bad diagram'));
        return Promise.resolve({ svg: '<svg id="SECRET_SVG_TEXT"/>', renderId: 'mms-u1-1' });
      },
      reset() {}
    },
    stats,
    logger: log,
    timeoutMs: 100,
    cooldownMs: 0,
    onOutcome() {}
  });

  queue.push({ uid: 'u1', key: 'key-1', theme: 'dark', source: secret });
  await delay(15);
  let events = log.entries().map((entry) => entry.event);
  assert.deepEqual(plain(events), ['render.start', 'render.ready']);
  const ready = log.entries()[1];
  assert.equal(ready.level, 'debug');
  assert.equal(ready.data.background, false);
  assert.equal(ready.data.renderId, 'mms-u1-1');
  assert.equal(ready.data.key, 'key-1');
  assert.equal(typeof ready.data.ms, 'number');

  mode = 'fail';
  queue.push({ uid: 'u2', key: 'key-2', theme: 'default', source: secret });
  await delay(15);
  const failed = log.entries().find((entry) => entry.event === 'render.error');
  assert.ok(failed, 'the failed render must be recorded');
  assert.equal(failed.level, 'error');
  assert.equal(failed.data.uid, 'u2');
  assert.equal(failed.data.key, 'key-2');
  assert.equal(failed.error.message, 'Parse error: bad diagram');
  assert.match(failed.error.stack, /Parse error: bad diagram/);
  assert.equal(stats.errorCount, 1);
  assert.equal(JSON.stringify(log.entries()).includes('SECRET_SOURCE_TEXT'), false);
  assert.equal(JSON.stringify(log.entries()).includes('SECRET_SVG_TEXT'), false);
});

test('timeouts, abandonment and an open breaker are logged at warn level', async () => {
  const { MMS } = await load(['config.js', 'logger.js', 'stats.js', 'queue.js']);
  const log = MMS.createLogger(null, { console: null });
  const stats = MMS.createStats();
  let resets = 0;
  const queue = MMS.createQueue({
    renderer: { render: () => new Promise(() => {}), reset: () => { resets += 1; } },
    stats,
    logger: log,
    timeoutMs: 8,
    cooldownMs: 0,
    onOutcome() {}
  });
  queue.push({ uid: 't1', key: 'kt', source: 'a' });
  queue.push({ uid: 't2', key: 'kt', source: 'b' });
  await delay(90);

  const events = log.entries().map((entry) => entry.event);
  assert.ok(events.includes('render.timeout'));
  assert.ok(events.includes('render.abandoned'));
  assert.ok(events.includes('render.breaker.open'));
  const breaker = log.entries().find((entry) => entry.event === 'render.breaker.open');
  assert.equal(breaker.level, 'warn');
  assert.equal(breaker.data.consecutiveTimeouts, 2);
  assert.equal(stats.queueBreaker, 1);
  assert.ok(resets >= 2, 'each abandoned render resets the engine');
});

function fakeSvg() {
  function node(attrs) {
    const self = {
      attrs: { ...attrs },
      getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(self.attrs, name) ? String(self.attrs[name]) : null;
      },
      setAttribute(name, value) {
        self.attrs[name] = String(value);
      },
      cloneNode() {
        return node(self.attrs);
      },
      getElementsByTagName() {
        return [];
      },
      insertBefore() {}
    };
    return self;
  }
  return node({ id: 'diagram', viewBox: '0 0 120 80' });
}

test('SVG export logs start/success and records failures without incrementing exportCount', async () => {
  const { MMS, sandbox } = await load(['config.js', 'logger.js', 'stats.js', 'export.js']);
  const anchors = [];
  sandbox.Blob = class Blob {
    constructor(parts, options) {
      this.parts = parts;
      this.type = options && options.type;
      this.size = parts.join('').length;
    }
  };
  sandbox.URL = { createObjectURL: () => 'blob:diagram', revokeObjectURL() {} };
  sandbox.document = {
    createElement(tag) {
      return {
        tagName: tag,
        style: {},
        setAttribute(key, value) { this[key] = value; },
        click() { anchors.push(this); },
        parentNode: null
      };
    },
    createElementNS(namespace, tag) {
      return { namespace, tagName: tag, textContent: '', firstChild: null };
    },
    body: {
      appendChild(node) { node.parentNode = this; },
      removeChild(node) { node.parentNode = null; }
    }
  };
  sandbox.XMLSerializer = function XMLSerializer() {
    this.serializeToString = () => '<svg xmlns="http://www.w3.org/2000/svg"/>';
  };
  sandbox.setTimeout = (fn, ms) => {
    if (ms >= 4000) {
      fn();
      return 0;
    }
    return setTimeout(fn, ms);
  };

  const log = MMS.createLogger(null, { console: null });
  const stats = MMS.createStats();
  const exporter = MMS.createExporter({ stats, logger: log });

  const result = await exporter.exportVector(fakeSvg(), 'abc123xyz');
  assert.deepEqual(plain(result), { name: 'mermaid-diagram-abc123.svg', kind: 'svg' });
  assert.equal(stats.exportCount, 1);
  assert.equal(anchors.length, 1);
  assert.equal(anchors[0].download, 'mermaid-diagram-abc123.svg');
  let events = log.entries().map((entry) => entry.event);
  assert.deepEqual(plain(events), ['export.start', 'export.ready']);
  assert.equal(log.entries()[0].level, 'debug');
  assert.equal(log.entries()[1].data.name, 'mermaid-diagram-abc123.svg');
  assert.ok(log.entries()[1].data.bytes > 0);
  assert.equal(JSON.stringify(log.entries()).includes('http://www.w3.org/2000/svg'), false);

  const failed = exporter.exportVector(null, 'def456');
  await assert.rejects(failed);
  assert.equal(stats.exportCount, 1, 'a failed export is not counted as exported');
  const error = log.entries().find((entry) => entry.event === 'export.error');
  assert.ok(error, 'the failed export must be recorded');
  assert.equal(error.level, 'error');
  assert.equal(error.data.format, 'svg');
  assert.equal(error.data.name, 'mermaid-diagram-def456.svg');
  assert.equal(error.error.name, 'TypeError');
  events = log.entries().map((entry) => entry.event);
  assert.deepEqual(plain(events), ['export.start', 'export.ready', 'export.start', 'export.error']);
});

test('diagnostic download keeps render metadata and removes raw parser details from the file', async () => {
  let download;
  const body = { appendChild() {} };
  const { MMS, sandbox } = await load(['logger.js', 'export.js'], {
    Blob,
    document: {
      body,
      createElement: () => ({ style: {}, click() { download.name = this.download; } })
    },
    URL: {
      createObjectURL(blob) {
        download = { blob };
        return 'blob:logs';
      },
      revokeObjectURL() {}
    },
    setTimeout: (fn) => fn()
  });
  const log = MMS.createLogger(null, { console: null });
  const error = new TypeError('syntax near SECRET_DIAGRAM_TEXT', { cause: new Error('PRIVATE_LABEL') });
  log.error('render.error', 'Mermaid 渲染失败', { key: 'abc123', chars: 28 }, error);
  const name = MMS.createExporter({ logger: log }).exportLogs();
  assert.equal(download.name, name);
  assert.match(name, /^mermaid-studio-logs-.*\.json$/);
  assert.equal(download.blob.type, 'application/json;charset=utf-8');
  const text = await download.blob.text();
  const [entry] = JSON.parse(text).entries;
  assert.equal(entry.event, 'render.error');
  assert.deepEqual(entry.data, { key: 'abc123', chars: 28 });
  assert.deepEqual(entry.error, { name: 'TypeError' });
  assert.doesNotMatch(text, /SECRET_DIAGRAM_TEXT|PRIVATE_LABEL/);
  assert.equal(log.entries()[0].error.message, error.message);

  sandbox.URL.createObjectURL = () => { throw new Error('download unavailable'); };
  assert.throws(() => MMS.createExporter({ logger: log }).exportLogs(), /download unavailable/);
  assert.equal(log.entries().at(-1).event, 'logs.export.error');
});

test('the Host half logs through ctx.logger(name) and reports injection failures', async () => {
  const calls = [];
  const names = [];
  const listeners = new Map();
  const ctx = {
    logger(name) {
      names.push(name);
      return {
        debug: (...args) => calls.push(['debug', ...args]),
        info: (...args) => calls.push(['info', ...args]),
        warn: (...args) => calls.push(['warn', ...args]),
        error: (...args) => calls.push(['error', ...args])
      };
    },
    on(type, fn) {
      listeners.set(type, fn);
    },
    effect(fn) {
      fn();
    }
  };
  applyHost(ctx, { cacheEnabled: false });
  assert.deepEqual(names, ['dsh-mermaid-studio']);
  assert.equal(calls.at(-1)[0], 'info');
  assert.match(calls.at(-1)[2], /config injection pending/);

  const target = { items: [], push(item) { this.items.push(item); } };
  listeners.get('webserver/index-inject')(target);
  assert.equal(target.items.length, 1);
  assert.equal(target.items[0].name, '__DSH_MMS_CONFIG__');
  assert.equal(target.items[0].value.cacheEnabled, false);
  assert.equal(calls.at(-1)[0], 'debug');
  assert.match(calls.at(-1)[2], /index-inject queued/);

  listeners.get('webserver/index-inject')({ push() { throw new Error('target frozen'); } });
  assert.equal(calls.at(-1)[0], 'error');
  assert.match(calls.at(-1)[2], /index-inject push failed: Error: target frozen/);
});
