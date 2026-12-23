import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

async function setup() {
  let time = 0;
  let nextId = 0;
  let hidden = false;
  const timers = new Map();
  const now = () => time;
  const context = vm.createContext({
    performance: { now },
    setTimeout(fn, delay) {
      timers.set(++nextId, { fn, at: time + delay });
      return nextId;
    },
    clearTimeout(id) { timers.delete(id); }
  });
  for (const file of ['config.js', 'scheduling.js', 'queue.js', 'stats.js']) {
    const source = await readFile(new URL('../src/client/' + file, import.meta.url), 'utf8');
    vm.runInContext(source, context, { filename: file });
  }
  const mms = context.__MMS__;
  const scheduler = mms.createVisibilityScheduler(now, () => hidden, () => 0);
  const started = [];
  const queue = mms.createQueue({
    renderer: {
      render(job) { started.push(job.uid); return Promise.resolve({ svg: '<svg/>' }); },
      reset() {}
    },
    select: scheduler.select,
    paused: scheduler.paused,
    cooldownMs: 120
  });
  async function advance(end) {
    for (;;) {
      await Promise.resolve();
      const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      time = next[1].at;
      timers.delete(next[0]);
      next[1].fn();
    }
    time = end;
  }
  return { scheduler, queue, timers, started, advance, mms, setHidden(value) { hidden = value; } };
}

function card(uid, distance, { since = 0, manual = false, heavy = false, onDrop } = {}) {
  return { uid, source: 'A'.repeat(heavy ? 5000 : 20), priority: () => ({ since, manual, distance }), onDrop };
}

test('fast scroll defers layouts, offscreen cancellation is silent, and manual retry is first', async () => {
  const { scheduler, queue, started, advance } = await setup();
  const dropped = [];
  const scroll = { scrollTop: 0, clientHeight: 600 };
  scheduler.scrollPending();
  scheduler.sampleScroll([scroll]);
  const a = queue.push(card('A', 30, { onDrop: () => dropped.push('A') }));
  queue.push(card('B', 10));
  await advance(40);
  scroll.scrollTop = 860;
  scheduler.scrollPending();
  scheduler.sampleScroll([scroll]);
  a.cancel();
  await advance(50);
  queue.push(card('C', 100, { manual: true, heavy: true }));
  await advance(50);
  assert.deepEqual(started, ['C']);
  await advance(189);
  assert.deepEqual(started, ['C']);
  await advance(190);
  assert.deepEqual(started, ['C', 'B']);
  assert.deepEqual(dropped, []);
});

test('visibility refresh chooses the closest card and uses no hidden wakeups', async () => {
  const { scheduler, queue, timers, started, advance, setHidden } = await setup();
  setHidden(true);
  queue.push(card('far', 250));
  queue.push(card('near', 10));
  assert.equal(timers.size, 0);
  setHidden(false);
  scheduler.recheck(true);
  queue.requestWake();
  await advance(500);
  assert.deepEqual(started, []);
  scheduler.recheck(false);
  queue.requestWake();
  await advance(532);
  assert.deepEqual(started, ['near', 'far']);
});

test('composition admits light work and one overdue layout per 1500 ms', async () => {
  const { scheduler, queue, started, advance } = await setup();
  scheduler.input('compositionstart');
  queue.push(card('younger', 5, { since: 30, heavy: true }));
  queue.push(card('older', 200, { heavy: true }));
  queue.push(card('light', 20));
  await advance(0);
  assert.deepEqual(started, ['light']);
  await advance(1499);
  assert.deepEqual(started, ['light']);
  await advance(1600);
  assert.deepEqual(started, ['light', 'older']);
  scheduler.input('compositionend');
  queue.requestWake();
  await advance(1900);
  assert.deepEqual(started, ['light', 'older', 'younger']);
});

test('reset drops a delayed layout once and its obsolete wakeup cannot start it', async () => {
  const { scheduler, queue, timers, started, advance } = await setup();
  let drops = 0;
  scheduler.input('input');
  queue.push(card('stale', 3, { heavy: true, onDrop: () => drops++ }));
  await advance(0);
  assert.equal(timers.size, 1);
  queue.reset();
  assert.equal(timers.size, 0);
  queue.push(card('fresh', 3));
  await advance(2000);
  assert.deepEqual(started, ['fresh']);
  assert.equal(drops, 1);
});

test('a promoted job retains its slot and a late drop cannot cancel another job', async () => {
  const { scheduler, queue, started, advance } = await setup();
  scheduler.scrollPending();
  const background = { uid: 'shared', background: true, source: 'A' };
  const handle = queue.push(background);
  queue.push({ uid: 'old', background: true, source: 'B' });
  background.background = false;
  background.priority = card('shared', 1).priority;
  assert.equal(queue.dropBackground(), 1);
  scheduler.sampleScroll([]);
  queue.requestWake();
  await advance(3);
  queue.push(card('next', 1));
  handle.cancel();
  await advance(50);
  assert.deepEqual(started, ['shared', 'next']);
});
