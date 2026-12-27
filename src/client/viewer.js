/* ── viewer.js — fullscreen overlay ────────────────────────────────────────
 *
 * A CSS overlay, not the Fullscreen API: Electron and browsers disagree about
 * Esc/F11 there, and a plugin must not take over those keys process-wide.
 *
 * The overlay gets its own viewport controller (card state stays untouched), a
 * minimal focus trap (Tab cycles inside, focusin is pulled back) because it
 * announces `aria-modal="true"` to screen readers, and it restores
 * `body.style.overflow` to whatever it was before — other plugins write that
 * property too.
 */
(function (g) {
  'use strict';
  var MMS = g.__MMS__ || (g.__MMS__ = {});
  var NOOP_LOGGER = { debug: function () {}, info: function () {}, warn: function () {}, error: function () {} };

  function createViewer(options) {
    var exporter = options.exporter;
    var onExport = options.onExport;
    var log = options.logger || MMS.noopLogger || NOOP_LOGGER;
    var overlay = null;
    var controller = null;
    var previousOverflow = null;
    var previousFocus = null;
    var fallback = null;
    var leaving = null;
    var fitFrame = 0;
    var stopCard = null;
    var ownerCard = null;
    var share = null;
    var reading = null;
    var cancelScale = null;
    var more = null;
    var toolbar = null;
    var cloneSvg = options.cloneSvg || function (svg) { return svg.cloneNode(true); };

    function close(immediate) {
      if (leaving) leaving();
      if (!overlay) return;
      if (fitFrame && g.cancelAnimationFrame) g.cancelAnimationFrame(fitFrame);
      fitFrame = 0;
      if (toolbar) toolbar.dispose();
      if (more) more.dispose();
      toolbar = more = cancelScale = null;
      share.dispose();
      share = null;
      if (reading) reading.dispose();
      reading = null;
      if (stopCard) {
        stopCard();
        stopCard = null;
      }
      if (controller) controller.dispose();
      controller = null;
      if (ownerCard && typeof ownerCard.resumeLayout === 'function') {
        try { ownerCard.resumeLayout(); } catch (error) { /* best effort */ }
      }
      ownerCard = null;
      overlay.removeEventListener('pointermove', wakeRow);
      if (rowTimer) {
        clearTimeout(rowTimer);
        rowTimer = null;
      }
      if (immediate === true || !overlay.animate) overlay.parentNode?.removeChild(overlay);
      else {
        var old = overlay;
        old.inert = true;
        old.removeAttribute('role');
        old.removeAttribute('aria-modal');
        old.removeAttribute('data-mms-overlay');
        old.setAttribute('data-mms-leaving', '');
        leaving = MMS.fadeOut(old, 100, function () { old.remove(); leaving = null; });
      }
      overlay = null;
      if (g.document.body) g.document.body.style.overflow = previousOverflow === null ? '' : previousOverflow;
      g.document.removeEventListener('keydown', onKeyDown, true);
      g.document.removeEventListener('focusin', onFocusIn, true);
      var target = previousFocus;
      previousFocus = null;
      if (target && target.isConnected && typeof target.focus === 'function') target.focus({ preventScroll: true });
      else if (fallback && fallback.isConnected) {
        var focusable = fallback.querySelector('button:not([disabled]),textarea,input,[tabindex="0"]');
        if (focusable) focusable.focus({ preventScroll: true });
      }
      fallback = null;
    }

    function onKeyDown(event) {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape' && share && share.dismiss(true)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key === 'Escape' && ((more && more.dismiss(true)) || (cancelScale && cancelScale()))) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (reading && reading.keydown(event)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      if (event.key !== 'Tab' || !overlay) return;
      var candidates = overlay.querySelectorAll('button,input,select,textarea,[tabindex="0"]');
      var focusables = [];
      for (var i = 0; i < candidates.length; i += 1) {
        if (!candidates[i].hidden && !candidates[i].disabled &&
            candidates[i].getAttribute('tabindex') !== '-1' &&
            (!candidates[i].getClientRects || candidates[i].getClientRects().length)) focusables.push(candidates[i]);
      }
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (event.shiftKey && g.document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && g.document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    function onFocusIn(event) {
      if (!overlay) return;
      if (!overlay.contains(event.target)) {
        var shell = overlay.querySelector('.mms-shell');
        if (shell) shell.focus();
      }
    }

    // Same construction as the card's controls, so both surfaces read alike.
    function control(kind, title, action) {
      var button = g.document.createElement('button');
      button.type = 'button';
      button.className = 'mms-btn mms-btn-icon';
      button.title = title;
      button.setAttribute('aria-label', title);
      if (MMS.icons) button.appendChild(MMS.icons.build(MMS.icons.paths[kind]));
      button.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        action(event);
      });
      return button;
    }

    // In fullscreen the canvas below the titlebar is the diagram, so "hover over
    // the diagram" would mean "always visible". Instead the row wakes on pointer
    // movement and fades after a moment of stillness, which keeps the canvas clear
    // but brings the controls back the instant the user reaches for them.
    var rowTimer = null;
    function wakeRow() {
      if (!overlay) return;
      overlay.setAttribute('data-row', 'on');
      if (rowTimer) clearTimeout(rowTimer);
      rowTimer = setTimeout(function () {
        rowTimer = null;
        if (!overlay) return;
        var row = overlay.querySelector('.mms-float');
        if (row && (row.contains(g.document.activeElement) || row.matches?.(':hover') ||
            overlay.querySelector('.mms-share-panel') || overlay.querySelector('.mms-search:not([hidden])'))) return;
        overlay.removeAttribute('data-row');
      }, 1600);
    }

    function open(card) {
      close(true);
      if (!card || !card.getSvg()) {
        log.warn('export.skipped', '图表尚未渲染完成', { surface: 'fullscreen' });
        if (onExport) onExport('图表尚未渲染完成');
        return;
      }
      var doc = g.document;
      previousFocus = doc.activeElement;
      fallback = card.el && card.el.closest(MMS.fence.SELECTORS.root);
      previousOverflow = doc.body.style.overflow;
      doc.body.style.overflow = 'hidden';

      overlay = doc.createElement('div');
      overlay.setAttribute('data-mms-overlay', '');
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', '全屏查看 Mermaid 图');

      var shell = doc.createElement('div');
      shell.className = 'mms-shell';
      shell.tabIndex = -1;

      var bar = doc.createElement('div');
      bar.className = 'mms-float';
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', '全屏图表工具');
      var layoutButton = control('layoutVertical', '切换纵排', function () {
        if (card.toggleLayout) card.toggleLayout();
      });
      var colorButton = control('palette', '切换本图的自动配色', function () {
        if (card.toggleColors) card.toggleColors();
      });
      layoutButton.className += ' mms-layout';
      colorButton.className += ' mms-colors';
      var verticalIcon = false;
      layoutButton.hidden = true;
      colorButton.hidden = true;
      bar.appendChild(layoutButton);
      bar.appendChild(colorButton);
      var currentScale = 1;
      var scaleInput = doc.createElement('input');
      scaleInput.type = 'text';
      scaleInput.className = 'mms-float-scale';
      scaleInput.setAttribute('inputmode', 'decimal');
      scaleInput.setAttribute('aria-label', '缩放百分比，可直接输入');
      scaleInput.title = '输入百分比后回车应用，Esc 取消';
      scaleInput.value = '100%';

      var viewport = doc.createElement('div');
      viewport.className = 'mms-vp';
      viewport.tabIndex = 0;
      viewport.setAttribute('role', 'application');
      viewport.setAttribute('aria-label', '图表画布，滚轮缩放，拖拽平移，按 0 适应全图');
      var stage = doc.createElement('div');
      stage.className = 'mms-stage';
      var svg = cloneSvg(card.getSvg());
      stage.appendChild(svg);
      viewport.appendChild(stage);

      function syncControls() {
        var controls = card.getControls && card.getControls();
        if (!controls) {
          layoutButton.hidden = true;
          colorButton.hidden = true;
          return;
        }
        var layout = controls.layout;
        var colors = controls.colors;
        layoutButton.hidden = !!layout.hidden;
        layoutButton.disabled = !!layout.disabled;
        if (MMS.icons && verticalIcon !== !!layout.vertical) {
          verticalIcon = !!layout.vertical;
          layoutButton.replaceChild(MMS.icons.build(MMS.icons.paths[verticalIcon ? 'layoutHorizontal' : 'layoutVertical']),
            layoutButton.firstElementChild);
        }
        layoutButton.title = layout.title;
        layoutButton.setAttribute('aria-label', layout.title);
        colorButton.hidden = !!colors.hidden;
        colorButton.setAttribute('aria-pressed', String(!!colors.pressed));
        colorButton.title = colors.title;
        colorButton.setAttribute('aria-label', colors.title);
      }

      function refreshSvg(refit) {
        var source = card.getDisplayedSvg ? card.getDisplayedSvg() : card.getSvg();
        if (!source) return;
        var next = cloneSvg(source);
        if (stage.firstElementChild) stage.replaceChild(next, stage.firstElementChild);
        else stage.appendChild(next);
        var view = controller;
        function update() {
          if (controller !== view || stage.firstElementChild !== next) return;
          if (refit && view) view.fitPage();
          if (reading) reading.replace(next, !refit);
        }
        if (fitFrame && g.cancelAnimationFrame) g.cancelAnimationFrame(fitFrame);
        if (refit && typeof requestAnimationFrame === 'function') {
          fitFrame = requestAnimationFrame(function () { fitFrame = 0; update(); });
        } else update();
      }

      function onCardUpdate(reason) {
        if (!overlay) return;
        if (reason === 'dispose') {
          close(true);
          return;
        }
        syncControls();
        toolbar.refresh();
        if (reason === 'error') {
          // The overlay holds a clone of the last good SVG; showing it after
          // the card fell into an error state would be stale. Closing returns
          // the reader to the card's own error message and retry controls.
          close();
          return;
        }
        if (reason === 'ready' || reason === 'colors') {
          share.invalidate();
          refreshSvg(reason === 'ready');
          share.refresh();
        } else if (reason === 'pending') share.refresh();
      }

      var editing = false;
      function restoreScale() {
        scaleInput.value = Number((currentScale * 100).toPrecision(5)) + '%';
      }

      function showScale(scale) {
        currentScale = scale;
        if (!editing) restoreScale();
      }

      cancelScale = function () {
        if (!editing) return false;
        editing = false;
        restoreScale();
        viewport.focus();
        return true;
      };

      function commitScale() {
        if (!editing) return;
        editing = false;
        var value = scaleInput.value.trim();
        var percent = Number(value.replace(/%$/, ''));
        if (!/^(?:\d+(?:\.\d*)?|\.\d+)%?$/.test(value) || !isFinite(percent) || percent <= 0) {
          restoreScale();
          share.flash('请输入正数，如 125%');
          return;
        }
        showScale(controller.zoomTo(percent / 100));
      }

      scaleInput.addEventListener('focus', function () {
        editing = true;
        scaleInput.select();
      });
      scaleInput.addEventListener('input', function () { editing = true; });
      scaleInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) {
          event.preventDefault();
          commitScale();
          viewport.focus();
        }
      });
      scaleInput.addEventListener('blur', commitScale);

      var zoomOut = control('zoomOut', '缩小', function () { controller.zoomBy(1 / 1.25); });
      var zoomIn = control('zoomIn', '放大', function () { controller.zoomBy(1.25); });
      zoomOut.className += ' mms-zoom';
      zoomIn.className += ' mms-zoom';
      var fit = control('fitPage', '适应全图', function () { controller.fitPage(); });
      fit.className += ' mms-zoom';
      bar.appendChild(zoomOut);
      bar.appendChild(scaleInput);
      bar.appendChild(zoomIn);
      bar.appendChild(fit);
      var shareStatus = doc.createElement('div');
      shareStatus.className = 'mms-status mms-share-status';
      shareStatus.setAttribute('role', 'status');
      share = MMS.createShare({
        exporter: exporter, logger: log, root: shell, status: shareStatus,
        getSvg: function () { return card.getSvg() ? stage.firstElementChild : null; },
        getHash: function () { return card.getHash(); },
        readSource: function () { return card.readShareSource ? card.readShareSource() : { text: '' }; },
      });
      if (options.openEditor) bar.appendChild(control('edit', '编辑副本', function () {
        close();
        options.openEditor(card);
      }));
      if (share.imageButton) bar.appendChild(share.imageButton);
      bar.appendChild(share.trigger);
      more = MMS.createShare({
        root: shell, status: shareStatus, exporter: {}, menuTitle: '更多',
        actions: function () {
          return MMS.toolbarActions([layoutButton, colorButton, zoomOut, zoomIn, fit], controller);
        }
      });
      bar.appendChild(more.trigger);
      bar.appendChild(control('close', '退出全屏（Esc）', function () { close(); }));

      shell.appendChild(bar);
      shell.appendChild(viewport);
      shell.appendChild(shareStatus);
      overlay.appendChild(shell);
      doc.body.appendChild(overlay);

      controller = MMS.createViewport({
        viewport: viewport,
        stage: stage,
        alwaysZoom: true,
        onScale: showScale,
        doubleClick: function () { return options.config && options.config.doubleClick; }
      });
      if (MMS.reading) {
        overlay.dataset.diagramTheme = options.config && options.config.theme !== 'follow' ? options.config.theme : '';
        reading = MMS.reading.create({
          bar: bar, shell: shell, before: layoutButton, viewport: viewport, controller: controller,
          enabled: function () { return !options.config || options.config.highlight !== false; },
          doubleClick: function () { return options.config && options.config.doubleClick; },
          minimap: function () { return options.config && options.config.minimap || 'auto'; },
          getLock: function () { return card.getNodeLock && card.getNodeLock(); },
          onLock: function (id) { if (card.setNodeLock) card.setNodeLock(id); }
        });
        reading.replace(svg);
      }
      toolbar = MMS.observeToolbar(shell, bar, more, { colors: colorButton, layout: layoutButton,
        zoom: [zoomOut, zoomIn, fit], image: share.imageButton, fullscreen: true });
      ownerCard = card;
      if (typeof card.pauseLayout === 'function') {
        try { card.pauseLayout(); } catch (error) { /* best effort */ }
      }

      overlay.addEventListener('pointermove', wakeRow);
      overlay.addEventListener('focusin', wakeRow);
      overlay.addEventListener('focusout', wakeRow);
      bar.addEventListener('pointerenter', wakeRow);
      bar.addEventListener('pointerleave', wakeRow);
      syncControls();
      toolbar.refresh();
      share.refresh();
      stopCard = typeof card.subscribe === 'function' ? card.subscribe(onCardUpdate) : null;
      wakeRow();
      doc.addEventListener('keydown', onKeyDown, true);
      doc.addEventListener('focusin', onFocusIn, true);
      viewport.focus();
      var opened = controller;
      if (typeof requestAnimationFrame === 'function') {
        fitFrame = requestAnimationFrame(function () {
          fitFrame = 0;
          if (controller === opened) opened.fitPage();
        });
      }
    }

    return {
      open: open,
      close: close,
      refresh: function () { if (reading) reading.refresh(); },
      isOpen: function () {
        return !!overlay;
      }
    };
  }

  MMS.createViewer = createViewer;
})(typeof globalThis !== 'undefined' ? globalThis : this);
