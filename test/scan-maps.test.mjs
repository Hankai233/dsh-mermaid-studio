/**
 * The scanner's two bookkeeping maps: bounded, and pruned where they used to
 * only grow.
 *
 *   · bgAttempted   — "this key already had a background attempt" was a plain
 *     object with no bound, cleared only on dispose. One ~40-char key per
 *     distinct cache key (source × theme × scope × font × render config) for the
 *     life of the page. Now an insertion-ordered Map with a FIFO cap.
 *   · app.negative  — the negative render cache evaluated its TTL only on read,
 *     so an expired entry was ignored but never removed, and the map grew with
 *     every diagram that ever failed. Now the write path sweeps.
 *
 * Stub-level, same shape as scan.test.mjs: the scanner is DOM-driven, so blocks,
 * root, card and the fence/theme/renderConfig modules are stood in. What is
 * under test is the bookkeeping and the gates around it, not mermaid.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHUNKS = path.join(HERE, '..', 'src', 'client');
const BLOCK_SELECTOR = '.md-code-block';
const ROOT_SELECTOR = '[data-slot="conversation.chat.flow"]';

/** Mirrors BG_ATTEMPTED_MAX in src/client/scan.js. */
const BG_CAP = 400;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Wait for a predicate without paying the platform timer quantum per step:
 * alternate microtask turns (where the stubbed idle callbacks run) with a real
 * 1 ms timer so anything that genuinely needs a timer still makes progress.
 */
async function waitFor(predicate, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  for (let i = 0; ; i += 1) {
    if (predicate()) return true;
    if (Date.now() > deadline) return false;
    if (i % 8 === 7) await delay(1);
    else await Promise.resolve();
  }
}

function makeCardFactory(created) {
  return function createCard(app, options) {
    const el = {
      isConnected: true,
      getBoundingClientRect: () => ({ top: 20, bottom: 80, height: 60 }),
      attrs: {},
      nextElementSibling: null,
      setAttribute: function (name, value) {
        this.attrs[name] = String(value);
      },
      getAttribute: function (name) {
        return this.attrs[name] === undefined ? null : this.attrs[name];
      }
    };
    const state = { phase: 'pending', rejectedDirectives: false };
    const calls = { showPending: 0, showSvg: 0, showError: 0 };
    const card = {
      displaySource: (source) => source,
      el: el,
      key: options.key,
      source: options.source,
      state: state,
      calls: calls,
      mount: function (block) {
        el.nextElementSibling = block;
        block._mounts += 1;
      },
      presize: function () {},
      showPending: function () {
        calls.showPending += 1;
        state.phase = 'pending';
      },
      showRendering: function () {},
      showError: function (message) {
        calls.showError += 1;
        state.phase = 'error';
        state.error = message;
        app.stats.publish();
      },
      showSvg: function () {
        calls.showSvg += 1;
        state.phase = 'ready';
        return true;
      },
      showOverLong: function () {
        state.phase = 'error';
      },
      setSkeletonSize: function () {},
      setBreakerVisible: function () {},
      getSvg: function () {
        return null;
      },
      dispose: function () {
        el.isConnected = false;
      }
    };
    created.push({ key: options.key, source: options.source, card: card });
    return card;
  };
}

