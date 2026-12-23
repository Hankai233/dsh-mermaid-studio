/* ── render.js — the mermaid instance, one at a time ────────────────────────
 *
 * `mermaid.initialize()` is global configuration: two renders in flight would
 * fight over theme and fonts, so the queue (queue.js) keeps concurrency at 1 and
 * this module only wraps init + render + temp-node cleanup.
 *
 * A "fresh instance" comes from `__mmsFreshMermaid()` — a function the build
 * wraps around the vendored mermaid bundle, so calling it again re-evaluates the
 * engine in its own scope. That is the only way out of a render that never
 * settles; without it, concurrency 1 would stall the plugin permanently.
 */
(function (g) {
  'use strict';
  var MMS = g.__MMS__ || (g.__MMS__ = {});
  var NOOP_LOGGER = { debug: function () {}, info: function () {}, warn: function () {}, error: function () {} };

  /**
   * Flowcharts are text-heavy, so they always render with a CJK-capable UI stack
   * instead of whatever the host passes in.
   *
   * effectiveFontFamily() below is shared with the cache key, so a flowchart
   * keys on this constant (a host font change no longer invalidates it) while
   * every other diagram keys on the host family it actually renders with.
   */
  var FLOWCHART_FONT = '"Segoe UI", "Microsoft YaHei UI", "PingFang SC", "Noto Sans CJK SC", sans-serif';

  /**
   * Base config. `theme` and `fontFamily` are per-call.
   *
   * `htmlLabels` is deliberately absent: it stays at the engine default
   * (`true`, i.e. foreignObject). It used to be accepted here as a third
   * parameter that was never written into the config — a documented "per-call"
   * knob that did nothing, and was absent from the cache key, so flipping it
   * would have changed neither the output nor the key. It was removed rather
   * than wired up: switching it to `false` measured ~0.5 ms on the insertion
   * layout (the only place it could plausibly matter) while changing how labels
   * wrap and clip. Measured in qa/bench-insert-layout.mjs.
   */
  function baseConfig(theme, fontFamily, fontSize) {
    var config = {
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      maxTextSize: MMS.CONFIG.MAX_SOURCE_CHARS,
      maxEdges: 2000,
      theme: theme === 'dark' ? 'dark' : 'default',
      themeVariables: theme === 'dark' ? {lineColor: '#b6c6d9'} : {},
      flowchart: {nodeSpacing: 32, rankSpacing: 32, padding: 14},
      fontFamily: fontFamily
    };
    if (fontSize) {
      config.fontSize = fontSize;
      config.themeVariables.fontSize = fontSize + 'px';
      config.sequence = { actorFontSize: fontSize, messageFontSize: fontSize, noteFontSize: fontSize };
    }
    return config;
  }

  /** Same test doRender() uses to pick the flowchart font stack. */
  function usesFlowchartFont(source) {
    return /^[ \t]*(?:flowchart|graph)\b/im.test(source || '');
  }

  function effectiveFontFamily(source, hostFontFamily) {
    return usesFlowchartFont(source) ? FLOWCHART_FONT : hostFontFamily;
  }

  /** `cfg:` part of the cache key: fixed keys, fixed order, no JSON.stringify. */
  function configToken(theme, fontFamily, fontSize) {
    var dark = theme === 'dark';
    return [
      'theme=' + (dark ? 'dark' : 'default'),
      'font=' + fontFamily,
      'securityLevel=strict',
      'startOnLoad=false',
      'suppressErrorRendering=true',
      'maxTextSize=' + MMS.CONFIG.MAX_SOURCE_CHARS,
      'maxEdges=2000',
      'themeLineColor=' + (dark ? '#b6c6d9' : 'none'),
      'flowchart=nodeSpacing32,rankSpacing32,padding14'
    ].join(';') + (fontSize ? ';fontSize=' + fontSize : '');
  }

  function createMermaidInstance() {
    if (typeof g.__mmsFreshMermaid === 'function') {
      var fresh = g.__mmsFreshMermaid();
      if (fresh) return fresh;
    }
    if (g.mermaid && typeof g.mermaid.render === 'function') return g.mermaid;
    throw new Error('mermaid engine unavailable');
  }

  /**
   * Version for the cache key. Read from the build constant, never from the
   * engine: computing a key must not evaluate the 3.5 MB mermaid bundle, or a
   * page whose diagrams are all cached still pays the one-time init (~190 ms
   * measured in Chromium).
   */
  function readVersion(mermaid) {
    if (typeof g.__MMS_MERMAID_VERSION__ === 'string') return g.__MMS_MERMAID_VERSION__;
    if (mermaid && typeof mermaid.version === 'string') return mermaid.version;
    return 'unknown';
  }

  function removeQuietly(node) {
    if (node && node.parentNode) node.parentNode.removeChild(node);
  }

  /**
   * mermaid appends a scratch container to `document.body` for each render and
   * removes it on success. On error or timeout it stays behind, so the ids are
   * swept here — in a `finally`, not only on success.
   */
  function cleanupTemp(renderId) {
    var doc = g.document;
    if (!doc || !renderId) return;
    var ids = [renderId, 'd' + renderId, 'i' + renderId];
    for (var i = 0; i < ids.length; i += 1) {
      removeQuietly(doc.getElementById(ids[i]));
    }
    // The old code ran a whole-document `[id^=…]` selector on every render just
    // to find a handful of scratch children mermaid appended to <body>. Walk
    // those children directly; in a long conversation the selector scanned
    // thousands of unrelated elements per diagram.
    if (doc.body && doc.body.children) {
      var kids = Array.prototype.slice.call(doc.body.children);
      for (var j = 0; j < kids.length; j += 1) {
        var id = kids[j] && kids[j].id;
        if (typeof id === 'string' && (id.indexOf(renderId) === 0 || id.indexOf('d' + renderId) === 0)) {
          removeQuietly(kids[j]);
        }
      }
    }
  }

  function createRenderer(options) {
    var stats = options && options.stats;
    var log = (options && options.logger) || MMS.noopLogger || NOOP_LOGGER;
    var mermaid = null;
    var measuredTypes = new Set();
    var version = 'unknown';
    var seq = 0;

    function instance() {
      if (!mermaid) {
        mermaid = createMermaidInstance();
        version = readVersion(mermaid);
        if (stats && version !== 'unknown') stats.mermaidVersion = version;
        log.debug('render.engine.ready', 'Mermaid 引擎实例已就绪', { version: version });
      }
      return mermaid;
    }

    /** Instantiate the engine without rendering anything (idle warm-up). */
    function warm() {
      try {
        instance();
        return true;
      } catch (error) {
        log.debug('render.engine.warm-failed', '预热 Mermaid 引擎失败', null, error);
        return false;
      }
    }

    function nextRenderId(base) {
      seq += 1;
      // The id ends up in the SVG and in every rewritten CSS selector, so it
      // must be a legal id and stable across a cache round-trip.
      return 'mms-' + String(base || 'r').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) + '-' + seq;
    }

    function render(job) {
      // Engine evaluation is a one-time ~190 ms block (3.5 MB bundle). Doing it
      // and the render in the same task made one 300 ms freeze; yielding once
      // between them turns it into two shorter blocks with a painted skeleton
      // in between.
      var coldStart = !mermaid;
      var engine = instance();
      if (coldStart) {
        return new Promise(function (resolve) {
          setTimeout(resolve, 0);
        }).then(function () {
          return doRender(engine, job);
        });
      }
      return doRender(engine, job);
    }

    function doRender(engine, job) {
      var fontFamily = job.fontFamily || 'ui-monospace, SFMono-Regular, Menlo, monospace';
      var renderId = job.renderId || nextRenderId(job.uid);
      try {
        if (usesFlowchartFont(job.source)) fontFamily = FLOWCHART_FONT;
        engine.initialize(baseConfig(job.theme, fontFamily, job.fontSize));
        var type = job.estimate && job.estimate.type;
        var layoutCold = type && (!measuredTypes.has(type) || type === 'other');
        var layoutAt = type ? g.performance.now() : 0;
        return Promise.resolve(engine.render(renderId, job.source)).then(
          function (result) {
            var layoutMs = type ? g.performance.now() - layoutAt : undefined;
            cleanupTemp(renderId);
            if (!result || typeof result.svg !== 'string' || !result.svg) {
              throw new Error('mermaid returned no svg');
            }
            if (type && mermaid === engine) measuredTypes.add(type);
            return { svg: result.svg, renderId: renderId, version: version, layoutMs: layoutMs, layoutCold: layoutCold };
          },
          function (error) {
            cleanupTemp(renderId);
            if (MMS.repair) {
              var location = MMS.repair.classify(error, job.source);
              if (location) {
                var failure = new Error('Mermaid 语法错误');
                failure.syntax = location;
                throw failure;
              }
            }
            throw error;
          }
        );
      } catch (error) {
        cleanupTemp(renderId);
        return Promise.reject(error);
      }
    }

    /** Drop the engine so the next render builds a new one (isolation escape). */
    function reset() {
      mermaid = null;
      measuredTypes.clear();
      return instance();
    }

    return {
      render: render,
      reset: reset,
      warm: warm,
      nextRenderId: nextRenderId,
      getVersion: function () {
        // No instance() here on purpose: see readVersion().
        var known = readVersion(mermaid);
        if (known !== 'unknown') version = known;
        return version;
      },
      configToken: configToken
    };
  }

  MMS.createRenderer = createRenderer;
  MMS.renderConfig = {
    baseConfig: baseConfig,
    configToken: configToken,
    cleanupTemp: cleanupTemp,
    effectiveFontFamily: effectiveFontFamily,
    FLOWCHART_FONT: FLOWCHART_FONT
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
