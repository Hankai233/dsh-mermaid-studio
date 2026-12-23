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
    var log = MMS.createLogger(ctx, { name: PACKAGE_ID });
    var stats = MMS.createStats();
    stats.setConfig(config);
    if (config.performanceDiagnostics) {
      stats.performance = MMS.createPerformanceLedger(function () { return g.performance.now(); });
    }
    if (config.missing) {
      stats.configMissing = 1;
      log.warn('config.missing', 'config channel absent; using localStorage/defaults', { source: config.source });
    }

    var sanitizer = MMS.createSanitizer({ stats: stats });
    var exporter = MMS.createExporter({ stats: stats, logger: log, config: config });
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
    var disposed = false;

    function dispatch(outcome) {
      if (scanner) scanner.outcomeHandler(outcome);
    }

    var queue = MMS.createQueue({
      renderer: renderer, stats: stats, logger: log, onOutcome: dispatch,
      startDelay: function () {
        return MMS.CONFIG.RENDER_INPUT_QUIET_MS - (Date.now() - lastActivity);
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
    var lastActivity = Date.now();
    /** False until the user has scrolled/typed once: a page nobody touched is not idle, it is unread. */
    var sawActivity = false;
    var quietTimer = null;
    var activityHandlers = [];
    var quietHandlers = [];

    function fireActivity() {
      lastActivity = Date.now();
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
     * render has a recorded [start, end] window on the queue, so a task whose
     * `startTime` falls inside one is attributed to us and everything else to the
     * host. Without that split, "the plugin janks" and "the app janks" are the
     * same number.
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
              if (entry.startTime >= win.start && entry.startTime <= end + 1) {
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
      // Always follows the host; there is no manual override any more.
      return MMS.theme.resolve();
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

    var app = {
      config: config,
      stats: stats,
      logger: log,
      sanitizer: sanitizer,
      exporter: exporter,
      renderer: renderer,
      queue: queue,
      cache: cache,
      sizes: sizes,
      negative: negative,
      /** Milliseconds since the last observed scroll/input. */
      activityAge: function () {
        return Date.now() - lastActivity;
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
        if (viewer) viewer.open(card);
      },
      resetRenderer: function () {
        queue.reset();
        if (scanner) scanner.rerenderAll();
      },
      retry: function (card) {
        negative.delete(card.key);
        if (scanner && scanner.rerenderCard) scanner.rerenderCard(card);
      },
      isBreakerOpen: function () {
        return queue.isBreakerOpen();
      },
      onViewChange: function () {},
      writeLs: MMS.writeLs,
      dispose: function () {
        log.debug('lifecycle.dispose', '开始卸载 dsh-mermaid-studio');
        disposed = true;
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
    var activityListener = function () {
      fireActivity();
    };
    var activityAttached = false;

    function attachActivity() {
      if (activityAttached || !g.addEventListener) return;
      activityAttached = true;
      for (var i = 0; i < ACTIVITY_EVENTS.length; i += 1) {
        g.addEventListener(ACTIVITY_EVENTS[i], activityListener, { passive: true, capture: true });
      }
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
      activityHandlers.length = 0;
      quietHandlers.length = 0;
    }

    function themeChanged() {
      if (scanner) scanner.rerenderAll();
      if (viewer && viewer.isOpen()) viewer.close();
    }

    viewer = MMS.createViewer({
      exporter: exporter,
      logger: log
    });

    return {
      app: app,
      logger: log,
      start: function () {
        unmountStyles = MMS.styles.mount();
        attachActivity();
        scanner = MMS.startScanner(app);
        unsubscribeTheme = MMS.theme.subscribe(function () {
          if (!disposed) themeChanged();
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
