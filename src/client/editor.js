/* Kept in memory for the lifetime of one editor dialog. */
(function (g) {
  'use strict';
  var MMS = g.__MMS__;
  var doc = g.document;

  function createEditor(app) {
    var active = null;

    function open(card, startText, dock) {
      if (active) { active.focus(); return; }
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
      var viewport = MMS.createViewport({ viewport: preview, stage: stage, alwaysZoom: true });
      var share = MMS.createShare({
        exporter: app.exporter, logger: app.logger, root: shell, status: shareStatus,
        getSvg: function () { return !ticket && lastGood === revision ? stage.firstElementChild : null; },
        getHash: function () { return null; },
        readSource: function () { return { text: input.value }; },
        sourceLabel: '复制修改稿'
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

      var live = node('input');
      live.type = 'checkbox';
      live.checked = true;
      var liveLabel = node('label');
      liveLabel.append(live, '实时预览');
      var editTab = button('编辑', function () { tab('edit'); input.focus(); });
      var previewTab = button('预览', function () { tab('preview'); preview.focus(); });
      function tab(value) {
        body.dataset.tab = value;
        editTab.setAttribute('aria-pressed', String(value === 'edit'));
        previewTab.setAttribute('aria-pressed', String(value === 'preview'));
      }
      tab('edit');
      tabs.append(editTab, previewTab);
      header.append(node('strong', '', '编辑 Mermaid 副本'),
        node('span', '', dock ? '修改仅保留在此标签页。' : '本地副本，原消息保持不变。关闭窗口会清除内存稿。'),
        button(dock ? '返回图表' : '关闭', requestClose));
      tools.append(liveLabel, button('立即预览', function () { render(true); }),
        button('适应', function () { viewport.fitPage(); }),
        button('恢复初始稿', function () {
          if (input.value === base) return;
          input.focus();
          input.setSelectionRange(0, input.value.length);
          if (!doc.execCommand('insertText', false, base) || input.value !== base) {
            input.value = base;
            changed();
          }
        }), button('复制修改稿', function () { share.copySource(); }),
        button('下载 .mmd', download), share.trigger);
      if (share.imageButton) tools.append(share.imageButton);
      status.textContent = '等待更新';
      body.append(input, separator, preview);
      shell.append(header, sourceStatus, tools, tabs, status, body, shareStatus);
      overlay.append(shell);
      (dock ? dock.mount : doc.body).append(overlay);

      function download() {
        try {
          app.exporter.downloadSource(input.value);
          status.textContent = '已发起 .mmd 下载';
          return true;
        } catch (error) {
          status.textContent = '下载失败，请重试';
          return false;
        }
      }

      function cancel() {
        clearTimeout(timer);
        if (ticket) ticket.cancel();
        ticket = null;
      }

      function changed() {
        revision += 1;
        cancel();
        share.invalidate();
        queueLive();
      }

      function queueLive() {
        clearTimeout(timer);
        if (composing) return;
        if (app.isHeavyPreview(input.value)) {
          live.checked = false;
          status.textContent = '图表较大，使用 Ctrl/⌘+Enter 预览';
        } else if (live.checked) {
          status.textContent = '等待更新';
          timer = setTimeout(function () { render(false); }, 500);
        } else status.textContent = '等待手动预览（Ctrl/⌘+Enter）';
      }

      function render(manual) {
        if (composing || closed) return;
        cancel();
        var at = revision;
        status.textContent = '预览排队中';
        ticket = app.preview(card, input.value, manual);
        share.invalidate();
        var current = ticket;
        current.promise.then(function (result) {
          if (closed || at !== revision || ticket !== current) return;
          ticket = null;
          if (!manual) slow = result.ms >= 500 ? slow + 1 : 0;
          if (slow >= 2) live.checked = false;
          if (!result.svg) {
            lastGood = -1;
            var location = result.location;
            var detail = location ? (location.original ? '原文' : '渲染输入') + '第 ' + location.line + ' 行：' : '';
            status.textContent = detail + result.error + (stage.firstElementChild ? ' · 显示上次成功预览' : '');
            share.refresh();
            return;
          }
          var view = viewport.snapshot();
          stage.replaceChildren(result.svg);
          viewport.releaseContent();
          var updated = viewport.snapshot();
          if (view.w && view.h && Math.abs(updated.w / view.w - 1) < 0.15 && Math.abs(updated.h / view.h - 1) < 0.15) {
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
        cancel();
        unsubscribe();
        unsubscribePreferences();
        share.dispose();
        viewport.dispose();
        overlay.remove();
        if (!dock) doc.body.style.overflow = previousOverflow;
        else dock.onClose();
        if (restoreFocus === false) return;
        if (afterClose) { afterClose(); return; }
        if (previous && previous.isConnected) previous.focus();
        else if (!dock && card.el.isConnected) card.el.querySelector('.mms-float button')?.focus();
      }

      function continueEditing() {
        confirm.remove();
        confirm = null;
        afterClose = null;
        shell.inert = false;
        input.focus();
      }

      function requestClose(next) {
        afterClose = typeof next === 'function' ? next : null;
        if (input.value === base) { close(); return; }
        if (confirm) return;
        confirm = node('section', 'mms-editor-confirm');
        confirm.setAttribute('role', 'alertdialog');
        confirm.setAttribute('aria-label', '保留修改稿');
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
        confirm.append(node('strong', '', '修改稿尚未保存'), feedback,
          keep, save, button('放弃修改', close));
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
      on(input, 'compositionstart', function () { composing = true; cancel(); });
      on(input, 'compositionend', function () { composing = false; changed(); });
      on(input, 'input', changed);
      on(live, 'change', function () { if (!live.checked) cancel(); queueLive(); });
      if (!dock) on(doc, 'focusin', function (event) {
        if (!overlay.contains(event.target)) (confirm ? confirm.querySelector('button') : input).focus();
      }, { capture: true });
      on(dock ? overlay : doc, 'keydown', function (event) {
        if (event.isComposing || composing) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopImmediatePropagation();
          if (share.dismiss(true)) return;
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
        if (changedPrefs.includes('theme') || changedPrefs.includes('fontSize')) {
          overlay.dataset.diagramTheme = app.config.theme === 'follow' ? '' : app.config.theme;
          changed();
        }
      });
      active = { focus: function () { (confirm ? confirm.querySelector('button') : input).focus(); },
        close: close, requestClose: requestClose };
      var svg = startText === undefined && !card.readShareSource().fragment && card.getSvg();
      if (svg) {
        var initial = app.sanitizer.clone(svg);
        MMS.diagram.clearMarks(initial);
        stage.append(initial);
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
