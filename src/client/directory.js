/* Current mounted chat flow only. Directory reads the scanner's existing cards. */
(function (g) {
  'use strict';
  var MMS = g.__MMS__;
  var doc = g.document;
  var PAGE = 60;
  var types = { flowchart: '流程图', graph: '流程图', sequenceDiagram: '时序图',
    classDiagram: '类图', stateDiagram: '状态图', erDiagram: '实体关系图', gantt: '甘特图',
    pie: '饼图', mindmap: '思维导图', timeline: '时间线', journey: '旅程图' };
  var statuses = { pending: '待渲染', ready: '已就绪', error: '错误', suspended: '已发现' };

  function titleOf(source, ordinal) {
    var text = String(source || '').slice(0, 6000);
    var kind = /^(?:---[\s\S]*?^---[ \t]*\n)?(?:[ \t]*(?:%%[^\n]*)?\n)*[ \t]*([a-z][a-zA-Z0-9]*)/m.exec(text);
    var key = kind && kind[1];
    var type = Object.keys(types).find(function (name) { return key && key.toLowerCase() === name.toLowerCase(); });
    var label = types[type] || key || 'Mermaid';
    var explicit = /^[ \t]*(?:title[ \t]*:[ \t]*|title[ \t]+|accTitle[ \t]*:[ \t]*)([^\n]+)/im.exec(text);
    var first = type === 'flowchart' || type === 'graph' ? /\b[\p{L}\p{N}_-]+\[\s*"?([^\]"\n]+)"?\s*\]/u.exec(text) : null;
    var title = explicit ? explicit[1].trim().replace(/^["']|["']$/g, '') : first && first[1].trim();
    var chars = Array.from((title || label + ' ' + String(ordinal).padStart(2, '0')).replace(/[\p{Cc}\p{Cf}]/gu, ''));
    return { type: label, title: chars.slice(0, 40).join('') + (chars.length > 40 ? '…' : '') };
  }

  function scopeToken(root) {
    var node = root;
    while (node) {
      for (var attribute of ['data-session-id', 'data-session', 'data-conversation-id']) {
        var value = node.getAttribute(attribute);
        if (value) return g.location.href + '/' + attribute + '/' + value;
      }
      node = node.parentElement;
    }
    return g.location.href;
  }

  function createDirectory(getCards) {
    var active = null;

    function open(owner, options) {
      if (active) active.close(true);
      var mount = options && options.mount;
      var root = mount ? options.root : owner.el.closest(MMS.fence.SELECTORS.root);
      if (!root || !root.isConnected) { owner.flash('当前页面无法确定对话图表范围'); return; }
      var token = scopeToken(root);
      var prior = doc.activeElement;
      var panel = node('aside', 'mms-directory' + (mount ? ' mms-directory-docked' : ''));
      panel.setAttribute('role', 'region');
      panel.setAttribute('aria-label', '本对话图表');
      panel.setAttribute('data-mms-directory', '');
      var head = node('header');
      var title = node('strong');
      title.setAttribute('role', 'status');
      var search = node('input');
      search.type = 'search';
      search.placeholder = '筛选图表标题';
      search.setAttribute('aria-label', '筛选图表标题');
      var filter = node('select');
      filter.setAttribute('aria-label', '图表类型');
      var errors = node('input');
      errors.type = 'checkbox';
      var errorLabel = node('label');
      errorLabel.append(errors, '只看错误');
      var rows = node('ol');
      var navigation = node('footer');
      var detail = node('p');
      detail.setAttribute('role', 'status');
      var frame = 0, jumpFrame = 0, revealTimer, highlighted = null, selected = null, page = 0;
      var events = new AbortController();
      var clear = btn('清除筛选', function () {
        search.value = filter.value = '';
        errors.checked = false;
        resetFilter();
        search.focus();
      });
      var previous = btn('上一页', function () { page -= 1; redraw(); });
      var next = btn('下一页', function () { page += 1; redraw(); });
      var number = node('span');
      navigation.append(previous, number, next);
      head.append(title);
      if (!mount) head.append(btn('关闭', function () { close(true); }));
      panel.append(head, search, filter, errorLabel,
        btn('定位当前可见图', focusVisible), detail, rows, navigation);
      (mount || doc.body).append(panel);

      function valid() {
        return root.isConnected && scopeToken(root) === token;
      }

      function list() {
        return getCards(root).filter(function (card) {
          return card.el.isConnected && card.el.closest(MMS.fence.SELECTORS.root) === root;
        }).map(function (card, i) {
          return { card: card, order: i + 1, ...titleOf(card.source, i + 1) };
        });
      }

      function visible(cards) {
        var view = root.getBoundingClientRect();
        if (!view.height && root.parentElement) view = root.parentElement.getBoundingClientRect();
        var height = 0;
        var result = null;
        cards.forEach(function (entry) {
          var box = entry.card.el.getBoundingClientRect();
          var overlap = Math.min(g.innerHeight, view.bottom, box.bottom) - Math.max(0, view.top, box.top);
          if (overlap > height) { height = overlap; result = entry.card; }
        });
        return result;
      }

      function jump(card) {
        if (jumpFrame) g.cancelAnimationFrame(jumpFrame);
        selected = card;
        jumpFrame = g.requestAnimationFrame(function () {
          jumpFrame = 0;
          if (!valid()) { close(false); return; }
          if (!card.el.isConnected || card.el.closest(MMS.fence.SELECTORS.root) !== root) {
            detail.textContent = '图表已离开当前页面，请刷新筛选后重试。';
            return;
          }
          card.el.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
          if (highlighted) highlighted.classList.remove('mms-directory-target');
          highlighted = card.el;
          highlighted.classList.add('mms-directory-target');
          clearTimeout(revealTimer);
          revealTimer = setTimeout(function () { highlighted.classList.remove('mms-directory-target'); }, 1400);
          card.el.querySelector('.mms-float .mms-btn:not([disabled])')?.focus({ preventScroll: true });
          detail.textContent = '已定位图表';
          schedule();
        });
      }

      function focusVisible() {
        var card = visible(list());
        if (!card) { detail.textContent = '当前视口没有图表'; return; }
        search.value = '';
        filter.value = '';
        errors.checked = false;
        selected = card;
        page = Math.max(0, Math.floor(list().findIndex(function (entry) { return entry.card === card; }) / PAGE));
        redraw();
        rows.querySelector('[aria-current="true"]')?.focus();
      }

      function redraw() {
        frame = 0;
        if (!valid()) { close(false); return; }
        var entries = list();
        var seen = visible(entries);
        var heading = '本对话图表 · 已加载 ' + entries.length + ' 张';
        var currentType = filter.value;
        filter.replaceChildren(new Option('所有类型', ''));
        Array.from(new Set(entries.map(function (entry) { return entry.type; }))).sort().forEach(function (type) {
          filter.append(new Option(type, type));
        });
        filter.value = Array.from(filter.options).some(function (option) { return option.value === currentType; }) ? currentType : '';
        var query = MMS.diagram.normalize(search.value);
        var matches = entries.filter(function (entry) {
          return (!errors.checked || entry.card.state.phase === 'error') &&
            (!filter.value || entry.type === filter.value) && MMS.diagram.normalize(entry.title).includes(query);
        });
        if (query || errors.checked || filter.value) heading += ' · 匹配 ' + matches.length + ' / ' + entries.length;
        if (title.textContent !== heading) title.textContent = heading;
        var focused = rows.contains(doc.activeElement) ? doc.activeElement.__mmsDirectoryCard : null;
        var focusedEdit = focused && doc.activeElement.classList.contains('mms-directory-edit');
        var pages = Math.max(1, Math.ceil(matches.length / PAGE));
        page = Math.max(0, Math.min(page, pages - 1));
        rows.replaceChildren();
        matches.slice(page * PAGE, (page + 1) * PAGE).forEach(function (entry) {
          var row = node('li');
          var card = entry.card;
          var state = statuses[card.state.phase] || '待渲染';
          var button = btn(entry.order + ' · ' + entry.type + ' · ' + entry.title + ' · ' + state +
            (seen === card ? ' · 当前可见' : ''), function () { jump(card); });
          button.__mmsDirectoryCard = card;
          if (card === selected) button.setAttribute('aria-current', 'true');
          row.append(button);
          if (mount) {
            var edit = btn('', function () {
              if (valid() && card.el.isConnected && card.el.closest(MMS.fence.SELECTORS.root) === root) {
                options.onEdit(card);
              } else schedule();
            });
            edit.classList.add('mms-btn-icon', 'mms-directory-edit');
            edit.title = '编辑副本';
            edit.setAttribute('aria-label', '编辑副本：' + entry.title);
            edit.append(MMS.icons.build(MMS.icons.paths.edit));
            edit.__mmsDirectoryCard = card;
            row.append(edit);
          }
          rows.append(row);
          if (card === focused) (focusedEdit && edit ? edit : button).focus({ preventScroll: true });
        });
        if (!matches.length) {
          var empty = node('li', '', '没有匹配的图表');
          if (query || errors.checked || filter.value) empty.append(clear);
          rows.append(empty);
        }
        navigation.hidden = pages === 1;
        previous.disabled = page === 0;
        next.disabled = page === pages - 1;
        number.textContent = (page + 1) + ' / ' + pages;
      }

      function schedule() { if (!frame) frame = g.requestAnimationFrame(redraw); }

      function resetFilter() { page = 0; schedule(); }

      function btn(label, action) {
        var button = node('button', 'mms-btn', label);
        button.type = 'button';
        button.addEventListener('click', action);
        return button;
      }

      function close(focus) {
        active = null;
        observer.disconnect();
        events.abort();
        clearInterval(check);
        clearTimeout(revealTimer);
        if (highlighted) highlighted.classList.remove('mms-directory-target');
        if (frame) g.cancelAnimationFrame(frame);
        if (jumpFrame) g.cancelAnimationFrame(jumpFrame);
        panel.remove();
        if (focus && prior.isConnected) prior.focus();
      }

      var observer = new MutationObserver(function (records) {
        if (records.some(function (record) {
          var target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
          return !target.closest('.mms-card') || record.attributeName === 'data-mms-state';
        })) schedule();
      });
      observer.observe(root, { subtree: true, childList: true, characterData: true,
        attributes: true, attributeFilter: ['data-mms-state', 'data-session-id', 'data-session', 'data-conversation-id'] });
      var check = setInterval(function () { if (!valid()) close(false); }, 250);
      search.addEventListener('input', resetFilter);
      filter.addEventListener('change', resetFilter);
      errors.addEventListener('change', resetFilter);
      root.addEventListener('scroll', schedule, { capture: true, passive: true, signal: events.signal });
      if (!mount) doc.addEventListener('keydown', function (event) {
        if (event.defaultPrevented || event.isComposing || event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }, { signal: events.signal });
      rows.addEventListener('keydown', function (event) {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        var sibling = event.target.closest('li');
        sibling = sibling && (event.key === 'ArrowDown' ? sibling.nextElementSibling : sibling.previousElementSibling);
        if (sibling) {
          event.preventDefault();
          sibling.querySelector('button')?.focus();
        }
      });
      active = { close: close, restore: function (card) {
        var edit = Array.from(rows.querySelectorAll('.mms-directory-edit')).find(function (button) {
          return button.__mmsDirectoryCard === card;
        });
        (edit || search).focus({ preventScroll: true });
      } };
      redraw();
      if (!mount) search.focus();
    }

    return { open: open, close: function () { if (active) active.close(false); },
      restore: function (card) { if (active) active.restore(card); } };
  }

  function node(tag, className, text) {
    var element = doc.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }

  MMS.createDirectory = createDirectory;
  MMS.directory = { titleOf: titleOf };
})(globalThis);
