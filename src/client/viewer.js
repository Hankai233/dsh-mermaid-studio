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
    var stopCard = null;
    var ownerCard = null;
    var share = null;
    var reading = null;
    var cloneSvg = options.cloneSvg || function (svg) { return svg.cloneNode(true); };

    function close() {
      if (!overlay) return;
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
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      overlay = null;
      if (g.document.body) g.document.body.style.overflow = previousOverflow === null ? '' : previousOverflow;
      g.document.removeEventListener('keydown', onKeyDown, true);
      g.document.removeEventListener('focusin', onFocusIn, true);
      var target = previousFocus;
      previousFocus = null;
      if (target && target.isConnected && typeof target.focus === 'function') target.focus();
    }

    function onKeyDown(event) {
      if (event.isComposing) return;
      if (event.key === 'Escape' && share && share.dismiss(true)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (reading && reading.keydown(event)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key === 'Escape' && overlay && event.target === overlay.querySelector('.mms-float-scale')) {
        var input = event.target;
        input.value = Math.round((controller ? controller.state().s : 1) * 100) + '%';
        input.blur();
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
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

    function textControl(className, label, title, action) {
      var button = g.document.createElement('button');
      button.type = 'button';
      button.className = 'mms-btn ' + className;
      button.textContent = label;
      button.title = title;
      button.setAttribute('aria-label', title);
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
        if (row && row.contains(g.document.activeElement)) return;
        overlay.removeAttribute('data-row');
      }, 1600);
    }

    function open(card) {
      if (overlay) close();
      if (!card || !card.getSvg()) {
        log.warn('export.skipped', '图表尚未渲染完成', { surface: 'fullscreen' });
        if (onExport) onExport('图表尚未渲染完成');
        return;
      }
      var doc = g.document;
      previousFocus = doc.activeElement;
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
      var layoutButton = textControl('mms-layout', '切换纵排', '切换纵排', function () {
        if (card.toggleLayout) card.toggleLayout();
      });
      var colorButton = textControl('mms-colors', '自动配色', '切换本图的自动配色', function () {
        if (card.toggleColors) card.toggleColors();
      });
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
      scaleInput.title = '输入百分比后回车应用';
      scaleInput.value = '100%';

      var viewport = doc.createElement('div');
      viewport.className = 'mms-vp';
      viewport.tabIndex = 0;
      viewport.setAttribute('role', 'application');
      viewport.setAttribute('aria-label', '图表画布：Ctrl 滚轮缩放，拖拽平移，双击适应');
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
        layoutButton.textContent = layout.label;
        layoutButton.title = layout.title;
        layoutButton.setAttribute('aria-label', layout.title);
        colorButton.hidden = !!colors.hidden;
        colorButton.setAttribute('aria-pressed', String(!!colors.pressed));
        colorButton.textContent = colors.label;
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
          if (reading) reading.replace(next);
        }
        if (refit && typeof requestAnimationFrame === 'function') requestAnimationFrame(update);
        else update();
      }

      function onCardUpdate(reason) {
        if (!overlay) return;
        if (reason === 'dispose') {
          close();
          return;
        }
        syncControls();
        if (reason === 'error') {
          // The overlay holds a clone of the last good SVG; showing it after
          // the card fell into an error state would be stale. Closing returns
          // the reader to the card's own error message and retry controls.
          close();
          return;
        }
        if (reason === 'ready' || reason === 'colors') {
          refreshSvg(reason === 'ready');
          share.refresh();
        } else if (reason === 'pending') share.refresh();
      }

      function showScale(scale) {
        currentScale = scale;
        if (g.document.activeElement !== scaleInput) scaleInput.value = Math.round(scale * 100) + '%';
      }

      function restoreScale() {
        scaleInput.value = Math.round(currentScale * 100) + '%';
      }

      /** Typed value wins; anything unparsable just snaps back to the real scale. */
      function commitScale() {
        var digits = String(scaleInput.value).replace(/[^0-9.]/g, '');
        var percent = parseFloat(digits);
        if (!isFinite(percent) || percent <= 0 || !controller) {
          restoreScale();
          return;
        }
        var applied = controller.zoomTo(percent / 100);
        showScale(applied);
        scaleInput.value = Math.round(applied * 100) + '%';
      }

      scaleInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
          event.preventDefault();
          commitScale();
        }
      });
      scaleInput.addEventListener('blur', function () {
        commitScale();
      });

      bar.appendChild(control('zoomIn', '放大', function () { controller && controller.zoomBy(1.25); }));
      bar.appendChild(scaleInput);
      bar.appendChild(control('zoomOut', '缩小', function () { controller && controller.zoomBy(1 / 1.25); }));
      bar.appendChild(control('reset', '重置缩放（回到 100%）', function () {
        if (!controller) return;
        controller.reset100();
        showScale(controller.state().s);
        scaleInput.value = '100%';
      }));
      var shareStatus = doc.createElement('div');
      shareStatus.className = 'mms-status mms-share-status';
      shareStatus.setAttribute('role', 'status');
      share = MMS.createShare({
        exporter: exporter, logger: log, root: shell, status: shareStatus,
        getSvg: function () { return card.getSvg() ? stage.firstElementChild : null; },
        getHash: function () { return card.getHash(); },
        readSource: function () { return card.readShareSource ? card.readShareSource() : { text: '' }; },
        actions: options.openEditor ? [{ label: '编辑副本',
          enabled: function () { return !!card.readShareSource().text; },
          run: function () { options.openEditor(card); }
        }] : []
      });
      if (share.imageButton) bar.appendChild(share.imageButton);
      bar.appendChild(share.trigger);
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
          bar: bar, shell: shell, before: share.trigger, viewport: viewport, controller: controller,
          enabled: function () { return !options.config || options.config.highlight !== false; },
          minimap: function () { return options.config && options.config.minimap || 'auto'; },
          getLock: function () { return card.getNodeLock && card.getNodeLock(); },
          onLock: function (id) { if (card.setNodeLock) card.setNodeLock(id); }
        });
        reading.replace(svg);
      }
      ownerCard = card;
      if (typeof card.pauseLayout === 'function') {
        try { card.pauseLayout(); } catch (error) { /* best effort */ }
      }

      overlay.addEventListener('pointermove', wakeRow);
      syncControls();
      share.refresh();
      stopCard = typeof card.subscribe === 'function' ? card.subscribe(onCardUpdate) : null;
      wakeRow();
      doc.addEventListener('keydown', onKeyDown, true);
      doc.addEventListener('focusin', onFocusIn, true);
      shell.focus();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(function () {
          controller && controller.fitPage();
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
