/* ── share.js — shared card and fullscreen export controls ──────────────── */
(function (g) {
  'use strict';
  var MMS = g.__MMS__ || (g.__MMS__ = {});
  var closeActivePopup;
  var messages = {
    size: '图片尺寸超出上限，请选择较小倍率或下载 SVG',
    fonts: '字体尚未就绪，请重试',
    busy: '正在处理另一张图片，请稍后重试',
    decode: '无法生成图片，可下载 SVG',
    canvas: '无法读取画布，可下载 SVG',
    encode: '无法编码 PNG，可下载 SVG',
    'html-labels': '此图使用 HTML 标签，请下载 SVG 以保留文字'
  };

  // Release focus and input immediately. Only the visual layer survives the close.
  MMS.fadeOut = function (element, duration, remove) {
    var media = g.matchMedia('(prefers-reduced-motion: reduce)');
    if (media.matches) { remove(); return null; }
    var animation = element.animate([{ opacity: g.getComputedStyle(element).opacity }, { opacity: 0 }],
      { duration: duration, easing: 'cubic-bezier(.4,0,1,1)' });
    // A background Electron window can suspend animation frames.
    var timer = setTimeout(finish, duration + 50);
    function finish() {
      clearTimeout(timer);
      media.removeEventListener('change', finish);
      animation.onfinish = null;
      animation.cancel();
      remove();
    }
    media.addEventListener('change', finish);
    animation.onfinish = finish;
    return finish;
  };

  function createShare(options) {
    var doc = g.document;
    var exporter = options.exporter;
    var log = options.logger || MMS.noopLogger;
    var popup;
    var leaving;
    var mode;
    var task;
    var confirmTimer;
    var statusTimer;
    var opener;
    var revision = 0;
    var disposed = false;
    var status = options.status;
    var canCopyImage = !!(exporter.canCopyImage && exporter.canCopyImage());
    var imageButton = canCopyImage ? iconButton('copyImage', '复制图片', copyImage) : null;
    if (imageButton) imageButton.classList.add('mms-share-image');
    var title = options.menuTitle || (options.exportOnly ? '导出' : '导出与复制');
    var trigger = iconButton(options.menuTitle ? 'more' : 'download', title, function () {
      if (mode === 'menu') dismiss(true);
      else openMenu(false);
    });
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.addEventListener('keydown', function (event) {
      if (!event.isComposing && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault();
        event.stopPropagation();
        openMenu(event.key === 'ArrowUp');
      }
    });

    function node(tag, className, label) {
      var element = doc.createElement(tag);
      if (className) element.className = className;
      if (label) element.textContent = label;
      return element;
    }

    function button(label, action) {
      var element = node('button', 'mms-btn', label);
      element.type = 'button';
      element.addEventListener('click', function (event) {
        event.stopPropagation();
        action(event);
      });
      return element;
    }

    function iconButton(icon, label, action) {
      var element = button('', action);
      element.className += ' mms-btn-icon';
      element.title = label;
      element.setAttribute('aria-label', label);
      element.appendChild(MMS.icons.build(MMS.icons.paths[icon]));
      return element;
    }

    function flash(text) {
      if (disposed) return;
      clearTimeout(statusTimer);
      status.textContent = text;
      status.setAttribute('data-on', '1');
      statusTimer = setTimeout(function () {
        status.removeAttribute('data-on');
        status.textContent = '';
      }, 2000);
    }

    function restoreFocus() {
      var target = opener && opener.getClientRects().length ? opener : trigger;
      if (target.isConnected) target.focus();
    }

    function outside(event) {
      if (!popup.contains(event.target) && !trigger.contains(event.target) &&
          !(imageButton && imageButton.contains(event.target))) dismiss(false);
    }

    function onEscape(event) {
      if (event.isComposing || event.keyCode === 229 || event.key !== 'Escape' || !dismiss(true)) return;
      event.preventDefault();
      event.stopPropagation();
    }

    function dismiss(focus) {
      if (leaving) leaving();
      if (!popup && !task) return false;
      revision += 1;
      if (task) task.abort();
      task = null;
      clearTimeout(confirmTimer);
      if (popup) {
        if (closeActivePopup === dismiss) closeActivePopup = null;
        doc.removeEventListener('pointerdown', outside, true);
        doc.removeEventListener('keydown', onEscape, true);
        g.removeEventListener('resize', reposition);
        doc.removeEventListener('scroll', reposition, true);
        var old = popup;
        old.inert = true;
        old.removeAttribute('role');
        old.style.pointerEvents = 'none';
        old.classList.remove('mms-share-panel');
        old.classList.add('mms-share-leaving');
        if (disposed || !old.animate) old.remove();
        else leaving = MMS.fadeOut(old, 80, function () { old.remove(); leaving = null; });
        popup = null;
      }
      mode = null;
      trigger.setAttribute('aria-expanded', 'false');
      if (focus) restoreFocus();
      return true;
    }

    function reposition() {
      if (!popup || !popup.showPopover) return;
      var bounds = (opener && opener.getClientRects().length ? opener : trigger).getBoundingClientRect();
      var left = Math.max(8, Math.min(bounds.right - popup.offsetWidth, g.innerWidth - popup.offsetWidth - 8));
      var top = bounds.bottom + 5;
      if (top + popup.offsetHeight > g.innerHeight - 8 && bounds.top > popup.offsetHeight + 8) {
        top = bounds.top - popup.offsetHeight - 5;
      }
      popup.style.left = left + 'px';
      popup.style.top = Math.max(8, Math.min(top, g.innerHeight - popup.offsetHeight - 8)) + 'px';
    }

    function panel(kind, role, label, anchor) {
      if (leaving) leaving();
      if (closeActivePopup) closeActivePopup(false);
      closeActivePopup = dismiss;
      revision += 1;
      mode = kind;
      opener = anchor || trigger;
      popup = node('div', 'mms-share-panel');
      popup.setAttribute('role', role);
      popup.setAttribute('aria-label', label);
      if (popup.showPopover) popup.setAttribute('popover', 'manual');
      options.root.appendChild(popup);
      if (popup.showPopover) popup.showPopover();
      doc.addEventListener('pointerdown', outside, true);
      doc.addEventListener('keydown', onEscape, true);
      g.addEventListener('resize', reposition);
      doc.addEventListener('scroll', reposition, true);
      return popup;
    }

    function openMenu(last) {
      if (task) return;
      var menu = panel('menu', 'menu', title);
      var menuItems = [];
      function item(label, enabled, action) {
        var entry = button(label, action);
        entry.setAttribute('role', 'menuitem');
        entry.setAttribute('aria-disabled', String(!enabled));
        entry.disabled = !enabled;
        entry.tabIndex = -1;
        menu.appendChild(entry);
        if (enabled) menuItems.push(entry);
        return entry;
      }
      var actions = typeof options.actions === 'function' ? options.actions() : options.actions || [];
      actions.forEach(function (action) {
        var entry = item(action.label, !action.enabled || action.enabled(), function () {
          dismiss(true);
          action.run();
        });
        if (action.pressed) entry.setAttribute('aria-pressed', 'true');
      });
      if (!options.menuTitle) {
        var svg = options.getSvg();
        var pngFirst = exporter.pngEnabled && exporter.defaultFormat && exporter.defaultFormat() === 'png' &&
          !exporter.pngUnavailableReason(svg);
        if (!pngFirst) item('下载 SVG', !!svg, downloadSvg);
        if (!svg) menu.appendChild(node('p', 'mms-share-note', options.exportOnly
          ? '请先更新预览并修正错误' : '图表尚未渲染完成'));
        if (exporter.pngEnabled) {
          var unavailable = exporter.pngUnavailableReason(svg);
          var png = item('下载 PNG…', !unavailable, function () { openPngOptions(); });
          if (pngFirst) item('下载 SVG', !!svg, downloadSvg);
          var copy = item('复制图片', !unavailable && canCopyImage, function () { copyImage(); });
          if (messages[unavailable]) {
            png.title = copy.title = messages[unavailable];
            menu.appendChild(node('p', 'mms-share-note', messages[unavailable]));
          }
        }
        if (!options.exportOnly) {
          var source = options.readSource();
          item(source.fragment ? '复制当前片段' : '复制原始源码', !!source.text, copySource);
        }
      }
      menu.addEventListener('keydown', function (event) {
        if (event.isComposing) return;
        if (event.key === 'Tab') {
          dismiss(true);
          return;
        }
        var index = menuItems.indexOf(doc.activeElement);
        if (event.key === 'ArrowDown') index += 1;
        else if (event.key === 'ArrowUp') index -= 1;
        else if (event.key === 'Home') index = 0;
        else if (event.key === 'End') index = menuItems.length - 1;
        else return;
        event.preventDefault();
        event.stopPropagation();
        if (menuItems.length) menuItems[(index + menuItems.length) % menuItems.length].focus();
      });
      trigger.setAttribute('aria-expanded', 'true');
      reposition();
      if (menuItems.length) menuItems[last ? menuItems.length - 1 : 0].focus();
    }

    async function downloadSvg() {
      var svg = options.getSvg();
      var current = revision + 1;
      dismiss(true);
      if (!svg) return;
      try {
        await exporter.exportVector(svg, options.getHash());
        if (current === revision) flash('已发起 SVG 下载');
      } catch (error) {
        if (current === revision) flash('SVG 导出失败，请重试');
      }
    }

    function showSource(text) {
      var box = panel('source', 'dialog', '手动复制源码', opener);
      box.appendChild(node('p', '', '无法访问剪贴板，请手动复制源码。'));
      var input = node('textarea');
      input.readOnly = true;
      input.value = text;
      input.setAttribute('aria-label', 'Mermaid 源码');
      box.appendChild(input);
      box.appendChild(button('关闭', function () { dismiss(true); }));
      reposition();
      input.focus();
      input.select();
    }

    function note(action, start, category) {
      if (log) log.debug('share.' + action, '图表分享操作', {
        category: category, ms: Math.round(g.performance.now() - start)
      });
    }

    async function copySource(event) {
      if (event && event.currentTarget && !popup) opener = event.currentTarget;
      var text = options.readSource().text;
      dismiss(true);
      if (!text) return;
      var current = revision;
      var start = g.performance.now();
      try {
        await g.navigator.clipboard.writeText(text);
        note('source', start, 'ok');
        if (current === revision && !disposed && options.root.isConnected) flash(options.copiedLabel || '已复制源码');
      } catch (error) {
        note('source', start, 'clipboard');
        if (current === revision && !disposed && options.root.isConnected) showSource(text);
      }
    }

    function openPngOptions(preferences, copy) {
      var svg = options.getSvg();
      if (!exporter.pngEnabled || exporter.pngUnavailableReason(svg)) return;
      var size = MMS.exportInternals.snapshotSize(svg);
      var title = copy ? '复制图片' : '下载 PNG';
      var box = panel('options', 'dialog', title);
      var settings = preferences || exporter.imagePreferences;
      box.appendChild(node('strong', '', title));
      box.appendChild(node('p', '', size ? '原始尺寸 ' + Math.ceil(size.width) + ' × ' + Math.ceil(size.height) : '图表没有有效尺寸'));
      var scale = select(box, '倍率', [[1, '1×'], [2, '2×'], [3, '3×']], settings.scale);
      var background = select(box, '背景', [['diagram', '跟随图表背景'], ['transparent', '透明'], ['white', '白底']], settings.background);
      var detail = node('p');
      detail.setAttribute('aria-live', 'polite');
      box.appendChild(detail);
      var warning = node('p', '', '深色图表的浅色文字在白底上可能难以辨认。');
      box.appendChild(warning);
      var confirm = button(copy ? '生成并复制' : '生成并下载', function () {
        var settings = { scale: Number(scale.value), background: background.value };
        if (!MMS.exportInternals.pngDimensions(size, settings.scale)) return;
        exporter.imagePreferences = settings;
        generate(settings, copy);
      });
      box.appendChild(confirm);
      box.appendChild(button('取消', function () { dismiss(true); }));
      function update() {
        var output = MMS.exportInternals.pngDimensions(size, Number(scale.value));
        var highest = [3, 2, 1].find(function (value) { return MMS.exportInternals.pngDimensions(size, value); });
        detail.textContent = output ? '输出尺寸 ' + output.width + ' × ' + output.height + ' px' :
          highest ? '超出图片尺寸上限，请手动选择 ' + highest + '× 或更低倍率。' : '图表超出图片尺寸上限，请下载 SVG。';
        var theme = options.root.closest && options.root.closest('[data-diagram-theme]')?.dataset.diagramTheme;
        warning.hidden = background.value !== 'white' || (theme ? theme !== 'dark' : !MMS.theme.bodyIsDark());
        confirm.disabled = !output;
        reposition();
      }
      scale.addEventListener('change', update);
      background.addEventListener('change', update);
      update();
      scale.focus();
    }

    function select(box, label, entries, value) {
      var row = node('label', '', label);
      var control = node('select');
      entries.forEach(function (entry) {
        var option = node('option', '', entry[1]);
        option.value = String(entry[0]);
        control.appendChild(option);
      });
      control.value = String(value);
      row.appendChild(control);
      box.appendChild(row);
      return control;
    }

    function copyImage(event) {
      if (!canCopyImage || !options.getSvg() || task) return;
      var unavailable = exporter.pngUnavailableReason(options.getSvg());
      if (unavailable) {
        flash(messages[unavailable]);
        return;
      }
      var settings = exporter.imagePreferences;
      if (!MMS.exportInternals.pngDimensions(MMS.exportInternals.snapshotSize(options.getSvg()), settings.scale)) {
        openPngOptions(settings, true);
        return;
      }
      generate(settings, true, event && event.currentTarget === imageButton ? imageButton : trigger);
    }

    function drawBackground(preferences) {
      if (preferences.background === 'transparent') return '';
      if (preferences.background === 'white') return '#fff';
      var style = g.getComputedStyle(options.root);
      var value = style.getPropertyValue('--mms-diagram-bg').trim() || style.getPropertyValue('--dsw-alias-bg-base').trim();
      return value || (MMS.theme.bodyIsDark() ? '#181818' : '#fff');
    }

    async function generate(settings, copy, anchor) {
      var svg = options.getSvg();
      if (!svg || task) return;
      if (exporter.isImageBusy()) {
        dismiss(true);
        flash(messages.busy);
        return;
      }
      var box = panel('busy', 'dialog', copy ? '复制图片' : '生成 PNG', anchor);
      var progress = node('p', '', copy ? '正在复制…' : '生成中…');
      progress.setAttribute('role', 'status');
      box.appendChild(progress);
      var cancel = button('取消等待', function () {
        dismiss(true);
        flash('已取消等待');
      });
      box.appendChild(cancel);
      reposition();
      cancel.focus();
      task = new g.AbortController();
      var current = revision;
      var hash = options.getHash();
      var start = g.performance.now();
      var clipboard = copy ? g.navigator.clipboard : null;
      var png = exporter.makePng(svg, settings, drawBackground(settings), task.signal);
      var write;
      if (clipboard) {
        try {
          var item = new g.ClipboardItem({ 'image/png': png });
          write = Promise.resolve(clipboard.write([item]));
          write.catch(function () {});
          progress.textContent = '正在复制… 取消等待无法撤回已提交的写入。';
        } catch (error) {
          // A host may require a Blob that is already available on the gesture.
          if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
            write = Promise.reject(error);
            write.catch(function () {});
          }
        }
      }
      try {
        var blob = await png;
        if (current !== revision) return;
        if (write) {
          try {
            await write;
          } catch (error) {
            if (current !== revision) return;
            if (error.name === 'NotSupportedError' || error.name === 'TypeError') {
              confirmCopy(blob, anchor);
              return;
            }
            throw error;
          }
        } else if (copy) {
          confirmCopy(blob, anchor);
          return;
        } else {
          exporter.downloadPng(blob, hash);
        }
        note(copy ? 'image' : 'png', start, 'ok');
        if (current === revision) {
          dismiss(true);
          flash(copy ? '已复制图片' : '已发起下载');
        }
      } catch (error) {
        if (current !== revision) return;
        dismiss(true);
        var message = messages[error.code];
        if (copy && !message) {
          note('image', start, 'clipboard');
          flash('无法访问剪贴板，可下载 PNG');
        } else flash(message || 'PNG 下载失败，可下载 SVG');
      } finally {
        if (current === revision) task = null;
      }
    }

    function confirmCopy(blob, anchor) {
      var box = panel('confirm', 'dialog', '确认复制图片', anchor);
      var start = g.performance.now();
      var current = revision;
      var write = button('点击写入剪贴板', async function () {
        write.disabled = true;
        clearTimeout(confirmTimer);
        var value = blob;
        blob = null;
        try {
          await g.navigator.clipboard.write([new g.ClipboardItem({ 'image/png': value })]);
          note('image', start, 'ok');
          if (current === revision) {
            dismiss(true);
            flash('已复制图片');
          }
        } catch (error) {
          note('image', start, 'clipboard');
          if (current === revision) {
            dismiss(true);
            flash('无法访问剪贴板，可下载 PNG');
          }
        }
      });
      box.appendChild(write);
      box.appendChild(button('取消', function () { dismiss(true); }));
      reposition();
      write.focus();
      confirmTimer = setTimeout(function () {
        dismiss(box.contains(doc.activeElement));
        flash('图片已过期，请重新复制');
      }, MMS.CONFIG.IMAGE_CONFIRM_TIMEOUT_MS);
    }

    function syncImageButton() {
      if (!imageButton) return;
      var reason = exporter.pngUnavailableReason(options.getSvg());
      imageButton.disabled = !!reason;
      imageButton.title = messages[reason] || '复制图片';
    }

    return {
      flash: flash,
      copySource: copySource,
      trigger: trigger,
      imageButton: imageButton,
      dismiss: dismiss,
      refresh: function () {
        var focused = popup && popup.contains(doc.activeElement);
        if (mode === 'menu') {
          if (focused) openMenu(false);
          else dismiss(false);
        } else if (mode && mode !== 'source') dismiss(focused);
        syncImageButton();
      },
      invalidate: function () {
        revision += 1;
        dismiss(popup && popup.contains(doc.activeElement));
      },
      dispose: function () {
        disposed = true;
        revision += 1;
        dismiss(false);
        clearTimeout(statusTimer);
      }
    };
  }

  // Keep the original controls in place so their state and actions stay shared.
  MMS.toolbarActions = function (buttons, controller) {
    var actions = buttons.filter(function (button) {
      return !button.hidden && button.classList.contains('mms-folded');
    }).map(function (button) {
      return {
        label: button.title, pressed: button.getAttribute('aria-pressed') === 'true',
        enabled: function () { return !button.disabled; },
        run: function () { button.click(); }
      };
    });
    actions.push({ label: '回到 100%', enabled: function () { return !buttons[2].disabled; },
      run: function () { controller.reset100(); } });
    return actions;
  };

  MMS.observeToolbar = function (root, bar, more, controls) {
    var frame = 0;
    var observer;
    var groups = [[controls.image], [controls.colors], [controls.layout], controls.zoom];
    var buttons = groups.flat().filter(Boolean);
    function refresh() {
      if (!root.clientWidth) return;
      var width = root.clientWidth;
      var size = parseFloat(g.getComputedStyle(more.trigger).width);
      var available = width - (controls.fullscreen ? 48 : 24);
      var total = 0;
      var active = g.document.activeElement;
      var widths = new Map();
      Array.from(bar.children).forEach(function (button) {
        if (button.hidden || button.classList.contains('mms-float-note')) return;
        var amount = (button.tagName === 'INPUT' ? 64 : size) + 4;
        widths.set(button, amount);
        total += amount;
      });
      var folded = new Set();
      groups.forEach(function (group) {
        if (total <= available && (width >= 360 || group !== controls.zoom)) return;
        group.forEach(function (button) {
          if (!widths.has(button)) return;
          folded.add(button);
          total -= widths.get(button);
        });
      });
      buttons.forEach(function (button) {
        button.classList.toggle('mms-folded', folded.has(button));
      });
      if (folded.has(active)) more.trigger.focus();
    }
    if (g.ResizeObserver) {
      observer = new g.ResizeObserver(function () {
        if (!frame) frame = g.requestAnimationFrame(function () { frame = 0; refresh(); });
      });
      observer.observe(root);
      observer.observe(bar);
    }
    refresh();
    return { refresh: refresh, dispose: function () {
      if (observer) observer.disconnect();
      if (frame) g.cancelAnimationFrame(frame);
    } };
  };

  MMS.createShare = createShare;
})(typeof globalThis !== 'undefined' ? globalThis : this);
