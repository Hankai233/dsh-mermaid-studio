/* ── index.js — the module-loader entry and the wiring ──────────────────────
 *
 * Contract (verified against two shipped plugins in this host version —
 * dsh-mermaid-smooth@0.2.3 and @liustack/modsearch): the browser half is loaded
 * with `window.__ModuleLoader__.load({ id, factory })`; the factory returns
 * Cordis-plugin exports; the host then calls `apply(ctx)` on the real context.
 * So `ctx` is available here, and `host.call` does not exist at all.
 *
 * Everything below is plain DOM work on top of that context. Nothing is
 * registered on the host except a dispose hook.
 */
(function (g) {
  'use strict';
  var MMS = g.__MMS__ || (g.__MMS__ = {});
  var PACKAGE_ID = 'dsh-mermaid-studio';

  function buildApp(ctx) {
    var config = MMS.resolveConfig();
    var preferences = MMS.createPreferences(config);
    var log = MMS.createLogger(ctx, { name: PACKAGE_ID });
    var stats = MMS.createStats();
    stats.setConfig(config);
    var now = function () { return g.performance.now(); };
    var scheduler = config.visibilityScheduling ? MMS.createVisibilityScheduler(now, function () {
      return !!g.document.hidden;
    }, function () { return lastActivity + MMS.CONFIG.PRERENDER_QUIET_MS; }) : null;
    var cost = config.costObservation ? MMS.createCostObserver(now) : null;
    if (cost) stats.costSamples = cost.samples;
    if (config.performanceDiagnostics) {
      stats.performance = MMS.createPerformanceLedger(now);
    }
    if (config.missing) {
      stats.configMissing = 1;
      log.warn('config.missing', 'config channel absent; using localStorage/defaults', { source: config.source });
    }

    var sanitizer = MMS.createSanitizer({ stats: stats });
    var exporter = MMS.createExporter({ stats: stats, logger: log, config: config });
    exporter.setImageDefaults();
    var renderer = MMS.createRenderer({ stats: stats, logger: log });
    var sizes = MMS.createSizes({ stats: stats });
    var negative = new Map();
    /**
     * Scope resolution is cached per chat root, not globally: memoising the very
     * first answer meant that even when a session marker appeared later (a host
     * upgrade, or switching conversations without a reload) the plugin kept using
     * the old scope — so "per session" was silently "per page".
     */
    var scopeState = { source: 'unknown', byRoot: new WeakMap(), fallback: null };
    var scanner = null;
    var viewer = null;
    var editor = null;
    var directory = null;
    var disposed = false;

    function dispatch(outcome) {
      if (outcome.job && outcome.job.preview) {
        outcome.job.preview(outcome);
        return;
      }
      if (scanner) scanner.outcomeHandler(outcome);
    }

    var queue = MMS.createQueue({
      renderer: renderer, stats: stats, logger: log, onOutcome: dispatch,
      select: scheduler && scheduler.select,
      paused: scheduler && scheduler.paused,
      cost: cost,
      startDelay: scheduler ? null : function () {
        return MMS.CONFIG.RENDER_INPUT_QUIET_MS - (now() - lastActivity);
      }
    });
    var cache = MMS.createCache({ stats: stats, config: config, logger: log });

    /**
     * Activity signals for the prerender gates.
     *
     * `activity` fires on the first movement of any input; `quiet` fires once the
     * user has stopped for PRERENDER_QUIET_MS. Both listeners are passive and
     * capture-phase, so observing a scroll costs nothing measurable — a gate that
     * adds jank to the gesture it is trying to protect is worse than no gate.
     */
    var lastActivity = now();
    /** False until the user has scrolled/typed once: a page nobody touched is not idle, it is unread. */
    var sawActivity = false;
    var quietTimer = null;
    var activityHandlers = [];
    var quietHandlers = [];

    function fireActivity() {
      lastActivity = now();
      sawActivity = true;
      for (var i = 0; i < activityHandlers.length; i += 1) {
        try {
          activityHandlers[i]();
        } catch (error) {
          stats.error('activity handler: ' + error.message);
          log.error('app.activity-handler.error', '输入活动回调失败', null, error);
        }
      }
      if (quietTimer) clearTimeout(quietTimer);
      quietTimer = setTimeout(function () {
        quietTimer = null;
        for (var j = 0; j < quietHandlers.length; j += 1) {
          try {
            quietHandlers[j]();
          } catch (error) {
            stats.error('quiet handler: ' + error.message);
            log.error('app.quiet-handler.error', '输入静默回调失败', null, error);
          }
        }
      }, MMS.CONFIG.PRERENDER_QUIET_MS);
    }

    function subscribe(list, fn) {
      list.push(fn);
      return function () {
        var at = list.indexOf(fn);
        if (at >= 0) list.splice(at, 1);
      };
    }

    /**
     * Long-task ledger. The observer cannot say whose task it was, but every mermaid
   * render has a recorded [start, end] window on the queue. Report overlap
   * as correlation because the browser does not identify the responsible plugin.
     */
    var longTasks = null;
    if (typeof g.PerformanceObserver === 'function' && typeof g.PerformanceLongTaskTiming !== 'undefined') {
      try {
        longTasks = new g.PerformanceObserver(function (list) {
          var entries = list.getEntries();
          var windows = queue.windows();
          for (var i = 0; i < entries.length; i += 1) {
            var entry = entries[i];
            var during = false;
            for (var w = windows.length - 1; w >= 0; w -= 1) {
              var win = windows[w];
              var end = win.end || entry.startTime + entry.duration;
              if (entry.startTime + entry.duration >= win.start && entry.startTime <= end) {
                during = true;
                break;
              }
            }
            stats.noteLongTask(entry.duration, during);
          }
        });
        longTasks.observe({ entryTypes: ['longtask'] });
      } catch (error) {
        longTasks = null; // unsupported: the ledger simply stays at zero
        log.debug('perf.longtask.unavailable', 'Long Task API unavailable', null, error);
      }
    }
    if (stats.performance) stats.performance.longTaskAvailable = !!longTasks;

    function theme() {
      return config.theme === 'follow' ? MMS.theme.resolve() : config.theme;
    }

    function mermaidVersion() {
      var version = renderer.getVersion();
      return version && version !== 'unknown' ? version : 'unknown-version';
    }

    /**
     * One computed-style read yields both the family the engine needs and the
     * font identity in the cache key. This used to take three reads per key
     * computation (themeRevision, fontCode, fontFamily).
     */
    function fontSample(block) {
      var fallback = 'ui-monospace, SFMono-Regular, Menlo, monospace';
      try {
        var node = block || (g.document && g.document.querySelector('.md-code-block code')) || (g.document && g.document.body);
        if (node && g.getComputedStyle) {
          var style = g.getComputedStyle(node);
          var family = style.fontFamily || fallback;
          var text = (family || 'na').replace(/\s+/g, ' ').trim() || 'na';
          return { family: family, code: text + '/' + (style.fontSize || 'na') };
        }
      } catch (error) {
        /* fall through to the static stack */
      }
      return { family: fallback, code: 'na/na' };
    }

    function fontFamily(block) {
      return fontSample(block).family;
    }

    /**
     * Session scope for the cache key. Best available signal, in order: a
     * session id in the URL, a data attribute on the chat root's ancestors, and
     * finally a constant. The constant is reported as its own source so a
     * shared scope can never be mistaken for per-session isolation.
     */
    function computeScope() {
      var href = '';
      try {
        href = (g.location && g.location.href) || '';
      } catch (error) {
        href = '';
      }
      var root = null;
      try {
        root = g.document ? g.document.querySelector(MMS.fence.SELECTORS.root) : null;
      } catch (error) {
        root = null;
      }

      if (root) {
        var cached = scopeState.byRoot.get(root);
        if (cached && cached.href === href) return cached.hash;
      }

      var id = null;
      var source = 'none';

      try {
        var match = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(href);
        if (match) {
          id = match[1];
          source = 'url';
        }
      } catch (error) {
        /* location unavailable */
      }

      if (!id && root) {
        var node = root;
        var guard = 0;
        var attrs = ['data-session-id', 'data-session', 'data-conversation-id', 'data-key'];
        while (node && guard < 12) {
          for (var i = 0; i < attrs.length; i += 1) {
            var value = node.getAttribute && node.getAttribute(attrs[i]);
            if (value) {
              id = value;
              source = 'dom:' + attrs[i];
              break;
            }
          }
          if (id) break;
          node = node.parentElement;
          guard += 1;
        }
      }

      var hash = id ? MMS.key.sha1('scope:' + id) : null;
      if (!hash) {
        // No marker anywhere: one shared scope. Reported, never disguised as
        // per-conversation isolation.
        if (!scopeState.fallback) scopeState.fallback = MMS.key.sha1('scope:na');
        hash = scopeState.fallback;
      }

      if (scopeState.source !== source) {
        scopeState.source = source;
        if (stats) {
          stats.scopeSource = source;
          stats.publish();
        }
      }

      if (root && id) {
        scopeState.byRoot.set(root, { hash: hash, href: href });
      }
      return hash;
    }

    function preview(card, raw, manual) {
      var prepared = MMS.repair.prepare(raw);
      if (prepared.error) return { promise: Promise.resolve(prepared), cancel: function () {} };
      var resolve;
      var promise = new Promise(function (done) { resolve = done; });
      var done = false;
      var started = now();
      var id = renderer.nextRenderId('preview');
      function finish(value) {
        if (done) return;
        done = true;
        resolve(value);
      }
      var handle = queue.push({
        uid: id, key: id, source: prepared.source, renderId: id, theme: theme(), fontSize: config.fontSize,
        fontFamily: fontFamily(card.getSourceBlock()), manual: !!manual,
        priority: function (manualOnly) {
          return !manualOnly || manual ? { manual: !!manual, distance: 0, since: Infinity } : null;
        },
        stale: function () { return done || disposed; },
        onStart: function () { started = now(); },
        onDrop: function () { finish({ error: '预览已取消，请重试' }); },
        preview: function (outcome) {
          if (done) return;
          var ms = now() - started;
          if (outcome.type === 'ready') {
            try {
              var target = g.document.createElement('div');
              finish({ svg: sanitizer.inject(target, outcome.svg, outcome.renderId).svg, source: prepared.source, ms: ms });
            }
            catch (error) { finish({ error: '预览结果未通过图像过滤', ms: ms }); }
          } else if (outcome.type === 'timeout') {
            finish({ error: outcome.breaker ? '渲染已暂停，请重置渲染器' : '预览超时', ms: ms });
          } else {
            var syntax = outcome.error && outcome.error.syntax;
            finish({ error: syntax ? 'Mermaid 语法错误' : '无法预览，请检查源码', ms: ms,
              location: syntax ? MMS.repair.locate(syntax, raw) : null });
          }
        }
      });
      return { promise: promise, cancel: function () { handle.cancel(); finish({ error: '预览已取消' }); } };
    }

    function clearCache() {
      if (scanner) scanner.cancelPrerender();
      sanitizer.clearTemplates();
      return cache.clear();
    }

    var app = {
      config: config,
      preferences: preferences,
      clearCache: clearCache,
      preview: preview,
      isHeavyPreview: function (text) {
        return text.length > MMS.CONFIG.PRERENDER_MAX_CHARS || MMS.classifyCost(text).tier === 'heavy';
      },
      stats: stats,
      logger: log,
      sanitizer: sanitizer,
      exporter: exporter,
      renderer: renderer,
      queue: queue,
      scheduler: scheduler,
      cache: cache,
      sizes: sizes,
      negative: negative,
      /** Milliseconds since the last observed scroll/input. */
      activityAge: function () {
        return now() - lastActivity;
      },
      /** Whether any gesture was observed at all. */
      hasActivity: function () {
        return sawActivity;
      },
      onActivity: function (fn) {
        return subscribe(activityHandlers, fn);
      },
      onQuiet: function (fn) {
        return subscribe(quietHandlers, fn);
      },
      theme: theme,
      mermaidVersion: mermaidVersion,
      fontFamily: fontFamily,
      fontSample: fontSample,
      scopeHash: computeScope,
      nextRenderId: function (base) {
        return renderer.nextRenderId(base);
      },
      openViewer: function (card) {
        if (directory) directory.close();
        if (viewer) viewer.open(card);
      },
      mountedCards: function (root) { return scanner ? scanner.mountedCards(root) : []; },
      openDirectory: function (card) {
        if (app.openSidebar && app.openSidebar(card, false)) return;
        directory.open(card);
      },
      openEditor: function (card, source) {
        if (viewer) viewer.close();
        if (app.openSidebar && app.openSidebar(card, true, source)) return;
        if (directory) directory.close();
        editor.open(card, source);
      },
      resetRenderer: function () {
        queue.reset();
        if (scanner) scanner.rerenderAll();
      },
      retry: function (card, manual) {
        negative.delete(card.key);
        if (scanner && scanner.rerenderCard) scanner.rerenderCard(card, manual !== false);
      },
      isBreakerOpen: function () {
        return queue.isBreakerOpen();
      },
      onViewChange: function () {},
      writeLs: MMS.writeLs,
      dispose: function () {
        log.debug('lifecycle.dispose', '开始卸载 dsh-mermaid-studio');
        disposed = true;
        editor.dispose();
        directory.close();
        preferences.dispose();
        if (scanner) scanner.dispose();
        if (queue && typeof queue.dispose === 'function') queue.dispose();
        if (viewer) viewer.close();
        if (unsubscribeTheme) unsubscribeTheme();
        if (unmountStyles) unmountStyles();
        detachActivity();
        if (longTasks) {
          try {
            longTasks.disconnect();
          } catch (error) {
            /* already gone */
          }
          longTasks = null;
        }
        // Uninstall contract (design §11): no cards, no style, no store, no
        // stats, no mms:* preferences left behind.
        cache.dropDatabase();
        sizes.clear();
        MMS.clearPrefs();
        try {
          delete g[MMS.CONFIG.STATS_KEY];
        } catch (error) {
          g[MMS.CONFIG.STATS_KEY] = undefined;
        }
        try {
          if (g.__mmsDebug && g.__mmsDebug.app === app) delete g.__mmsDebug;
        } catch (error) {
          /* non-fatal */
        }
        log.debug('lifecycle.disposed', 'dsh-mermaid-studio 已卸载');
      }
    };

    var unsubscribeTheme = null;
    var unmountStyles = null;

    var ACTIVITY_EVENTS = ['scroll', 'wheel', 'keydown', 'pointerdown', 'touchstart'];
    if (scheduler || stats.performance) ACTIVITY_EVENTS.push('input', 'compositionstart', 'compositionend');
    var scrollTargets = new Set();
    var scrollFrame = null;
    var stopFrames = null;

    function sampleScroll() {
      scrollFrame = null;
      scheduler.sampleScroll(scrollTargets);
      scrollTargets.clear();
      // IO callbacks from this frame supply the new visibility snapshot. A
      // task hop also lets it settle when no threshold was crossed.
      queue.requestWake();
    }

    function visibilityChanged() {
      if (scrollFrame !== null) g.cancelAnimationFrame(scrollFrame);
      scrollFrame = null;
      scrollTargets.clear();
      scheduler.recheck(!g.document.hidden);
      if (g.document.hidden) scheduler.input('blur');
      if (scanner) scanner.refreshVisibility();
      queue.requestWake();
    }

    var activityListener = function (event) {
      var type = event.type;
      if (scheduler && (type === 'wheel' || type === 'scroll')) {
        if (type === 'scroll') {
          var target = event.target === g.document || event.target === g
            ? g.document.scrollingElement : event.target;
          if (target && target.isConnected) scrollTargets.add(target);
        }
        scheduler.scrollPending();
        if (scrollFrame === null) scrollFrame = g.requestAnimationFrame(sampleScroll);
      } else if (scheduler && /^(?:input|keydown|compositionstart|compositionend)$/.test(type)) {
        scheduler.input(type);
      }
      if (stats.performance && !g.document.hidden && (type === 'scroll' || type === 'input')) {
        stats.performance.interaction(event.timeStamp);
      }
      if (!scheduler && /^(?:input|compositionstart|compositionend)$/.test(type)) return;
      fireActivity();
      if (scheduler && type === 'compositionend') queue.requestWake();
    };
    var activityAttached = false;

    function onWindowBlur(event) {
      if (event.target !== g) return;
      scheduler.input('blur');
      queue.requestWake();
    }

    function attachActivity() {
      if (activityAttached || !g.addEventListener) return;
      activityAttached = true;
      for (var i = 0; i < ACTIVITY_EVENTS.length; i += 1) {
        g.addEventListener(ACTIVITY_EVENTS[i], activityListener, { passive: true, capture: true });
      }
      if (scheduler) {
        g.document.addEventListener('visibilitychange', visibilityChanged);
        g.addEventListener('blur', onWindowBlur);
      }
      if (stats.performance) stopFrames = stats.performance.attachFrames(g);
    }

    function detachActivity() {
      if (quietTimer) {
        clearTimeout(quietTimer);
        quietTimer = null;
      }
      if (!activityAttached || !g.removeEventListener) return;
      activityAttached = false;
      for (var i = 0; i < ACTIVITY_EVENTS.length; i += 1) {
        g.removeEventListener(ACTIVITY_EVENTS[i], activityListener, { passive: true, capture: true });
      }
      if (scheduler) {
        g.document.removeEventListener('visibilitychange', visibilityChanged);
        g.removeEventListener('blur', onWindowBlur);
        if (scrollFrame !== null) g.cancelAnimationFrame(scrollFrame);
        scrollTargets.clear();
      }
      if (stopFrames) stopFrames();
      activityHandlers.length = 0;
      quietHandlers.length = 0;
    }

    function themeChanged() {
      if (scanner) scanner.rerenderAll();
      if (viewer && viewer.isOpen()) viewer.close();
    }

    viewer = MMS.createViewer({
      exporter: exporter,
      logger: log,
      config: config,
      cloneSvg: sanitizer.clone,
      openEditor: app.openEditor
    });
    editor = MMS.createEditor(app);
    directory = MMS.createDirectory(app.mountedCards);
    preferences.subscribe(function (changed) {
      if (!changed.length || disposed) return;
      if (changed.includes('pngScale') || changed.includes('pngBackground')) exporter.setImageDefaults();
      if (scanner) {
        scanner.refreshPreferences(changed);
        if (changed.some(function (key) { return ['theme', 'fontSize', 'autoVertical'].includes(key); })) scanner.rerenderAll();
        if (!config.cacheEnabled || !config.prerender || config.performance === 'conservative') scanner.cancelPrerender();
        else if (changed.includes('prerender') || changed.includes('performance')) scanner.schedulePrerender();
      }
      if (changed.includes('theme') && viewer.isOpen()) viewer.close();
      if (changed.includes('cacheMB')) cache.resize();
      if (changed.includes('cacheEnabled') && !config.cacheEnabled) clearCache();
      if (changed.includes('cacheEnabled') && config.cacheEnabled && scanner) scanner.schedulePrerender();
      viewer.refresh();
      stats.setConfig(config);
      stats.publish();
    });

    return {
      app: app,
      logger: log,
      start: function () {
        unmountStyles = MMS.styles.mount();
        attachActivity();
        scanner = MMS.startScanner(app);
        unsubscribeTheme = MMS.theme.subscribe(function () {
          if (!disposed && config.theme === 'follow') themeChanged();
        });
        cache.open().then(function () {
          if (!config.cacheEnabled) return cache.clear();
          return cache.sweep();
        });
        stats.publish();
        printStats(log);
        if (MMS.CONFIG.AUDIT && typeof MMS.downloadAudit === 'function') {
          setTimeout(function () {
            try {
              MMS.downloadAudit();
            } catch (error) {
              log.warn('audit.failed', 'DOM audit failed', null, error);
            }
          }, 2500);
        }
        // QA hook: §15.0's two channels both need to reach the internals from
        // outside (the harness, and the in-page self-test panel). Same-origin
        // scripts can already forge __mmsStats, so this adds no trust boundary.
        g.__mmsDebug = {
          app: app,
          logger: log,
          logs: function (limit) {
            return log.tail(limit);
          },
          scanner: function () {
            return scanner;
          },
          version: MMS.CONFIG.SCHEMA
        };
        return scanner;
      },
      dispose: function () {
        app.dispose();
      },
      logger: log,
      scanner: function () {
        return scanner;
      }
    };
  }

  function printStats(log) {
    try {
      var line = g[MMS.CONFIG.STATS_KEY].line();
      log.info('stats.summary', line.replace(/^\[mms\]\s*/, ''));
    } catch (error) {
      /* logging must not break startup */
    }
  }

  MMS.createApp = buildApp;
  MMS.PACKAGE_ID = PACKAGE_ID;
})(typeof globalThis !== 'undefined' ? globalThis : this);
