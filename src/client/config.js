/* ── config.js — runtime constants and host config ──────────────────────────
 *
 * Config arrives from the host half through the web server's index-inject hook
 * as `globalThis.__DSH_MMS_CONFIG__`. That channel is not proven yet; when it
 * is absent we fall back to localStorage overrides and *record which source
 * won* in `stats.config` — a silent default would make "user turned caching
 * off but it is still on" invisible from outside.
 */
(function (g) {
  'use strict';
  var MMS = g.__MMS__ || (g.__MMS__ = {});

  var CONFIG_GLOBAL = '__DSH_MMS_CONFIG__';
  var LS_CACHE = 'mms:config:cacheEnabled';

  var CONFIG = {
    SCHEMA: 1,
    /** Bumped whenever the sanitizer's rules change: it is part of every key. */
    SANITIZER_VERSION: 1,
    /**
     * Bumped whenever post-render output changes without a schema/sanitizer
     * change: paintFlow palette/rules, verticalSource/preferVertical,
     * normalisation, template-cache semantics. Part of every cache key.
     */
    PIPELINE_VERSION: 2,
    /** Effective entry capacity is halved by the dual-theme split (§6.1). */
    CACHE_MAX_MB: 32,
    CACHE_TTL_DAYS: 30,
    L1_MAX: 50,
    DEFAULT_VIEW: 'diagram',
    LAZY_RENDER: true,
    /** mermaid@11 MAX_TEXTLENGTH; above this the engine throws anyway. */
    MAX_SOURCE_CHARS: 50000,
    /** Perf ledger seen through __mmsStats: how many recent renders keep a duration. */
    RENDER_MS_WINDOW: 20,
    /** A main-thread block above this is what a user feels as jank. */
    LONG_TASK_MS: 50,
    /**
     * Controlled offscreen prerender. Renders a fence nobody is looking at yet
     * during a quiet idle window, so arriving there is a cache hit instead of a
     * ~240 ms main-thread block. Gated by cacheEnabled: the product is a cache
     * write, so a disabled cache means nothing to prerender for.
     */
    PRERENDER: true,
    /** Scroll/input must have been quiet this long before background work starts. */
    PRERENDER_QUIET_MS: 1000,
    /** Give up waiting for an idle window rather than start late. */
    PRERENDER_IDLE_TIMEOUT_MS: 2000,
    /** A fence must be unchanged this long: mid-stream text must never be prerendered. */
    PRERENDER_STABLE_MS: 600,
    /** Avoid speculative main-thread layout of long diagrams. Visible cards keep the normal limit. */
    PRERENDER_MAX_CHARS: 4096,
    /** Allow short scroll reversals without destroying and cloning the same SVG. */
    SVG_RELEASE_MS: 800,
    /** Skeleton size memo (localStorage), keyed like the cache but far cheaper. */
    LS_SIZE_PREFIX: 'mms:size:',
    SIZE_MEMO_MAX: 200,
    /** Cold-start skeleton guess when no size is remembered yet. */
    SKELETON_MIN_PX: 96,
    SKELETON_MAX_PX: 420,
    SKELETON_PER_LINE_PX: 34,
    /**
     * Inline card height ceiling, as a share of the window height. Past this the
     * card stops growing and scrolls: a rotated flowchart is taller than it is
     * wide, so "fit the diagram height" alone pushed the next message screens away.
     */
    INLINE_MAX_VH: 0.7,
    /** Floor for that ceiling, so a very short window still shows a usable card. */
    INLINE_MIN_PX: 160,
    RENDER_TIMEOUT_MS: 15000,
    /**
     * Quiet time between two renders. Concurrency 1 protects the global config,
     * but it does not make the browser able to paint: a render is a synchronous
     * main-thread block, and `finish()` used to start the next one in the same
     * task. Measured with 8 complex diagrams (qa/probe-freeze.mjs): 2129 ms of
     * long tasks in a 2219 ms burst — 96% of the time the page could not paint
     * or take input. This gap is what turns one 2.2 s freeze into eight visible
     * steps.
     */
    RENDER_COOLDOWN_MS: 120,
    /**
     * Floor for that gap. A 17 ms diagram does not need 120 ms of silence — it
     * needs one frame, so the pause scales with the render that just finished
     * and only a heavy one is worth the full cooldown. Two frames: below that
     * the browser has no room to paint at all.
     */
    MIN_RENDER_GAP_MS: 32,
    NEGATIVE_TTL_MS: 300000,
    STREAM_DEBOUNCE_MS: 300,
    /**
     * Wait this long after the last scroll/wheel/key/pointer event before
     * starting a real (uncached) render. A ~240ms synchronous render begun
     * mid-scroll is a dropped frame the user feels; stopping the gesture for
     * two frames costs far less than competing with it.
     */
    RENDER_INPUT_QUIET_MS: 120,
    BATCH_MAX: 20,
    SCAN_IDLE_FALLBACK_MS: 0,
    ZOOM_MIN: 0.1,
    ZOOM_MAX: 8,
    /** GPU texture budget per side; caps the per-diagram zoom ceiling. */
    LAYER_MAX_PX: 8192,
    PNG_MAX_SIDE: 8192,
    PNG_MAX_PIXELS: 8000000,
    PNG_FONT_TIMEOUT_MS: 1500,
    IMAGE_CONFIRM_TIMEOUT_MS: 30000,
    /** Graph bbox must keep this many px inside the viewport when panning. */
    PAN_KEEP_PX: 24,
    IDB_NAME: 'dsh-mermaid-studio',
    IDB_VERSION: 1,
    IDB_STORE: 'diagrams',
    LS_VIEW_PREFIX: 'mms:view:',
    /** Remembered layout choice per raw source: auto-vertical or manual pin. */
    LS_LAYOUT_PREFIX: 'mms:layout:',
    LS_CONFIG_CACHE: LS_CACHE,
    CONFIG_GLOBAL: CONFIG_GLOBAL,
    /** Diagnostic build switch: dump the DOM contract to a JSON download. */
    AUDIT: false,
    /** Bounded in-memory log ring exposed through `__mmsDebug.logs()`. */
    LOG_MAX_ENTRIES: 200,
    STYLE_ID: 'mms-styles',
    STATS_KEY: '__mmsStats'
  };

  var DEFAULTS = { cacheEnabled: true };
  var PREF_KEY = 'mms:preferences';
  var PREFERENCES = {
    theme: ['follow', 'light', 'dark'],
    autoColors: [true, false],
    autoVertical: [true, false],
    cardHeight: 70,
    fontSize: 0,
    highlight: [true, false],
    minimap: ['auto', 'always', 'off'],
    doubleClick: ['toggle', 'off'],
    repair: ['suggest', 'auto', 'off'],
    downloadFormat: ['svg', 'png'],
    pngScale: [2, 1, 3],
    pngBackground: ['diagram', 'transparent', 'white'],
    performance: ['balanced', 'conservative', 'active'],
    prerender: [true, false],
    cacheEnabled: [true, false],
    cacheMB: [32, 16, 64, 128]
  };

  function validPref(key, value) {
    var spec = PREFERENCES[key];
    if (Array.isArray(spec)) return spec.includes(value);
    if (!Number.isInteger(value)) return false;
    if (key === 'cardHeight') return value >= 40 && value <= 90;
    if (key === 'fontSize') return value === 0 || (value >= 12 && value <= 24);
    return false;
  }

  function readPreferences() {
    try {
      var document = JSON.parse(readLs(PREF_KEY));
      return document && document.schema === 1 && document.values &&
        typeof document.values === 'object' && !Array.isArray(document.values) ? document.values : {};
    } catch (error) {
      return {};
    }
  }

  function createPreferences(config) {
    var injected = g[CONFIG_GLOBAL] || {};
    var legacyHost = !Array.isArray(injected.explicit);
    var values = readPreferences();
    var listeners = new Set();
    var sources = {};
    var temporary = null;

    function apply() {
      var changed = [];
      Object.keys(PREFERENCES).forEach(function (key) {
        var spec = PREFERENCES[key];
        var host = (!legacyHost && injected.explicit.includes(key)) || (legacyHost && key === 'cacheEnabled');
        var stored = values[key];
        var old = key === 'cacheEnabled' && readLs(LS_CACHE);
        var value = Array.isArray(spec) ? spec[0] : spec;
        var source = '默认';
        if (old === 'true' || old === 'false') { value = old === 'true'; source = '本地'; }
        if (validPref(key, stored)) { value = stored; source = temporary ? '本窗口' : '本地'; }
        if (host && validPref(key, injected[key])) { value = injected[key]; source = '宿主'; }
        if (key === 'downloadFormat' && value === 'png' && !config.pngEnabled) value = 'svg';
        if (config[key] !== value) changed.push(key);
        config[key] = value;
        sources[key] = source;
      });
      // Palette is local-only and compared by effective value, not object identity.
      if (MMS.palette) {
        var previous = config.flowPalette;
        config.flowPalette = MMS.palette.compact(values.flowPalette);
        config.flowPaletteUnknown = MMS.palette.unknownVersion(values.flowPalette);
        sources.flowPalette = temporary ? '本窗口' : config.flowPalette ? '本地' : '默认';
        if (MMS.palette.key(previous) !== MMS.palette.key(config.flowPalette)) changed.push('flowPalette');
      }
      listeners.forEach(function (listener) { listener(changed); });
    }

    function persist(next) {
      try {
        g.localStorage.setItem(PREF_KEY, JSON.stringify({ schema: 1, values: next }));
        temporary = null;
      } catch (error) {
        temporary = next;
      }
      values = next;
      apply();
      return !temporary;
    }

    function storage(event) {
      if (event.key !== PREF_KEY && event.key !== LS_CACHE && event.key !== null) return;
      if (!temporary) values = readPreferences();
      apply();
    }

    apply();
    g.addEventListener('storage', storage);
    return {
      sources: sources,
      latestPalette: function () {
        return MMS.palette.compact((temporary || readPreferences()).flowPalette);
      },
      setFlowPalette: function (value, expected, overwrite) {
        if (MMS.palette.validate(value).errors.length) return { invalid: true };
        var next = { ...(temporary || readPreferences()) };
        if (!overwrite && MMS.palette.key(next.flowPalette) !== expected) {
          values = next;
          apply();
          return { conflict: true, value: MMS.palette.compact(next.flowPalette) };
        }
        var normalized = MMS.palette.compact(value);
        if (normalized) next.flowPalette = normalized; else delete next.flowPalette;
        return { saved: persist(next) };
      },
      set: function (key, value) {
        if (!validPref(key, value) || sources[key] === '宿主') return false;
        return persist({ ...(temporary || readPreferences()), [key]: value });
      },
      reset: function () {
        try { g.localStorage.removeItem(LS_CACHE); } catch (error) { /* local-only mode */ }
        return persist({});
      },
      subscribe: function (listener) { listeners.add(listener); return function () { listeners.delete(listener); }; },
      dispose: function () { listeners.clear(); g.removeEventListener('storage', storage); }
    };
  }

  function readLs(key) {
    try {
      return g.localStorage ? g.localStorage.getItem(key) : null;
    } catch (error) {
      return null; // private mode / storage disabled
    }
  }

  function writeLs(key, value) {
    try {
      if (g.localStorage) g.localStorage.setItem(key, String(value));
    } catch (error) {
      /* storage disabled: the choice simply does not persist */
    }
  }

  /**
   * Resolve config once per page. Precedence: injected host config > localStorage
   * override > constant default. The source is reported, never hidden.
   */
  function resolveConfig() {
    var injected = g[CONFIG_GLOBAL];
    var present = injected !== undefined && injected !== null && typeof injected === 'object';
    var cacheEnabled = null;
    var source;

    if (present) {
      source = 'inject';
      cacheEnabled = (Array.isArray(injected.explicit) && !injected.explicit.includes('cacheEnabled')) ||
        injected.cacheEnabled === undefined ? null : injected.cacheEnabled === true;
    } else {
      source = 'localStorage';
    }

    if (cacheEnabled === null) {
      var stored = readLs(LS_CACHE);
      cacheEnabled = stored === null ? DEFAULTS.cacheEnabled : stored === 'true';
      if (stored === null && source === 'localStorage') source = 'default';
    }

    return {
      cacheEnabled: cacheEnabled,
      pngEnabled: present && injected.pngEnabled === true,
      imageClipboardEnabled: present && injected.imageClipboardEnabled === true,
      performanceDiagnostics: present && injected.performanceDiagnostics === true,
      visibilityScheduling: present && injected.visibilityScheduling === true,
      costObservation: present && (typeof injected.costObservation === 'boolean'
        ? injected.costObservation : injected.performanceDiagnostics === true),
      source: source,
      /** 1 when neither the host channel nor a stored override was found. */
      missing: source === 'default' ? 1 : 0
    };
  }

  /** Uninstall: remove every preference this plugin ever wrote. */
  function clearPrefs() {
    var doomed = [];
    try {
      var ls = g.localStorage;
      if (!ls) return;
      for (var i = 0; i < ls.length; i += 1) {
        var key = ls.key(i);
        if (key && key.indexOf('mms:') === 0) doomed.push(key);
      }
      for (var j = 0; j < doomed.length; j += 1) ls.removeItem(doomed[j]);
    } catch (error) {
      /* storage disabled: nothing was written either */
    }
  }

  MMS.CONFIG = CONFIG;
  MMS.DEFAULTS = DEFAULTS;
  MMS.resolveConfig = resolveConfig;
  MMS.createPreferences = createPreferences;
  MMS.readLs = readLs;
  MMS.writeLs = writeLs;
  MMS.clearPrefs = clearPrefs;
})(typeof globalThis !== 'undefined' ? globalThis : this);
