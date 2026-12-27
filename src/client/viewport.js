/* ── viewport.js — zoom / pan / fit for one diagram ─────────────────────────
 *
 * One transform, `translate(x,y) scale(s)`, on a stage inside a clipped viewport.
 *
 * Two rules that took a design pass to get right and are easy to regress:
 *   · The 0.1–8 clamp applies to USER input only. "Fit width" on a 4000×200
 *     diagram legitimately needs s < 0.1; clamping fit to the input range would
 *     leave the diagram unreadably cropped with no way out.
 *   · A viewport that measures 0 (collapsed sidebar, hidden tab) must not run
 *     fit at all — it would compute s = 0/NaN and blank the card with no error
 *     state. Wait for the ResizeObserver.
 *
 * Wheel: plain wheel scrolls the page (a chat is a document; stealing scroll is
 * hostile). Ctrl/⌘+wheel zooms around the pointer, and inside the fullscreen
 * overlay plain wheel zooms because there is no page to scroll.
 */
(function (g) {
  'use strict';
  var MMS = g.__MMS__ || (g.__MMS__ = {});

  var WHEEL_FACTOR = 0.0015;

  /**
   * Ceiling for an inline card, as a share of the window height.
   *
   * A rotated flowchart is taller than it is wide, so "fit the diagram height"
   * alone can push the next message several screens down with no way back. Past
   * this line the card keeps its scale, stops growing, and scrolls instead.
   * No window (a unit test, a hidden tab before layout) means no ceiling.
   */
  function inlineCapHeight(override) {
    var win = g && (g.innerHeight || (g.document && g.document.documentElement && g.document.documentElement.clientHeight));
    if (!win || !isFinite(win) || win <= 0) return 0;
    var config = MMS.CONFIG || {};
    var ratio = override || config.INLINE_MAX_VH || 0.7;
    var floor = config.INLINE_MIN_PX || 160;
    return Math.max(floor, Math.round(win * ratio));
  }

  /**
   * Height an inline card should occupy, and whether that height clips the图.
   *
   * `scrollHeight` is the full natural height: the caller keeps the scale and
   * lets the viewport scroll through `scrollHeight`, rather than shrinking the
   * diagram until the text is unreadable again. `cap` is a parameter so the
   * arithmetic is testable without a window.
   */
  function inlineLayout(width, content, cap) {
    var scale = Math.min(1, Math.max(1, width - 24) / content.w, 8160 / content.h);
    var natural = Math.max(88, Math.ceil(content.h * scale) + 24);
    var limit = cap === undefined ? inlineCapHeight() : cap;
    if (!(limit > 0) || natural <= limit) {
      return {scale: scale, height: natural, clipped: false, scrollHeight: natural};
    }
    return {scale: scale, height: Math.round(limit), clipped: true, scrollHeight: natural};
  }
  MMS.inlineLayout = inlineLayout;

  // The stage transform operates in viewBox units, not in the responsive
  // percentage width emitted by Mermaid. Use the same natural SVG size in
  // every stage, including detached draft renders.
  MMS.normalizeInjectedSize = function (svg) {
    if (!svg) return;
    var parts = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
      svg.setAttribute('width', String(parts[2]));
      svg.setAttribute('height', String(parts[3]));
      svg.style.width = parts[2] + 'px';
      svg.style.height = parts[3] + 'px';
    } else {
      svg.style.width = svg.getAttribute('width') || '';
      svg.style.height = svg.getAttribute('height') || '';
    }
    svg.style.maxWidth = 'none';
  };

  function createViewport(options) {
    var viewport = options.viewport;
    var stage = options.stage;
    var onScale = options.onScale || function () {};
    var alwaysZoom = !!options.alwaysZoom;
    var state = { x: 0, y: 0, s: 1, mode: 'page', fitted: false };
    var drag = null;
    /** One-shot window listener armed only when pointer capture was refused. */
    var releaseWatch = null;
    var resizeObserver = null;
    var disposed = false;
    var paused = false;
    var cachedSvg = null;
    var cachedContent = null;
    /** Last fitted view box: pan/zoom reads it instead of forcing layout per pointermove. */
    var lastView = null;
    var wheelFrame = 0;
    var wheelPending = null;
    var transformFrame = 0;
    var listeners = new Set();

    function snapshot() {
      var content = contentSize();
      var view = viewSize();
      return Object.freeze({ w: content.w, h: content.h, vw: view.w, vh: view.h,
        x: state.x, y: state.y, s: state.s });
    }

    function contentRect(node) {
      if (!node || !node.isConnected) return null;
      var box = node.getBoundingClientRect();
      var origin = stage.getBoundingClientRect();
      if (!(box.width > 0 && box.height > 0)) return null;
      return { x: (box.left - origin.left) / state.s, y: (box.top - origin.top) / state.s,
        w: box.width / state.s, h: box.height / state.s };
    }

    function centerOn(x, y, scale, top) {
      cancelPan();
      var view = viewSize();
      if (!view.w || !view.h || !Number.isFinite(x) || !Number.isFinite(y)) return;
      if (scale !== undefined) state.s = scale;
      state.x = view.w / 2 - x * state.s;
      state.y = (view.h + (top || 0)) / 2 - y * state.s;
      state.mode = 'custom';
      lastView = view;
      promoteLayer();
      clampPan();
      apply();
    }

    var panFrame = 0;
    var reducedMotion = g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)');
    function cancelPan() {
      if (panFrame) g.cancelAnimationFrame(panFrame);
      panFrame = 0;
    }

    function focusRect(rect, padding, top, labelHeight, animate) {
      cancelPan();
      if (!rect || !rect.w || !rect.h) return;
      var view = viewSize();
      var limit = Math.min((view.w - padding * 2) / rect.w, (view.h - top - padding * 2) / rect.h);
      var readable = labelHeight > 0 ? 14 / labelHeight : state.s;
      var scale = Math.min(clampScale(Math.max(state.s, readable)), Math.max(0.01, limit));
      var x = state.x + rect.x * state.s;
      var y = state.y + rect.y * state.s;
      if (scale === state.s && x >= padding && y >= top + padding &&
          x + rect.w * scale <= view.w - padding && y + rect.h * scale <= view.h - padding) return;
      var cx = rect.x + rect.w / 2;
      var cy = rect.y + rect.h / 2;
      var dx = view.w / 2 - cx * scale - state.x;
      var dy = (view.h + top) / 2 - cy * scale - state.y;
      if (!animate || !reducedMotion || reducedMotion.matches || scale !== state.s ||
          Math.abs(dx) > view.w || Math.abs(dy) > view.h - top) {
        centerOn(cx, cy, scale, top);
        return;
      }
      var fromX = state.x;
      var fromY = state.y;
      var started = g.performance.now();
      state.mode = 'custom';
      promoteLayer();
      function move(now) {
        var t = reducedMotion.matches ? 1 : Math.max(0, Math.min(1, (now - started) / 140));
        var progress = 1 - Math.pow(1 - t, 3);
        state.x = fromX + dx * progress;
        state.y = fromY + dy * progress;
        write();
        panFrame = t < 1 ? g.requestAnimationFrame(move) : 0;
      }
      panFrame = g.requestAnimationFrame(move);
    }

    function contentSize() {
      var svg = stage.firstElementChild;
      if (!svg) return { w: 0, h: 0 };
      if (svg === cachedSvg && cachedContent) return cachedContent;
      // Prefer the authored viewBox: getBBox depends on layout having happened,
      // which is exactly what fit runs before.
      var viewBox = svg.getAttribute('viewBox');
      if (viewBox) {
        var parts = viewBox.trim().split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
          cachedSvg = svg;
          cachedContent = { w: parts[2], h: parts[3] };
          return cachedContent;
        }
      }
      var box = null;
      try {
        box = svg.getBBox();
      } catch (error) {
        box = null;
      }
      var w = box && box.width ? box.width : svg.clientWidth || svg.getBoundingClientRect().width;
      var h = box && box.height ? box.height : svg.clientHeight || svg.getBoundingClientRect().height;
      if (!w || !h) {
        var rect = svg.getBoundingClientRect();
        w = w || rect.width;
        h = h || rect.height;
      }
      cachedSvg = svg;
      cachedContent = { w: Math.max(1, w || 1), h: Math.max(1, h || 1) };
      return cachedContent;
    }

    function viewSize() {
      return { w: viewport.clientWidth, h: viewport.clientHeight };
    }

    var pendingFrame = 0;
    var pendingNotify = false;

    function write() {
      stage.style.transform =
        'translate3d(' + state.x.toFixed(2) + 'px,' + state.y.toFixed(2) + 'px,0) scale(' + state.s.toFixed(4) + ')';
      if (listeners.size && !transformFrame) {
        transformFrame = (g.requestAnimationFrame || setTimeout)(function () {
          transformFrame = 0;
          var value = snapshot();
          listeners.forEach(function (listener) { listener(value); });
        });
      }
      if (pendingNotify) {
        pendingNotify = false;
        onScale(state.s, state.mode);
      }
    }

    /** Apply now (fit / zoom / programmatic) and report the scale. */
    function apply() {
      pendingNotify = true;
      write();
    }

    /**
     * Coalesce high-frequency drag moves into one write per frame: a pointermove
     * burst otherwise forces a style recalc + layer update per event.
     */
    function promoteLayer() {
      // From the first user-driven transform on, the stage is worth a layer.
      if (viewport.getAttribute('data-zoomed') !== '1') viewport.setAttribute('data-zoomed', '1');
    }

    function schedule() {
      if (pendingFrame) return;
      var raf = g.requestAnimationFrame || function (fn) {
        return setTimeout(fn, 16);
      };
      pendingFrame = raf(function () {
        pendingFrame = 0;
        write();
      });
    }

    function flush() {
      if (pendingFrame) {
        var cancel = g.cancelAnimationFrame || clearTimeout;
        cancel(pendingFrame);
        pendingFrame = 0;
      }
      write();
    }

    /** The scroll content behind a clipped card: 1px wide, as tall as the图. */
    var spacer = null;

    /**
     * Size the inline viewport, and give the browser something to scroll when
     * the diagram does not fit.
     *
     * The stage is absolutely positioned and scaled by a transform, so it
     * contributes no scrollable height of its own; a 1px spacer set to the full
     * natural height is what turns `overflow-y:auto` into real scrolling instead
     * of a clipped box with a scrollbar that can only move 24px.
     */
    function setInlineHeight(layout) {
      var height = layout.height + 'px';
      if (viewport.style.height !== height) viewport.style.height = height;
      if (!layout.clipped) {
        if (spacer) {
          if (spacer.parentNode) spacer.parentNode.removeChild(spacer);
          spacer = null;
        }
        if (viewport.getAttribute('data-clipped')) viewport.removeAttribute('data-clipped');
        return;
      }
      var doc = g.document;
      if (!spacer && doc) {
        spacer = doc.createElement('div');
        spacer.className = 'mms-vp-scroll';
        spacer.setAttribute('aria-hidden', 'true');
        viewport.insertBefore(spacer, viewport.firstChild);
      }
      var scrollPx = layout.scrollHeight + 'px';
      if (spacer && spacer.style.height !== scrollPx) spacer.style.height = scrollPx;
      if (viewport.getAttribute('data-clipped') !== '1') {
        viewport.setAttribute('data-clipped', '1');
        viewport.scrollTop = 0; // a new clipping starts at the first node, not mid-diagram
      }
    }

    function fit(mode) {
      cancelPan();
      if (paused || !stage.firstElementChild) return false;
      var view = viewSize();
      var content = contentSize();
      if (!view.w || !view.h) {
        state.mode = mode;
        state.fitted = false;
        return false; // 0-sized container: retry on the next ResizeObserver callback
      }
      var s;
      var clipped = false;
      // Inline cards and the reading viewer never upscale tiny diagrams. The
      // draft preview opts in to using its available canvas, within the same
      // upper bound as manual zoom.
      if (!alwaysZoom && content.w > 0 && content.h > 0) {
        var layout = inlineLayout(view.w, content, inlineCapHeight(options.heightRatio && options.heightRatio()));
        setInlineHeight(layout);
        view.h = layout.height;
        s = layout.scale;
        clipped = layout.clipped;
        if (options.onFit) options.onFit(view.w, content);
      } else {
        var ceiling = options.fitUpscale ? maxScaleFor(content) : 1;
        var padding = options.fitPadding || 0;
        s = Math.min(ceiling, Math.max(1, view.w - padding * 2) / content.w);
        if (mode !== 'width') s = Math.min(s, Math.max(1, view.h - padding * 2) / content.h);
      }
      if (!isFinite(s) || s <= 0) return false;
      state.s = s;
      state.x = (view.w - content.w * s) / 2;
      // A clipped card starts at the top: centring taller-than-view content
      // would crop the first node, which is the node a reader looks for.
      state.y = clipped ? 0 : (view.h - content.h * s) / 2;
      state.mode = mode;
      state.fitted = true;
      lastView = { w: view.w, h: view.h };
      apply();
      return true;
    }

    function fitWidth() {
      return fit('width');
    }

    function fitPage() {
      return fit('page');
    }

    /**
     * Highest scale this diagram may use.
     *
     * The stage is a composited layer whose pixel size is `content × scale`.
     * Chrome's texture budget stops at ~16k px per side, so a 3693 px wide
     * diagram at the 8× limit asks for a ~29k px layer — past that point tiles
     * get split and every pan frame re-rasterises, which is what "drag is laggy
     * when zoomed in" actually was. Clamp per diagram instead of globally.
     */
    function maxScaleFor(content) {
      var longest = Math.max(content.w || 1, content.h || 1);
      var textureCap = MMS.CONFIG.LAYER_MAX_PX / longest;
      if (!isFinite(textureCap) || textureCap <= 0) return MMS.CONFIG.ZOOM_MAX;
      return Math.max(MMS.CONFIG.ZOOM_MIN, Math.min(MMS.CONFIG.ZOOM_MAX, textureCap));
    }

    function clampScale(value) {
      var ceiling = maxScaleFor(contentSize());
      return Math.min(ceiling, Math.max(MMS.CONFIG.ZOOM_MIN, value));
    }

    function clampPan() {
      var view = lastView || viewSize();
      var content = contentSize();
      var w = content.w * state.s;
      var h = content.h * state.s;
      var keep = MMS.CONFIG.PAN_KEEP_PX;
      // Only clamp an axis where the content is larger than the viewport. When
      // it is smaller, re-centering here would silently undo pointer-anchored
      // zoom and any small drag; centering belongs to fit() and nothing else.
      if (w > view.w) state.x = Math.min(view.w - keep, Math.max(keep - w, state.x));
      if (h > view.h) state.y = Math.min(view.h - keep, Math.max(keep - h, state.y));
    }

    /** Zoom around a point in viewport coordinates. */
    function zoomAt(px, py, factor) {
      cancelPan();
      var next = clampScale(state.s * factor);
      if (next === state.s) return;
      promoteLayer();
      var ratio = next / state.s;
      state.x = px - (px - state.x) * ratio;
      state.y = py - (py - state.y) * ratio;
      state.s = next;
      state.mode = 'custom';
      clampPan();
      apply();
    }

    function zoomCentered(factor) {
      var view = viewSize();
      zoomAt(view.w / 2, view.h / 2, factor);
    }

    /** Zoom to an absolute scale; returns the scale actually applied. */
    function zoomTo(scale) {
      if (!isFinite(scale) || scale <= 0) return state.s;
      var view = viewSize();
      zoomAt(view.w / 2, view.h / 2, clampScale(scale) / state.s);
      return state.s;
    }

    function reset100() {
      cancelPan();
      var view = viewSize();
      var content = contentSize();
      state.s = 1;
      state.x = (view.w - content.w) / 2;
      state.y = (view.h - content.h) / 2;
      state.mode = 'custom';
      clampPan();
      apply();
    }

    function toggled100() {
      if (options.doubleClick && options.doubleClick() === 'off') return;
      if (Math.abs(state.s - 1) < 0.01 && state.mode === 'custom') fitPage();
      else reset100();
    }

    function onWheel(event) {
      if (disposed) return;
      var zoomIntent = alwaysZoom || event.ctrlKey || event.metaKey;
      if (!zoomIntent && document.activeElement !== viewport && !viewport.contains(document.activeElement)) {
        return; // plain wheel: let the page scroll
      }
      if (zoomIntent || alwaysZoom) {
        event.preventDefault();
        if (wheelFrame) {
          // More wheel events before the next frame: combine the deltas and
          // keep the latest pointer anchor, then apply once in the frame.
          if (!wheelPending) wheelPending = { deltaY: 0, x: event.clientX, y: event.clientY };
          wheelPending.deltaY += event.deltaY;
          wheelPending.x = event.clientX;
          wheelPending.y = event.clientY;
          return;
        }
        // The first event applies synchronously so a single notch feels
        // immediate (and synchronous harness assertions still hold).
        var rect = viewport.getBoundingClientRect();
        var factor = Math.exp(-event.deltaY * WHEEL_FACTOR);
        zoomAt(event.clientX - rect.left, event.clientY - rect.top, factor);
        var raf = g.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
        wheelFrame = raf(function () {
          wheelFrame = 0;
          var pending = wheelPending;
          wheelPending = null;
          if (!pending || disposed) return;
          var frameRect = viewport.getBoundingClientRect();
          zoomAt(pending.x - frameRect.left, pending.y - frameRect.top, Math.exp(-pending.deltaY * WHEEL_FACTOR));
        });
      }
    }

    /**
     * Fallback for a refused `setPointerCapture`.
     *
     * Capture is what makes every later move/up land on this element. Without
     * it, a release *outside* the viewport never reaches our own pointerup
     * listener, so `drag` outlived the gesture and the diagram panned on every
     * un-pressed mouse move until the next pointerdown. The `buttons === 0`
     * check in onPointerMove handles the case where a move arrives at all; this
     * listener handles the release that never does.
     */
    function dropReleaseWatch() {
      if (!releaseWatch) return;
      var target = g.window || viewport;
      target.removeEventListener('pointerup', releaseWatch);
      target.removeEventListener('pointercancel', releaseWatch);
      releaseWatch = null;
    }

    function watchRelease(pointerId) {
      dropReleaseWatch();
      var target = g.window || viewport;
      releaseWatch = function (event) {
        if (event && event.pointerId !== undefined && event.pointerId !== pointerId) return;
        endDrag(event);
      };
      target.addEventListener('pointerup', releaseWatch);
      target.addEventListener('pointercancel', releaseWatch);
    }

    function onPointerDown(event) {
      if (event.button !== 0) return;
      cancelPan();
      // Without this, dragging over text starts a selection and the browser
      // keeps re-resolving it every frame — visible as jank on big diagrams.
      if (viewport.focus) viewport.focus({ preventScroll: true });
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
      if (event.cancelable) event.preventDefault();
      try { viewport.setPointerCapture(event.pointerId); }
      catch (error) { watchRelease(event.pointerId); }
    }

    function onPointerMove(event) {
      if (!drag || drag.id !== event.pointerId) return;
      // A move is not proof that the button is still down. When capture failed,
      // moves keep arriving after the release (and a release outside the
      // viewport is invisible to this element), so an un-pressed move used to
      // pan the diagram. `buttons === 0` is the release signal. Touch contact
      // is reported as a pressed button, and the pointerType guard keeps a
      // quirky touch driver from being read as a release.
      if (event.buttons === 0 && event.pointerType !== 'touch') {
        endDrag(event);
        return;
      }
      var dx = event.clientX - drag.x;
      var dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      if (!drag.moved) {
        drag.moved = true;
        viewport.setAttribute('data-dragging', '1');
        promoteLayer();
        state.mode = 'custom';
      }
      drag.x = event.clientX;
      drag.y = event.clientY;
      state.x += dx;
      state.y += dy;
      clampPan();
      schedule();
    }

    function endDrag(event) {
      if (!drag || (event && drag.id !== event.pointerId)) return;
      dropReleaseWatch();
      flush();
      try {
        viewport.releasePointerCapture(drag.id);
      } catch (error) {
        /* may already be released */
      }
      drag = null;
      viewport.removeAttribute('data-dragging');
    }

    function onKeyDown(event) {
      if (event.target !== viewport || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        zoomCentered(1.25);
      } else if (event.key === '-') {
        event.preventDefault();
        zoomCentered(1 / 1.25);
      } else if (event.key === '0') {
        event.preventDefault();
        if (alwaysZoom) fitPage();
        else fitWidth();
      }
    }

    viewport.addEventListener('wheel', onWheel, { passive: false });
    viewport.addEventListener('pointerdown', onPointerDown);
    viewport.addEventListener('pointermove', onPointerMove);
    viewport.addEventListener('pointerup', endDrag);
    viewport.addEventListener('pointercancel', endDrag);
    viewport.addEventListener('dblclick', toggled100);
    viewport.addEventListener('keydown', onKeyDown);

    if (typeof g.ResizeObserver === 'function') {
      resizeObserver = new g.ResizeObserver(function () {
        if (disposed) return;
        // Any size change invalidates the cached boxes; pause means the
        // fullscreen overlay is covering this card and it should do no fit work.
        lastView = null;
        cachedSvg = null;
        cachedContent = null;
        if (paused || !stage.firstElementChild) return;
        if (!state.fitted && state.mode !== 'custom') fit(state.mode);
        else if (state.mode === 'width' || state.mode === 'page') fit(state.mode);
      });
      resizeObserver.observe(viewport);
      resizeObserver.observe(stage);
    }

    return {
      fitWidth: fitWidth,
      fitPage: fitPage,
      reset100: reset100,
      zoomBy: zoomCentered,
      zoomTo: zoomTo,
      zoomAt: zoomAt,
      snapshot: snapshot,
      contentRect: contentRect,
      centerOn: centerOn,
      focusRect: focusRect,
      cancelPan: cancelPan,
      subscribeTransform: function (listener) {
        listeners.add(listener);
        return function () { listeners.delete(listener); };
      },
      refit: function () {
        fit(state.mode === 'custom' ? 'page' : state.mode);
      },
      state: function () {
        return { x: state.x, y: state.y, s: state.s, mode: state.mode };
      },
      apply: apply,
      releaseContent: function () {
        cachedSvg = null;
        cachedContent = null;
        lastView = null;
      },
      pause: function () {
        paused = true;
        if (wheelFrame) {
          var cancelWheel = g.cancelAnimationFrame || clearTimeout;
          cancelWheel(wheelFrame);
          wheelFrame = 0;
          wheelPending = null;
        }
      },
      resume: function () {
        if (!paused) return;
        paused = false;
        lastView = null;
        if (state.mode === 'width' || state.mode === 'page' || !state.fitted) fit(state.mode === 'custom' ? 'page' : state.mode);
      },
      dispose: function () {
        disposed = true;
        cancelPan();
        listeners.clear();
        if (transformFrame) (g.cancelAnimationFrame || clearTimeout)(transformFrame);
        if (wheelFrame) {
          var cancelWheel = g.cancelAnimationFrame || clearTimeout;
          cancelWheel(wheelFrame);
          wheelFrame = 0;
          wheelPending = null;
        }
        dropReleaseWatch();
        if (pendingFrame) {
          var cancel = g.cancelAnimationFrame || clearTimeout;
          cancel(pendingFrame);
          pendingFrame = 0;
        }
        if (resizeObserver) resizeObserver.disconnect();
        viewport.removeEventListener('wheel', onWheel);
        viewport.removeEventListener('pointerdown', onPointerDown);
        viewport.removeEventListener('pointermove', onPointerMove);
        viewport.removeEventListener('pointerup', endDrag);
        viewport.removeEventListener('pointercancel', endDrag);
        viewport.removeEventListener('dblclick', toggled100);
        viewport.removeEventListener('keydown', onKeyDown);
      }
    };
  }

  MMS.createViewport = createViewport;
})(typeof globalThis !== 'undefined' ? globalThis : this);
