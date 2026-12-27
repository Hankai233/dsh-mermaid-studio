/* ── scan.js — find fences in the conversation, keep one card per fence ─────
 *
 * Scope: only inside `[data-slot="conversation.chat.flow"]`. Anything rendered
 * elsewhere (sidebar previews, settings samples, plugin pages) is left alone —
 * rendering it would also write its full text into a 30-day store, which is a
 * data-boundary change nobody asked for.
 *
 * Identity: a WeakMap from the host's block element to this plugin's card.
 * `data-mms-key` is a cache key, and five identical fences share one cache key;
 * reconciling by key would collapse them into a single card. So reconciliation
 * walks *nodes*, and the attribute is only for debugging and assertions.
 *
 * Orphan sweep: React can replace a code block wholesale. The card is a sibling,
 * so it is not in `removedNodes`; without the adjacency check below the plugin
 * would leave a second card behind (design P0-9).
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
      /* logging must never stop the scanner */
    }
  }

  function idle(fn) {
    if (typeof g.requestIdleCallback === 'function') {
      g.requestIdleCallback(fn, { timeout: 300 });
      return;
    }
    setTimeout(fn, MMS.CONFIG.SCAN_IDLE_FALLBACK_MS);
  }

  function startScanner(app) {
    var doc = g.document;
    var roots = new Map();
    var disposed = false;
    var io = null;
    var uidSeq = 0;
    var flights = new Map();
    var mounts = new Map();
    var mountFrame = null;
    var paletteFrame = null, palettePending = new Set();
    function schedulePalette() {
      if (disposed || paletteFrame !== null || !palettePending.size) return;
      paletteFrame = g.requestAnimationFrame(function () {
        paletteFrame = null;
        var batch = Array.from(palettePending).slice(0, 4);
        batch.forEach(function (card) {
          palettePending.delete(card);
          if (!disposed && card.el.isConnected) card.refreshPreferences(['flowPalette']);
        });
        schedulePalette();
      });
    }
    var perf = app.stats.performance;
    var scheduler = app.scheduler;

    function finishTiming(record, outcome) {
      if (!perf || !record.timing) return;
      perf.finish(record.timing, outcome);
      record.timing = null;
    }

    function markMounted(record, timing) {
      if (!timing) return;
      timing.mountedAt = perf.now();
      if (!g.requestAnimationFrame) return finishTiming(record, 'ready');
      g.requestAnimationFrame(function () {
        g.requestAnimationFrame(function () {
          if (record.timing !== timing) return;
          if (!record.visible || !record.card.el.isConnected || !record.block.isConnected) {
            finishTiming(record, 'offscreen');
          } else {
            if (!doc.hidden) timing.approxPaintAt = perf.now();
            finishTiming(record, 'ready');
          }
        });
      });
    }

    // A hit still clones, colours and lays out an SVG. Budget one per frame.
    function scheduleMount(record, run) {
      if (!g.requestAnimationFrame) return run();
      mounts.set(record, run);
      requestMount();
    }

    function requestMount() {
      if (mounts.size && mountFrame === null && !(scheduler && scheduler.paused())) {
        mountFrame = g.requestAnimationFrame(flushMount);
      }
    }

    function flushMount() {
      mountFrame = null;
      if (disposed || !mounts.size || (scheduler && scheduler.paused())) return;
      var record = mounts.keys().next().value;
      var run = mounts.get(record);
      mounts.delete(record);
      try {
        if (record.visible && record.card.el.isConnected && record.block.isConnected) run();
        else {
          invalidate(record);
          record.needsDecide = true;
        }
      } catch (error) {
        app.stats.error('mount: ' + error.message);
      } finally {
        requestMount();
      }
    }

    function invalidate(record) {
      record.decideSeq += 1;
      record.reading = false;
      mounts.delete(record);
      clearTimer(record);

      if (record.job) {
        var job = record.job;
        record.job = null;
        job.superseded = true;
        if (job.flight) job.flight.detach(job);
        if (scheduler && job.background) job.onDrop();
      }
    }

    function leaveViewport(record) {
      finishTiming(record, 'offscreen');
      if (record.job || mounts.has(record) || record.timer || record.reading) {
        invalidate(record);
        record.needsDecide = true;
      }
      // Keep the measured viewport height during quick scroll reversals.
      if (record.card.state.phase !== 'ready' || !record.card.suspend) return;
      record.releaseTimer = setTimeout(function () {
        record.releaseTimer = null;
        if (!disposed && !record.visible && record.card.suspend()) {
          record.shownSource = null;
          record.needsDecide = true;
        }
      }, MMS.CONFIG.SVG_RELEASE_MS);
    }
    /** Last time the host mutated the conversation; used to keep prerender out of streaming. */
    var lastDomActivity = 0;

    function viewportChanged(entries) {
      for (var i = 0; i < entries.length; i += 1) {
        var entry = entries[i];
        var record = cardStates.get(entry.target);
        if (!record) continue;
        var wasVisible = record.visible;
        record.visible = !!entry.isIntersecting;
        if (scheduler) {
          if (record.visible && record.visibleSince === null) record.visibleSince = entry.time;
          if (!record.visible) record.visibleSince = null;
        }
        if (perf && record.visible && !wasVisible && record.needsDecide && !record.timing) {
          record.timing = perf.begin(entry.time);
        }
        if (record.visible) {
          clearTimeout(record.releaseTimer);
          if (palettePending.delete(record.card)) record.card.refreshPreferences(['flowPalette']);
        }
        if (wasVisible && !record.visible) leaveViewport(record);
        if (record.visible && (record.needsDecide || (record.card.state.phase === 'pending' && !record.job))) {
          scheduleRender(record, 'visible');
        } else if (scheduler && record.visible && record.job && record.job.background) {
          // The speculative cache read already missed for this exact key.
          enqueue(record, record.key, app.theme(), false);
        }
      }
      if (scheduler && !doc.hidden) {
        scheduler.recheck(false);
        requestMount();
        app.queue.requestWake();
      }
    }

    if (typeof g.IntersectionObserver === 'function' && MMS.CONFIG.LAZY_RENDER) {
      io = new g.IntersectionObserver(viewportChanged, { rootMargin: scheduler ? '0px' : '200px 0px' });
    }

    function refreshVisibility() {
      cancelBackground();
      if (!io) { scheduler.recheck(false); requestMount(); return; }
      var observed = 0;
      if (!doc.hidden) io.takeRecords();
      roots.forEach(function (root) {
        root.cards.forEach(function (record) {
          if (doc.hidden) { record.visibleSince = null; return; }
          if (!record.block.isConnected || record.fence.overLong) return;
          io.unobserve(record.card.el);
          io.observe(record.card.el);
          observed += 1;
        });
      });
      if (!observed && !doc.hidden) { scheduler.recheck(false); requestMount(); }
    }

    var blockStates = new WeakMap();
    /**
     * Lazy rendering observes the CARD, not the code block: in the default
     * "diagram" view the code block is display:none, and an IntersectionObserver
     * never fires for a hidden target — the card would wait for a viewport entry
     * that can never happen. (The harness caught exactly this.)
     */
    var cardStates = new WeakMap();

    // The prerender gates hang off two app signals: "the user has gone quiet"
    // and "the user is back". Both are passive listeners owned by index.js.
    var offQuiet = app.onQuiet
      ? app.onQuiet(function () {
          farPrerenderUsed = false;
          schedulePrerender();
        })
      : null;
    var offActivity = app.onActivity
      ? app.onActivity(function () {
          cancelBackground(!!scheduler);
        })
      : null;

    function stateOf(block) {
      return blockStates.get(block) || null;
    }

    function uid(prefix) {
      uidSeq += 1;
      return prefix + '-' + uidSeq;
    }

    /**
     * Privacy rule for the fallback path: only a block whose nearest slot is a
     * conversation slot may render. A block with no slot ancestor at all is
     * accepted, because that is what an older host without slot markers looks
     * like — the rule has to degrade, not disappear.
     */
    function inConversationScope(block) {
      var slot = block.closest ? block.closest('[data-slot]') : null;
      if (!slot) return true;
      return /^conversation\./.test(slot.getAttribute('data-slot') || '');
    }

    // ── root management ────────────────────────────────────────────────────
    function observeRoot(root, options) {
      if (roots.has(root)) return;
      var record = {
        root: root,
        fallback: !!(options && options.fallback),
        observer: null,
        candidates: new Set(),
        batchPending: false,
        dropped: false,
        cards: new Map() // block -> blockRecord
      };
      record.observer = new g.MutationObserver(function (mutations) {
        handleMutations(record, mutations);
      });
      record.observer.observe(root, { childList: true, subtree: true, characterData: true });
      roots.set(root, record);
      collectAll(record);
    }

    function dropRoot(root) {
      var record = roots.get(root);
      if (!record) return;
      // Mark first, and before the teardown below: an idle batch may already be
      // queued for this root, and a dropped root must not resume scanning (or
      // resurrect a card for a conversation that is gone).
      record.dropped = true;
      record.candidates.clear();
      record.observer.disconnect();
      record.cards.forEach(function (blockRecord) {
        disposeRecord(blockRecord);
      });
      record.cards.clear();
      roots.delete(root);
    }

    function collectAll(record) {
      var blocks = record.root.querySelectorAll(MMS.fence.SELECTORS.block);
      for (var i = 0; i < blocks.length; i += 1) {
        candidate(record, blocks[i]);
      }
      flush(record);
    }

    function nearestCard(node) {
      var el = node && (node.nodeType === 1 ? node : node.parentElement);
      return el && el.closest && el.closest('.mms-card, [data-mms-overlay]');
    }

    function nearestBlock(node) {
      if (!node) return null;
      var element = node.nodeType === 1 ? node : node.parentElement;
      if (!element || !element.closest) return null;
      return element.closest(MMS.fence.SELECTORS.block);
    }

    function handleMutations(record, mutations) {
      if (disposed || record.dropped) return;
      for (var i = 0; i < mutations.length; i += 1) {
        var mutation = mutations[i];
        if (nearestCard(mutation.target)) continue;
        lastDomActivity = Date.now();
        if (mutation.type === 'characterData') {
          var target = nearestBlock(mutation.target.parentElement || mutation.target);
          if (target) candidate(record, target);
          continue;
        }
        var added = mutation.addedNodes;
        for (var a = 0; a < added.length; a += 1) {
          var node = added[a];
          if (cardStates.has(node)) continue;
          if (node.nodeType === 1 && node.matches && node.matches(MMS.fence.SELECTORS.block)) candidate(record, node);
          if (node.nodeType === 1 && node.querySelectorAll) {
            var inner = node.querySelectorAll(MMS.fence.SELECTORS.block);
            for (var b = 0; b < inner.length; b += 1) candidate(record, inner[b]);
          }
          // Hosts may stream by inserting/replacing child nodes (a text node
          // or an inline <span>) inside the existing code block instead of
          // mutating characterData in place. Mark the block that owns the
          // insertion so its source is re-read on the idle flush.
          var owner = nearestBlock(mutation.target && mutation.target.nodeType === 1 ? mutation.target : (mutation.target && mutation.target.parentElement) || mutation.target);
          if (owner) candidate(record, owner);
          if (node.nodeType !== 1) {
            var parentOwner = nearestBlock(node.parentElement || node.parentNode || null);
            if (parentOwner) candidate(record, parentOwner);
          }
        }
        var removed = mutation.removedNodes;
        for (var r = 0; r < removed.length; r += 1) {
          var gone = removed[r];
          if (gone.nodeType === 1) {
            record.checkOrphans = true;
          }
          // Text-node replacement inside an existing block: the block is still
          // connected but its source changed, so re-examine it (or forget the
          // card if the whole block went away).
          var removedOwner = nearestBlock(mutation.target && mutation.target.nodeType === 1 ? mutation.target : (mutation.target && mutation.target.parentElement) || mutation.target);
          if (removedOwner && !(gone.nodeType === 1 && (gone === removedOwner || (gone.contains && gone.contains(removedOwner))))) {
            candidate(record, removedOwner);
          }
        }
      }
      // Only collect here. The flush runs on the idle hop `candidate()` already
      // scheduled, so a streaming burst costs one trailing examination instead
      // of a synchronous full parse/hash per mutation batch *plus* that idle
      // flush. Removals with no additions still need a sweep: schedule one.
      if (record.checkOrphans) scheduleFlush(record);
    }

    /**
     * The one idle hop: at most one flush is queued per root, so a burst of
     * mutations (or one batch leaving work behind) costs one batch, not one
     * flush per block.
     */
    function scheduleFlush(record) {
      if (disposed || record.dropped) return;
      if (record.batchPending) return;
      record.batchPending = true;
      idle(function () {
        record.batchPending = false;
        flush(record);
      });
    }

    function candidate(record, block) {
      if (!block || !block.isConnected) return;
      record.candidates.add(block);
      scheduleFlush(record);
    }

    /**
     * Drain the candidate set, BATCH_MAX at a time. Never `clear()` it.
     *
     * A root can arrive with every fence already in place — reload, session
     * switch, a long conversation restored from the host — so `collectAll()`
     * fills `candidates` in one go and flushes synchronously. The old
     * `Array.from(...).slice(0, BATCH_MAX)` + `clear()` moved the first 20 into
     * cards and *dropped the rest forever*: static history produces no further
     * mutation, so diagram 21+ stayed a source block with no error and no
     * counter. Now each candidate is deleted from the set *before* it is
     * examined (the set therefore strictly shrinks — that is the loop guard,
     * and `examine()` never re-adds a node), and whatever a batch leaves behind
     * asks for another idle flush through the same `scheduleFlush` above.
     */
    function flush(record) {
      if (disposed || record.dropped) return;
      var budget = MMS.CONFIG.BATCH_MAX;
      var examined = 0;
      var pending = record.candidates.values();
      var next = pending.next();
      while (!next.done && examined < budget) {
        record.candidates.delete(next.value);
        examined += 1;
        try {
          examine(record, next.value);
        } catch (error) {
          app.stats.error('examine: ' + error.message);
          logEvent(app, 'error', 'render.examine.error', '检查 Mermaid 围栏时发生异常', null, error);
        }
        next = pending.next();
      }
      if (record.checkOrphans) {
        record.checkOrphans = false;
        sweepOrphans(record);
      }
      schedulePrerender();
      if (record.candidates.size > 0) scheduleFlush(record);
    }

    // ── one candidate ──────────────────────────────────────────────────────
    /**
     * Decide what this block is now. Streaming rewrites text under the same
     * node, so the decision has to be debounced: a fence mid-token would render
     * a syntax error, then immediately be replaced.
     */
    function examine(record, block) {
      if (disposed || !block.isConnected) return;
      if (!record.root.contains(block)) return;
      if (MMS.fence.inOwnCard(block) || MMS.fence.inExcludedRegion(block)) return;
      if (record.fallback && !inConversationScope(block)) return;

      var existing = record.cards.get(block);
      var fence;
      try {
        fence = MMS.fence.parseFence(block);
      } catch (error) {
        app.stats.fenceMiss += 1;
        app.stats.error('parseFence: ' + error.message);
        logEvent(app, 'error', 'render.parse.error', '解析 Mermaid 围栏失败', null, error);
        return;
      }

      if (!fence) {
        // The host rewrote this block into something that is not a mermaid
        // fence (language label changed, content replaced).
        if (existing) {
          disposeRecord(existing);
          record.cards.delete(block);
        }
        return;
      }

      if (fence.empty) {
        if (existing) {
          disposeRecord(existing);
          record.cards.delete(block);
        }
        return;
      }

      if (existing && existing.source === fence.source && !existing.dirty) {
        if (existing.card && !existing.card.el.isConnected) {
          existing.card.mount(block);
        }
        return;
      }

      if (existing) invalidate(existing);
      if (existing) finishTiming(existing, 'cancelled');
      if (fence.overLong) {
        // Reuse the card this block already owns. Creating a fresh one here
        // used to leave the old card in the DOM (and observed) on every
        // streaming batch past MAX_SOURCE_CHARS — a pile of ghost cards that
        // no map pointed at any more, so nothing could ever dispose them.
        var overLongRecord = existing;
        if (!overLongRecord) {
          overLongRecord = createRecord(record, block, fence);
          record.cards.set(block, overLongRecord);
        } else {
          overLongRecord.fence = fence;
          overLongRecord.source = fence.source;
          overLongRecord.dirty = false;
        }
        finishTiming(overLongRecord, 'failed');
        overLongRecord.card.showOverLong();
        return;
      }

      var changed = !!existing;
      if (existing && existing.fence.overLong && io) io.observe(existing.card.el);
      var blockRecord = existing || createRecord(record, block, fence);
      if (!existing) record.cards.set(block, blockRecord);

      blockRecord.fence = fence;
      blockRecord.source = fence.source;
      // Invalidate immediately, sample fonts and hash only after the stream settles.
      blockRecord.card.displaySource(fence.source);
      if (changed) {
        blockRecord.changedAt = Date.now();
        if (scheduler) blockRecord.revisionAt = scheduler.now();
        blockRecord.key = '';
      }
      blockRecord.dirty = false;
      blockRecord.needsDecide = true;
      if (changed) {
        if (blockRecord.card.state.phase === 'ready') {
          // Already showing an older diagram: swap it without re-mounting.
          blockRecord.card.showPending();
        }
      }
      scheduleRender(blockRecord, 'content');
    }

    function clearTimer(record) {
      if (record.timer) {
        clearTimeout(record.timer);
        record.timer = null;
      }
    }

    function createRecord(record, block, fence) {
      // An over-long fence never renders or caches; hashing its whole raw text
      // would just repeat the cost the overLong gate exists to avoid.
      var initialSource = fence.source;
      if (!fence.overLong && MMS.layoutHints && typeof MMS.layoutHints.initialSource === 'function') {
        initialSource = MMS.layoutHints.initialSource(fence.source);
      }
      var key = fence.overLong
        ? MMS.key.sha1('overlong:' + fence.source.length + ':' + fence.source.slice(0, 128))
        : keyFor(initialSource, block);
      var card = MMS.createCard(app, {
        key: key,
        source: fence.source,
        rejected: fence.rejected
      });
      card.mount(block);
      // Reserve the diagram's box before the first paint: a card that starts at
      // zero height and grows when the SVG lands is what shifts the whole
      // conversation under the reader.
      if (card.presize) card.presize();
      var blockRecord = {
        uid: uid('b'),
        root: record.root,
        block: block,
        card: card,
        key: key,
        source: fence.source,
        fence: fence,
        /** Source whose SVG the card currently displays; null until injected. */
        shownSource: null,
        visible: !io,
        visibleSince: scheduler && !io ? scheduler.now() : null,
        revisionAt: scheduler ? scheduler.now() : 0,
        dirty: false,
        needsDecide: true,
        decideSeq: 0,
        changedAt: 0,
        createdAt: Date.now(),
        job: null,
        timer: null,
        releaseTimer: null
      };
      if (io && !fence.overLong) io.observe(card.el);
      blockStates.set(block, blockRecord);
      cardStates.set(card.el, blockRecord);
      app.stats.fenceSeen += 1;
      return blockRecord;
    }

    function disposeRecord(blockRecord) {
      finishTiming(blockRecord, 'cancelled');
      invalidate(blockRecord);
      clearTimeout(blockRecord.releaseTimer);
      if (blockRecord.card) {
        if (io) io.unobserve(blockRecord.card.el);
        cardStates.delete(blockRecord.card.el);
        blockRecord.card.dispose();
      }
      if (io && blockRecord.block) io.unobserve(blockRecord.block);
      blockStates.delete(blockRecord.block);
      var record = roots.get(blockRecord.root);
      if (record) record.cards.delete(blockRecord.block);
    }

    function sweepOrphans(record) {
      var doomed = [];
      record.cards.forEach(function (blockRecord, block) {
        var card = blockRecord.card;
        if (!block.isConnected || !card || !card.el.isConnected) {
          doomed.push(blockRecord);
          return;
        }
        // Card must sit immediately before its block, or it belongs to a block
        // React has already replaced.
        if (card.el.nextElementSibling !== block) {
          var next = card.el.nextElementSibling;
          while (next && next.nodeType !== 1) next = next.nextElementSibling;
          if (next !== block) doomed.push(blockRecord);
        }
      });
      for (var i = 0; i < doomed.length; i += 1) disposeRecord(doomed[i]);
    }

    // ── render one record ──────────────────────────────────────────────────
    function keyFor(source, block) {
      var theme = app.theme();
      var sample = typeof app.fontSample === 'function'
        ? app.fontSample(block)
        : { family: app.fontFamily(block), code: MMS.theme.sampleFontCode(block) };
      var fontFamily = sample.family;
      var fontCode = sample.code;
      // Key on the font the renderer will actually use. Flowcharts ignore the
      // host family (FLOWCHART_FONT), so a host font change must not invalidate
      // every cached flowchart; other diagram types still key on the host family.
      if (MMS.renderConfig && typeof MMS.renderConfig.effectiveFontFamily === 'function') {
        fontFamily = MMS.renderConfig.effectiveFontFamily(source, sample.family);
        fontCode = fontFamily;
      }
      return MMS.key.buildKey({
        mermaidVersion: app.mermaidVersion(),
        theme: theme,
        scopeHash: app.scopeHash(),
        themeRevision: theme + '@' + fontCode,
        fontCode: fontCode,
        renderConfig: MMS.renderConfig.configToken(theme, fontFamily, app.config.fontSize),
        source: source
      });
    }

    function scheduleRender(blockRecord, reason) {
      if (disposed) return;
      if (!blockRecord.visible) return; // lazy: wait for the viewport
      if (reason === 'content') {
        clearTimer(blockRecord);
        blockRecord.timer = setTimeout(function () {
          blockRecord.timer = null;
          if (!disposed) {
            // Scrolled away while the debounce was running: defer until the
            // card is visible again instead of rendering an off-screen miss.
            if (!blockRecord.visible) blockRecord.needsDecide = true;
            else decide(blockRecord);
          }
        }, MMS.CONFIG.STREAM_DEBOUNCE_MS);
        return;
      }
      decide(blockRecord);
    }

    /**
     * Whether the card is already showing a diagram of the *current* source.
     *
     * `showPending()` only flips `data-mms-state` to `pending`, and the skeleton
     * is an overlay that CSS reveals for that state — the old SVG stays in the
     * stage underneath (injection replaces it only on success). So calling it
     * while a diagram is up paints a skeleton *on top of* that diagram: on a
     * theme switch `rerenderAll` walks every card, and each one flashed
     * "old figure + skeleton" until its new SVG landed. Keeping the current
     * figure on screen until the replacement is injected is both quieter and
     * more truthful: a cache hit usually arrives in the same frame and the SVG
     * is swapped without ever hiding it.
     */
    function keepsShown(blockRecord) {
      var card = blockRecord.card;
      if (!card || card.state.phase !== 'ready') return false;
      // Same source, possibly a different theme key: the displayed figure is
      // still an honest stand-in for this fence until the new one is ready.
      return blockRecord.shownSource === blockRecord.source;
    }

    function decide(blockRecord, manual) {
      if (disposed || !blockRecord.block.isConnected) return;
      clearTimer(blockRecord);
      var card = blockRecord.card;
      if (perf && blockRecord.visible && !blockRecord.timing) blockRecord.timing = perf.begin();
      blockRecord.dirty = false;
      blockRecord.needsDecide = false;
      // Over-long sources never enter the queue: mermaid would reject them (or
      // worse, chew on them) and the engine's own limit is the same number.
      if (blockRecord.fence && blockRecord.fence.overLong) {
        finishTiming(blockRecord, 'failed');
        card.showOverLong();
        return;
      }
      var decideSeq = (blockRecord.decideSeq || 0) + 1;
      blockRecord.decideSeq = decideSeq;
      var theme = app.theme();
      var key = keyFor(card.displaySource(blockRecord.source), blockRecord.block);
      blockRecord.key = key;
      card.key = key;
      card.state.rejectedDirectives = !!blockRecord.fence.rejected;
      card.el.setAttribute('data-mms-key', key.slice(0, 16));

      // Only ask for the skeleton when there is nothing to show, or what is
      // shown belongs to another source. See keepsShown().
      if (!keepsShown(blockRecord)) card.showPending();

      // Negative cache: streaming output produces the same broken fence over and
      // over; without this the queue would re-render it every time. Manual retry
      // clears the entry (app.retry), so this is never a dead end.
      var failedAt = app.negative.get(key);
      if (failedAt && Date.now() - failedAt < MMS.CONFIG.NEGATIVE_TTL_MS) {
        finishTiming(blockRecord, 'failed');
        card.showError('渲染失败', true, '5 分钟内不自动重试；点「重试」立即重新渲染');
        return;
      }

      blockRecord.reading = true;
      var cacheGeneration = app.cache.generation && app.cache.generation();
      if (blockRecord.timing) blockRecord.timing.cacheStartAt = perf.now();
      app.cache
        .get(key)
        .then(function (record) {
          if (disposed || key !== blockRecord.key || !blockRecord.block.isConnected) return;
          if (blockRecord.decideSeq !== decideSeq) return;
          blockRecord.reading = false;
          if (blockRecord.timing) blockRecord.timing.cacheEndAt = perf.now();
          if (blockRecord.job && blockRecord.job.superseded) return;
          if (record) {
            scheduleMount(blockRecord, function () {
              if (blockRecord.decideSeq !== decideSeq || !blockRecord.block.isConnected) return;
              var timing = blockRecord.timing;
              var cacheId = app.cache.generation && cacheGeneration !== app.cache.generation() ? null : key;
              if (card.showSvg(record.svg, record.renderId, { clamped: !!record.clamped, cacheId: cacheId, timing: timing })) {
                invalidate(blockRecord);
                blockRecord.shownSource = blockRecord.source;
                markMounted(blockRecord, timing);
              } else {
                enqueue(blockRecord, key, theme, manual);
              }
            });
            return;
          }
          enqueue(blockRecord, key, theme, manual);
        })
        .catch(function (error) {
          if (disposed || key !== blockRecord.key || !blockRecord.block.isConnected) return;
          if (blockRecord.decideSeq !== decideSeq) return;
          blockRecord.reading = false;
          if (blockRecord.timing) blockRecord.timing.cacheEndAt = perf.now();
          app.stats.error('cache get: ' + error.message);
          logEvent(app, 'error', 'cache.read.error', '读取渲染缓存失败，改为重新渲染', { key: key }, error);
          enqueue(blockRecord, key, theme, manual);
        });
    }

    function enqueue(blockRecord, key, theme, manual) {
      var current = blockRecord.job;
      // Idempotent per card: a live job for the same key is already the render
      // this call would ask for (whether foreground or a prerender under way).
      if (current && !current.superseded && !current.dropped) {
        if (current.key === key) {
          if (!scheduler || !current.background) return;
        } else invalidate(blockRecord);
      }
      if (!blockRecord.visible) {
        blockRecord.needsDecide = true;
        return;
      }
      // Foreground work cancels queued background work: nothing the user is
      // looking at may wait behind a diagram nobody has scrolled to yet.
      if (!scheduler && app.queue.dropBackground) app.queue.dropBackground();
      var job = {
        uid: uid('j'),
        key: key,
        source: blockRecord.card.displaySource(blockRecord.source),
        theme: theme,
        renderId: app.nextRenderId(blockRecord.uid),
        fontFamily: app.fontFamily(blockRecord.block),
        fontSize: app.config.fontSize,
        cacheGeneration: app.cache.generation && app.cache.generation(),
        manual: !!manual,
        superseded: false,
        // "排队中" until the queue hands this job the slot. With pacing between
        // renders there is now a wait the reader can actually see, so the two
        // words have to mean two different things.
        onStart: function () {
          if (blockRecord.timing) blockRecord.timing.startedAt = perf.now();
          if (blockRecord.card && blockRecord.job === job && !job.superseded) {
            // Do not cover a diagram that is already on screen (e.g. the
            // automatic vertical switch): the old figure is a better
            // placeholder than an opaque skeleton.
            if (blockRecord.card.state.phase !== 'ready' || blockRecord.shownSource !== blockRecord.source) {
              blockRecord.card.showRendering();
            }
          }
        },
        stale: function () {
          return job.superseded || !blockRecord.visible || !blockRecord.block.isConnected || !blockRecord.card.el.isConnected;
        }
      };
      job.record = blockRecord;
      job.onDrop = function () {
        if (blockRecord.job !== job) return;
        blockRecord.job = null;
        finishTiming(blockRecord, 'cancelled');
        blockRecord.needsDecide = true;
      };
      blockRecord.job = job;
      blockRecord.uid = job.uid;
      var flight = flights.get(key);
      if (flight) {
        if (blockRecord.timing) {
          blockRecord.timing.queuedAt = perf.now();
          blockRecord.timing.shared = true;
        }
        flight.members.add(job);
        job.flight = flight;
        if (flight.background) {
          flight.background = false;
          var background = flight.members.values().next().value;
          flight.detach(background);
          background.onDrop();
        }
        if (scheduler) app.queue.requestWake();
        if (scheduler && manual && flight.timer != null) {
          clearTimeout(flight.timer);
          submitFlight(flight);
          return;
        }
        if (flight.started && !flight.ready) job.onStart();
        if (flight.ready) mountResult(flight, job);
        return;
      }
      if (scheduler && app.queue.dropBackground) app.queue.dropBackground();
      flight = createFlight(job);
      // Debounce the shared miss, not each subscriber. Warm hits skip this wait.
      var remaining = io && !(scheduler && manual)
        ? MMS.CONFIG.STREAM_DEBOUNCE_MS - (Date.now() - (blockRecord.changedAt || blockRecord.createdAt)) : 0;
      if (remaining > 0) flight.timer = setTimeout(function () { submitFlight(flight); }, remaining);
      else submitFlight(flight);
    }

    function createFlight(job) {
      // The queue owns the transport. Cards own independent subscriptions.
      var members = new Set([job]);
      var key = job.key;
      var flight = Object.assign({}, job, {
        members: members,
        stale: function () {
          for (var member of members) if (!member.stale()) return false;
          return true;
        },
        onStart: function () {
          flight.started = true;
          members.forEach(function (member) { if (member.onStart && !member.stale()) member.onStart(); });
        },
        detach: function (member) {
          members.delete(member);
          if (members.size) return;
          clearTimeout(flight.timer);
          flight.superseded = true;
          if (flights.get(key) === flight) flights.delete(key);
          if (flight.handle) flight.handle.cancel();
        },
        onDrop: function () {
          if (flights.get(key) === flight) flights.delete(key);
          members.forEach(function (member) { member.onDrop(); });
          members.clear();
        }
      });
      if (scheduler) flight.priority = function (manualOnly) {
        var rank = null;
        members.forEach(function (member) {
          if (member.background || (manualOnly && !member.manual) || member.stale()) return;
          var record = member.record;
          var rect = record.card.el.getBoundingClientRect();
          var height = g.innerHeight;
          if (!member.manual && (rect.bottom < 0 || rect.top > height)) return;
          var distance = Math.abs((rect.top + rect.bottom - height) / 2);
          var since = Math.max(record.visibleSince === null ? record.revisionAt : record.visibleSince, record.revisionAt);
          if (!rank) rank = { manual: member.manual, distance: distance, since: since };
          else {
            rank.manual = rank.manual || member.manual;
            rank.distance = Math.min(rank.distance, distance);
            rank.since = Math.min(rank.since, since);
          }
        });
        return rank;
      };
      job.flight = flight;
      flights.set(key, flight);
      return flight;
    }

    function submitFlight(flight) {
      flight.timer = null;
      if (disposed || flight.stale()) return flight.onDrop();
      if (perf) flight.members.forEach(function (member) {
        if (member.record.timing && member.record.timing.queuedAt === undefined) member.record.timing.queuedAt = perf.now();
      });
      if (!flight.background) {
        app.stats.renderCount += 1;
        app.stats.publish();
      }
      flight.handle = app.queue.push(flight);
    }

    // ── controlled offscreen prerender ─────────────────────────────────────
    /*
     * The lazy gate (scheduleRender) means a diagram is rendered at the moment
     * it scrolls into view — which is exactly the moment a ~240 ms main-thread
     * block is most expensive, because the reader is mid-scroll. This path pays
     * that block earlier, in a quiet idle window, and stores the SVG, so arrival
     * is a cache hit.
     *
     * The gates are the feature, not safety rails bolted on afterwards:
     *   - cacheEnabled only: the product of the work *is* a cache write.
     *   - no user input/scroll for PRERENDER_QUIET_MS, and never while the tab
     *     is hidden (both mean the user is not waiting on us).
     *   - one job at a time, and only when the queue is empty (never in front of
     *     a real render).
     *   - the fence must be unchanged for PRERENDER_STABLE_MS, so mid-stream
     *     text is never prerendered.
     *   - a failed prerender writes nothing: no negative-cache entry, no error
     *     card for a diagram the user has not seen. They get an ordinary render
     *     when they arrive.
     */
    var bgTimer = null;
    var bgInflight = null;
    /** One far-away prerender per quiet window; nearby cards are not rationed. */
    var farPrerenderUsed = false;
    /**
     * Keys that already had a background attempt: an insertion-ordered set.
     *
     * Its job is dedupe inside a quiet window. Without it the scheduler keeps
     * picking the same unrendered fence whose render just failed or was skipped,
     * and the prerender loop spins on one diagram. The original was a plain
     * object with no bound and one ~40-character key per distinct cache key
     * (source × theme × scope × font × render config) for the life of the page,
     * cleared only on dispose — a long session with theme switches reached five
     * digits. Past the cap the oldest attempts are forgotten, which at worst
     * costs one extra prerender of a diagram nobody has looked at in hours.
     */
    var BG_ATTEMPTED_MAX = 400;
    var bgAttempted = new Map();

    function prerenderEnabled() {
      if (scheduler && scheduler.paused()) return false;
      if (disposed || !MMS.CONFIG.PRERENDER) return false;
      if (!app.config.cacheEnabled || app.config.prerender === false || app.config.performance === 'conservative' ||
          (app.cache.isClearing && app.cache.isClearing())) return false;
      if (doc.hidden) return false;
      if (app.isBreakerOpen()) return false;
      // No gesture yet means the page is still being read for the first time, not
      // that the reader is idle: at boot the plugin has no evidence either way, so
      // it does nothing and waits for a real quiet window after a real gesture.
      if (app.hasActivity && !app.hasActivity()) return false;
      return true;
    }

    function foregroundBusy() {
      return flights.size || mounts.size || queueIsBusy();
    }

    function queueIsBusy() {
      return app.queue.isBusy() || app.queue.length() > 0;
    }

    /** Run in an idle window or not at all: starting late is worse than skipping. */
    function idleBackground(fn) {
      if (typeof g.requestIdleCallback === 'function') {
        return g.requestIdleCallback(fn, { timeout: MMS.CONFIG.PRERENDER_IDLE_TIMEOUT_MS });
      }
      return setTimeout(fn, 0);
    }

    /** Remember one attempt, dropping the oldest overflow past the cap. */
    function noteAttempted(key) {
      bgAttempted.set(key, true);
      var overflow = bgAttempted.size - BG_ATTEMPTED_MAX;
      if (overflow <= 0) return;
      // Insertion order is age order. Evict exactly the overflow instead of
      // clearing the set: a clear would re-prerender everything offscreen in one
      // burst, which is the behaviour this gate exists to prevent.
      var keys = bgAttempted.keys();
      var next = keys.next();
      while (overflow > 0 && !next.done) {
        bgAttempted.delete(next.value);
        overflow -= 1;
        next = keys.next();
      }
    }

    function cancelBackground(keepQueued) {
      if (bgTimer !== null) {
        if (typeof g.cancelIdleCallback === 'function') g.cancelIdleCallback(bgTimer);
        else clearTimeout(bgTimer);
        bgTimer = null;
      }
      if (!keepQueued && app.queue.dropBackground) {
        var dropped = app.queue.dropBackground();
        if (dropped && app.stats) app.stats.note('prerenderCancelled', dropped);
      }
    }

    /** The first offscreen fence that is stable, unrendered and not yet tried. */
    function isNearViewport(el) {
      // No geometry (unit-test stubs, jsdom) means "cannot tell" and counts as near.
      if (!el || typeof el.getBoundingClientRect !== 'function') return 0;
      try {
        var rect = el.getBoundingClientRect();
        var viewH = g.innerHeight || (g.document && g.document.documentElement && g.document.documentElement.clientHeight) || 800;
        var range = viewH * (app.config.performance === 'active' ? 2.5 : 1.5);
        if (rect.bottom < -range || rect.top > viewH + range) return Infinity;
        return Math.abs(rect.top + rect.height / 2 - viewH / 2);
      } catch (error) {
        return 0;
      }
    }

    /** The nearest offscreen fence, not the first in DOM order. Distance also
        decides whether it is cheap to prerender now or one-per-quiet-window. */
    function pickBackgroundTarget() {
      var best = null;
      var bestDistance = Infinity;
      roots.forEach(function (record) {
        record.cards.forEach(function (blockRecord) {
          if (blockRecord.visible || !blockRecord.block.isConnected) return;
          if (blockRecord.job || blockRecord.timer || blockRecord.dirty) return;
          if (!blockRecord.card || blockRecord.card.state.phase !== 'pending') return;
          if (!blockRecord.source || blockRecord.source.length > MMS.CONFIG.PRERENDER_MAX_CHARS) return;
          var stableAt = blockRecord.changedAt || (scheduler && blockRecord.createdAt);
          if (stableAt && Date.now() - stableAt < MMS.CONFIG.PRERENDER_STABLE_MS) return;
          if (blockRecord.fence && blockRecord.fence.overLong) return;
          if (!blockRecord.key) {
            blockRecord.key = blockRecord.card.key = keyFor(blockRecord.card.displaySource(blockRecord.source), blockRecord.block);
          }
          if (bgAttempted.has(blockRecord.key)) return;
          if (app.negative.get(blockRecord.key)) return;
          var distance = isNearViewport(blockRecord.card.el);
          if (best && distance >= bestDistance) return;
          bestDistance = distance;
          best = blockRecord;
        });
      });
      return best;
    }

    function startBackgroundRender(target) {
      if (disposed || bgInflight) return;
      if (isNearViewport(target.card.el) === Infinity) {
        if (farPrerenderUsed) return;
        farPrerenderUsed = true;
      }
      var job = {
        uid: uid('bg'),
        key: target.key,
        source: target.card.displaySource(target.source),
        theme: app.theme(),
        renderId: app.nextRenderId(target.uid),
        fontFamily: app.fontFamily(target.block),
        fontSize: app.config.fontSize,
        cacheGeneration: app.cache.generation && app.cache.generation(),
        superseded: false,
        background: true,
        stale: function () {
          return job.superseded || target.job !== job || !target.block.isConnected || target.card.state.phase !== 'pending';
        }
      };
      target.job = job;
      bgInflight = job.uid;
      job.record = target;
      job.onDrop = function () {
        if (target.job === job) target.job = null;
        if (bgInflight === job.uid) bgInflight = null;
      };
      if (app.stats) app.stats.note('prerenderScheduled');
      if (scheduler) submitFlight(createFlight(job));
      else app.queue.push(job);
    }

    /**
     * Ask for one prerender. Cheap to call often: every gate is re-checked at
     * fires time, because a scroll may arrive during the idle wait.
     */
    function schedulePrerender() {
      if (!prerenderEnabled() || bgTimer !== null || bgInflight) return;
      if (foregroundBusy()) return;
      if (app.activityAge() < MMS.CONFIG.PRERENDER_QUIET_MS) return;
      // Input quiet is not the only quiet that matters: while the host is
      // streaming an answer the DOM mutates continuously, and a ~240ms render
      // started then lands exactly on the token paint the user is reading.
      if (lastDomActivity && Date.now() - lastDomActivity < MMS.CONFIG.PRERENDER_QUIET_MS) return;
      var target = pickBackgroundTarget();
      if (!target) return;
      var targetKey = keyFor(target.card.displaySource(target.source), target.block);
      target.key = target.card.key = targetKey;
      var revision = target.decideSeq;
      bgTimer = idleBackground(function (deadline) {
        bgTimer = null;
        // A timeout-forced idle callback means the main thread is busy, not
        // idle. Starting a synchronous render there is the opposite of what
        // this gate is for; wait for a later quiet trigger.
        if (deadline && deadline.didTimeout) return;
        if (!prerenderEnabled() || bgInflight || foregroundBusy()) return;
        if (app.activityAge() < MMS.CONFIG.PRERENDER_QUIET_MS) return;
        if (lastDomActivity && Date.now() - lastDomActivity < MMS.CONFIG.PRERENDER_QUIET_MS) return;
        if (revision !== target.decideSeq || target.visible || !target.block.isConnected || target.job || target.key !== targetKey) return;
        if (!target.card || target.card.state.phase !== 'pending') return;
        if (farPrerenderUsed && isNearViewport(target.card.el) === Infinity) return;
        noteAttempted(targetKey);
        app.cache
          .get(targetKey)
          .then(function (record) {
            if (revision !== target.decideSeq || record || disposed || bgInflight || foregroundBusy()) return; // already stored: nothing to prerender
            if (!prerenderEnabled()) return;
            if (app.activityAge() < MMS.CONFIG.PRERENDER_QUIET_MS) return;
            if (lastDomActivity && Date.now() - lastDomActivity < MMS.CONFIG.PRERENDER_QUIET_MS) return;
            if (target.visible || !target.block.isConnected || target.job || target.key !== targetKey) return;
            if (!target.card || target.card.state.phase !== 'pending') return;
            if (farPrerenderUsed && isNearViewport(target.card.el) === Infinity) return;
            startBackgroundRender(target);
          })
          .catch(function () {
            // A failed prefetch is retried through the normal visible path.
          });
      });
    }

    // ── outcomes from the queue ────────────────────────────────────────────
    /**
     * Negative-cache cap. The TTL is evaluated on read, so an entry that simply
     * sits there is inert — but it is also never removed, and every distinct
     * failed diagram (one per source × theme) left a permanent entry behind: the
     * map grew with the number of broken fences a session ever produced.
     * Pruning on write keeps the read-side TTL semantics untouched (an expired
     * key is still ignored, so a retry is allowed) and only ever bounds memory.
     */
    var NEGATIVE_MAX = 200;

    /** Store one negative entry, sweeping expired ones when the map is over cap. */
    function noteNegative(key) {
      var now = Date.now();
      var ttl = MMS.CONFIG.NEGATIVE_TTL_MS;
      app.negative.set(key, now);
      if (app.negative.size <= NEGATIVE_MAX) return;
      app.negative.forEach(function (at, entryKey) {
        // Deleting the current entry inside forEach is allowed; an entry that
        // is already expired can never block a retry, so dropping it is free.
        if (!(now - at < ttl)) app.negative.delete(entryKey);
      });
      var overflow = app.negative.size - NEGATIVE_MAX;
      if (overflow <= 0) return;
      // Still over cap with nothing expired: drop the oldest writes. They expire
      // soonest, and forgetting one only allows an *earlier* retry — never a
      // dead end, which is the only property the TTL has to keep.
      var keys = app.negative.keys();
      var next = keys.next();
      while (overflow > 0 && !next.done) {
        app.negative.delete(next.value);
        overflow -= 1;
        next = keys.next();
      }
    }

    function mountResult(flight, member) {
      scheduleMount(member.record, function () {
        try {
          deliver(Object.assign({}, flight.ready, { job: member, uid: member.uid }));
        } finally {
          flight.detach(member);
          if (!flights.size && !mounts.size) schedulePrerender();
        }
      });
    }

    function onOutcome(outcome) {
      var flight = outcome.job;
      if (!flight || !flight.members) return deliver(outcome);
      if (flight.background) {
        var background = flight.members.values().next().value;
        if (background) {
          flight.detach(background);
          deliver(Object.assign({}, outcome, { job: background, uid: background.uid }));
        }
        return;
      }
      if (outcome.type === 'ready') {
        // Keep the result joinable until the last queued mount completes.
        flight.ready = outcome;
        flight.members.forEach(function (member) {
          if (member.stale()) {
            member.onDrop();
            flight.detach(member);
          } else mountResult(flight, member);
        });
        return;
      }
      if (flights.get(flight.key) === flight) flights.delete(flight.key);
      flight.members.forEach(function (member) {
        deliver(Object.assign({}, outcome, { job: member, uid: member.uid }));
      });
      flight.members.clear();
    }

    function deliver(outcome) {
      if (disposed) return;
      if (outcome.type === 'breaker') {
        roots.forEach(function (record) {
          record.cards.forEach(function (blockRecord) {
            if (blockRecord.card) blockRecord.card.setBreakerVisible(true);
          });
        });
        return;
      }
      if (outcome.type === 'export') return; // handled by the export resolver
      var job = outcome.job || null;
      var target = job && job.record ? job.record : findRecordByUid(outcome.uid);
      if (!target || !target.card) return;
      var legacy = !job;
      var current = job ? target.job === job : (target.job ? target.job.uid === outcome.uid : target.uid === outcome.uid);
      var background = job ? !!job.background : !!(target.job && target.job.background);
      if (background) {
        if (job && bgInflight === job.uid) bgInflight = null;
        if (!job && bgInflight === outcome.uid) bgInflight = null;
      }

      function clearJob() {
        if (target.job && (job ? target.job === job : target.job.uid === outcome.uid)) target.job = null;
      }

      // A real queue outcome always names the exact job it belongs to. Once a
      // card has moved on (new source, new theme, newer job) the late result is
      // dropped *before* it can touch the card or write a record under what is
      // now a different key.
      if (job) {
        if (!current || job.superseded || job.dropped) {
          clearJob();
          if (background) schedulePrerender();
          return;
        }
        if (outcome.key !== target.key) {
          clearJob();
          if (background) schedulePrerender();
          return;
        }
      } else if (target.job && target.job.uid !== outcome.uid) {
        return; // superseded synthetic attempt (unit-test channel)
      }

      function finishBackground(kind) {
        clearJob();
        if (job && bgInflight === job.uid) bgInflight = null;
        if (!job && bgInflight === outcome.uid) bgInflight = null;
        if (app.stats) app.stats.note(kind);
        if (app.stats && app.stats.publish) app.stats.publish();
        // Chain the next candidate; a batch of offscreen diagrams is rendered
        // one idle window at a time, never as a burst.
        schedulePrerender();
      }

      if (outcome.type === 'ready') {
        var cacheGeneration = job && (job.flight || job).cacheGeneration;
        var record = app.cache.makeRecord({
          key: job ? job.key : target.key,
          source: job ? job.source : target.card.displaySource(target.source),
          svg: outcome.svg,
          width: 0,
          height: 0,
          theme: job ? job.theme : app.theme(),
          mermaidVersion: app.mermaidVersion(),
          renderId: outcome.renderId,
          scopeHash: app.scopeHash()
        });
        if (background && (!target.visible || (scheduler && doc.hidden))) {
          // Validate the detached SVG. Do not mount or fit it offscreen.
          try {
            app.sanitizer.sanitize(outcome.svg, outcome.renderId);
            app.cache.put(record, cacheGeneration).catch(function () {});
            finishBackground('prerenderDone');
          } catch (error) {
            finishBackground('prerenderSkipped');
          }
          return;
        }
        var timing = target.timing;
        var cacheCurrent = app.config.cacheEnabled && (!app.cache.generation ||
          (cacheGeneration === app.cache.generation() && !app.cache.isClearing()));
        var injected = target.card.showSvg(outcome.svg, outcome.renderId, {
          cacheId: cacheCurrent ? (job ? job.key : target.key) : null, timing: timing
        });
        if (!injected) {
          finishTiming(target, 'failed');
          app.stats.error('injection rejected');
          logEvent(app, 'error', 'render.inject.rejected', 'Mermaid 渲染结果注入被拒绝', {
            key: job ? job.key : target.key,
            background: background,
            renderId: outcome.renderId
          });
          if (background) finishBackground('prerenderSkipped');
          else {
            clearJob();
            schedulePrerender();
          }
          return;
        }
        target.shownSource = target.source;
        markMounted(target, timing);
        var svg = target.card.getSvg();
        if (svg) {
          // The viewBox/attributes are already the diagram's natural box. A
          // getBBox() here forced a synchronous layout of the whole SVG right
          // after it had thousands of inline styles written by paintFlow.
          var vb = svg.getAttribute && svg.getAttribute('viewBox');
          if (vb) {
            var parts = vb.split(/[\s,]+/).map(Number);
            if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
              record.width = parts[2];
              record.height = parts[3];
            }
          }
          if (!record.width || !record.height) {
            record.width = parseFloat(svg.getAttribute && svg.getAttribute('width')) || 0;
            record.height = parseFloat(svg.getAttribute && svg.getAttribute('height')) || 0;
          }
        }
        if (!job || !job.flight || !job.flight.stored) {
          if (job && job.flight) job.flight.stored = true;
          app.cache.put(record, cacheGeneration).catch(function () {});
        }
        if (background) finishBackground('prerenderDone');
        else {
          clearJob();
          schedulePrerender();
        }
        return;
      }

      if (outcome.type === 'timeout') {
        // A prerender that times out stays invisible: no error card for a
        // diagram the user has not seen, and no negative-cache entry either.
        if (background) {
          finishBackground('prerenderSkipped');
          return;
        }
        clearJob();
        finishTiming(target, 'failed');
        target.card.showError('渲染超时（15 秒）', true, '可以重试；若连续超时请点「重置渲染器」', 'retry');
        return;
      }

      if (outcome.type === 'error') {
        var syntax = outcome.error && outcome.error.syntax;
        // Never judge a diagram nobody has looked at: a background failure just
        // stops the attempt, so the reader gets an ordinary render on arrival.
        if (background) {
          finishBackground('prerenderSkipped');
          return;
        }
        clearJob();
        finishTiming(target, 'failed');
        target.card.showError('渲染失败', true, syntax ? 'Mermaid 语法错误' : '请检查源码或重试', null,
          syntax && target.fence && target.fence.rejected ? { ...syntax, suggestions: false } : syntax);
        noteNegative(job ? job.key : target.key);
        return;
      }
    }

    function findRecordByUid(target) {
      var found = null;
      roots.forEach(function (record) {
        record.cards.forEach(function (blockRecord) {
          if (found) return;
          if (blockRecord.job && blockRecord.job.uid === target) found = blockRecord;
          else if (blockRecord.uid === target) found = blockRecord;
        });
      });
      return found;
    }

    // ── theme changes ──────────────────────────────────────────────────────
    function rerenderAll() {
      // Every key changes with the theme, so any queued prerender is aimed at a
      // record that will never be requested again.
      cancelBackground();
      roots.forEach(function (record) {
        record.cards.forEach(function (blockRecord) {
          if (!blockRecord.block.isConnected) return;
          invalidate(blockRecord);
          finishTiming(blockRecord, 'cancelled');
          if (scheduler) blockRecord.revisionAt = scheduler.now();
          // Only what the reader can currently see is re-rendered now. Cards
          // scrolled far away keep their old figure and are brought up to date
          // when they re-enter the viewport (IO sets visible and schedules a
          // decide with the current theme). This turns a theme flip on a long
          // conversation from O(all diagrams) into O(on-screen diagrams).
          if (!blockRecord.visible) {
            blockRecord.dirty = true;
            blockRecord.needsDecide = true;
            return;
          }
          blockRecord.dirty = false;
          decide(blockRecord);
        });
      });
    }

    function disposeAll() {
      disposed = true;
      clearTimeout(scopeFallbackTimer);
      rootWatcher.disconnect();
      if (mountFrame !== null && g.cancelAnimationFrame) g.cancelAnimationFrame(mountFrame);
      mounts.clear();
      if (paletteFrame !== null) g.cancelAnimationFrame(paletteFrame);
      palettePending.clear();
      flights.clear();
      cancelBackground();
      if (offQuiet) offQuiet();
      if (offActivity) offActivity();
      bgInflight = null;
      bgAttempted.clear();
      roots.forEach(function (record, root) {
        dropRoot(root);
      });
      roots.clear();
      if (io) io.disconnect();
    }

    // ── bootstrapping ──────────────────────────────────────────────────────
    // Roots appear and disappear with the session; a fresh root gets a full
    // scan (observeRoot → collectAll), a removed one is torn down with its cards.
    var rootWatcher = new g.MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i += 1) {
        var mutation = mutations[i];
        if (nearestCard(mutation.target)) continue;
        for (var a = 0; a < mutation.addedNodes.length; a += 1) {
          var node = mutation.addedNodes[a];
          if (node.nodeType !== 1 || cardStates.has(node) || nearestCard(node)) continue;
          if (node.matches && node.matches(MMS.fence.SELECTORS.root)) observeRoot(node);
          if (node.querySelectorAll) {
            var inner = node.querySelectorAll(MMS.fence.SELECTORS.root);
            for (var b = 0; b < inner.length; b += 1) observeRoot(inner[b]);
          }
        }
        for (var r = 0; r < mutation.removedNodes.length; r += 1) {
          var gone = mutation.removedNodes[r];
          if (gone.nodeType !== 1) continue;
          roots.forEach(function (record, root) {
            if (root === gone || gone.contains(root)) dropRoot(root);
          });
        }
      }
    });

    rootWatcher.observe(doc.body, { childList: true, subtree: true });

    var initial = doc.querySelectorAll(MMS.fence.SELECTORS.root);
    for (var i = 0; i < initial.length; i += 1) observeRoot(initial[i]);

    // The slot anchor is a host contract, not a promise. If it is missing but
    // fences exist, observing nothing would look exactly like "plugin broken".
    // Fall back to the document, keep the conversation-scope filter, and record
    // the degradation in __mmsStats.scopeFallback.
    var scopeFallbackTimer = setTimeout(function () {
      if (disposed || roots.size > 0) return;
      if (!doc.querySelector(MMS.fence.SELECTORS.block)) return;
      app.stats.scopeFallback = 1;
      app.stats.publish();
      logEvent(app, 'warn', 'scan.slot-fallback', 'chat flow slot not found; using conversation-scope fallback', {
        blockCount: doc.querySelectorAll(MMS.fence.SELECTORS.block).length
      });
      observeRoot(doc.body, { fallback: true });
    }, 3000);

    return {
      rerenderAll: rerenderAll,
      mountedCards: function (root) {
        var record = roots.get(root);
        if (!record) return [];
        return Array.from(record.cards.values()).map(function (entry) { return entry.card; })
          .filter(function (card) { return card && card.el.isConnected; })
          .sort(function (a, b) { return a.el.compareDocumentPosition(b.el) & 4 ? -1 : 1; });
      },
      cancelPrerender: cancelBackground,
      refreshPreferences: function (changed) {
        var entries = [];
        roots.forEach(function (record) {
          record.cards.forEach(function (entry) { entries.push(entry); });
        });
        // Fullscreen source first, then visible cards, then still-mounted
        // offscreen cards. Each update reads the latest preference snapshot.
        if (changed.includes('flowPalette')) entries.sort(function (a, b) {
          return (b.card.isInViewer() ? 2 : b.visible ? 1 : 0) - (a.card.isInViewer() ? 2 : a.visible ? 1 : 0);
        });
        var onlyPalette = changed.length === 1 && changed[0] === 'flowPalette';
        if (changed.includes('flowPalette')) palettePending.clear();
        entries.forEach(function (entry) {
          if (onlyPalette && !entry.visible && !entry.card.isInViewer()) {
            if (entry.card.state.phase === 'ready' || entry.card.state.phase === 'error') palettePending.add(entry.card);
          } else entry.card.refreshPreferences(changed);
        });
        schedulePalette();
      },
      refreshVisibility: refreshVisibility,
      /** QA: force a prerender attempt past the quiet gate. */
      schedulePrerender: schedulePrerender,
      prerenderState: function () {
        return {
          enabled: prerenderEnabled(),
          scheduled: bgTimer !== null,
          inflight: bgInflight,
          attempted: bgAttempted.size
        };
      },
      rerenderCard: function (card, manual) {
        var hit = null;
        roots.forEach(function (record) {
          record.cards.forEach(function (blockRecord) {
            if (!hit && blockRecord.card === card) hit = blockRecord;
          });
        });
        if (!hit) return false;
        invalidate(hit);
        finishTiming(hit, 'cancelled');
        decide(hit, manual);
        return true;
      },
      dispose: disposeAll,
      rescan: function () {
        roots.forEach(function (record) {
          collectAll(record);
        });
      },
      rootCount: function () {
        return roots.size;
      },
      cardCount: function () {
        var total = 0;
        roots.forEach(function (record) {
          total += record.cards.size;
        });
        return total;
      },
      /** QA: per-fence state, so a stuck card can be explained without guessing. */
      debug: function () {
        var out = [];
        roots.forEach(function (record) {
          record.cards.forEach(function (blockRecord, block) {
            out.push({
              uid: blockRecord.uid,
              key: blockRecord.key.slice(0, 16),
              connected: !!block.isConnected,
              visible: !!blockRecord.visible,
              hasJob: !!blockRecord.job,
              jobUid: blockRecord.job ? blockRecord.job.uid : null,
              superseded: blockRecord.job ? !!blockRecord.job.superseded : null,
              pendingTimer: !!blockRecord.timer,
              phase: blockRecord.card ? blockRecord.card.state.phase : null,
              sourceLen: blockRecord.source ? blockRecord.source.length : 0
            });
          });
        });
        return out;
      },
      outcomeHandler: onOutcome
    };
  }

  MMS.startScanner = startScanner;
})(typeof globalThis !== 'undefined' ? globalThis : this);
