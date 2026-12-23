import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const chunks = await Promise.all(['config.js', 'stats.js', 'export.js'].map(name =>
  readFile(new URL('../src/client/' + name, import.meta.url), 'utf8')));

function load(overrides = {}) {
  const urls = new Set();
  const canvases = [];
  const png = new Blob(['png'], { type: 'image/png' });
  const context = vm.createContext({
    Blob, AbortController, setTimeout, clearTimeout, performance,
    URL: {
      createObjectURL() { const url = Symbol('snapshot'); urls.add(url); return url; },
      revokeObjectURL(url) { urls.delete(url); }
    },
    XMLSerializer: class { serializeToString() { return '<svg/>'; } },
    Image: class { decode() { return Promise.resolve(); } removeAttribute() {} },
    document: {
      createElement(tag) {
        assert.equal(tag, 'canvas');
        const canvas = {
          getContext: () => ({ drawImage() {}, fillRect() {}, getImageData() {} }),
          toBlob: callback => callback(png)
        };
        canvases.push(canvas);
        return canvas;
      }
    },
    ...overrides
  });
  for (const chunk of chunks) vm.runInContext(chunk, context);
  return { ...context.__MMS__, context, urls, canvases, png };
}

function svg(attributes) {
  return {
    getAttribute: name => attributes[name] ?? null,
    hasAttribute: name => Object.hasOwn(attributes, name),
    setAttribute: (name, value) => { attributes[name] = value; },
    style: { removeProperty() {} },
    cloneNode: () => svg({ ...attributes }),
    querySelector: () => null,
    querySelectorAll: () => []
  };
}

test('PNG output rounds up and rejects invalid or oversized dimensions', () => {
  const { pngDimensions, snapshotSize } = load().exportInternals;
  const size = snapshotSize(svg({ viewBox: ' -1, 0, 2400, 1200 ' }));
  assert.equal(pngDimensions(size, 2), null);
  assert.equal(pngDimensions(size, 1).width, 2400);
  assert.equal(pngDimensions({ width: 10.1, height: 20.4 }, 3).height, 62);
  assert.equal(pngDimensions({ width: 8193, height: 1 }, 1), null);
  assert.equal(pngDimensions({ width: 8000, height: 1000 }, 1).width, 8000);
  assert.equal(pngDimensions(size, 1.5), null);
  assert.equal(snapshotSize(svg({ viewBox: '0 0 1e309 5', width: '10', height: '5' })), null);
  assert.equal(snapshotSize(svg({ viewBox: '0 0 0 0' })), null);
});

test('bitmap encoding is opt-in and uses a detached snapshot with a cleared canvas', async () => {
  const { createExporter, canvases, urls, png } = load();
  const signal = new AbortController().signal;
  const original = svg({ viewBox: '0 0 10.5 5.5' });
  await assert.rejects(createExporter({}).makePng(original, { scale: 2 }, '', signal), { code: 'unsupported' });
  const exporter = createExporter({ config: { pngEnabled: true } });
  assert.equal(await exporter.makePng(original, { scale: 2 }, '', signal), png);
  assert.equal(original.getAttribute('width'), null);
  assert.equal(canvases[0].width, 0);
  assert.equal(canvases[0].height, 0);
  assert.equal(urls.size, 0);
});

test('cancellation and decode or encode failure release resources and leave SVG available', async () => {
  let settle;
  const env = load({
    Image: class {
      decode() { return new Promise((resolve, reject) => { settle = { resolve, reject }; }); }
      removeAttribute() {}
    }
  });
  const exporter = env.createExporter({ config: { pngEnabled: true } });
  const original = svg({ viewBox: '0 0 20 5' });
  const controller = new AbortController();
  const pending = exporter.makePng(original, { scale: 2 }, '', controller.signal);
  await assert.rejects(exporter.makePng(original, { scale: 2 }, '', controller.signal), { code: 'busy' });
  controller.abort();
  await assert.rejects(pending, { code: 'cancelled' });
  assert.equal(env.urls.size, 0);
  assert.equal(env.canvases.length, 0);
  const next = exporter.makePng(original, { scale: 2 }, '', new AbortController().signal);
  settle.reject(new Error('bad image'));
  await assert.rejects(next, { code: 'decode' });
  assert.equal(env.urls.size, 0);

  const create = env.context.document.createElement;
  env.context.document.createElement = function () {
    const canvas = create('canvas');
    canvas.toBlob = callback => callback(null);
    return canvas;
  };
  const empty = exporter.makePng(original, { scale: 2 }, '', new AbortController().signal);
  settle.resolve();
  await assert.rejects(empty, { code: 'encode' });
  assert.equal(env.urls.size, 0);
  assert.equal(env.canvases[0].height, 0);
  assert.equal(typeof exporter.exportVector, 'function');
  original.querySelector = selector => selector === 'foreignObject' ? {} : null;
  await assert.rejects(exporter.makePng(original, { scale: 2 }, '', new AbortController().signal), { code: 'html-labels' });
});

test('diagnostics count separate subscribers and one engine job with bounded history', () => {
  let time = 10;
  const ledger = load().createPerformanceLedger(() => time);
  const first = ledger.begin(0);
  const second = ledger.begin(1);
  assert.equal(ledger.counts.waiting, 2);
  ledger.engine(3, 6, 9, 'ready', false);
  ledger.finish(first, 'ready');
  time = 11;
  ledger.finish(second, 'offscreen');
  ledger.finish(second, 'cancelled');
  assert.equal(ledger.counts.waiting, 0);
  assert.equal(ledger.counts.ready, 1);
  assert.equal(ledger.counts.offscreen, 1);
  assert.equal(ledger.counts.cancelled, 0);
  assert.equal(ledger.samples.engines.length, 1);
  assert.equal(ledger.samples.subscriptions[0].visibleAt, 0);
  for (let i = 0; i < 257; i++) ledger.finish(ledger.begin(), 'ready');
  assert.equal(ledger.samples.subscriptions.length, 256);
});
