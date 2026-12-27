/* ── card.js — one card per fence: DOM, states, and the floating controls ───
 *
 * Structure (the code block stays exactly where React put it, one sibling
 * after the card; the plugin never writes an attribute, class or style onto a
 * node it does not own):
 *
 *   <div class="mms-card" data-mms-state data-view data-mms-key>
 *     <div class="mms-float" role="toolbar">…</div>
 *     <div class="mms-canvas"><div class="mms-vp">…stage/skeleton…</div>…error…</div>
 *     <div class="mms-status" aria-live="polite"></div>
 *   </div>
 *   <div class="md-code-block">…</div>
 *
 * Keep the toolbar in document flow so it cannot obscure the diagram.
 *
 * Diagram/source is a `data-view` attribute on the card plus two CSS sibling
 * rules — no node is moved, so React's commit never removes a child from a
 * parent it does not know about.
 */
(function (g) {
  'use strict';
  var MMS = g.__MMS__ || (g.__MMS__ = {});

  function logEvent(app, level, event, message, data, error) {
    var log = app && app.logger;
    if (!log || typeof log[level] !== 'function') return;
    try {
      log[level](event, message, data, error);
    } catch (ignored) {
      /* logging must never interrupt card rendering */
    }
  }

  function el(tag, className, text) {
    var node = g.document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }


  var ICON_NS = 'http://www.w3.org/2000/svg';

  function loadingLogo() {
    var logo = g.document.createElementNS(ICON_NS, 'svg');
    logo.setAttribute('class', 'mms-render-logo');
    logo.setAttribute('viewBox', '0 0 64 64');
    logo.setAttribute('aria-hidden', 'true');
    logo.setAttribute('stroke-width', '3.5');
    // Match icon.svg's three lifelines, message, and dashed return.
    var shapes = [
      'M11 9h10v10H11z M27 9h10v10H27z M43 9h10v10H43z M42 23.5 51 29 42 34.5Z',
      'M16 19V55 M32 19V55 M48 19V55 M16 29H43',
      'M48 43H34'
    ];
    for (var i = 0; i < shapes.length; i += 1) {
      var shape = g.document.createElementNS(ICON_NS, 'path');
      shape.setAttribute('d', shapes[i]);
      shape.setAttribute('fill', i === 0 ? 'currentColor' : 'none');
      if (i > 0) shape.setAttribute('stroke', 'currentColor');
      if (i === 2) shape.setAttribute('stroke-dasharray', '5 4');
      logo.appendChild(shape);
    }
    return logo;
  }

  /**
   * Line icon on a 16x16 grid. Shared by every button in the floating row so the
   * set reads as one family: same box, same stroke weight, same cap/join, colour
   * inherited from the button (currentColor) so hover and pressed states need no
   * icon-specific rules.
   */
  function icon(paths) {
    var svg = g.document.createElementNS(ICON_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.6');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    for (var i = 0; i < paths.length; i += 1) {
      var path = g.document.createElementNS(ICON_NS, 'path');
      path.setAttribute('d', paths[i]);
      svg.appendChild(path);
    }
    return svg;
  }

  var ICONS = {
    fitWidth: ['M2 3v10M14 3v10M4 8h8M6 6 4 8l2 2M10 6l2 2-2 2'],
    fitPage: ['M2 2l4 4M2 6h4V2M14 2l-4 4M14 6h-4V2M2 14l4-4M2 10h4v4M14 14l-4-4M14 10h-4v4'],
    more: ['M3 8h.1M8 8h.1M13 8h.1'],
    zoomIn: ['M8 3.2v9.6', 'M3.2 8h9.6'],
    zoomOut: ['M3.2 8h9.6'],
    search: ['M11.4 7a4.4 4.4 0 1 1-8.8 0 4.4 4.4 0 0 1 8.8 0Z', 'M10.2 10.2 13.5 13.5'],
    edit: ['M3 10.5 10.8 2.7a1 1 0 0 1 1.4 0l1.1 1.1a1 1 0 0 1 0 1.4L5.5 13 2.5 13.5Z', 'm9.6 3.9 2.5 2.5'],
    palette: [
      'M8 2a6 6 0 1 0 0 12h1a1.4 1.4 0 0 0 1-2.4 1 1 0 0 1 .7-1.7h1A2.3 2.3 0 0 0 14 7.6C14 4.5 11.4 2 8 2Z',
      'M5 7h.01M7 4.7h.01M10 4.8h.01M11.8 7h.01'
    ],
    layoutVertical: ['M5 1.8h6v3H5z M5 11.2h6v3H5z', 'M8 5.2v5.1m-2-2 2 2 2-2'],
    layoutHorizontal: ['M1.8 5h3v6h-3z M11.2 5h3v6h-3z', 'M5.2 8h5.1m-2-2 2 2-2 2'],
    minimap: ['M2 3h12v10H2z', 'M4.4 5.4h3.4v5.2H4.4z M10 5.5h1.6m-1.6 2.5h1.6m-1.6 2.5h1.6'],
    previous: ['M10 3.8 5.8 8l4.2 4.2'],
    next: ['M6 3.8 10.2 8 6 12.2'],
    source: ['M6 4.2L2.4 8l3.6 3.8', 'M10 4.2L13.6 8l-3.6 3.8'],
    download: ['M8 2.9v6.8', 'M5.1 6.9L8 9.8l2.9-2.9', 'M3.3 11.4v1.7c0 .5.4.9.9.9h7.6c.5 0 .9-.4.9-.9v-1.7'],
    copyImage: ['M5 5h8.5v8.5H5z M10.5 2.5h-8v8', 'M6.5 11l2-2 1.5 1.5 1-1 2.5 2.5'],
    expand: [
      'M6 2.6H3.6c-.55 0-1 .45-1 1V6',
      'M10 2.6h2.4c.55 0 1 .45 1 1V6',
      'M6 13.4H3.6c-.55 0-1-.45-1-1V10',
      'M10 13.4h2.4c.55 0 1-.45 1-1V10'
    ],
    close: ['M4.7 4.7l6.6 6.6', 'M11.3 4.7l-6.6 6.6']
  };

  // The fullscreen overlay builds its controls from the same set, so the two
  // surfaces cannot drift apart visually.
  MMS.icons = { build: icon, paths: ICONS };

  function iconButton(node, title, action) {
    var button = el('button', 'mms-btn mms-btn-icon');
    button.type = 'button';
    button.title = title;
    button.setAttribute('aria-label', title);
    button.appendChild(node);
    button.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      action(event);
    });
    return button;
  }

  function textButton(label, title, action) {
    var button = el('button', 'mms-btn', label);
    button.type = 'button';
    button.title = title || label;
    button.setAttribute('aria-label', title || label);
    button.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      action(event);
    });
    return button;
  }

  /**
   * Only reorient simple horizontal flowcharts. The fence stays untouched.
   *
   * mermaid 11 accepts a YAML frontmatter block before the diagram, so the header
   * is not necessarily the first line: keep that block verbatim and rewrite only
   * the body. Returning the original string when nothing changed keeps the
   * caller's `alternate !== source` test honest.
   */
  function verticalSource(source) {
    var head = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(source);
    var prefix = head ? head[0] : '';
    var body = source.slice(prefix.length);
    if (/^[ \t]*(?:subgraph|direction)\b/im.test(body)) return source;
    var next = body.replace(/^(\s*(?:%%[^\n]*\n\s*)*(?:flowchart|graph)[ \t]+)LR(?=\s|;|$)/i, '$1TD');
    return next === body ? source : prefix + next;
  }

  function preferVertical(width, size, current) {
    return size.w > size.h * 2 && (width - 24) / size.w < (current ? 0.85 : 0.76);
  }

  var flowColors = MMS.palette.tuples;

  function flowRole(label, incoming, outgoing, decision, group) {
    if (/失败|异常|错误|告警|警告|超时|拒绝|报错|\b(?:fail(?:ure|ed)?|error|warning|timeout|exception)\b/i.test(label)) return 'error';
    if (/下一轮|下一阶段|起点|终点|结束|开始|完成$|\b(?:start|end|finish|next|done)\b/i.test(label)) return 'end';
    if (/输出|汇总|总表|总结|报告|记录|保存|导出|结果|\b(?:output|report|save|export|summary|results?)\b/i.test(label)) return 'output';
    if (/日志|辅助|依赖|注释|说明|\b(?:logs?|notes?|dependencies)\b/i.test(label)) return 'aux';
    if (/判断|是否|检验|验证|校验|评估|评测|测试|分析|审核|评分|指标|\b(?:check|test|validate|validation|evaluate|analysis|review|score)\b/i.test(label)) return 'check';
    if (/计划|输入|准备|配置|初始化|冻结|读取|加载|导入|\b(?:input|plan|prepare|config|setup|load|read|import)\b/i.test(label)) return 'input';
    if (/训练|运行|执行|计算|处理|推理|提取|检查点|优化|转换|\b(?:train(?:ing)?|run|process|compute|inference|checkpoint|transform)\b/i.test(label)) return 'work';
    if (decision || outgoing > 1) return 'check';
    if (incoming > 1) return 'output';
    if (incoming && !outgoing) return 'end';
    if (!incoming && outgoing) return 'input';
    return group || 'aux';
  }

  function flowHints(source) {
    var custom = new Set(), classes = new Set(), groups = new Map(), stack = [];
    var index = 0, colors = ['input','work','check','output','end'];
    source.split(/[;\n]/).forEach(function (part) {
      var line = part.trim(), m;
      if (!line || line.startsWith('%%')) return;
      if ((m = /^classDef\s+([^\s]+)/i.exec(line))) { m[1].split(',').forEach(function (c) { classes.add(c); }); return; }
      if ((m = /^style\s+(\S+)/i.exec(line))) { custom.add(m[1]); return; }
      if ((m = /^class\s+(.+?)\s+[^\s]+$/i.exec(line))) { m[1].split(/\s*,\s*/).forEach(function (id) { custom.add(id); }); return; }
      if ((m = /^subgraph\s+([^\s\[]+)/i.exec(line))) {
        var group = colors[index++ % colors.length];
        stack.push(group); groups.set(m[1], group); return;
      }
      if (/^end\s*$/i.test(line)) { stack.pop(); return; }
      if (!stack.length || /^direction\b/i.test(line)) return;
      var ids = line.replace(/"[^"]*"|\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|\|[^|]*\|/g,' ').match(/[\p{L}\p{N}_]+/gu) || [];
      ids.forEach(function (id) { if (!groups.has(id)) groups.set(id, stack[stack.length-1]); });
    });
    return {custom: custom, classes: classes, groups: groups};
  }

  /**
   * mermaid prefixes every id it generates with the diagram id: `flowchart-A-1`
   * for a node, `flowchart-sg1` for a cluster. The hints are keyed by the ids the
   * author wrote, so the prefix has to come off before any lookup.
   */
  function bareId(id) {
    return MMS.diagram.bareId(id);
  }

  /**
   * Which colour family a cluster belongs to.
   *
   * The cluster's own id is the first guess, but mermaid does not promise that
   * the prefix survives, so the second guess is the nodes it holds: a subgraph
   * then colours itself the way its flow does, which is what reads best anyway.
   */
  function clusterGroup(candidates, hints) {
    for (var i = 0; i < candidates.length; i += 1) {
      var id = bareId(candidates[i]);
      if (id && hints.groups.has(id)) return hints.groups.get(id);
    }
    return null;
  }

  function paintFlow(svg, source, dark, overrides) {
    var palette = MMS.palette.resolve(overrides, dark ? 'dark' : 'light');
    var hints = flowHints(source), nodes = new Map(), saved = new Map();
    function set(el, key, value) {
      if (!saved.has(el)) saved.set(el, el.getAttribute('style'));
      el.style.setProperty(key, value);
    }
    function restore() {
      saved.forEach(function (style, el) {
        if (style === null) el.removeAttribute('style'); else el.setAttribute('style', style);
      });
      saved.clear();
    }
    function authored(el, id) {
      return hints.custom.has(id) || Array.from(el.classList).some(function (name) { return hints.classes.has(name); });
    }
    try {
      svg.querySelectorAll('g.node').forEach(function (el) {
        var id = bareId(MMS.diagram.localId(svg, el.id));
        nodes.set(id, {el:el, incoming:0, outgoing:0});
      });
      var line = palette.line;
      var customLinks = /(?:^|[;\n])\s*linkStyle\s/i.test(source);
      svg.querySelectorAll('path.flowchart-link').forEach(function (path) {
        var pair = MMS.diagram.endpoints(MMS.diagram.localId(svg, path.id), path.getAttribute('class') || '', nodes);
        if (pair && nodes.has(pair[0]) && nodes.has(pair[1])) {
          nodes.get(pair[0]).outgoing++; nodes.get(pair[1]).incoming++;
        }
        if (!customLinks && !authored(path,path.id) && !path.style.stroke) set(path,'stroke',line);
      });
      if (!customLinks) svg.querySelectorAll('marker .arrowMarkerPath').forEach(function (path) {
        if (!path.style.stroke) set(path,'stroke',line);
        if (!path.style.fill && path.getAttribute('fill') !== 'none') set(path,'fill',line);
      });
      nodes.forEach(function (info, id) {
        var el = info.el;
        if (authored(el,id) || el.querySelector('image, use, .icon-shape')) return;
        var shape = el.querySelector(':scope > rect, :scope > circle, :scope > ellipse, :scope > polygon, :scope > path.label-container, :scope > g.label-container > rect, :scope > g.label-container > polygon');
        if (!shape || shape.style.fill || shape.style.stroke || shape.getAttribute('fill') === 'none') return;
        var label = el.querySelector('.nodeLabel, .label');
        var diamond = shape.localName === 'polygon' && shape.points && shape.points.numberOfItems === 4;
        var role = flowRole((label || el).textContent.trim(), info.incoming, info.outgoing, diamond, hints.groups.get(id));
        var colors = palette[role];
        set(shape,'fill',colors.fill); set(shape,'stroke',colors.stroke); set(shape,'stroke-width','1.5px');
        if (shape.localName === 'rect' && !parseFloat(shape.getAttribute('rx')) && !parseFloat(shape.getAttribute('ry'))) {
          set(shape,'rx','7px'); set(shape,'ry','7px');
        }
        el.querySelectorAll('text,tspan,.nodeLabel,.label,foreignObject div,foreignObject span,foreignObject p').forEach(function (text) {
          if (!text.style.color) set(text,'color',colors.text);
          if (!text.style.fill) set(text,'fill',colors.text);
        });
      });
      svg.querySelectorAll('g.cluster').forEach(function (el) {
        var rect = el.querySelector(':scope > rect');
        if (!rect) return;
        var own = MMS.diagram.localId(svg, el.getAttribute('data-id') || el.id);
        if (authored(el, bareId(own)) || rect.style.fill || rect.style.stroke) return;
        var candidates = [own];
        el.querySelectorAll('g.node').forEach(function (node) { candidates.push(MMS.diagram.localId(svg, node.id)); });
        var colors = palette[clusterGroup(candidates, hints) || 'aux'];
        set(rect,'fill',colors.stroke); set(rect,'fill-opacity',dark ? '0.085' : '0.065');
        set(rect,'stroke',colors.stroke); set(rect,'stroke-opacity','0.55');
        set(rect,'rx','10px'); set(rect,'ry','10px');
      });
    } catch (error) { restore(); throw error; }
    // Restore a detached copy without ever mutating the live card. Clone IDs
    // are scoped afterwards by the sanitizer's existing clone routine.
    restore.copy = function () {
      var copy = svg.cloneNode(true);
      var original = svg.querySelectorAll('*'), cloned = copy.querySelectorAll('*');
      original.forEach(function (element, i) {
        if (!saved.has(element)) return;
        var style = saved.get(element);
        if (style === null) cloned[i].removeAttribute('style'); else cloned[i].setAttribute('style', style);
      });
      return copy;
    };
    return restore;
  }

  MMS.flowInternals = {
    flowColors, flowRole, flowHints, flowEndpoints: function (id, classes, ids) {
      return MMS.diagram.endpoints(id, classes, ids);
    }, bareId, clusterGroup,
    verticalSource, preferVertical, paintFlow
  };

  /**
   * Layout hints: after the first fit we know whether a narrow column made a
   * wide flowchart switch to TD. Remembering that per raw source lets the next
   * mount (theme flip, re-render, reload) render the vertical source the first
   * time instead of paying for a horizontal render that is thrown away.
   * A manual toggle is pinned too, so a user's choice survives card rebuilds.
   */
  var layoutHintCache = new Map();
  var layoutHintWrites = 0;
  var LAYOUT_HINT_CACHE_MAX = 300;
  var LAYOUT_HINT_ROWS_MAX = 200;

  function layoutHintId(source) {
    if (!MMS.key || typeof MMS.key.sha1 !== 'function') return '';
    try { return MMS.key.sha1('layout:' + source); } catch (error) { return ''; }
  }

  function readLayoutHint(source) {
    var id = layoutHintId(source);
    if (!id) return null;
    if (layoutHintCache.has(id)) return layoutHintCache.get(id);
    var hint = null;
    try {
      var raw = MMS.readLs ? MMS.readLs(MMS.CONFIG.LS_LAYOUT_PREFIX + id.slice(0, 16)) : null;
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && (parsed.vert === 0 || parsed.vert === 1) && (parsed.manual === 0 || parsed.manual === 1)) {
          hint = {
            vert: parsed.vert === 1,
            manual: parsed.manual === 1,
            width: isFinite(parsed.width) && parsed.width > 0 ? Number(parsed.width) : 0,
            w: isFinite(parsed.w) && parsed.w > 0 ? Number(parsed.w) : 0,
            h: isFinite(parsed.h) && parsed.h > 0 ? Number(parsed.h) : 0
          };
        }
      }
    } catch (error) {
      hint = null;
    }
    if (layoutHintCache.size >= LAYOUT_HINT_CACHE_MAX) {
      layoutHintCache.delete(layoutHintCache.keys().next().value);
    }
    layoutHintCache.set(id, hint);
    return hint;
  }

  function pruneLayoutHints() {
    var ls = g.localStorage;
    if (!ls) return;
    try {
      var rows = [];
      var prefix = MMS.CONFIG.LS_LAYOUT_PREFIX;
      for (var i = 0; i < ls.length; i += 1) {
        var name = ls.key(i);
        if (name && name.indexOf(prefix) === 0) {
          var at = 0;
          try { at = Number(JSON.parse(ls.getItem(name)).at) || 0; } catch (error) { at = 0; }
          rows.push({ name: name, at: at });
        }
      }
      if (rows.length <= LAYOUT_HINT_ROWS_MAX) return;
      rows.sort(function (a, b) { return a.at - b.at; });
      var doomed = rows.slice(0, rows.length - Math.floor(LAYOUT_HINT_ROWS_MAX * 0.75));
      for (var j = 0; j < doomed.length; j += 1) ls.removeItem(doomed[j].name);
    } catch (error) {
      /* storage is only a hint */
    }
  }

  function writeLayoutHint(source, hint) {
    var id = layoutHintId(source);
    if (!id) return;
    var normalized = {
      vert: hint && hint.vert ? 1 : 0,
      manual: hint && hint.manual ? 1 : 0,
      width: Math.round((hint && hint.width) || 0),
      w: Math.round((hint && hint.w) || 0),
      h: Math.round((hint && hint.h) || 0),
      at: Date.now()
    };
    var memory = {
      vert: normalized.vert === 1,
      manual: normalized.manual === 1,
      width: normalized.width,
      w: normalized.w,
      h: normalized.h
    };
    if (layoutHintCache.size >= LAYOUT_HINT_CACHE_MAX && !layoutHintCache.has(id)) {
      layoutHintCache.delete(layoutHintCache.keys().next().value);
    }
    layoutHintCache.set(id, memory);
    try {
      if (MMS.writeLs) MMS.writeLs(MMS.CONFIG.LS_LAYOUT_PREFIX + id.slice(0, 16), JSON.stringify(normalized));
    } catch (error) {
      /* private mode: memory cache still works for this page */
    }
    layoutHintWrites += 1;
    if (layoutHintWrites % 32 === 0) pruneLayoutHints();
  }

  /** Effective source for the very first cache-key computation of a card. */
  function layoutInitialSource(source) {
    var hint = readLayoutHint(source);
    if (hint && hint.vert) {
      var alternate = verticalSource(source);
      if (alternate !== source) return alternate;
    }
    return source;
  }

  MMS.layoutHints = { read: readLayoutHint, write: writeLayoutHint, initialSource: layoutInitialSource };

  function createCard(app, fence) {
    var config = app.config;
    var stats = app.stats;
    var key = fence.key;
    var state = {
      view: readView(key),
      phase: 'pending',
      svgString: null,
      renderId: null,
      sanitized: null,
      error: null,
      retryable: true,
      rejectedDirectives: !!fence.rejected,
      // Written by displaySource() and the layout button; declared here so the
      // state's shape is readable in one place instead of only where it is set.
      vertical: false,
      manualLayout: false,
      canRotate: false,
      originalSize: null,
      colorsOn: config.autoColors !== false,
      manualColors: false,
      colorsBroken: false,
      hintApplied: false,
      lastWidth: 0
    };

    var root = el('div', 'mms-card');
    root.setAttribute('data-mms-key', key.slice(0, 16));
    root.setAttribute('data-mms-state', 'pending');
    root.setAttribute('data-view', state.view);
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', 'Mermaid 图');

    var canvas = el('div', 'mms-canvas');
    var viewport = el('div', 'mms-vp');
    viewport.tabIndex = 0;
    viewport.setAttribute('role', 'application');
    viewport.setAttribute('aria-label', '图表画布：Ctrl 滚轮缩放，拖拽平移，双击适应');
    var stage = el('div', 'mms-stage');
    var skeleton = el('div', 'mms-skeleton');
    skeleton.setAttribute('role', 'status');
    var renderLabel = el('span', 'mms-render-label', '排队中');
    skeleton.appendChild(loadingLogo());
    skeleton.appendChild(renderLabel);

    var errorBox = el('div', 'mms-error');
    var errorHead = el('div', 'mms-error-head', '渲染失败');
    errorHead.setAttribute('role', 'alert');
    var errorDetail = el('pre', 'mms-error-detail');
    var errorActions = el('div', 'mms-error-actions');
    var repairBox = el('div', 'mms-repair');
    var repairTicket = null, repairRecolor = null;
    var autoRepairSource = null;
    var originalSyntax = null;
    var exportLogsButton = textButton('导出日志', '导出日志', function () {
      try {
        app.exporter.exportLogs();
        flash('已发起日志下载');
      } catch (error) {
        flash('日志导出失败，请重试');
      }
    });
    var errorSourceButton = textButton('查看源码', '查看源码', function () {
      setView('code');
      viewButton.focus();
    });
    var retryButton = textButton('重试', '重新渲染', function () {
      viewButton.focus();
      app.retry(card);
    });
    var resetButton = textButton('重置渲染器', '重建 mermaid 实例并继续渲染', function () {
      viewButton.focus();
      app.resetRenderer();
      app.retry(card);
    });
    resetButton.hidden = true;
    errorActions.appendChild(errorSourceButton);
    errorActions.appendChild(retryButton);
    errorActions.appendChild(resetButton);
    errorActions.appendChild(exportLogsButton);
    errorActions.appendChild(textButton('编辑副本', '编辑 Mermaid 副本', function () { app.openEditor(card); }));
    errorBox.appendChild(errorHead);
    errorBox.appendChild(errorActions);
    errorBox.appendChild(errorDetail);
    errorBox.appendChild(repairBox);

    viewport.appendChild(stage);
    viewport.appendChild(skeleton);
    canvas.appendChild(viewport);
    canvas.appendChild(errorBox);

    // Keep controls outside the canvas so the first node remains visible.
    var floatBar = el('div', 'mms-float');
    floatBar.setAttribute('role', 'toolbar');
    floatBar.setAttribute('aria-label', '图表工具');
    // The fullscreen overlay mirrors these controls and calls the same actions.
    var controlListeners = [];
    function notifyControls(reason) {
      var listeners = controlListeners.slice();
      for (var i = 0; i < listeners.length; i += 1) {
        try {
          listeners[i](reason);
        } catch (error) {
          if (stats) stats.error('card listener: ' + ((error && error.message) || error));
        }
      }
    }

    var layoutButton = iconButton(icon(ICONS.layoutVertical), '切换纵排', function () {
      toggleLayout();
    });
    layoutButton.classList.add('mms-layout');
    layoutButton.hidden = true;
    floatBar.appendChild(layoutButton);
    var undoColors = null, paintedPalette = null;
    var colorButton = iconButton(icon(ICONS.palette), '切换本图的自动配色', function () {
      toggleColors();
    });
    colorButton.classList.add('mms-colors');
    colorButton.hidden = true;
    floatBar.appendChild(colorButton);
    function toggleLayout() {
      if (layoutButton.hidden || layoutButton.disabled) return false;
      state.manualLayout = true;
      var target = !state.vertical;
      var size = state.originalSize;
      writeLayoutHint(card.source, {
        vert: target,
        manual: true,
        width: state.lastWidth,
        w: size ? size.w : 0,
        h: size ? size.h : 0
      });
      switchLayout(target, true);
      return true;
    }
    function toggleColors() {
      if (colorButton.hidden) return false;
      state.colorsOn = !state.colorsOn;
      state.manualColors = true;
      state.colorsBroken = false; // an explicit click may retry what the auto pass gave up on
      updateColors(stage.firstElementChild);
      share.invalidate();
      notifyControls('colors');
      return true;
    }
    function updateColors(svg) {
      if (undoColors) undoColors();
      undoColors = null;
      colorButton.hidden = !svg || !MMS.palette.isFlow(card.source) || !svg.querySelector('g.node');
      if (colorButton.hidden) return;
      paintedPalette = MMS.palette.key(config.flowPalette, app.theme());
      if (state.colorsOn && !state.colorsBroken) {
        try { undoColors = paintFlow(svg, card.source, app.theme() === 'dark', config.flowPalette); }
        catch (err) { state.colorsOn = false; state.colorsBroken = true; flash('已保留原图配色'); }
      }
      colorButton.setAttribute('aria-pressed', String(state.colorsOn));
      colorButton.title = state.colorsOn ? '关闭自动配色，恢复原图颜色' : '开启自动配色';
      colorButton.setAttribute('aria-label', colorButton.title);
    }
    function switchLayout(vertical, manual) {
      state.vertical = vertical;
      layoutButton.disabled = true;
      notifyControls('controls');
      app.retry(card, manual);
    }
    function considerLayout(width, content) {
      state.lastWidth = width;
      if (config.autoVertical === false) return;
      if (state.phase !== 'ready' || state.manualLayout || !state.canRotate || layoutButton.disabled) return;
      if (!state.vertical) state.originalSize = content;
      var size = state.originalSize;
      if (!size) return;
      var vertical = preferVertical(width, size, state.vertical);
      if (vertical === !!state.vertical) return;
      var source = card.source;
      requestAnimationFrame(function () {
        if (!disposed && root.isConnected && card.source === source && !state.manualLayout && config.autoVertical !== false &&
            !layoutButton.disabled && state.phase === 'ready' && vertical !== !!state.vertical) {
          writeLayoutHint(card.source, {
            vert: vertical,
            manual: false,
            width: width,
            w: size.w,
            h: size.h
          });
          switchLayout(vertical, false);
        }
      });
    }
    if (state.rejectedDirectives) {
      var note = el('span', 'mms-float-note', '已忽略 init 指令');
      note.title = '源码里的 init 指令包含被禁止的配置键，已从源码中剥离';
      floatBar.appendChild(note);
    }
    var zoomInButton = iconButton(icon(ICONS.zoomIn), '放大', function () {
      controller.zoomBy(1.25);
    });
    var zoomOutButton = iconButton(icon(ICONS.zoomOut), '缩小', function () {
      controller.zoomBy(1 / 1.25);
    });
    var resetZoomButton = iconButton(icon(ICONS.fitWidth), '适应宽度', function () {
      controller.fitWidth();
    });
    [zoomInButton, zoomOutButton, resetZoomButton].forEach(function (button) {
      button.classList.add('mms-zoom');
    });
    var viewButton = iconButton(icon(ICONS.source), '显示源代码', function () {
      setView(state.view === 'diagram' ? 'code' : 'diagram');
    });
    var shareStatus = el('div', 'mms-status mms-share-status');
    shareStatus.setAttribute('role', 'status');
    var share = MMS.createShare({
      exporter: app.exporter, logger: app.logger, root: root, status: shareStatus,
      getSvg: function () { return card.getSvg(); },
      getHash: keyNow,
      readSource: readShareSource
    });
    var copyButton = textButton('复制原始源码', '复制原始源码', share.copySource);
    var sourceLabelTimer;
    function updateSourceLabel() {
      clearTimeout(sourceLabelTimer);
      if (state.view !== 'code') return;
      var fragment = readShareSource().fragment;
      var label = fragment ? '复制当前片段' : '复制原始源码';
      copyButton.textContent = copyButton.title = label;
      copyButton.setAttribute('aria-label', label);
      var remaining = MMS.CONFIG.STREAM_DEBOUNCE_MS - (Date.now() - (card.sourceChangedAt || 0));
      if (fragment && remaining > 0) sourceLabelTimer = setTimeout(updateSourceLabel, remaining);
    }
    copyButton.classList.add('mms-source-copy');
    var editButton = iconButton(icon(ICONS.edit), '编辑副本', function () { app.openEditor(card); });
    var more = MMS.createShare({
      root: root, status: shareStatus, exporter: {}, menuTitle: '更多',
      actions: function () {
        var actions = [{ label: '本对话图表', run: function () { app.openDirectory(card); } }];
        if (state.view === 'code') return actions;
        return actions.concat(MMS.toolbarActions([layoutButton, colorButton, zoomOutButton,
          zoomInButton, resetZoomButton], controller));
      }
    });
    var fullscreenButton = iconButton(icon(ICONS.expand), '全屏查看', function () {
      app.openViewer(card);
    });

    floatBar.insertBefore(viewButton, layoutButton);
    floatBar.appendChild(copyButton);
    floatBar.appendChild(zoomOutButton);
    floatBar.appendChild(zoomInButton);
    floatBar.appendChild(resetZoomButton);
    floatBar.appendChild(editButton);
    if (share.imageButton) floatBar.appendChild(share.imageButton);
    floatBar.appendChild(share.trigger);
    floatBar.appendChild(more.trigger);
    floatBar.appendChild(fullscreenButton);
    var toolbar = MMS.observeToolbar(root, floatBar, more, { colors: colorButton, layout: layoutButton,
      zoom: [zoomOutButton, zoomInButton, resetZoomButton], image: share.imageButton });

    var status = el('div', 'mms-status');
    status.setAttribute('aria-live', 'polite');

    root.appendChild(floatBar);
    root.appendChild(canvas);
    root.appendChild(status);
    root.appendChild(shareStatus);

    var inViewer = false;
    var relations = null;
    var lockedNode = null;
    var relationStatus = el('div', 'mms-relation-status');
    relationStatus.setAttribute('role', 'status');
    root.appendChild(relationStatus);
    var controller = MMS.createViewport({
      viewport: viewport,
      stage: stage,
      onFit: considerLayout,
      onScale: function () {},
      heightRatio: function () { return (config.cardHeight || 70) / 100; },
      doubleClick: function () { return config.doubleClick; }
    });

    function bindRelations(svg) {
      if (relations) relations.dispose();
      relations = svg && MMS.diagram.bind({
        svg: svg, viewport: viewport, status: relationStatus, locked: lockedNode,
        doubleClick: function () { return config.doubleClick; },
        enabled: function () { return config.highlight !== false; },
        onLock: function (id) { lockedNode = id; },
        focus: function (node) { controller.focusRect(controller.contentRect(node.el), 24, 0); }
      });
    }

    var statusTimer = null;
    function flash(text) {
      status.textContent = text;
      status.setAttribute('data-on', '1');
      if (statusTimer) clearTimeout(statusTimer);
      statusTimer = setTimeout(function () {
        status.removeAttribute('data-on');
        status.textContent = '';
      }, 2000);
    }

    function readView(cacheKey) {
      var stored = MMS.readLs(MMS.CONFIG.LS_VIEW_PREFIX + cacheKey.slice(0, 12));
      return stored === 'code' || stored === 'diagram' ? stored : config.DEFAULT_VIEW;
    }

    function setView(view) {
      share.dismiss(false);
      more.dismiss(false);
      state.view = view === 'code' ? 'code' : 'diagram';
      root.setAttribute('data-view', state.view);
      var code = state.view === 'code';
      copyButton.hidden = !code;
      updateSourceLabel();
      share.trigger.hidden = fullscreenButton.hidden = code;
      if (share.imageButton) share.imageButton.hidden = code;
      toolbar.refresh();
      viewButton.setAttribute('aria-pressed', state.view === 'code' ? 'true' : 'false');
      var viewTitle = state.view === 'code' ? '显示图表' : '显示源代码';
      viewButton.title = viewTitle;
      viewButton.setAttribute('aria-label', viewTitle);
      MMS.writeLs(MMS.CONFIG.LS_VIEW_PREFIX + key.slice(0, 12), state.view);
      if (state.view === 'diagram' && state.phase === 'ready') {
        requestAnimationFrame(function () {
          if (root.isConnected) controller.refit();
        });
      }
      app.onViewChange(card, state.view);
    }

    function setPhase(phase) {
      state.phase = phase;
      root.setAttribute('data-mms-state', phase);
      var unavailable = phase !== 'ready';
      zoomInButton.disabled = unavailable;
      zoomOutButton.disabled = unavailable;
      resetZoomButton.disabled = unavailable;
      fullscreenButton.disabled = unavailable;
      share.refresh();
      updateSourceLabel();
      toolbar.refresh();
    }

    function setSkeletonSize(width, height) {
      if (!height || !(height > 0)) return;
      skeleton.setAttribute('data-sized', '1');
      var box = viewport.getBoundingClientRect();
      // A remembered width lets the reserved box match the diagram's display
      // scale; without one the raw height is still better than nothing.
      var reserved = MMS.inlineLayout(box.width || width || 640, {w: width || 1, h: height});
      if (!stage.firstElementChild) viewport.style.height = Math.max(MMS.CONFIG.SKELETON_MIN_PX, reserved.height) + 'px';
    }

    function clearSkeletonSize() {
      skeleton.removeAttribute('data-sized');
      skeleton.style.height = '';
      skeleton.style.width = '';
    }

    /**
     * Reserve the diagram's box before the first paint.
     *
     * Called from the scanner right after mount. A synchronous size memo is the
     * only source that can be read this early (the cache record is async), so a
     * remembered size is exact and a guess is approximate — either way the card
     * no longer starts at zero height and then jumps when the SVG lands.
     */
    function presize() {
      if (state.phase !== 'pending') return;
      var sizes = app.sizes;
      if (!sizes) return;
      var memo = sizes.get(key);
      if (memo) {
        setSkeletonSize(memo.width, memo.height);
        return;
      }
      var guess = sizes.guess(fence.source);
      if (guess) setSkeletonSize(0, guess);
    }

    /** Give the injected SVG a definite layout size so fit/zoom maths is exact. */
    function normalizeInjectedSize(svg) {
      if (!svg) return;
      var viewBox = svg.getAttribute('viewBox');
      if (viewBox) {
        var parts = viewBox.split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
          svg.setAttribute('width', String(parts[2]));
          svg.setAttribute('height', String(parts[3]));
        }
      }
      // mermaid ships `max-width: …px` inline; our stage owns the sizing now.
      svg.style.maxWidth = 'none';
      svg.style.width = svg.getAttribute('width') || '';
      svg.style.height = svg.getAttribute('height') || '';
    }

    /** The key moves when the theme does; the size memo must follow it. */
    function keyNow() {
      return (card && card.key) || key;
    }

    /** Persist the measured box so the next mount reserves it before paint. */
    function rememberSize(svg) {
      var sizes = app.sizes;
      if (!sizes || !svg) return;
      var width = parseFloat(svg.getAttribute('width'));
      var height = parseFloat(svg.getAttribute('height'));
      if (isFinite(height) && height > 0) sizes.set(keyNow(), isFinite(width) ? width : 0, height);
    }

    function showSvg(svgString, renderId, meta) {
      var timing = meta && meta.timing;
      if (timing) timing.injectStartAt = stats.performance.now();
      try {
        resetRepair();
        var result = app.sanitizer.inject(stage, svgString, renderId, meta && meta.cacheId);
        state.svgString = svgString;
        state.renderId = renderId;
        state.sanitized = result;
        state.error = null;
        normalizeInjectedSize(result.svg);
        undoColors = null;
        updateColors(result.svg);
        rememberSize(result.svg);
        clearSkeletonSize();
        setPhase('ready');
        bindRelations(result.svg);
        layoutButton.disabled = false;
        layoutButton.hidden = !state.canRotate;
        var layoutIcon = state.vertical ? 'layoutHorizontal' : 'layoutVertical';
        if (layoutButton.dataset.icon !== layoutIcon) {
          layoutButton.replaceChildren(icon(ICONS[layoutIcon]));
          layoutButton.dataset.icon = layoutIcon;
        }
        layoutButton.title = state.vertical ? (state.manualLayout ? '恢复横排' : '自动纵排 · 恢复横排') : '切换纵排';
        layoutButton.setAttribute('aria-label', layoutButton.title);
        root.setAttribute('aria-label', (meta && meta.title) || 'Mermaid 图');
        root.dataset.diagramTheme = config.theme === 'follow' ? '' : config.theme;
        viewButton.hidden = false;
        // One fit, in the frame after insertion: a second fit forced another
        // full layout of a 3693 px SVG (measured: a 191 ms long task on first
        // render), and fitWidth() already centres what it needs to.
        requestAnimationFrame(function () {
          if (!disposed && stage.firstElementChild === result.svg) controller.fitWidth();
        });
        if (meta && meta.clamped) flash('图过大，已按比例缩放');
        notifyControls('ready');
        if (timing) timing.injectEndAt = stats.performance.now();
        return true;
      } catch (error) {
        var cacheKey = meta && meta.cacheId ? meta.cacheId : key;
        if (error && error.name === 'SanitizeError') {
          if (error.kind === 'parse') {
            // Not a security event: the markup itself did not parse. Saying
            // "blocked content" here would point the user at the wrong problem.
            stats.sanitizeParseFail += 1;
            logEvent(app, 'error', 'render.inject.parse-failed', 'Mermaid 渲染结果无法解析', {
              key: cacheKey,
              renderId: renderId
            }, error);
            showError('图表标记无法解析', true, error.message);
            stats.publish();
            return false;
          }
          stats.sanitizeRejected += 1;
          logEvent(app, 'error', 'render.sanitize.rejected', 'Mermaid 渲染结果包含被阻止的内容', {
            key: cacheKey,
            renderId: renderId
          }, error);
          showError('渲染结果包含被阻止的内容', false, error.message);
          stats.publish();
          // Self-heal: the fence itself is fine, only the stored copy was
          // tampered with, so the caller re-renders and overwrites the record.
          // The badge makes the event visible instead of silently recovering.
          flash('已阻止缓存中的可疑内容，正在重新渲染');
          return false;
        }
        logEvent(app, 'error', 'render.inject.failed', 'Mermaid 图表注入失败', {
          key: cacheKey,
          renderId: renderId
        }, error);
        showError('图表注入失败', true, error && error.message);
        return false;
      }
    }

    function resetRepair() {
      if (repairTicket) repairTicket.cancel();
      repairTicket = null;
      repairRecolor = null;
      repairBox.replaceChildren();
    }

    function showRepair(syntax) {
      resetRepair();
      if (!syntax) return;
      var raw = readShareSource();
      if (raw.fragment || !raw.text) return;
      var location = MMS.repair.locate(syntax, raw.text);
      if (!location) return;
      repairBox.append(el('p', '', (location.original ? '原文' : '渲染输入') + '第 ' + location.line + ' 行'));
      if (location.context.length) {
        var context = el('pre', 'mms-repair-context');
        location.context.forEach(function (entry) {
          context.append(el('span', entry.line === location.line ? 'mms-repair-line' : '',
            entry.line + '  ' + entry.text));
        });
        repairBox.append(context);
      }
      var change = syntax.suggestions === false ? null : location.candidate;
      if (!change || config.repair === 'off') return;
      var details = el('details');
      details.append(el('summary', '', '查看修复差异'), el('pre', '', '− ' + change.before + '\n+ ' + change.after));
      var result = el('div', 'mms-repair-preview');
      var status = el('p');
      status.setAttribute('role', 'status');
      var preview = textButton('预览修复', '预览建议修复', function () { attempt(true); });
      var undo = textButton('恢复原错误视图', '关闭修复预览', function () {
        if (repairTicket) repairTicket.cancel();
        repairTicket = null;
        repairRecolor = null;
        result.replaceChildren();
        status.textContent = '';
        preview.disabled = false;
        undo.hidden = true;
      });
      undo.hidden = true;
      var copy = textButton('复制修复稿', '复制修复后的 Mermaid 源码', async function () {
        try {
          await g.navigator.clipboard.writeText(change.text);
          status.textContent = '已复制修复稿';
        } catch (error) {
          var field = el('textarea');
          field.readOnly = true;
          field.setAttribute('aria-label', '手动复制修复稿');
          field.value = change.text;
          status.replaceChildren(field);
          field.select();
        }
      });
      repairBox.append(details, preview, undo, copy,
        textButton('编辑建议稿', '用编辑器继续修改建议稿', function () { app.openEditor(card, change.text); }),
        status, result);

      function attempt(manual) {
        if (repairTicket || readShareSource().text !== raw.text) return;
        preview.disabled = true;
        undo.hidden = false;
        status.textContent = '等待修复预览';
        var ticket = app.preview(card, change.text, manual);
        repairTicket = ticket;
        ticket.promise.then(function (outcome) {
          if (repairTicket !== ticket || disposed || readShareSource().text !== raw.text) return;
          if (outcome.svg) {
            result.replaceChildren(outcome.svg);
            var undo = null, lastKey = null, lastOn = null;
            repairRecolor = function () {
              var key = MMS.palette.key(config.flowPalette, app.theme());
              if (key === lastKey && state.colorsOn === lastOn) return;
              lastKey = key; lastOn = state.colorsOn;
              if (undo) undo();
              undo = null;
              var source = outcome.source || change.text;
              if (state.colorsOn && MMS.palette.isFlow(source)) {
                try { undo = paintFlow(outcome.svg, source, app.theme() === 'dark', config.flowPalette); }
                catch (error) { flash('已保留原图配色'); }
              }
            };
            repairRecolor();
            status.textContent = '已预览 1 处修复';
          } else status.textContent = '修复预览失败 · ' + outcome.error;
        });
      }

      if (config.repair === 'auto' && autoRepairSource !== raw.text) {
        autoRepairSource = raw.text;
        attempt(false);
      }
    }

    function showError(message, retryable, detail, primaryAction, syntax) {
      if (state.vertical && !disposed) {
        var failedSize = state.originalSize;
        writeLayoutHint(card.source, {
          vert: false,
          manual: true,
          width: state.lastWidth,
          w: failedSize ? failedSize.w : 0,
          h: failedSize ? failedSize.h : 0
        });
        state.manualLayout = true;
        state.vertical = false;
        var failedSource = card.source;
        requestAnimationFrame(function () {
          if (!disposed && card.source === failedSource) {
            flash('纵排失败，恢复原图');
            app.retry(card, false);
          }
        });
        return;
      }
      // A failed switch (negative cache, dead source) must not leave the toggle
      // disabled forever: showSvg() is the only other place that re-enables it.
      layoutButton.disabled = false;
      state.error = { message: message, detail: detail || '' };
      originalSyntax = syntax || null;
      bindRelations(null);
      state.retryable = retryable !== false;
      errorHead.textContent = message;
      errorDetail.textContent = detail || '';
      retryButton.hidden = !state.retryable;
      resetButton.hidden = !app.isBreakerOpen();
      var primaryButton = state.retryable && primaryAction === 'retry' ? retryButton : errorSourceButton;
      if (errorActions.firstElementChild !== primaryButton) {
        errorActions.insertBefore(primaryButton, errorActions.firstElementChild);
      }
      setPhase('error');
      clearSkeletonSize();
      if (stats) stats.error(message);
      stats.publish();
      notifyControls('error');
      showRepair(originalSyntax);
    }

    function showOverLong() {
      var message = '源码过长，已跳过渲染';
      if (!state.error || state.error.message !== message) {
        logEvent(app, 'warn', 'render.source-too-long', message, { maxChars: MMS.CONFIG.MAX_SOURCE_CHARS });
      }
      showError(message, false, '超过 ' + MMS.CONFIG.MAX_SOURCE_CHARS + ' 字符的围栏不进入渲染队列');
    }

    var mountedBlock;
    function readShareSource() {
      if (!mountedBlock || !mountedBlock.isConnected) return { text: '', fragment: false };
      return {
        text: MMS.fence.readSource(mountedBlock),
        fragment: !!mountedBlock.closest('[data-streaming]:not([data-streaming="false"])') ||
          Date.now() - (card.sourceChangedAt || 0) < MMS.CONFIG.STREAM_DEBOUNCE_MS
      };
    }

    var disposed = false;
    var card = {
      el: root,
      key: key,
      source: fence.source,
      state: state,
      displaySource: function (source) {
        if (source !== card.source) {
          share.invalidate();
          resetRepair();
          originalSyntax = null;
          autoRepairSource = null;
          card.sourceChangedAt = Date.now();
          updateSourceLabel();
          lockedNode = null;
          if (relations) relations.unlock();
          state.vertical = state.manualLayout = false;
          state.originalSize = null;
          state.hintApplied = false;
          card.source = source;
        }
        if (!state.hintApplied) {
          state.hintApplied = true;
          var hint = readLayoutHint(source);
          if (hint) {
            if (hint.w > 0 && hint.h > 0) state.originalSize = { w: hint.w, h: hint.h };
            if (hint.manual) {
              state.manualLayout = true;
              state.vertical = !!hint.vert;
            } else if (config.autoVertical !== false && hint.vert && verticalSource(source) !== source) {
              state.vertical = true;
            }
          }
        }
        var alternate = verticalSource(source);
        state.canRotate = alternate !== source;
        return state.vertical ? alternate : source;
      },
      mount: function (block) {
        mountedBlock = block;
        if (block && block.parentNode) block.parentNode.insertBefore(root, block);
      },
      readShareSource: readShareSource,
      getSourceBlock: function () { return mountedBlock; },
      setSkeletonSize: setSkeletonSize,
      presize: presize,
      showSvg: showSvg,
      showError: showError,
      showOverLong: showOverLong,
      showPending: function () {
        resetRepair();
        skeleton.removeAttribute('data-rendering');
        renderLabel.textContent = '排队中';
        setPhase('pending');
        notifyControls('pending');
      },
      /** This card's own job just left the queue and started rendering. */
      showRendering: function () {
        skeleton.setAttribute('data-rendering', '1');
        renderLabel.textContent = '渲染中';
        setPhase('pending');
      },
      flash: flash,
      setBreakerVisible: function (visible) {
        resetButton.hidden = !visible;
      },
      getSvg: function () {
        return state.phase === 'ready' ? stage.firstElementChild : null;
      },
      /** The tree currently on screen, even while a replacement is pending. */
      getDisplayedSvg: function () {
        return stage.firstElementChild || null;
      },
      getControls: function () {
        return {
          colors: {
            hidden: !!colorButton.hidden,
            pressed: state.colorsOn,
            title: colorButton.title
          },
          layout: {
            hidden: !!layoutButton.hidden,
            disabled: !!layoutButton.disabled,
            vertical: state.vertical,
            title: layoutButton.title
          }
        };
      },
      toggleColors: toggleColors,
      toggleLayout: toggleLayout,
      refreshPreferences: function (changed) {
        var toggle = changed.includes('autoColors') && !state.manualColors && state.colorsOn !== config.autoColors;
        if (toggle) state.colorsOn = config.autoColors;
        var svg = card.getSvg();
        var recolor = changed.includes('flowPalette') && state.colorsOn &&
          paintedPalette !== MMS.palette.key(config.flowPalette, app.theme());
        if (svg && !colorButton.hidden && (toggle || recolor) &&
            !changed.some(function (key) { return ['theme', 'fontSize', 'autoVertical'].includes(key); })) {
          updateColors(svg);
          share.invalidate();
          notifyControls('colors');
        }
        if (changed.includes('autoVertical') && !state.manualLayout && state.vertical && !config.autoVertical) {
          state.vertical = false;
          layoutButton.disabled = false;
        }
        if (changed.includes('cardHeight')) controller.refit();
        if (changed.includes('highlight') && relations) relations.refresh();
        if (changed.includes('repair') && state.phase === 'error') showRepair(originalSyntax);
        else if (repairRecolor && (toggle || changed.includes('flowPalette'))) repairRecolor();
      },
      isInViewer: function () { return inViewer; },
      cloneUncolored: function () {
        var svg = card.getSvg();
        if (!svg) return null;
        return app.sanitizer.clone(undoColors ? undoColors.copy() : svg);
      },
      getNodeLock: function () { return lockedNode; },
      setNodeLock: function (id) { lockedNode = id; },
      suspend: function () {
        if (disposed || inViewer || state.phase !== 'ready' || viewport.hasAttribute('data-dragging')) return false;
        undoColors = null;
        bindRelations(null);
        stage.replaceChildren();
        state.sanitized = null;
        state.svgString = null;
        controller.releaseContent();
        setPhase('suspended');
        return true;
      },
      pauseLayout: function () {
        inViewer = true;
        controller.pause();
      },
      resumeLayout: function () {
        inViewer = false;
        bindRelations(card.getSvg());
        controller.resume();
      },
      subscribe: function (listener) {
        if (typeof listener !== 'function') return function () {};
        controlListeners.push(listener);
        return function () {
          var at = controlListeners.indexOf(listener);
          if (at >= 0) controlListeners.splice(at, 1);
        };
      },
      /** Already-sanitized serialization of the injected tree (§8.1). */
      serialize: function () {
        var svg = stage.firstElementChild;
        return svg ? app.exporter.serializeSvg(svg) : null;
      },
      getHash: function () {
        return key;
      },
      getSource: function () {
        return card.source;
      },
      dispose: function () {
        if (disposed) return;
        disposed = true;
        resetRepair();
        bindRelations(null);
        clearTimeout(sourceLabelTimer);
        toolbar.dispose();
        more.dispose();
        share.dispose();
        notifyControls('dispose');
        controlListeners.length = 0;
        if (statusTimer) clearTimeout(statusTimer);
        controller.dispose();
        if (root.parentNode) root.parentNode.removeChild(root);
        stage.replaceChildren();
        state.svgString = null;
        state.sanitized = null;
        stats.cardDisposed += 1;
      }
    };

    // View preference is restored before the first paint so a remembered
    // "source" view never flashes a diagram.
    setPhase(state.phase);
    setView(state.view);
    stats.cardBuilt += 1;
    // Property (not attribute) so the QA panel / harness can reach the card
    // object from its DOM node without the plugin exposing a global registry.
    root.__mmsCard = card;
    return card;
  }

  MMS.createCard = createCard;
})(typeof globalThis !== 'undefined' ? globalThis : this);
