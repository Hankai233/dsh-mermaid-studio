/* Choose the next layout slot from current activity and visible subscribers. */
(function (g) {
  'use strict';
  var MMS = g.__MMS__ || (g.__MMS__ = {});
  var SCROLL_WINDOW = 120;
  var SCROLL_SETTLE = 150;
  var INPUT_QUIET = 300;
  var STARVATION_LIMIT = 1500;

  function createVisibilityScheduler(now, hidden, backgroundUntil) {
    var inputAt = -Infinity;
    var scrollAt = -Infinity;
    var fastAt = -Infinity;
    var protectedAt = -Infinity;
    var composing = false;
    var measuringScroll = false;
    var rechecking = false;
    var scrollPositions = new WeakMap();
    function select(jobs, at) {
      if (hidden() || rechecking) return { wakeAt: Infinity };
      var best = null;
      var bestRank = Infinity;
      var bestDistance = Infinity;
      var bestSince = Infinity;
      var wakeAt = Infinity;
      var scrollUntil = fastAt + SCROLL_SETTLE;
      var inputUntil = composing ? Infinity : inputAt + INPUT_QUIET;
      var hasForeground = jobs.some(function (job) { return !job.background; });
      var scrolling = measuringScroll || (at < scrollUntil && at < scrollAt + SCROLL_SETTLE);
      for (var i = 0; i < jobs.length; i += 1) {
        var job = jobs[i];
        var visible = job.priority ? job.priority(scrolling) : null;
        var rank = 3;
        var distance = Infinity;
        var since = Infinity;
        if (visible && visible.manual) rank = job.preview ? 0.5 : 0;
        else if (scrolling) {
          if (!measuringScroll) wakeAt = Math.min(wakeAt, scrollAt + SCROLL_SETTLE);
          continue;
        } else if (job.background) {
          if (hasForeground) continue;
          var idleAt = Math.max(inputUntil, backgroundUntil());
          if (at < idleAt) { wakeAt = Math.min(wakeAt, idleAt); continue; }
        } else if (visible) {
          since = visible.since;
          distance = visible.distance;
          var overdue = Math.max(since, fastAt, protectedAt) + STARVATION_LIMIT;
          if (at >= overdue) rank = 1;
          else if (at >= inputUntil || job.source.length <= MMS.CONFIG.PRERENDER_MAX_CHARS) rank = job.preview ? 2.5 : 2;
          else { wakeAt = Math.min(wakeAt, inputUntil, overdue); continue; }
        } else {
          // A scroll/layout event can arrive before the intersection callback.
          // Let that callback refresh the subscription and wake the queue.
          continue;
        }
        if (rank < bestRank || (rank === bestRank && (rank === 1
          ? since < bestSince : distance < bestDistance))) {
          best = job;
          bestRank = rank;
          bestSince = since;
          bestDistance = distance;
        }
      }
      if (bestRank === 1 && at < inputUntil) protectedAt = at;
      return { job: best, wakeAt: wakeAt };
    }

    return {
      select: select,
      paused: function () { return hidden() || rechecking; },
      now: now,
      input: function (event) {
        inputAt = now();
        if (event === 'compositionstart') composing = true;
        if (event === 'compositionend' || event === 'blur') composing = false;
      },
      scrollPending: function () { measuringScroll = true; scrollAt = now(); },
      sampleScroll: function (targets) {
        var at = now();
        targets.forEach(function (target) {
          var position = target.scrollTop;
          var history = scrollPositions.get(target) || [];
          var limit = Math.max(1, target.clientHeight) * 0.0015;
          while (history.length > 1 && history[1].at < at - SCROLL_WINDOW) history.shift();
          var last = history[history.length - 1];
          var elapsed = last ? at - last.at : Infinity;
          var delta = last ? Math.abs(position - last.position) : 0;
          // Keep cumulative distance so reversing direction still counts.
          var total = last ? last.total + delta : 0;
          history.push({ at: at, position: position, total: total });
          scrollPositions.set(target, history);
          var first = history[0];
          var span = at - first.at;
          if (!last || delta / Math.min(SCROLL_WINDOW, Math.max(16, elapsed)) > limit
            || (span <= SCROLL_WINDOW * 2 && (total - first.total) / Math.max(16, span) > limit)) {
            fastAt = at;
          }
        });
        if (fastAt + SCROLL_SETTLE > at) fastAt = at;
        measuringScroll = false;
      },
      recheck: function (pending) {
        rechecking = pending;
        if (pending || hidden()) measuringScroll = false;
      }
    };
  }

  MMS.createVisibilityScheduler = createVisibilityScheduler;
})(typeof globalThis !== 'undefined' ? globalThis : this);