async function boot(options) {
  const sandbox = { console, TextEncoder, setTimeout, clearTimeout, Date, Math, JSON, Promise, innerHeight: 600 };
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);
  for (const name of ['config.js', 'key.js', 'scan.js']) {
    vm.runInContext(await readFile(path.join(CHUNKS, name), 'utf8'), context, { filename: name });
  }
  const MMS = sandbox.__MMS__;

  const blocks = options.sources.map((source) => ({
    nodeType: 1,
    isConnected: true,
    _source: source,
    _mounts: 0,
    closest: () => null,
    matches: () => false,
    querySelector: () => null,
    querySelectorAll: () => []
  }));
  const root = {
    nodeType: 1,
    contains: (node) => blocks.indexOf(node) >= 0,
    querySelectorAll: (selector) => (selector === BLOCK_SELECTOR ? blocks : []),
    closest: () => null
  };
  const doc = {
    hidden: true, // prerender stays off until a test asks for it
    body: { nodeType: 1 },
    querySelectorAll: (selector) => (selector === ROOT_SELECTOR ? [root] : []),
    querySelector: () => null
  };
  sandbox.document = doc;
  sandbox.__mutationObservers = [];
  sandbox.MutationObserver = function MutationObserver(callback) {
    var self = this;
    this.callback = callback;
    this.target = null;
    this.options = null;
    this.observe = function (target, options) { self.target = target; self.options = options; };
    this.disconnect = function () {};
    sandbox.__mutationObservers.push(this);
  };
  if (options.lazy) {
    // Observing but never intersecting: every card stays offscreen, which is
    // exactly the state prerender is allowed to work on.
    sandbox.IntersectionObserver = function IntersectionObserver(cb) {
      sandbox.intersect = (card, visible) => cb([{ target: card.el, isIntersecting: visible, time: performance.now() }]);
      this.observe = function () {};
      this.unobserve = function () {};
      this.disconnect = function () {};
    };
  }

  /**
   * The scanner schedules idle work through requestIdleCallback. This machine's
   * setTimeout quantum is ~15 ms, which would make an attempt-per-key test take
   * over 7 s; a microtask stand-in keeps the same call ordering (return id →
   * run later) without the wall-clock cost.
   */
  let idleSeq = 0;
  const cancelledIdle = new Set();
  const idleErrors = [];
  sandbox.requestIdleCallback = function (fn) {
    idleSeq += 1;
    const id = idleSeq;
    Promise.resolve().then(function () {
      if (cancelledIdle.has(id)) return;
      try {
        fn({ didTimeout: false, timeRemaining: function () { return 50; } });
      } catch (error) {
        idleErrors.push(error);
      }
    });
    return id;
  };
  sandbox.cancelIdleCallback = function (id) {
    cancelledIdle.add(id);
  };

  MMS.fence = {
    SELECTORS: { root: ROOT_SELECTOR, block: BLOCK_SELECTOR },
    parseFence: (block) => ({
      block: block,
      source: block._source,
      rejected: false,
      empty: false,
      overLong: false
    }),
    inOwnCard: () => false,
    inExcludedRegion: () => false
  };
  MMS.theme = { revision: () => 'rev-1', sampleFontCode: () => 'mono/12px' };
  MMS.renderConfig = { configToken: () => 'cfg-1' };

  const created = [];
  MMS.createCard = makeCardFactory(created);

  const errors = [];
  const seenKeys = [];
  const activity = { on: false };
  const queue = {
    pushes: [],
    push: function (job) {
      queue.pushes.push(job);
      return { cancel() {} };
    },
    requestWake() {},
    dropBackground: function () {
      return 0;
    },
    isBusy: function () {
      return false;
    },
    length: function () {
      return 0;
    }
  };
  const app = {
    config: { cacheEnabled: !!options.prerender },
    stats: {
      fenceSeen: 0,
      renderCount: 0,
      fenceMiss: 0,
      error: (message) => errors.push(message),
      note: () => {},
      publish: () => {}
    },
    theme: () => 'default',
    mermaidVersion: () => '11.17.2',
    scopeHash: () => 'scope',
    fontFamily: () => 'mono',
    isBreakerOpen: () => false,
    hasActivity: () => activity.on,
    activityAge: () => 1e9,
    negative: new Map(),
    nextRenderId: (uid) => 'r-' + uid,
    cache: {
      get: function (key) {
        seenKeys.push(key);
        return Promise.resolve(null);
      },
      put: function () {
        return Promise.resolve(false);
      },
      makeRecord: function (record) {
        return record;
      }
    },
    queue: queue
  };

  return { MMS, sandbox, doc, blocks, created, errors, app, activity, queue, seenKeys, idleErrors };
}

/** One scheduled prerender: wait for it to reach queue.push(). */
async function nextAttempt(env, scanner) {
  const start = env.queue.pushes.length;
  scanner.schedulePrerender();
  const pushed = await waitFor(() => env.queue.pushes.length > start, 800);
  return pushed ? env.queue.pushes[env.queue.pushes.length - 1] : null;
}

