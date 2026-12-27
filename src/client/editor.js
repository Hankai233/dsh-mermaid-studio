/* Kept in memory for the lifetime of one editor dialog. */
(function (g) {
  'use strict';
  var MMS = g.__MMS__;
  var doc = g.document;

  function createEditor(app) {
    var active = null;

    function open(card, startText, dock) {
      if (active) {
        if (active.card === card && active.source === startText) active.focus();
        else active.requestClose(function () { open(card, startText, dock); });
        return;
      }
      var original = card.readShareSource().text;
      var base = startText === undefined ? original : startText;
      var overlay = node('div', 'mms-editor');
      overlay.dataset.diagramTheme = app.config.theme === 'follow' ? '' : app.config.theme;
      overlay.setAttribute('data-mms-overlay', '');
      overlay.setAttribute('role', dock ? 'region' : 'dialog');
      if (dock) {
        overlay.classList.add('mms-editor-docked');
        overlay.setAttribute('data-mms-docked', '');
      } else overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', '编辑 Mermaid 副本');
      var previous = doc.activeElement;
      var previousOverflow = doc.body.style.overflow;
      if (!dock) doc.body.style.overflow = 'hidden';
      var shell = node('div', 'mms-editor-shell');
      var header = node('header', 'mms-editor-header');
      var body = node('div', 'mms-editor-body');
      var tools = node('div', 'mms-editor-tools');
      var tabs = node('div', 'mms-editor-tabs');
      var input = node('textarea', 'mms-editor-input');
      input.value = base;
      input.spellcheck = false;
      input.setAttribute('aria-label', 'Mermaid 修改稿');
      var draft = MMS.editorInput.create(input);
      var preview = node('div', 'mms-editor-preview mms-vp');
      preview.tabIndex = 0;
      preview.setAttribute('aria-label', '修改稿预览');
      var stage = node('div', 'mms-stage');
      preview.append(stage);
      var separator = node('div', 'mms-editor-separator');
      separator.setAttribute('role', 'separator');
      separator.setAttribute('aria-orientation', 'vertical');
      separator.setAttribute('aria-label', '调整编辑区宽度');
      separator.tabIndex = 0;
      var status = node('p', 'mms-editor-status');
      status.setAttribute('role', 'status');
      var sourceStatus = node('p', 'mms-editor-origin');
      sourceStatus.setAttribute('role', 'status');
      var shareStatus = node('div', 'mms-status mms-share-status');
      shareStatus.setAttribute('role', 'status');
      var events = new AbortController();
      var revision = 0, lastGood = -1, timer, ticket, composing = false, slow = 0;
      var closed = false, confirm = null;
      var afterClose = null;
      var previewSource = '', previewUndo = null, previewPalette = '', previewColors = false;
      function useColors() {
        return card.state.manualColors ? card.state.colorsOn : app.config.autoColors !== false;
      }
      function recolor() {
        var svg = stage.firstElementChild;
        if (!svg || !MMS.palette.isFlow(previewSource)) return;
        var enabled = useColors(), theme = app.theme();
        var key = MMS.palette.key(app.config.flowPalette, theme);
        if (previewPalette === key && previewColors === enabled) return;
        if (previewUndo) previewUndo();
        previewUndo = null;
        previewPalette = key; previewColors = enabled;
        if (enabled) {
          try { previewUndo = MMS.flowInternals.paintFlow(svg, previewSource, theme === 'dark', app.config.flowPalette); }
          catch (error) { share.flash('已保留原图配色'); }
        }
        share.invalidate();
      }
      function setPreview(svg, source) {
        previewUndo = null; previewPalette = ''; previewSource = source;
        MMS.normalizeInjectedSize(svg);
        stage.replaceChildren(svg);
        recolor();
      }
      var scaleLabel = node('span', 'mms-editor-scale', '100%');
      var viewport = MMS.createViewport({ viewport: preview, stage: stage, alwaysZoom: true,
        fitUpscale: true, fitPadding: 12, onScale: function (scale) {
          scaleLabel.textContent = Math.round(scale * 100) + '%';
        } });
      var share = MMS.createShare({
        exporter: app.exporter, logger: app.logger, root: shell, status: shareStatus,
        getSvg: function () { return !ticket && lastGood === revision ? stage.firstElementChild : null; },
        getHash: function () { return null; },
        readSource: function () { return { text: input.value }; },
        copiedLabel: '已复制修改稿',
        exportOnly: true,
        actions: [{ label: '下载 .mmd', run: download }]
      });

      function on(target, name, fn, extra) {
        target.addEventListener(name, fn, { ...extra, signal: events.signal });
      }

      function button(label, action) {
        var control = node('button', 'mms-btn', label);
        control.type = 'button';
        on(control, 'click', action);
        return control;
      }

      var more = MMS.createShare({
        root: shell, status: shareStatus, exporter: {}, menuTitle: '更多',
        actions: [{ label: '恢复初始稿', enabled: function () { return input.value !== base; },
          run: function () { requestClose(null, true); } }]
      });
      var live = node('input');
      live.type = 'checkbox';
      live.checked = true;
      var liveLabel = node('label');
      liveLabel.append(live, '实时预览');
      var editTab = button('编辑', function () { tab('edit'); input.focus(); });
      var previewTab = button('预览', function () { tab('preview'); preview.focus(); });
      function tab(value) {
        draft.dismiss();
        body.dataset.tab = value;
        editTab.setAttribute('aria-pressed', String(value === 'edit'));
        previewTab.setAttribute('aria-pressed', String(value === 'preview'));
        tools.dataset.tab = value;
        if (value === 'preview' && viewport.state().mode !== 'custom') viewport.fitPage();
      }
      tab('edit');
      tabs.append(editTab, previewTab);
      var modified = node('span', 'mms-editor-modified', '已修改');
      modified.hidden = true;
      var title = MMS.directory.titleOf(original, 1).title;
      header.append(button(dock ? '返回图表' : '关闭', requestClose),
        node('strong', '', title), modified, node('span', '', '修改仅保存在当前标签页，关闭后会丢失'));
      var update = button('立即预览', function () { render(true); });
      var fit = button('适应全图', function () { viewport.fitPage(); });
      fit.classList.add('mms-editor-fit');
      var zoom = node('div', 'mms-editor-zoom mms-editor-fit');
      var minus = button('−', function () { viewport.zoomBy(1 / 1.25); });
      var plus = button('+', function () { viewport.zoomBy(1.25); });
      minus.setAttribute('aria-label', '缩小预览');
      plus.setAttribute('aria-label', '放大预览');
      var actual = button('原始大小', function () { viewport.reset100(); });
      zoom.append(minus, scaleLabel, plus, actual);
      update.classList.add('mms-editor-update');
      var copy = button('复制修改稿', share.copySource);
      tools.append(liveLabel, update, fit, zoom, copy, share.trigger, more.trigger);
      var jump = button('定位原文', function () {
        tab('edit');
        input.focus();
        var offset = input.value.split('\n').slice(0, jump.line - 1).join('\n').length;
        if (jump.line > 1) offset += 1;
        input.setSelectionRange(offset, input.value.indexOf('\n', offset) < 0
          ? input.value.length : input.value.indexOf('\n', offset));
      });
      jump.hidden = true;
      var retry = button('重试', function () { render(true); });
      retry.hidden = true;
      var reset = button('重置渲染器', function () { app.resetRenderer(); render(true); });
      reset.hidden = true;
      var diagnostics = button('导出日志', function () {
        try { app.exporter.exportLogs(); share.flash('已发起日志下载'); }
        catch (error) { share.flash('日志导出失败，请重试'); }
      });
      diagnostics.hidden = true;
      status.textContent = '等待更新';
      body.append(draft.root, separator, preview);
      shell.append(header, sourceStatus, tabs, tools, status, jump, retry, reset, diagnostics, body, shareStatus);
      overlay.append(shell);
      (dock ? dock.mount : doc.body).append(overlay);

      function download() {
        try {
          app.exporter.downloadSource(input.value);
          share.flash('已发起 .mmd 下载');
          return true;
        } catch (error) {
          share.flash('下载失败，请重试');
          return false;
        }
      }

      function cancel() {
        clearTimeout(timer);
        if (ticket) ticket.cancel();
        ticket = null;
      }

      function changed() {
        draft.refresh();
        modified.hidden = input.value === base;
        revision += 1;
        lastGood = -1;
        cancel();
        share.invalidate();
        queueLive();
      }

      function pending(message) {
        jump.hidden = retry.hidden = reset.hidden = diagnostics.hidden = true;
        draft.markError(0);
        var text = (stage.firstElementChild ? '上次成功预览 · ' : '') + message;
        if (status.textContent !== text) status.textContent = text;
      }

      function queueLive() {
        clearTimeout(timer);
        if (composing) { pending('等待更新'); return; }
        if (app.isHeavyPreview(input.value)) {
          live.checked = false;
          tools.dataset.manual = 'true';
          pending('图表较大，使用 Ctrl/⌘+Enter 预览');
        } else if (live.checked) {
          pending('等待更新');
          timer = setTimeout(function () { render(false); }, 500);
        } else pending('等待手动预览（Ctrl/⌘+Enter）');
      }

      function render(manual) {
        if (composing || closed) return;
        cancel();
        var at = revision;
        pending('预览排队中');
        ticket = app.preview(card, input.value, manual);
        share.invalidate();
        var current = ticket;
        current.promise.then(function (result) {
          if (closed || at !== revision || ticket !== current) return;
          ticket = null;
          if (!manual) slow = result.ms >= 500 ? slow + 1 : 0;
          if (slow >= 2) { live.checked = false; tools.dataset.manual = 'true'; }
          if (!result.svg) {
            lastGood = -1;
            var location = result.location;
            jump.hidden = !(location && location.original);
            if (!jump.hidden) jump.line = location.line;
            draft.markError(location && location.original ? location.line : 0);
            retry.hidden = result.error !== '预览超时';
            reset.hidden = diagnostics.hidden = !result.error.includes('重置渲染器');
            var detail = location ? (location.original ? '原文' : '渲染输入') + '第 ' + location.line + ' 行：' : '';
            status.textContent = detail + result.error + (stage.firstElementChild ? ' · 显示上次成功预览' : '');
            share.refresh();
            return;
          }
          var view = viewport.snapshot();
          var mode = viewport.state().mode;
          setPreview(result.svg, result.source || input.value);
          viewport.releaseContent();
          var updated = viewport.snapshot();
          if (mode === 'custom' && view.vw && view.vh && updated.vw && updated.vh && view.w && view.h &&
              Math.abs(updated.w / view.w - 1) < 0.15 && Math.abs(updated.h / view.h - 1) < 0.15) {
            viewport.centerOn((view.vw / 2 - view.x) / view.s, (view.vh / 2 - view.y) / view.s, view.s);
          } else viewport.fitPage();
          lastGood = at;
          status.textContent = slow >= 2 ? '预览已更新 · 已切换到手动预览' : '预览已更新';
          share.refresh();
        });
      }

      function close(restoreFocus) {
        closed = true;
        active = null;
        events.abort();
        draft.dispose();
        cancel();
        unsubscribe();
        unsubscribePreferences();
        share.dispose();
        more.dispose();
        viewport.dispose();
        overlay.remove();
        if (!dock) doc.body.style.overflow = previousOverflow;
        else dock.onClose();
        if (restoreFocus === false) return;
        if (afterClose) { afterClose(); return; }
        if (dock) return;
        if (previous && previous.isConnected) previous.focus();
        else if (!dock && card.el.isConnected) card.el.querySelector('.mms-float button')?.focus();
      }

      function continueEditing() {
        confirm.remove();
        confirm = null;
        afterClose = null;
        shell.inert = false;
        tab('edit');
        input.focus();
      }

      function requestClose(next, restore) {
        if (confirm) return;
        afterClose = typeof next === 'function' ? next : null;
        if (input.value === base) { if (!restore) close(); return; }
        var restoring = !!restore;
        share.dismiss(false);
        more.dismiss(false);
        confirm = node('section', 'mms-editor-confirm');
        confirm.setAttribute('role', 'alertdialog');
        confirm.setAttribute('aria-label', restoring ? '恢复初始稿' : '保留修改稿');
        var keep = button('继续编辑', continueEditing);
        var feedback = node('p');
        feedback.setAttribute('role', 'status');
        var requested = false;
        var save = button('下载并关闭', function () {
          if (requested) { close(); return; }
          if (!download()) { feedback.textContent = '下载失败，请重试'; return; }
          requested = true;
          feedback.textContent = '下载请求已发起。确认保存后关闭。';
          save.textContent = '确认关闭';
        });
        confirm.append(node('strong', '', restoring ? '恢复初始稿会丢失当前修改' : '修改仅保存在当前标签页，关闭后会丢失'),
          feedback, keep);
        if (restoring) {
          confirm.append(button('确认恢复', function () {
            continueEditing();
            tab('edit');
            input.focus();
            input.select();
            if (!doc.execCommand('insertText', false, base) || input.value !== base) {
              input.value = base;
              changed();
            }
          }));
        } else confirm.append(save, button('放弃修改', close));
        shell.inert = true;
        overlay.append(confirm);
        keep.focus();
      }

      function resize(percent) {
        var value = Math.max(25, Math.min(75, percent));
        body.style.setProperty('--mms-editor-split', value + '%');
        separator.setAttribute('aria-valuenow', String(Math.round(value)));
      }

      resize(45);
      on(separator, 'pointerdown', function (event) {
        if (event.button === 0) separator.setPointerCapture(event.pointerId);
      });
      on(separator, 'pointermove', function (event) {
        if (!separator.hasPointerCapture(event.pointerId)) return;
        var box = body.getBoundingClientRect();
        resize((event.clientX - box.left) * 100 / box.width);
      });
      on(separator, 'keydown', function (event) {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        resize(Number(separator.getAttribute('aria-valuenow')) + (event.key === 'ArrowLeft' ? -3 : 3));
      });
      on(input, 'compositionstart', function () { composing = true; changed(); });
      on(input, 'compositionend', function () { composing = false; changed(); });
      on(input, 'input', changed);
      on(live, 'change', function () {
        if (!live.checked) cancel();
        tools.dataset.manual = String(!live.checked);
        queueLive();
      });
      if (!dock) on(doc, 'focusin', function (event) {
        if (!overlay.contains(event.target)) (confirm ? confirm.querySelector('button') : input).focus();
      }, { capture: true });
      on(dock ? overlay : doc, 'keydown', function (event) {
        if (event.isComposing || composing || event.keyCode === 229) return;
        if (draft.handleKey(event)) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopImmediatePropagation();
          if (share.dismiss(true) || more.dismiss(true)) return;
          if (confirm) continueEditing();
          else requestClose();
        } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !confirm) {
          event.preventDefault();
          event.stopPropagation();
          render(true);
        } else if (event.key === 'Tab' && (!dock || confirm)) {
          var focusables = Array.from((confirm || shell).querySelectorAll('button,input,textarea,select,[tabindex="0"]'))
            .filter(function (element) { return !element.disabled && element.getClientRects().length; });
          var first = focusables[0];
          var last = focusables.at(-1);
          if (event.shiftKey && event.target === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && event.target === last) { event.preventDefault(); first.focus(); }
        }
      }, { capture: true });

      var unsubscribe = card.subscribe(function (reason) {
        if (reason === 'dispose' || card.readShareSource().text !== original) {
          sourceStatus.textContent = '原消息已更新或移除，仍可保存当前副本。';
        }
      });
      var unsubscribePreferences = app.preferences.subscribe(function (changedPrefs) {
        if (changedPrefs.includes('flowPalette') || changedPrefs.includes('autoColors')) recolor();
        if (changedPrefs.includes('theme') || changedPrefs.includes('fontSize')) {
          overlay.dataset.diagramTheme = app.config.theme === 'follow' ? '' : app.config.theme;
          changed();
        }
      });
      active = { card: card, source: startText, focus: function () {
        (confirm ? confirm.querySelector('button') : body.dataset.tab === 'preview' ? preview : input).focus();
      },
        close: close, requestClose: requestClose };
      var svg = startText === undefined && !card.readShareSource().fragment && card.getSvg();
      if (svg) {
        var initial = card.cloneUncolored ? card.cloneUncolored() : app.sanitizer.clone(svg);
        MMS.diagram.clearMarks(initial);
        setPreview(initial, card.source || original);
        lastGood = revision;
        status.textContent = card.state.vertical ? '当前图表 · 使用纵排' : '当前图表';
        viewport.fitPage();
      } else queueLive();
      share.refresh();
      input.focus();
    }

    return { open: open, isOpen: function () { return !!active; },
      requestClose: function (next) { if (active) active.requestClose(next); },
      dispose: function () { if (active) active.close(false); } };
  }

  function node(tag, name, text) {
    var element = doc.createElement(tag);
    if (name) element.className = name;
    if (text) element.textContent = text;
    return element;
  }

  MMS.createEditor = createEditor;
})(globalThis);
