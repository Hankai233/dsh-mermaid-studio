/**
 * The fullscreen toolbar must expose the card's colour and layout controls and
 * follow the same card state. These tests drive the real viewer module with a
 * tiny DOM and a card double, so no browser or renderer is needed.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

function matches(node, selector) {
  if (selector.startsWith('.')) {
    return (' ' + node.className + ' ').includes(' ' + selector.slice(1) + ' ');
  }
  const attr = /^\[([^\]=]+)(?:="([^"]*)")?\]$/.exec(selector);
  if (attr) {
    if (attr[1] === 'tabindex' && node.tabIndex === 0) return true;
    if (attr[2] === undefined) return node.hasAttribute(attr[1]);
    return node.getAttribute(attr[1]) === attr[2];
  }
  return node.tagName.toLowerCase() === selector.toLowerCase();
}

function makeDocument() {
  const doc = { activeElement: null };

  function makeElement(tag) {
    const listeners = new Map();
    const el = {
      tagName: String(tag).toUpperCase(),
      ownerDocument: doc,
      attrs: {},
      style: { overflow: '' },
      children: [],
      parentNode: null,
      className: '',
      type: '',
      title: '',
      textContent: '',
      value: '',
      hidden: false,
      disabled: false,
      tabIndex: -1,
      get firstElementChild() {
        return el.children[0] || null;
      },
      get lastElementChild() {
        return el.children[el.children.length - 1] || null;
      },
      get isConnected() {
        let node = el;
        while (node) {
          if (node === doc.documentElement || node === doc.body) return true;
          node = node.parentNode;
        }
        return false;
      },
      appendChild(child) {
        if (child.parentNode) child.parentNode.removeChild(child);
        el.children.push(child);
        child.parentNode = el;
        return child;
      },
      removeChild(child) {
        const at = el.children.indexOf(child);
        if (at < 0) throw new Error('not a child');
        el.children.splice(at, 1);
        child.parentNode = null;
        return child;
      },
      replaceChild(next, old) {
        if (next.parentNode) next.parentNode.removeChild(next);
        const at = el.children.indexOf(old);
        if (at < 0) throw new Error('not a child');
        el.children[at] = next;
        next.parentNode = el;
        old.parentNode = null;
        return old;
      },
      setAttribute(name, value) {
        el.attrs[name] = String(value);
      },
      getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(el.attrs, name) ? el.attrs[name] : null;
      },
      hasAttribute(name) {
        return Object.prototype.hasOwnProperty.call(el.attrs, name);
      },
      removeAttribute(name) {
        delete el.attrs[name];
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        if (listeners.has(type)) listeners.get(type).delete(fn);
      },
      dispatch(type, props) {
        const event = Object.assign(
          {
            type,
            target: el,
            currentTarget: el,
            preventDefault() {},
            stopPropagation() {}
          },
          props
        );
        const set = listeners.get(type);
        if (set) {
          for (const fn of Array.from(set)) fn(event);
        }
        return event;
      },
      click() {
        if (!el.disabled) el.dispatch('click');
      },
      contains(node) {
        while (node) {
          if (node === el) return true;
          node = node.parentNode;
        }
        return false;
      },
      querySelectorAll(selector) {
        const found = [];
        const parts = selector.split(',').map((part) => part.trim());
        function visit(node) {
          for (const child of node.children) {
            if (parts.some((part) => matches(child, part))) found.push(child);
            visit(child);
          }
        }
        visit(el);
        return found;
      },
      querySelector(selector) {
        return el.querySelectorAll(selector)[0] || null;
      },
      cloneNode(deep) {
        const copy = makeElement(tag);
        copy.attrs = { ...el.attrs };
        copy.style = { ...el.style };
        copy.className = el.className;
        copy.type = el.type;
        copy.title = el.title;
        copy.tabIndex = el.tabIndex;
        copy.hidden = el.hidden;
        copy.disabled = el.disabled;
        if (deep) {
          for (const child of el.children) copy.appendChild(child.cloneNode(true));
        }
        return copy;
      },
      focus() {
        doc.activeElement = el;
      },
      blur() {
        if (doc.activeElement === el) doc.activeElement = doc.body;
      }
    };
    return el;
  }

  doc.createElement = makeElement;
  doc.createElementNS = (_namespace, tag) => makeElement(tag);
  doc.addEventListener = (type, fn) => {
    if (!doc._listeners) doc._listeners = new Map();
    if (!doc._listeners.has(type)) doc._listeners.set(type, new Set());
    doc._listeners.get(type).add(fn);
  };
  doc.removeEventListener = (type, fn) => {
    if (doc._listeners && doc._listeners.has(type)) doc._listeners.get(type).delete(fn);
  };
  doc.documentElement = makeElement('html');
  doc.body = makeElement('body');
  doc.documentElement.appendChild(doc.body);
  doc.activeElement = doc.body;
  return doc;
}

async function load() {
  const doc = makeDocument();
  const timers = new Map();
  const frames = [];
  let nextTimer = 1;
  const sandbox = {
    console,
    document: doc,
    setTimeout(fn) {
      const id = nextTimer++;
      timers.set(id, fn);
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    requestAnimationFrame(fn) {
      frames.push(fn);
      return frames.length;
    }
  };
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);
  for (const name of ['share.js', 'viewer.js']) {
    const source = await readFile(new URL('../src/client/' + name, import.meta.url), 'utf8');
    vm.runInContext(source, context, { filename: name });
  }
  const MMS = sandbox.__MMS__;
  MMS.icons = { build(kind) {
    const svg = doc.createElement('svg');
    svg.setAttribute('data-icon', kind);
    return svg;
  }, paths: { layoutVertical: 'vertical', layoutHorizontal: 'horizontal', palette: 'palette' } };
  const controllers = [];
  MMS.createViewport = function (options) {
    const controller = {
      options,
      fitCalls: 0,
      disposed: false,
      fitPage() {
        controller.fitCalls += 1;
      },
      state() {
        return { s: 1 };
      },
      dispose() {
        controller.disposed = true;
      }
    };
    controllers.push(controller);
    return controller;
  };
  return {
    MMS,
    doc,
    timers,
    controllers,
    flushFrames() {
      while (frames.length) frames.shift()();
    }
  };
}

function makeCard(doc) {
  const listeners = new Set();
  const svgFor = (version) => {
    const svg = doc.createElement('svg');
    svg.setAttribute('data-version', version);
    return svg;
  };
  const card = {
    calls: [],
    svg: svgFor('horizontal'),
    ready: true,
    controls: {
      colors: {
        hidden: false,
        pressed: true,
        label: '自动配色 ✓',
        title: '关闭自动配色，恢复原图颜色'
      },
      layout: {
        hidden: false,
        disabled: false,
        label: '切换纵排',
        title: '切换纵排'
      }
    },
    setSvg(version) {
      card.svg = svgFor(version);
    },
    getSvg() {
      return card.ready ? card.svg : null;
    },
    getDisplayedSvg() {
      return card.svg;
    },
    getControls() {
      return card.controls;
    },
    toggleColors() {
      card.calls.push('colors');
      return true;
    },
    toggleLayout() {
      card.calls.push('layout');
      return true;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    emit(reason) {
      for (const fn of Array.from(listeners)) fn(reason);
    },
    listenerCount() {
      return listeners.size;
    }
  };
  return card;
}

test('fullscreen toolbar has the same controls and invokes the card actions', async () => {
  const env = await load();
  const card = makeCard(env.doc);
  const viewer = env.MMS.createViewer({ exporter: {}, onExport() {} });

  viewer.open(card);
  const overlay = env.doc.body.querySelector('[data-mms-overlay]');
  assert.ok(overlay);
  assert.equal(env.doc.body.style.overflow, 'hidden');
  const bar = overlay.querySelector('.mms-float');
  assert.equal(bar.children[0].className, 'mms-btn mms-btn-icon mms-layout');
  assert.equal(bar.children[1].className, 'mms-btn mms-btn-icon mms-colors');
  const layout = overlay.querySelector('.mms-layout');
  const colors = overlay.querySelector('.mms-colors');
  assert.equal(layout.hidden, false);
  assert.equal(layout.disabled, false);
  assert.equal(layout.textContent, '');
  assert.equal(layout.firstElementChild.getAttribute('data-icon'), 'vertical');
  assert.equal(colors.hidden, false);
  assert.equal(colors.textContent, '');
  assert.equal(colors.firstElementChild.getAttribute('data-icon'), 'palette');
  assert.equal(colors.getAttribute('aria-pressed'), 'true');
  assert.equal(colors.title, '关闭自动配色，恢复原图颜色');

  layout.click();
  colors.click();
  assert.deepEqual(card.calls, ['layout', 'colors']);

  bar.children[bar.children.length - 1].click();
  assert.equal(viewer.isOpen(), false);
  assert.equal(env.doc.body.children.length, 0);
  assert.equal(env.doc.body.style.overflow, '');
  assert.equal(card.listenerCount(), 0);
  assert.equal(env.controllers[0].disposed, true);
  assert.equal(env.timers.size, 0);
});

test('fullscreen follows card layout, colour and visibility changes', async () => {
  const env = await load();
  const card = makeCard(env.doc);
  const viewer = env.MMS.createViewer({ exporter: {}, onExport() {} });

  viewer.open(card);
  env.flushFrames();
  const controller = env.controllers[0];
  const overlay = env.doc.body.querySelector('[data-mms-overlay]');
  const layout = overlay.querySelector('.mms-layout');
  const colors = overlay.querySelector('.mms-colors');
  const stage = overlay.querySelector('.mms-stage');
  assert.equal(stage.firstElementChild.getAttribute('data-version'), 'horizontal');
  // One fit, in the frame after insertion: the old synchronous fitPage() in
  // open() was removed so opening the overlay does not force layout twice.
  assert.equal(controller.fitCalls, 1);

  card.controls.layout.disabled = true;
  card.emit('controls');
  assert.equal(layout.disabled, true);

  card.setSvg('vertical');
  card.controls.layout.disabled = false;
  card.controls.layout.vertical = true;
  card.controls.layout.title = '恢复横排';
  card.emit('ready');
  assert.equal(layout.disabled, false);
  assert.equal(layout.firstElementChild.getAttribute('data-icon'), 'horizontal');
  assert.equal(stage.firstElementChild.getAttribute('data-version'), 'vertical');
  assert.equal(controller.fitCalls, 1);
  env.flushFrames();
  assert.equal(controller.fitCalls, 2);

  card.setSvg('vertical-original');
  card.controls.colors.pressed = false;
  card.controls.colors.label = '自动配色';
  card.controls.colors.title = '按节点含义和流程结构配色，保留手写样式';
  card.emit('colors');
  assert.equal(colors.textContent, '');
  assert.equal(colors.getAttribute('aria-pressed'), 'false');
  assert.equal(colors.title, '按节点含义和流程结构配色，保留手写样式');
  assert.equal(stage.firstElementChild.getAttribute('data-version'), 'vertical-original');
  assert.equal(controller.fitCalls, 2);
  assert.equal(env.timers.size, 1);

  card.controls.colors.hidden = true;
  card.controls.layout.hidden = true;
  card.emit('controls');
  assert.equal(colors.hidden, true);
  assert.equal(layout.hidden, true);

  card.emit('dispose');
  assert.equal(viewer.isOpen(), false);
  assert.equal(controller.disposed, true);
  assert.equal(card.listenerCount(), 0);
  assert.equal(env.doc.body.style.overflow, '');
});

test('unsupported controls stay hidden in fullscreen', async () => {
  const env = await load();
  const card = makeCard(env.doc);
  card.controls.colors.hidden = true;
  card.controls.layout.hidden = true;
  const viewer = env.MMS.createViewer({ exporter: {}, onExport() {} });
  viewer.open(card);
  const overlay = env.doc.body.querySelector('[data-mms-overlay]');
  assert.equal(overlay.querySelector('.mms-colors').hidden, true);
  assert.equal(overlay.querySelector('.mms-layout').hidden, true);
  viewer.close();
});

test('focus trap skips hidden and disabled controls', async () => {
  const env = await load();
  const card = makeCard(env.doc);
  card.controls.layout.hidden = true;
  const viewer = env.MMS.createViewer({ exporter: {}, onExport() {} });
  viewer.open(card);
  const overlay = env.doc.body.querySelector('[data-mms-overlay]');
  const colors = overlay.querySelector('.mms-colors');
  const viewport = overlay.querySelector('.mms-vp');
  const pressTab = (shiftKey) => {
    const event = {
      key: 'Tab',
      shiftKey,
      target: env.doc.activeElement,
      prevented: false,
      preventDefault() {
        event.prevented = true;
      },
      stopPropagation() {}
    };
    for (const fn of env.doc._listeners.get('keydown')) fn(event);
    return event;
  };

  viewport.focus();
  assert.equal(pressTab(false).prevented, true);
  assert.equal(env.doc.activeElement, colors);
  assert.equal(pressTab(true).prevented, true);
  assert.equal(env.doc.activeElement, viewport);

  card.controls.layout.hidden = false;
  card.controls.layout.disabled = true;
  card.emit('controls');
  viewport.focus();
  assert.equal(pressTab(false).prevented, true);
  assert.equal(env.doc.activeElement, colors);
  viewer.close();
});

test('colour refresh still updates the displayed SVG while a replacement is pending', async () => {
  const env = await load();
  const card = makeCard(env.doc);
  const viewer = env.MMS.createViewer({ exporter: {}, onExport() {} });
  viewer.open(card);
  env.flushFrames();
  const controller = env.controllers[0];
  const overlay = env.doc.body.querySelector('[data-mms-overlay]');
  const colors = overlay.querySelector('.mms-colors');
  const stage = overlay.querySelector('.mms-stage');

  card.ready = false;
  card.setSvg('old-unpainted');
  card.controls.colors.pressed = false;
  card.controls.colors.label = '自动配色';
  card.emit('colors');
  assert.equal(card.getSvg(), null);
  assert.equal(colors.textContent, '');
  assert.equal(colors.getAttribute('aria-pressed'), 'false');
  assert.equal(stage.firstElementChild.getAttribute('data-version'), 'old-unpainted');
  assert.equal(controller.fitCalls, 1);
  viewer.close();
});

test('fullscreen pauses the card controller while open and restores it on close', async () => {
  const env = await load();
  const card = makeCard(env.doc);
  card.paused = 0;
  card.pauseLayout = () => { card.paused += 1; };
  card.resumeLayout = () => { card.paused -= 1; };
  const viewer = env.MMS.createViewer({ exporter: {}, onExport() {} });
  viewer.open(card);
  env.flushFrames();
  assert.equal(card.paused, 1);
  viewer.close();
  assert.equal(card.paused, 0);
});

test('a card entering the error state closes the fullscreen clone instead of showing a stale SVG', async () => {
  const env = await load();
  const card = makeCard(env.doc);
  const viewer = env.MMS.createViewer({ exporter: {}, onExport() {} });
  viewer.open(card);
  env.flushFrames();
  assert.equal(viewer.isOpen(), true);
  card.emit('error');
  assert.equal(viewer.isOpen(), false, 'overlay closes so the card error + retry controls are visible');
});
