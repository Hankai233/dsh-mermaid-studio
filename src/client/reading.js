/* Fullscreen node search and minimap. */
(function (g) {
  'use strict';
  var MMS = g.__MMS__;
  var doc = g.document;

  function element(tag, name, text) {
    var node = doc.createElement(tag);
    if (name) node.className = name;
    if (text) node.textContent = text;
    return node;
  }

  function button(kind, label, action) {
    var node = element('button', 'mms-btn mms-btn-icon');
    node.type = 'button';
    node.title = label;
    node.setAttribute('aria-label', label);
    node.append(MMS.icons.build(MMS.icons.paths[kind]));
    node.addEventListener('click', action);
    return node;
  }

  function mapLayout(state) {
    if (!(state.w > 0 && state.h > 0 && state.s > 0)) return null;
    var k = Math.min(164 / state.w, 104 / state.h);
    return { k: k, x: (180 - state.w * k) / 2, y: (120 - state.h * k) / 2 };
  }

  function visibleRect(state) {
    var x = Math.max(0, Math.min(state.w, -state.x / state.s));
    var y = Math.max(0, Math.min(state.h, -state.y / state.s));
    return { x: x, y: y, w: Math.max(0, Math.min(state.w, (state.vw - state.x) / state.s) - x),
      h: Math.max(0, Math.min(state.h, (state.vh - state.y) / state.s) - y) };
  }

  function minimap(shell, controller, mode) {
    var wrapper = element('div', 'mms-minimap');
    var surface = element('div', 'mms-minimap-surface');
    surface.tabIndex = 0;
    surface.setAttribute('role', 'group');
    surface.setAttribute('aria-label', '小地图，方向键移动，Home 适应全图');
    var toggle = button('minimap', '小地图', function () {
      wrapper.dataset.expanded = String(wrapper.dataset.expanded !== 'true');
      toggle.setAttribute('aria-expanded', wrapper.dataset.expanded);
      if (wrapper.dataset.expanded === 'true') surface.focus();
    });
    toggle.setAttribute('aria-expanded', 'false');
    var canvas = element('canvas');
    var frame = element('div', 'mms-minimap-frame');
    surface.append(canvas, frame);
    wrapper.append(toggle, surface);
    shell.append(wrapper);
    var layout, state, shown = false, drag, nodes = [], revision = 0, drawn = '';
    var events = new AbortController();

    function on(target, name, fn) { target.addEventListener(name, fn, { signal: events.signal }); }

    function update(value) {
      state = value;
      wrapper.dataset.compact = String(state.vw < 480 || state.vh < 320);
      layout = mapLayout(state);
      if (!layout) { wrapper.hidden = true; return; }
      var rect = visibleRect(state);
      var ratio = Math.min(rect.w / state.w, rect.h / state.h);
      shown = mode() === 'always' || (mode() === 'auto' && !!nodes.length && ratio < (shown ? 0.92 : 0.85));
      wrapper.hidden = !shown;
      if (!shown) { stop(); return; }
      var dpr = Math.min(3, g.devicePixelRatio || 1);
      var signature = [state.w, state.h, dpr, revision].join('/');
      if (signature !== drawn) {
        drawn = signature;
        canvas.width = 180 * dpr;
        canvas.height = 120 * dpr;
        var context = canvas.getContext('2d');
        if (context) {
          context.scale(dpr, dpr);
          context.strokeStyle = 'rgba(125, 125, 145, 0.75)';
          context.strokeRect(layout.x, layout.y, state.w * layout.k, state.h * layout.k);
          context.fillStyle = 'rgba(105, 125, 180, 0.62)';
          nodes.forEach(function (box) {
            if (box) context.fillRect(layout.x + box.x * layout.k, layout.y + box.y * layout.k,
              Math.max(1, box.w * layout.k), Math.max(1, box.h * layout.k));
          });
        }
      }
      Object.assign(frame.style, {
        left: layout.x + rect.x * layout.k + 'px', top: layout.y + rect.y * layout.k + 'px',
        width: rect.w * layout.k + 'px', height: rect.h * layout.k + 'px'
      });
    }

    function stop() {
      if (!drag) return false;
      var id = drag.id;
      drag = null;
      try { surface.releasePointerCapture(id); } catch (error) { /* already released */ }
      return true;
    }

    on(surface, 'pointerdown', function (event) {
      if (event.button !== 0 || !layout || !state) return;
      var box = surface.getBoundingClientRect();
      var x = (event.clientX - box.left - layout.x) / layout.k;
      var y = (event.clientY - box.top - layout.y) / layout.k;
      if (x < 0 || y < 0 || x > state.w || y > state.h) return;
      event.preventDefault();
      surface.focus();
      if (event.target !== frame) controller.centerOn(x, y);
      var start = controller.snapshot();
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY,
        u: (start.vw / 2 - start.x) / start.s, v: (start.vh / 2 - start.y) / start.s };
      try { surface.setPointerCapture(event.pointerId); } catch (error) { /* pointerleave handles fallback */ }
    });
    on(surface, 'pointermove', function (event) {
      if (!drag || drag.id !== event.pointerId) return;
      controller.centerOn(drag.u + (event.clientX - drag.x) / layout.k, drag.v + (event.clientY - drag.y) / layout.k);
    });
    on(surface, 'pointerup', stop);
    on(surface, 'pointercancel', stop);
    on(surface, 'lostpointercapture', stop);
    on(surface, 'pointerleave', function () { if (drag && !surface.hasPointerCapture(drag.id)) stop(); });
    on(g, 'blur', stop);
    on(surface, 'keydown', function (event) {
      if (!state) return;
      var horizontal = (event.key === 'ArrowRight') - (event.key === 'ArrowLeft');
      var vertical = (event.key === 'ArrowDown') - (event.key === 'ArrowUp');
      if (event.key === 'Home') controller.fitPage();
      else if (horizontal || vertical) {
        controller.centerOn((state.vw * (0.5 + horizontal * 0.1) - state.x) / state.s,
          (state.vh * (0.5 + vertical * 0.1) - state.y) / state.s);
      } else return;
      event.preventDefault();
      event.stopPropagation();
    });

    var unsubscribe = controller.subscribeTransform(update);
    return {
      setNodes: function (values) {
        nodes = values.map(function (node) { return controller.contentRect(node.el); }).filter(Boolean);
        revision += 1;
        update(controller.snapshot());
      },
      refresh: function () { update(controller.snapshot()); },
      escape: function () {
        if (stop()) return true;
        if (wrapper.dataset.expanded !== 'true' || !toggle.getClientRects().length) return false;
        wrapper.dataset.expanded = 'false';
        toggle.setAttribute('aria-expanded', 'false');
        toggle.focus();
        return true;
      },
      dispose: function () { stop(); unsubscribe(); events.abort(); wrapper.remove(); }
    };
  }

  function createReading(options) {
    var bar = options.bar;
    var shell = options.shell;
    var controller = options.controller;
    var trigger = button('search', '查找节点', open);
    trigger.title = '查找节点（Ctrl/⌘+F）';
    trigger.setAttribute('aria-expanded', 'false');
    var panel = element('div', 'mms-search');
    panel.setAttribute('role', 'search');
    panel.setAttribute('aria-label', '查找节点');
    var input = element('input');
    input.type = 'search';
    input.placeholder = '节点名称';
    input.setAttribute('aria-label', '节点名称');
    var previous = button('previous', '上一项', function () { step(-1); });
    var next = button('next', '下一项', function () { step(1); });
    var count = element('span');
    count.setAttribute('role', 'status');
    panel.append(input, previous, next, count, button('close', '关闭', function () { close(true); }));
    panel.hidden = trigger.hidden = true;
    bar.insertBefore(trigger, options.before);
    shell.append(panel);
    var status = element('div', 'mms-relation-status');
    status.setAttribute('role', 'status');
    shell.append(status);
    var map = minimap(shell, controller, options.minimap);
    var binding, hits = [], current = -1, timer, composing = false;
    var frame = 0, manualPan = false;
    var events = new AbortController();
    function position() {
      if (panel.hidden) return;
      panel.style.top = bar.offsetTop + bar.offsetHeight + 8 + 'px';
      if (!manualPan && hits[current]) focus(hits[current]);
    }
    var observer = new ResizeObserver(function () {
      if (!frame && !panel.hidden) frame = g.requestAnimationFrame(function () {
        frame = 0;
        position();
      });
    });
    observer.observe(bar);
    observer.observe(shell);
    observer.observe(panel);
    options.viewport.addEventListener('pointermove', function () {
      if (options.viewport.hasAttribute('data-dragging')) manualPan = true;
    }, { signal: events.signal });
    shell.addEventListener('pointerdown', function (event) {
      if (event.target.closest('.mms-minimap-surface')) manualPan = true;
    }, { signal: events.signal });

    function focus(item, animate) {
      var viewTop = options.viewport.getBoundingClientRect().top;
      var top = Math.max(0, bar.getBoundingClientRect().bottom - viewTop);
      if (!panel.hidden) top = Math.max(top, panel.getBoundingClientRect().bottom - viewTop);
      var label = item.labelElement && controller.contentRect(item.labelElement);
      controller.focusRect(controller.contentRect(item.el), 24, top, label && label.h, animate);
    }

    function select(move, animate) {
      var item = hits[current] || null;
      binding.updateSearch(hits, item);
      previous.disabled = next.disabled = !hits.length;
      count.textContent = hits.length
        ? (current + 1) + ' / ' + hits.length + (item.id ? ' · ' + item.id : '')
        : MMS.diagram.normalize(input.value) ? '未找到节点' : '';
      if (move && item && !manualPan) focus(item, animate);
    }

    function run(id, preserveView) {
      clearTimeout(timer);
      if (!binding || panel.hidden || composing) return;
      hits = MMS.diagram.matchNodes(binding.graph.nodes, input.value);
      var stable = id && binding.graph.byId.get(id);
      current = hits.length ? Math.max(0, hits.indexOf(stable)) : -1;
      select(!preserveView);
    }

    function step(delta) {
      if (!hits.length || composing) return;
      manualPan = false;
      current = (current + delta + hits.length) % hits.length;
      select(true, true);
    }

    function open() {
      if (!binding || !binding.graph.nodes.length) return false;
      panel.inert = false;
      panel.hidden = false;
      manualPan = false;
      position();
      trigger.setAttribute('aria-expanded', 'true');
      input.focus();
      input.select();
      run();
      return true;
    }

    function close(focusTrigger) {
      if (panel.hidden) return false;
      clearTimeout(timer);
      controller.cancelPan();
      panel.inert = true;
      panel.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      input.value = '';
      composing = false;
      hits = [];
      current = -1;
      count.textContent = '';
      if (binding) binding.updateSearch([], null);
      if (focusTrigger && !trigger.hidden) trigger.focus();
      return true;
    }

    function inputChanged() {
      controller.cancelPan();
      clearTimeout(timer);
      if (composing) return;
      if (!input.value) run();
      else timer = setTimeout(run, 120);
    }

    input.addEventListener('compositionstart', function () { composing = true; clearTimeout(timer); });
    input.addEventListener('compositionend', function () { composing = false; inputChanged(); });
    input.addEventListener('input', inputChanged);
    input.addEventListener('keydown', function (event) {
      if (event.isComposing || composing || event.key !== 'Enter') return;
      event.preventDefault();
      step(event.shiftKey ? -1 : 1);
    });

    return {
      replace: function (svg, preserveView) {
        var id = hits[current] && hits[current].id;
        if (binding) binding.dispose();
        MMS.diagram.clearMarks(svg);
        binding = MMS.diagram.bind({ svg: svg, viewport: options.viewport, status: status,
          enabled: options.enabled, doubleClick: options.doubleClick, locked: options.getLock(), onLock: options.onLock, focus: focus, fullscreen: true });
        trigger.hidden = !binding.graph.nodes.length;
        if (trigger.hidden) close(false);
        else run(id, preserveView);
        map.setNodes(binding.graph.nodes);
      },
      keydown: function (event) {
        if (!shell.contains(doc.activeElement) || event.isComposing || composing) return false;
        if (event.key === 'Escape') return close(true) || map.escape() || !!(binding && binding.unlock());
        if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'f' &&
            (!event.target.closest || !event.target.closest('input,textarea,[contenteditable]') || event.target === input)) return open();
        return false;
      },
      refresh: function () { if (binding) binding.refresh(); map.refresh(); },
      dispose: function () {
        clearTimeout(timer);
        events.abort();
        observer.disconnect();
        if (frame) g.cancelAnimationFrame(frame);
        if (binding) binding.dispose();
        map.dispose();
      }
    };
  }

  MMS.reading = { create: createReading, mapLayout: mapLayout, visibleRect: visibleRect };
})(globalThis);