test('bgAttempted is bounded: 450 distinct keys never grow the set past the cap', async (t) => {
  const sources = [];
  for (let i = 0; i < 450; i += 1) sources.push('graph TD\n A' + i + ' --> B');
  const env = await boot({ sources: sources, lazy: true, prerender: true });
  const scanner = env.MMS.startScanner(env.app);
  t.after(() => scanner.dispose());

  assert.ok(await waitFor(() => scanner.cardCount() === 450, 5000), 'every fence got a card');
  env.doc.hidden = false;
  env.activity.on = true;

  let worst = 0;
  for (let attempt = 0; attempt < 480; attempt += 1) {
    const job = await nextAttempt(env, scanner);
    assert.ok(job, 'prerender attempt #' + attempt + ' produced a job');
    assert.equal(job.background, true, 'the job is a background one');
    worst = Math.max(worst, scanner.prerenderState().attempted);
    scanner.outcomeHandler({ type: 'timeout', uid: job.uid });
  }

  assert.ok(worst <= BG_CAP, 'attempted never exceeded the cap, saw ' + worst);
  assert.equal(scanner.prerenderState().attempted, BG_CAP, 'the set filled to the cap and then evicted');
  assert.ok(BG_CAP < 450, 'the scenario really produced more distinct keys than the cap');
  assert.deepEqual(env.errors, [], 'no internal error was recorded');
  assert.deepEqual(env.idleErrors, [], 'no idle callback threw');
});

test('an offscreen flight is promoted in place and survives loss of one matching card', async t => {
  const diagram = 'graph TD\n开始 --> 结束';
  const env = await boot({ sources: [diagram, diagram], lazy: true, prerender: true });
  env.MMS.CONFIG.PRERENDER_STABLE_MS = 0;
  env.app.scheduler = { now: () => performance.now(), paused: () => false, recheck() {} };
  const scanner = env.MMS.startScanner(env.app);
  t.after(() => scanner.dispose());
  assert.ok(await waitFor(() => scanner.cardCount() === 2));
  env.doc.hidden = false;
  env.activity.on = true;

  const flight = await nextAttempt(env, scanner);
  assert.ok(flight?.background);
  const [first, second] = env.created.map(entry => entry.card);
  env.sandbox.intersect(first, true);
  env.sandbox.intersect(second, true);
  assert.ok(await waitFor(() => flight.members.size === 2));
  assert.equal(flight.background, false);
  assert.equal(env.queue.pushes.length, 1);
  assert.equal(scanner.prerenderState().inflight, null);
  env.sandbox.intersect(first, false);
  assert.equal(flight.members.size, 1);
  scanner.outcomeHandler({ type: 'ready', job: flight, key: flight.key, svg: '<svg/>', renderId: 'test' });
  assert.equal(first.calls.showSvg, 0);
  assert.equal(second.calls.showSvg, 1);
});

test('the same cache key is never prerendered twice in one session', async (t) => {
  const env = await boot({
    sources: ['graph TD\n X --> Y', 'graph TD\n X --> Y', 'graph TD\n P --> Q'],
    lazy: true,
    prerender: true
  });
  const scanner = env.MMS.startScanner(env.app);
  t.after(() => scanner.dispose());

  assert.ok(await waitFor(() => scanner.cardCount() === 3, 1000), 'three fences got cards');
  assert.equal(env.created[0].key, env.created[1].key, 'identical fences share one cache key');
  env.doc.hidden = false;
  env.activity.on = true;

  const first = await nextAttempt(env, scanner);
  assert.ok(first, 'the first prerender happened');
  assert.equal(first.key, env.created[0].key, 'it picked the first unrendered fence');
  scanner.outcomeHandler({ type: 'timeout', uid: first.uid });

  const second = await nextAttempt(env, scanner);
  assert.ok(second, 'the second prerender happened');
  assert.notEqual(second.key, first.key, 'the already-attempted key is skipped');
  assert.equal(second.key, env.created[2].key, 'the next distinct source is picked instead');
  scanner.outcomeHandler({ type: 'timeout', uid: second.uid });

  // Nothing distinct is left, and the duplicate fence must not be retried just
  // because its attempt is over.
  scanner.schedulePrerender();
  await delay(30);
  assert.equal(env.queue.pushes.length, 2, 'no third prerender: the duplicate key is not re-attempted');
  assert.equal(scanner.prerenderState().attempted, 2, 'two keys remembered, not three attempts');
  assert.deepEqual(env.idleErrors, [], 'no idle callback threw');
});

