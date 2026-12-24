/* Shared interaction index for sanitized Mermaid flowcharts. */
(function (g) {
  'use strict';
  var MMS = g.__MMS__;

  function normalize(value) {
    return String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function matchRank(text, query) {
    if (text === query) return 0;
    if (text.startsWith(query)) return 1;
    if (text.includes(query)) return 2;
    if (Array.from(query).length < 2) return -1;
    var at = 0;
    for (var char of query) {
      at = text.indexOf(char, at);
      if (at < 0) return -1;
      at += char.length;
    }
    return 3;
  }

  function bareId(id) {
    return String(id || '').replace(/^flowchart-(.+)-\d+$/, '$1').replace(/^flowchart-(.+)$/, '$1');
  }

  function localId(svg, id) {
    var prefix = svg.id + '-';
    return id && svg.id && id.startsWith(prefix) ? id.slice(prefix.length) : id;
  }

  function endpoints(id, classes, ids) {
    var start = /(?:^|\s)LS-([^\s]+)/.exec(classes);
    var end = /(?:^|\s)LE-([^\s]+)/.exec(classes);
    if (start && end && ids.has(start[1]) && ids.has(end[1])) return [start[1], end[1]];
    var match = /^L_(.+)_\d+$/.exec(id);
    if (!match) return null;
    var pair = match[1];
    var result = null;
    for (var i = pair.indexOf('_'); i >= 0; i = pair.indexOf('_', i + 1)) {
      var left = pair.slice(0, i);
      var right = pair.slice(i + 1);
      if (!ids.has(left) || !ids.has(right)) continue;
      if (result) return null;
      result = [left, right];
    }
    return result;
  }

  function labelOf(node, id) {
    var labels = ['.nodeLabel', '.label', 'text'].flatMap(function (selector) {
      return Array.from(node.querySelectorAll(selector));
    });
    for (var label of labels) {
      if (label.closest('defs,desc,title,[hidden],[aria-hidden="true"]') ||
          g.getComputedStyle(label).visibility === 'hidden' || !label.getClientRects().length) continue;
      var text = label.textContent.replace(/\s+/g, ' ').trim();
      if (text) return { text: text, element: label };
    }
    return { text: id, element: null };
  }

  function index(svg) {
    var nodes = [];
    var byElement = new Map();
    var byId = new Map();
    if (!svg || !svg.matches('[aria-roledescription="flowchart"],[aria-roledescription="flowchart-v2"]') &&
        !svg.querySelector('.flowchart-link, .flowchart-label')) return { nodes, byElement, byId };
    for (var node of svg.querySelectorAll('g.node')) {
      var id = bareId(localId(svg, node.id));
      var label = labelOf(node, id);
      var item = { id: id, label: label.text, labelElement: label.element, text: normalize(label.text),
        el: node, edges: [] };
      nodes.push(item);
      byElement.set(node, item);
      if (id) byId.set(id, byId.has(id) ? null : item);
    }
    for (var path of svg.querySelectorAll('path.flowchart-link')) {
      var pair = endpoints(localId(svg, path.id), path.getAttribute('class') || '', byId);
      if (!pair) continue;
      var a = byId.get(pair[0]);
      var b = byId.get(pair[1]);
      if (!a || !b) continue;
      var forward = !!path.getAttribute('marker-end');
      var backward = !!path.getAttribute('marker-start');
      var loop = a === b && (forward || backward);
      a.edges.push({ el: path, other: b, up: loop || backward, down: loop || forward });
      if (a !== b) b.edges.push({ el: path, other: a, up: forward, down: backward });
    }
    return { nodes, byElement, byId };
  }

  function matchNodes(nodes, value) {
    var query = normalize(value);
    if (!query) return [];
    var groups = [[], [], [], []];
    nodes.forEach(function (node) {
      var rank = matchRank(node.text, query);
      if (rank >= 0) groups[rank].push(node);
    });
    return groups.flat();
  }

  var marks = ['mms-node-selected', 'mms-node-up', 'mms-node-down', 'mms-node-related',
    'mms-node-match', 'mms-node-keyboard', 'mms-node-dim', 'mms-node-pressed'];

  function clearMarks(svg) {
    if (!svg || !svg.querySelectorAll) return;
    svg.classList.remove('mms-relations');
    svg.querySelectorAll(marks.map(function (mark) { return '.' + mark; }).join(',')).forEach(function (node) {
      node.classList.remove(...marks);
    });
  }

  function bind(options) {
    var svg = options.svg;
    var view = options.viewport;
    var status = options.status;
    var graph;
    var hover = null;
    var locked = null;
    var search = null;
    var keyboard = -1;
    var down = null;
    var hoverTimer;
    var clickTimer;
    var styled = new Map();
    var matches = new Set();
    var events = new AbortController();

    function getGraph() {
      if (!graph) graph = index(svg);
      return graph;
    }
    if (options.fullscreen || options.locked) locked = getGraph().byId.get(options.locked) || null;

    function on(target, name, handler, extra) {
      target.addEventListener(name, handler, { ...extra, signal: events.signal });
    }

    function itemAt(target) {
      var element = target && target.closest && target.closest('g.node');
      return element ? getGraph().byElement.get(element) || null : null;
    }

    function relation(up, next) {
      if (up && next) return ['mms-node-up', 'mms-node-down'];
      if (up) return ['mms-node-up'];
      if (next) return ['mms-node-down'];
      return ['mms-node-related'];
    }

    function paint() {
      var item = search || (options.enabled() ? locked || hover : null);
      var next = new Map();
      var neighbors = new Map();
      if (item && options.enabled()) {
        for (var edge of item.edges) {
          next.set(edge.el, relation(edge.up, edge.down));
          if (edge.other === item) continue;
          var flags = neighbors.get(edge.other) || { up: false, down: false };
          flags.up ||= edge.up;
          flags.down ||= edge.down;
          neighbors.set(edge.other, flags);
        }
        neighbors.forEach(function (flags, neighbor) { next.set(neighbor.el, relation(flags.up, flags.down)); });
      }
      if (item) next.set(item.el, ['mms-node-selected']);
      styled.forEach(function (previous, node) {
        var current = next.get(node) || [];
        previous.filter(function (name) { return !current.includes(name); }).forEach(function (name) { node.classList.remove(name); });
      });
      next.forEach(function (classes, node) { node.classList.add(...classes); });
      svg.classList.toggle('mms-relations', !!(item && item.edges.length && options.enabled()));
      styled = next;
      if (item) {
        var up = 0;
        var downstream = 0;
        var related = 0;
        neighbors.forEach(function (flags) {
          if (flags.up) up += 1;
          if (flags.down) downstream += 1;
          if (!flags.up && !flags.down) related += 1;
        });
        status.textContent = options.enabled()
          ? (search ? '命中 · ' : locked ? '已锁定 · ' : '') + item.label + ' · 上游 ' + up + ' · 下游 ' + downstream + ' · 相关 ' + related
          : item.label;
      } else status.textContent = '';
    }

    function lock(item) {
      locked = locked === item ? null : item;
      hover = null;
      options.onLock(locked && graph.byId.get(locked.id) === locked ? locked.id : null);
      paint();
    }

    function cancelPointer() {
      if (down && down.item) down.item.el.classList.remove('mms-node-pressed');
      down = null;
      clearTimeout(clickTimer);
      clearTimeout(hoverTimer);
      hover = null;
      paint();
    }

    on(view, 'pointerover', function (event) {
      if (locked || search || down || event.pointerType === 'touch' || !options.enabled()) return;
      var item = itemAt(event.target);
      if (!item || item === itemAt(event.relatedTarget)) return;
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(function () { hover = item; paint(); }, 100);
    });
    on(view, 'pointerout', function (event) {
      if (itemAt(event.target) === itemAt(event.relatedTarget)) return;
      clearTimeout(hoverTimer);
      if (hover) { hover = null; paint(); }
    });
    on(view, 'pointerdown', function (event) {
      if (event.button !== 0) return;
      clearTimeout(hoverTimer);
      down = { x: event.clientX, y: event.clientY, item: itemAt(event.target), id: event.pointerId };
      if (down.item && options.enabled()) down.item.el.classList.add('mms-node-pressed');
    });
    on(view, 'pointermove', function (event) {
      if (down && down.id === event.pointerId && Math.hypot(down.x - event.clientX, down.y - event.clientY) >= 5) {
        cancelPointer();
      }
    });
    on(view, 'pointerup', function (event) {
      if (!down || down.id !== event.pointerId) return;
      var start = down;
      if (start.item) start.item.el.classList.remove('mms-node-pressed');
      down = null;
      if (!options.enabled() || Math.hypot(start.x - event.clientX, start.y - event.clientY) >= 5 ||
          !view.contains(event.target) || view.hasAttribute('data-dragging')) return;
      clearTimeout(clickTimer);
      if (options.doubleClick && options.doubleClick() === 'off') lock(start.item);
      else clickTimer = setTimeout(function () { lock(start.item); }, 260);
    }, { capture: true });
    on(view, 'dblclick', cancelPointer);
    on(view, 'pointercancel', cancelPointer);
    on(view, 'wheel', cancelPointer, { passive: true });
    on(g, 'blur', cancelPointer);
    on(view, 'keydown', function (event) {
      if (!options.enabled() || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.target !== view ||
          !['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Enter', 'Escape'].includes(event.key) ||
          !getGraph().nodes.length) return;
      var direction = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 :
        ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 0;
      if (direction) {
        if (keyboard >= 0) graph.nodes[keyboard].el.classList.remove('mms-node-keyboard');
        keyboard = keyboard < 0 ? (direction > 0 ? 0 : graph.nodes.length - 1)
          : (keyboard + direction + graph.nodes.length) % graph.nodes.length;
        var item = graph.nodes[keyboard];
        item.el.classList.add('mms-node-keyboard');
        options.focus(item);
        status.textContent = item.label + ' · ' + (keyboard + 1) + ' / ' + graph.nodes.length;
      } else if (event.key === 'Enter' && keyboard >= 0) lock(graph.nodes[keyboard]);
      else if (event.key === 'Escape' && !options.fullscreen && locked) lock(null);
      else return;
      event.preventDefault();
      event.stopPropagation();
    });
    on(view, 'blur', function () {
      if (keyboard >= 0) graph.nodes[keyboard].el.classList.remove('mms-node-keyboard');
      keyboard = -1;
      paint();
    });
    paint();

    return {
      get graph() { return getGraph(); },
      unlock: function () { if (!locked) return false; lock(null); return true; },
      updateSearch: function (items, current) {
        var next = new Set(items);
        matches.forEach(function (item) { if (!next.has(item)) item.el.classList.remove('mms-node-match'); });
        next.forEach(function (item) { item.el.classList.add('mms-node-match'); });
        matches = next;
        search = current;
        paint();
      },
      refresh: paint,
      dispose: function () {
        events.abort();
        clearTimeout(hoverTimer);
        clearTimeout(clickTimer);
        if (graph) clearMarks(svg);
        status.textContent = '';
      }
    };
  }

  MMS.diagram = { normalize, matchNodes, bareId, localId, endpoints, clearMarks, bind };
})(globalThis);
