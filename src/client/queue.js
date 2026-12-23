/* ── queue.js — serial render queue with an escape hatch ────────────────────
 *
 * Concurrency is 1 because `mermaid.initialize()` is global config. Three things
 * make a serial queue safe to ship:
 *
 *   1. A timeout changes the card's state but does NOT free the slot. Freeing it
 *      early would start the next render while the previous one is still
 *      running — exactly the global-config race the queue exists to prevent.
 *   2. If a render never settles at all (2 × timeout), the slot is freed by
 *      abandoning the engine instance (`renderer.reset()`) instead of by
 *      waiting. Without this, one pathological diagram disables the plugin for
 *      the rest of the session.
 *   3. Consecutive jobs are separated by `cooldownMs`. Serialising was never
 *      enough on its own: a render is a synchronous main-thread block, so
 *      `finish()` starting the next job in the same task turns N diagrams into
 *      one N-times-longer freeze. The gap is where the browser paints and takes
 *      input between them.
 *
 * Two consecutive timeouts open a breaker: consuming further jobs would stack
 * timeout cards and blank slots, so the queue stops and the UI offers a reset.
 */
(function (g) {
  'use strict';
  var MMS = g.__MMS__ || (g.__MMS__ = {});
  var NOOP_LOGGER = { debug: function () {}, info: function () {}, warn: function () {}, error: function () {} };

  function createQueue(options) {
    var renderer = options.renderer;
    var stats = options.stats;
    var log = options.logger || MMS.noopLogger || NOOP_LOGGER;
    var timeoutMs = options.timeoutMs || MMS.CONFIG.RENDER_TIMEOUT_MS;
    var onOutcome = options.onOutcome || function () {};
    var select = options.select;
    var cost = options.cost;

    var pending = [];
    var running = null;
    var activeControl = null;
    var breakerOpen = false;
    var consecutiveTimeouts = 0;
    /** When the last render settled; pump() waits `cooldownMs` after it. */
    var lastEndedAt = -Infinity;
    var pumpTimer = null;
    var pumpAt = Infinity;
    var cooldownMs = options.cooldownMs === undefined ? MMS.CONFIG.RENDER_COOLDOWN_MS : options.cooldownMs;
    /** How long the last render blocked the main thread; the gap scales with it. */
    var lastDurationMs = 0;
    /**
     * Recent [start, end] windows of this queue's own renders. The long-task
     * observer (index.js) has no other way to tell a block caused by a mermaid
     * render from one caused by the host app, so attribution uses `startTime`
     * against these windows instead of guessing.
     */
    var windows = [];

    function now() {
      return typeof g.performance !== 'undefined' && g.performance.now ? g.performance.now() : Date.now();
    }

    function closeWindow(at) {
      for (var i = windows.length - 1; i >= 0; i -= 1) {
        if (!windows[i].end) {
          windows[i].end = at;
          return;
        }
      }
    }

    function noteTimeout() {
      consecutiveTimeouts += 1;
      if (consecutiveTimeouts >= 2 && !breakerOpen) {
        breakerOpen = true;
        if (stats) stats.queueBreaker = 1;
        log.warn('render.breaker.open', '连续渲染超时，已暂停渲染队列', {
          consecutiveTimeouts: consecutiveTimeouts,
          queued: pending.length
        });
        try {
          onOutcome({ type: 'breaker', queueLength: pending.length });
        } catch (error) {
          if (stats) stats.error('onOutcome: ' + error.message);
          log.error('render.outcome-listener.error', '处理断路器回调失败', { queued: pending.length }, error);
        }
        // An open breaker must not strand the work already queued behind it.
        settlePending();
      }
    }

    function noteSuccess() {
      consecutiveTimeouts = 0;
    }

    /**
     * Settle a job that will never run because the breaker is open.
     *
     * The breaker means "stop taking work", not "queue it silently". pump() used
     * to just return, so a job pushed while it was open stayed in `pending`
     * forever: its card kept the skeleton animation with no timeout, no error
     * and no reset button (the button only shows via showError), and every one
     * of those jobs held its whole source alive while scrolling kept adding
     * more.
     *
     * Settlement goes through the same onOutcome channel as any other end of a
     * job, as a `timeout`. That is the one existing outcome that reaches the
     * "error card + reset button" state without side effects that outlive
     * reset(): scan.js renders a foreground timeout as showError() and, because
     * isBreakerOpen() is true, the reset button is visible — while an `error`
     * outcome would also write a NEGATIVE_TTL_MS entry, so after reset() the
     * card would still refuse to render for five minutes. A background job
     * keeps its invisibility: scan.js treats a background timeout as a silent
     * prerenderSkipped (no card, no negative entry).
     */
    function settleBlocked(job) {
      if (!job) return;
      log.warn('render.skipped', '渲染断路器已打开，跳过排队任务', {
        uid: job.uid,
        key: job.key,
        background: !!job.background,
        breaker: true
      });
      try {
        onOutcome({
          type: 'timeout',
          uid: job.uid,
          job: job,
          key: job.key,
          breaker: true, // distinguishes this from a render that really timed out
          error: new Error('renderer breaker is open; render skipped')
        });
      } catch (error) {
        if (stats) stats.error('onOutcome: ' + error.message);
        log.error('render.outcome-listener.error', '处理跳过任务的回调失败', { uid: job.uid }, error);
      }
    }

    /** Drain `pending` through settleBlocked(); nothing is left parked. */
    function settlePending() {
      if (pending.length === 0) return;
      var blocked = pending;
      pending = [];
      for (var i = 0; i < blocked.length; i += 1) settleBlocked(blocked[i]);
    }

    function start(job) {
      running = job;
      var source = job.source || '';
      var meta = {
        uid: job.uid,
        key: job.key,
        background: !!job.background,
        theme: job.theme,
        chars: source.length,
        lines: source ? source.split('\n').length : 0
      };
      log.debug('render.start', '开始渲染 Mermaid', meta);
      try {
        if (job.uid && typeof job.onStart === 'function') job.onStart();
      } catch (error) {
        if (stats) stats.error('onStart: ' + error.message);
        log.error('render.start-listener.error', '渲染开始回调失败', meta, error);
      }

      var startedAt = now();
      windows.push({ start: startedAt, end: 0 });
      if (windows.length > 10) windows.shift();
      var settled = false;
      var timedOut = false;
      var isolated = false;
      var timer;
      var abandonTimer;

      function recordEngine(at, kind, payload) {
        if (stats && stats.performance) stats.performance.engine(job.queuedAt, startedAt, at, kind, !!job.background);
        if (cost && !timedOut) cost.observe(job.estimate, kind, payload && payload.layoutMs,
          payload && payload.layoutCold, job.startedInBackground);
      }

      function finish(kind, payload) {
        if (settled) return;
        settled = true;
        if (activeControl === control) activeControl = null;
        clearTimeout(timer);
        clearTimeout(abandonTimer);
        running = null;
        var engineEndedAt = now();
        lastDurationMs = engineEndedAt - startedAt;
        recordEngine(engineEndedAt, timedOut ? 'timeout' : kind, payload);
        if (kind === 'ready') {
          noteSuccess();
          // The one place a render duration is measured: after the promise
          // settles, before the queue hands the slot on. Without this the perf
          // ledger has no samples and every "it is slow" report is a guess.
          if (stats && typeof stats.noteRender === 'function') {
            stats.noteRender(lastDurationMs, {
              lines: source ? source.split('\n').length : 0,
              chars: source.length,
              background: !!job.background
            });
          }
          log.debug('render.ready', 'Mermaid 渲染完成', {
            uid: job.uid,
            key: job.key,
            background: !!job.background,
            renderId: payload && payload.renderId,
            ms: Math.round(lastDurationMs)
          });
        }
        try {
          onOutcome({
            type: kind,
            uid: job.uid,
            job: job,
            key: job.key,
            renderId: payload && payload.renderId,
            svg: payload && payload.svg,
            error: payload && payload.error,
            timedOut: timedOut
          });
        } catch (error) {
          if (stats) stats.error('onOutcome: ' + error.message);
          log.error('render.outcome-listener.error', '处理渲染结果回调失败', meta, error);
        }
        // Close the attribution window only after the outcome handler has run:
        // for a ready result that handler synchronously sanitises, injects,
        // paints and kicks off the cache write. Closing it before onOutcome
        // counted all of that post-render work as host jank and hid it from
        // the plugin's own ledger.
        var endedAt = now();
        closeWindow(endedAt);
        lastEndedAt = endedAt;
        lastDurationMs = endedAt - startedAt;
        pump();
      }

      function releaseSlot() {
        if (settled) return;
        settled = true;
        if (activeControl === control) activeControl = null;
        clearTimeout(timer);
        clearTimeout(abandonTimer);
        running = null;
        // The window opened in start() has to be closed on this path too. It
        // used to be closed only in finish(), so every abandoned render left
        // `end: 0` behind; index.js then backfills `end = start + duration` and
        // attributes *every later long task* to a render, permanently poisoning
        // the p95 of the session's render cost. closeWindow() takes the newest
        // open window and is a no-op once none is open, so the normal path
        // (finish() closed it, settled is true, we return above) is untouched.
        lastEndedAt = now();
        closeWindow(lastEndedAt);
        recordEngine(lastEndedAt, 'timeout');
        lastDurationMs = lastEndedAt - startedAt;
        pump();
      }

      var control = {
        settleForReset: function () {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          clearTimeout(abandonTimer);
          running = null;
          closeWindow(now());
          lastEndedAt = now();
          recordEngine(lastEndedAt, timedOut ? 'timeout' : 'cancelled');
          lastDurationMs = 0;
          if (job.preview) notifyDropped(job);
        }
      };
      activeControl = control;

      var promise;
      try {
        job.startedInBackground = !!job.background;
        if (cost && !job.preview) job.estimate = cost.estimateCost(source, job.key, renderer.getVersion());
        promise = renderer.render(job);
      } catch (error) {
        promise = Promise.reject(error);
      }

      timer = setTimeout(function () {
        if (settled) return;
        timedOut = true;
        if (cost) cost.observe(job.estimate, 'timeout', undefined, false, job.startedInBackground);
        if (stats) stats.note('timeoutCount');
        log.warn('render.timeout', 'Mermaid 渲染超时', {
          uid: job.uid,
          key: job.key,
          background: !!job.background,
          timeoutMs: timeoutMs
        });
        // A background job must never feed the breaker: two stuck prerenders
        // would otherwise lock out every render the user can actually see.
        if (!job.background) noteTimeout();
        // Install the escape hatch *before* reporting: a throwing listener must
        // not be able to prevent the slot from ever being released.
        abandonTimer = setTimeout(function () {
          if (settled) return;
          isolated = true;
          if (stats) stats.note('renderIsolated');
          log.warn('render.abandoned', 'Mermaid 渲染未在时限内结束，已放弃旧引擎实例', {
            uid: job.uid,
            key: job.key,
            background: !!job.background,
            timeoutMs: timeoutMs * 2
          });
          try {
            renderer.reset();
          } catch (error) {
            if (stats) stats.error('renderer reset failed: ' + error.message);
            log.error('render.reset.error', '重建 Mermaid 引擎失败', meta, error);
          }
          releaseSlot();
        }, timeoutMs);
        // Report the timeout, keep the slot: the engine is still running.
        try {
          onOutcome({
            type: 'timeout',
            uid: job.uid,
            job: job,
            key: job.key,
            error: new Error('render timed out after ' + timeoutMs + 'ms')
          });
        } catch (error) {
          if (stats) stats.error('onOutcome: ' + error.message);
          log.error('render.outcome-listener.error', '处理超时回调失败', meta, error);
        }
      }, timeoutMs);

      promise.then(
        function (result) {
          if (isolated) return; // engine already abandoned; result is unusable
          finish('ready', result);
        },
        function (error) {
          if (isolated) return;
          if (timedOut) {
            // The card already shows the timeout state; keep it and free the slot.
            releaseSlot();
            return;
          }
          if (stats) stats.note('errorCount');
          log.error('render.error', 'Mermaid 渲染失败', { ...meta,
            category: error && error.syntax ? 'syntax' : 'engine' });
          finish('error', { error: error });
        }
      );
    }

    /**
     * Start the next job after a real pause, never stacked on top of the last
     * one. One pending timer at a time: `push()` calls pump() on every new job,
     * and re-arming here would keep pushing the start further out.
     */
    function cancelPump() {
      if (pumpTimer !== null) clearTimeout(pumpTimer);
      pumpTimer = null;
      pumpAt = Infinity;
    }

    function deferPump(at) {
      if (at === pumpAt) return;
      cancelPump();
      if (!Number.isFinite(at)) return;
      pumpAt = at;
      pumpTimer = setTimeout(function () {
        pumpTimer = null;
        pumpAt = Infinity;
        pump();
      }, Math.max(0, Math.ceil(at - now())));
    }

    function requestWake() {
      if ((options.paused && options.paused()) || !pending.length) cancelPump();
      else if (!running && pumpAt > now()) deferPump(now());
    }

    /**
     * How long to stay quiet after a render that took `duration` ms.
     *
     * The point is a paintable frame plus room for pending input, not a fixed
     * tax: a 17 ms diagram with a 120 ms silence made a dozen small diagrams
     * take four times as long for nothing (measured: 486 ms → 1901 ms). A
     * heavy diagram is worth the full cooldown because it is the one that
     * actually froze the page.
     */
    function cooldownFor(duration) {
      return Math.min(cooldownMs, Math.max(MMS.CONFIG.MIN_RENDER_GAP_MS, duration || 0));
    }

    function pump() {
      if (breakerOpen) {
        // Whichever path opened the breaker, nothing may stay parked behind it.
        settlePending();
        return;
      }
      if (running || pending.length === 0 || (options.paused && options.paused())) { cancelPump(); return; }
      // The cooldown. Renders cannot run in parallel (mermaid.initialize is
      // global), but they also must not run back to back: see
      // RENDER_COOLDOWN_MS. The delay applies only *between* jobs, so a single
      // diagram still starts the moment it is asked for.
      var at = now();
      var earliest = lastEndedAt + cooldownFor(lastDurationMs);
      if (earliest > at) {
        deferPump(earliest);
        return;
      }
      // Input can resume after enqueue, including during a previous render.
      var delay = options.startDelay ? options.startDelay() : 0;
      if (delay > 0) {
        deferPump(at + delay);
        return;
      }
      var dropped = pending.filter(function (job) { return job.stale && job.stale(); });
      for (var i = 0; i < dropped.length; i += 1) {
        var stale = dropped[i];
        pending.splice(pending.indexOf(stale), 1);
        stale.dropped = true;
        notifyDropped(stale);
      }
      if (!pending.length) { cancelPump(); return; }
      var choice = select ? select(pending, at) : { job: pending.find(function (job) { return job.manual && !job.preview; }) ||
        pending.find(function (job) { return job.preview && job.manual; }) ||
        pending.find(function (job) { return !job.preview && !job.background; }) ||
        pending.find(function (job) { return job.preview; }) || pending[0] };
      if (!choice.job) {
        deferPump(choice.wakeAt);
        return;
      }
      cancelPump();
      pending.splice(pending.indexOf(choice.job), 1);
      start(choice.job);
    }

    function notifyDropped(job) {
      if (!job || typeof job.onDrop !== 'function') return;
      try {
        job.onDrop();
      } catch (error) {
        if (stats) stats.error('onDrop: ' + error.message);
        log.error('render.drop-listener.error', '渲染丢弃回调失败', { uid: job.uid, key: job.key }, error);
      }
    }

    function push(job) {
      if (job && stats && stats.performance) job.queuedAt = now();
      // Settle on the spot while the breaker is open: a job accepted here would
      // never be consumed by pump(), so this is the card's only exit (see
      // settleBlocked). reset() reopens the queue, so this is not a dead end.
      if (breakerOpen) {
        settleBlocked(job);
        return {
          cancel: function () {}
        };
      }
      // Foreground work overtakes everything queued: a prerender that has not
      // started yet must never delay a diagram the user is looking at.
      if (job && !job.background) {
        var at = -1;
        for (var i = 0; i < pending.length; i += 1) {
          if (pending[i] && pending[i].background) {
            at = i;
            break;
          }
        }
        if (at >= 0) pending.splice(at, 0, job);
        else pending.push(job);
      } else if (job) {
        pending.push(job);
      }
      if (select) requestWake();
      else pump();
      return {
        cancel: function () {
          var at = pending.indexOf(job);
          if (at >= 0) {
            pending.splice(at, 1);
            if (!pending.length) cancelPump();
            else if (select) requestWake();
          }
        }
      };
    }

    /** Drop every queued background job; a running one cannot be aborted. */
    function dropBackground() {
      var kept = [];
      var dropped = [];
      for (var i = 0; i < pending.length; i += 1) {
        if (pending[i] && pending[i].background) dropped.push(pending[i]);
        else kept.push(pending[i]);
      }
      pending = kept;
      if (!pending.length) cancelPump();
      // A dropped job will never emit an outcome. Its owner (the prerender
      // state machine) has to be told, or it keeps waiting forever for a job
      // that no longer exists.
      for (var d = 0; d < dropped.length; d += 1) {
        dropped[d].dropped = true;
        notifyDropped(dropped[d]);
      }
      return dropped.length;
    }

    function clear() {
      pending = [];
      cancelPump();
    }

    /** Manual recovery: new engine, breaker closed, queue drained. */
    function reset() {
      breakerOpen = false;
      consecutiveTimeouts = 0;
      var abandoned = pending;
      pending = [];
      for (var i = 0; i < abandoned.length; i += 1) {
        abandoned[i].dropped = true;
        notifyDropped(abandoned[i]);
      }
      cancelPump();
      lastEndedAt = -Infinity;
      if (stats) stats.queueBreaker = 0;
      // A hung render still owns the slot until its abandon timer fires; a
      // manual reset is an explicit escape hatch, so release it now. Setting
      // `settled` first makes the late promise resolution a no-op.
      if (activeControl) {
        var control = activeControl;
        activeControl = null;
        control.settleForReset();
      }
      renderer.reset();
      log.info('render.reset', '渲染器已重置', { queued: abandoned.length });
    }

    /**
     * Plugin uninstall: stop accepting work, drop queued jobs and release a
     * running job's slot/timers without re-evaluating the engine. Late promise
     * settlements are ignored because `settled` is already true.
     */
    function dispose() {
      breakerOpen = true;
      var hadActive = !!activeControl;
      var abandoned = pending;
      pending = [];
      for (var i = 0; i < abandoned.length; i += 1) {
        abandoned[i].dropped = true;
        notifyDropped(abandoned[i]);
      }
      cancelPump();
      if (activeControl) {
        var control = activeControl;
        activeControl = null;
        control.settleForReset();
      }
      log.debug('render.dispose', '渲染队列已卸载', { queued: abandoned.length, hadActive: hadActive });
    }

    return {
      push: push,
      clear: clear,
      reset: reset,
      dispose: dispose,
      dropBackground: dropBackground,
      requestWake: requestWake,
      isBreakerOpen: function () {
        return breakerOpen;
      },
      setBreaker: function (open) {
        breakerOpen = !!open;
      },
      length: function () {
        return pending.length;
      },
      backgroundLength: function () {
        var total = 0;
        for (var i = 0; i < pending.length; i += 1) if (pending[i] && pending[i].background) total += 1;
        return total;
      },
      /** Render windows, for attributing observed long tasks to this queue. */
      windows: function () {
        return windows.slice();
      },
      isBusy: function () {
        return !!running;
      },
      timeoutMs: timeoutMs,
      cooldownMs: cooldownMs
    };
  }

  MMS.createQueue = createQueue;
})(typeof globalThis !== 'undefined' ? globalThis : this);