test('negative cache: a write sweeps expired entries and keeps live ones', async (t) => {
  const env = await boot({ sources: ['graph TD\n A --> B'], lazy: false, prerender: false });
  const scanner = env.MMS.startScanner(env.app);
  t.after(() => scanner.dispose());

  const ttl = env.MMS.CONFIG.NEGATIVE_TTL_MS;
  const now = Date.now();
  const expired = [];
  for (let i = 0; i < 250; i += 1) {
    const key = 'expired-' + i;
    expired.push(key);
    env.app.negative.set(key, now - ttl - 1000);
  }
  const live = ['live-1', 'live-2', 'live-3'];
  for (const key of live) env.app.negative.set(key, now - 1000);
  assert.equal(env.app.negative.size, 253, 'the map starts over its cap');

  const record = scanner.debug()[0];
  assert.ok(record, 'the fence got a card');
  // A foreground render failure — the only writer of the negative cache.
  scanner.outcomeHandler({ type: 'error', uid: record.uid, error: { message: 'boom' } });

  assert.equal(
    env.app.negative.size,
    live.length + 1,
    'the write swept every expired entry and recorded only the new failure'
  );
  assert.ok(
    expired.every((key) => !env.app.negative.has(key)),
    'an expired entry is removed, so that key is free to retry'
  );
  for (const key of live) assert.ok(env.app.negative.has(key), 'a live entry was kept: ' + key);
  assert.deepEqual(env.errors, [], 'no internal error was recorded');
});

test('negative cache TTL still gates retries: fresh blocks, expired allows', async (t) => {
  const env = await boot({ sources: ['graph TD\n A --> B'], lazy: false, prerender: false });
  const scanner = env.MMS.startScanner(env.app);
  t.after(() => scanner.dispose());

  // rerenderAll() decides every record, which is the cheapest way to observe
  // what decide() does with the negative cache.
  scanner.rerenderAll();
  assert.equal(env.seenKeys.length, 1, 'without an entry the cache is consulted');
  const key = env.seenKeys[0];

  env.app.negative.set(key, Date.now());
  scanner.rerenderAll();
  assert.equal(env.seenKeys.length, 1, 'a fresh entry suppresses the cache read');
  assert.equal(env.created[0].card.state.phase, 'error', 'the error card is shown instead');

  env.app.negative.set(key, Date.now() - env.MMS.CONFIG.NEGATIVE_TTL_MS - 1);
  scanner.rerenderAll();
  assert.equal(env.seenKeys.length, 2, 'an expired entry no longer blocks the retry');
});

test('a card already showing this source keeps its figure instead of flashing the skeleton', async (t) => {
  const env = await boot({ sources: ['graph TD\n A --> B'], lazy: false, prerender: false });
  const scanner = env.MMS.startScanner(env.app);
  t.after(() => scanner.dispose());
  const card = env.created[0].card;

  // 1. Nothing on screen yet: the skeleton is the only honest state.
  scanner.rerenderAll();
  assert.equal(card.calls.showPending, 1, 'an empty card asks for the skeleton');

  // 2. A diagram lands: the card is now showing this source.
  assert.ok(await waitFor(() => scanner.debug()[0].jobUid !== null, 500), 'a foreground job was queued');
  scanner.outcomeHandler({
    type: 'ready',
    uid: scanner.debug()[0].jobUid,
    svg: '<svg viewBox="0 0 10 10"></svg>',
    renderId: 'r-1'
  });
  assert.equal(card.state.phase, 'ready', 'the diagram is up');

  // 3. Theme switch: the key changes, the source does not. showPending() would
  //    flip data-mms-state to pending, and the skeleton overlay only becomes
  //    visible again in that state — an "old figure + skeleton" flash.
  env.app.theme = () => 'dark';
  scanner.rerenderAll();
  assert.equal(card.calls.showPending, 1, 'a same-source card is not re-covered by the skeleton');
  await Promise.resolve(); // the cache lookup settles (blank record -> enqueue)
  assert.equal(card.state.phase, 'ready', 'the old figure stays visible while the new one loads');
  assert.equal(card.calls.showPending, 1);

  // 4. The source really changed: hiding the stale figure is correct now.
  env.blocks[0]._source = 'graph TD\n A --> Z';
  scanner.rescan();
  assert.ok(await waitFor(() => card.calls.showPending === 2, 500), 'a different source may show the skeleton');
  assert.equal(card.state.phase, 'pending');
});

test('a dropped background job releases its owner so prerender can continue', async (t) => {
  const env = await boot({
    sources: ['graph TD\n A --> B', 'graph TD\n C --> D'],
    lazy: true,
    prerender: true
  });
  const scanner = env.MMS.startScanner(env.app);
  t.after(() => scanner.dispose());
  assert.ok(await waitFor(() => scanner.cardCount() === 2, 1000));
  env.doc.hidden = false;
  env.activity.on = true;

  const first = await nextAttempt(env, scanner);
  assert.ok(first, 'the first prerender was scheduled');
  assert.equal(scanner.prerenderState().inflight, first.uid);
  assert.equal(first.record.job, first);

  // What queue.dropBackground() invokes for a dropped pending job.
  first.onDrop();
  assert.equal(scanner.prerenderState().inflight, null, 'bgInflight must not stay latched');
  assert.equal(first.record.job, null, 'the card no longer thinks a prerender is in flight');

  const second = await nextAttempt(env, scanner);
  assert.ok(second, 'prerender continues with the next distinct key');
  assert.notEqual(second.key, first.key);
  scanner.outcomeHandler({ type: 'timeout', uid: second.uid, job: second, key: second.key });
  assert.equal(scanner.prerenderState().inflight, null);
});

test('a stale job outcome is ignored before it can render or cache under a changed key', async (t) => {
  const env = await boot({ sources: ['graph TD\n A --> B'], lazy: false, prerender: false });
  let puts = 0;
  env.app.cache.put = function () { puts += 1; return Promise.resolve(false); };
  const scanner = env.MMS.startScanner(env.app);
  t.after(() => scanner.dispose());

  assert.ok(await waitFor(() => env.queue.pushes.length === 1, 1500), 'first job queued after debounce');
  const stale = env.queue.pushes[0];
  env.app.theme = () => 'dark';
  scanner.rerenderAll();
  assert.equal(stale.superseded, true, 'theme change invalidates the in-flight job');
  assert.ok(await waitFor(() => env.queue.pushes.length === 2, 500), 'new theme job queued');
  const fresh = env.queue.pushes[1];
  assert.notEqual(fresh.key, stale.key);

  scanner.outcomeHandler({
    type: 'ready',
    job: stale,
    uid: stale.uid,
    key: stale.key,
    svg: '<svg viewBox="0 0 10 10"></svg>',
    renderId: 'mms-test'
  });
  const card = env.created[0].card;
  assert.equal(card.calls.showSvg, 0, 'the old diagram is not injected');
  assert.equal(puts, 0, 'the old result is not cached under the new key');
  assert.equal(stale.record.job.flight, fresh, 'the current subscription still points to the new render');
});

test('rerenderAll skips off-screen cards instead of rendering the whole conversation', async (t) => {
  const env = await boot({ sources: ['graph TD\n A --> B', 'graph TD\n C --> D'], lazy: true, prerender: false });
  const scanner = env.MMS.startScanner(env.app);
  t.after(() => scanner.dispose());
  assert.ok(await waitFor(() => scanner.cardCount() === 2, 1000));
  scanner.rerenderAll();
  await delay(10);
  assert.equal(env.seenKeys.length, 0, 'no cache lookup or render for cards outside the viewport');
  assert.equal(env.queue.pushes.length, 0);
});

test('inserting or removing a child node inside an existing code block re-examines that block', async (t) => {
  const env = await boot({ sources: ['graph TD\n A --> B'], lazy: false, prerender: false });
  const origParse = env.MMS.fence.parseFence;
  let parses = 0;
  env.MMS.fence.parseFence = function (block) { parses += 1; return origParse(block); };
  const scanner = env.MMS.startScanner(env.app);
  t.after(() => scanner.dispose());
  assert.ok(await waitFor(() => env.queue.pushes.length === 1, 1500), 'initial render queued');

  const root = env.doc.querySelectorAll(ROOT_SELECTOR)[0];
  const rootObserver = env.sandbox.__mutationObservers.find((o) => o.target === root && o.options && o.options.characterData);
  assert.ok(rootObserver, 'root observer captured');
  const codeNode = { nodeType: 1, closest: (sel) => (sel === BLOCK_SELECTOR ? env.blocks[0] : null) };
  const before = parses;
  // Host replaces text via a childList mutation (inserting a text node) rather than characterData.
  rootObserver.callback([
    { type: 'childList', target: codeNode, addedNodes: [{ nodeType: 3, parentNode: codeNode, parentElement: codeNode }], removedNodes: [] },
    { type: 'childList', target: codeNode, addedNodes: [], removedNodes: [{ nodeType: 3, parentNode: codeNode, parentElement: codeNode }] }
  ]);
  assert.ok(await waitFor(() => parses > before, 500), 'owning block was re-examined through the childList fallback');
});

async function visibleScanner(t, sources) {
  const env = await boot({ sources, lazy: true, prerender: true });
  const scanner = env.MMS.startScanner(env.app);
  t.after(() => scanner.dispose());
  const cards = env.created.map(entry => entry.card);
  for (const card of cards) env.sandbox.intersect(card, true);
  return { ...env, scanner, cards };
}

test('identical cold misses share one render even if the first owner leaves', async t => {
  const { scanner, queue, cards, sandbox } = await visibleScanner(t, ['graph TD\nA-->B', 'graph TD\nA-->B']);
  await delay(350);
  assert.equal(queue.pushes.length, 1);
  sandbox.intersect(cards[0], false);
  const job = queue.pushes[0];
  assert.equal(job.stale(), false);
  scanner.outcomeHandler({ type: 'ready', job, key: job.key, svg: '<svg/>', renderId: job.renderId });
  assert.deepEqual(cards.map(c => c.calls.showSvg), [0, 1]);
});

test('leaving the viewport invalidates pending work and allows re-entry', async t => {
  const { queue, cards, sandbox } = await visibleScanner(t, ['graph TD\nA-->B']);
  await waitFor(() => queue.pushes.length);
  sandbox.intersect(cards[0], false);
  assert.equal(queue.pushes[0].stale(), true);
  sandbox.intersect(cards[0], true);
  assert.ok(await waitFor(() => queue.pushes.length === 2));
});

test('an offscreen edit invalidates the old cache identity before prerender', async t => {
  const env = await boot({ sources: ['graph TD\nA-->B'], lazy: true, prerender: true });
  const scanner = env.MMS.startScanner(env.app);
  t.after(() => scanner.dispose());
  const initial = scanner.debug()[0].key;
  env.blocks[0]._source += '-->C';
  scanner.rescan();
  await delay(650);
  env.doc.hidden = false;
  env.activity.on = true;
  const job = await nextAttempt(env, scanner);
  assert.ok(job);
  assert.notEqual(job.key.slice(0, 16), initial);
  assert.equal(job.source, env.blocks[0]._source);
});

test('a late cache read cannot inject the preceding stream revision', async t => {
  const env = await boot({ sources: ['graph TD\nA-->B'], lazy: true });
  let resolveRead;
  env.app.cache.get = () => new Promise(resolve => { resolveRead = resolve; });
  const scanner = env.MMS.startScanner(env.app);
  t.after(() => scanner.dispose());
  const card = env.created[0].card;
  env.sandbox.intersect(card, true);
  await waitFor(() => resolveRead);
  env.blocks[0]._source += '-->C';
  scanner.rescan();
  resolveRead({svg: '<svg/>', renderId: 'mms-old'});
  await Promise.resolve();
  assert.equal(card.calls.showSvg, 0);
});

test('cache hits are mounted in separate frames and distant cards release their SVG', async t => {
  const env = await boot({ sources: ['graph TD\nA-->B', 'graph TD\nC-->D'], lazy: true });
  const frames = [];
  env.sandbox.requestAnimationFrame = cb => frames.push(cb);
  env.app.cache.get = key => Promise.resolve({ key, svg: '<svg/>', renderId: 'mms-cache' });
  const scanner = env.MMS.startScanner(env.app);
  t.after(() => scanner.dispose());
  const cards = env.created.map(entry => entry.card);
  for (const card of cards) env.sandbox.intersect(card, true);
  await waitFor(() => frames.length || cards[0].calls.showSvg);
  assert.equal(cards[0].calls.showSvg, 0);
  frames.shift()();
  assert.deepEqual(cards.map(c => c.calls.showSvg), [1, 0]);
  frames.shift()();
  assert.equal(cards[1].calls.showSvg, 1);
  cards[0].suspend = () => { cards[0].state.phase = 'suspended'; return true; };
  env.sandbox.intersect(cards[0], false);
  assert.ok(await waitFor(() => cards[0].state.phase === 'suspended'));
});

test('large diagrams stay lazy when the page is idle', async t => {
  const env = await boot({ sources: ['graph TD\n' + 'A-->B\n'.repeat(800)], lazy: true, prerender: true });
  const scanner = env.MMS.startScanner(env.app);
  t.after(() => scanner.dispose());
  env.doc.hidden = false;
  env.activity.on = true;
  scanner.schedulePrerender();
  await delay(20);
  assert.equal(env.queue.pushes.length, 0);
  env.sandbox.intersect(env.created[0].card, true);
  assert.ok(await waitFor(() => env.queue.pushes.length === 1));
  assert.equal(env.queue.pushes[0].background, undefined);
});
