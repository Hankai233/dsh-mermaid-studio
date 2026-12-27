/* Lightweight editing aids around the native textarea: source remains plain text. */
(function (g) {
  'use strict';
  var MMS = g.__MMS__;
  var doc = g.document;
  var diagrams = ['flowchart', 'graph', 'sequenceDiagram', 'classDiagram', 'erDiagram', 'stateDiagram-v2',
    'gantt', 'pie', 'journey', 'mindmap', 'timeline', 'gitGraph', 'quadrantChart', 'xychart-beta',
    'sankey-beta', 'block-beta', 'packet-beta', 'architecture-beta', 'kanban', 'requirementDiagram', 'C4Context'];
  var common = ['title', 'direction', 'end'];
  var flow = ['subgraph', 'classDef', 'class', 'style', 'linkStyle', 'click', 'accTitle', 'accDescr'];
  var sequence = ['participant', 'actor', 'autonumber', 'activate', 'deactivate', 'Note', 'loop', 'alt', 'else',
    'opt', 'par', 'and', 'break', 'critical', 'option', 'rect', 'box', 'end'];
  var other = ['section', 'dateFormat', 'axisFormat', 'excludes', 'todayMarker', 'state', 'class', 'namespace',
    'interface', 'commit', 'branch', 'checkout', 'merge', 'cherry-pick', 'group', 'service', 'junction'];
  var words = Array.from(new Set(diagrams.concat(common, flow, sequence, other)));
  var tokenPattern = new RegExp('(%%[^\\n]*)|("(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\')|' +
    '(<(?=[-~=.])[-~=.]+>?|[-~=.]{2,}[>ox]?|[<|}][|o}][-.]{2}[|o{][|{])|' +
    '(\\b(?:' + words.sort(function (a, b) { return b.length - a.length; }).join('|') + '|TD|TB|BT|LR|RL)\\b)|(\\b\\d+(?:\\.\\d+)?\\b)', 'gi');
  var tokenKinds = ['comment', 'string', 'operator', 'keyword', 'number'];
  var MAX_HIGHLIGHT_CHARS = 100000;

  function tokenize(source) {
    var result = [], at = 0, match;
    tokenPattern.lastIndex = 0;
    while ((match = tokenPattern.exec(source))) {
      if (match.index > at) result.push({ text: source.slice(at, match.index) });
      var kind = tokenKinds.find(function (_, i) { return match[i + 1] !== undefined; });
      result.push({ text: match[0], kind: kind });
      at = tokenPattern.lastIndex;
    }
    if (at < source.length) result.push({ text: source.slice(at) });
    return result;
  }

  function completions(source, caret, manual) {
    var before = source.slice(0, caret), lineStart = before.lastIndexOf('\n') + 1;
    var line = before.slice(lineStart);
    if (!manual && !/^\s*[a-z][\w-]*$/i.test(line)) return null;
    var prefix = (line.match(/[a-z][\w-]*$/i) || [''])[0];
    if (!manual && prefix.length < 2) return null;
    var head = source.slice(0, lineStart).split('\n').map(function (row) { return row.trim(); })
      .find(function (row) { return diagrams.some(function (name) { return row === name || row.startsWith(name + ' '); }); });
    var choices = !head ? diagrams : /^(flowchart|graph)\b/.test(head) ? common.concat(flow) :
      /^sequenceDiagram\b/.test(head) ? common.concat(sequence) : common.concat(other);
    if (manual) choices = choices.concat(words);
    var end = caret + ((source.slice(caret).match(/^[\w-]*/) || [''])[0].length);
    var matches = Array.from(new Set(choices)).filter(function (word) {
      return word.toLowerCase().startsWith(prefix.toLowerCase()) && word !== source.slice(caret - prefix.length, end);
    }).slice(0, 8);
    return matches.length ? { start: caret - prefix.length, end: end, matches: matches } : null;
  }

  function element(tag, className) {
    var el = doc.createElement(tag);
    el.className = className;
    return el;
  }

  var nextId = 0;
  function createDraftInput(input) {
    var root = element('div', 'mms-editor-code');
    var gutter = element('div', 'mms-editor-gutter');
    var numbers = element('pre', 'mms-editor-numbers');
    var pane = element('div', 'mms-editor-codepane');
    var highlight = element('div', 'mms-editor-highlight');
    var mirror = element('pre', 'mms-editor-mirror');
    var menu = element('div', 'mms-editor-completions');
    var id = 'mms-editor-completions-' + (++nextId);
    var events = new AbortController(), previous = null, count = 0, errorLine = 0, suggestion = null, selected = 0;
    var composing = false;
    input.wrap = 'off';
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', id);
    gutter.setAttribute('aria-hidden', 'true');
    highlight.setAttribute('aria-hidden', 'true');
    menu.id = id;
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', 'Mermaid 自动补全');
    menu.hidden = true;
    gutter.append(numbers);
    highlight.append(mirror);
    pane.append(highlight, input, menu);
    root.append(gutter, pane);

    function on(target, name, fn) { target.addEventListener(name, fn, { signal: events.signal }); }
    function scroll() {
      numbers.style.transform = 'translateY(' + (-input.scrollTop) + 'px)';
      mirror.style.transform = 'translate(' + (-input.scrollLeft) + 'px,' + (-input.scrollTop) + 'px)';
    }
    function drawNumbers() {
      var digits = [];
      for (var i = 1; i <= count; i += 1) digits.push(String(i));
      if (!errorLine || errorLine > count) { numbers.textContent = digits.join('\n'); return; }
      var mark = element('span', 'mms-editor-error-number');
      mark.textContent = digits[errorLine - 1];
      var before = digits.slice(0, errorLine - 1).join('\n');
      var after = digits.slice(errorLine).join('\n');
      numbers.replaceChildren(doc.createTextNode(before ? before + '\n' : ''), mark, doc.createTextNode(after ? '\n' + after : ''));
    }
    function markError(line) {
      var next = Number.isInteger(line) && line > 0 ? line : 0;
      if (next === errorLine) return;
      errorLine = next;
      drawNumbers();
    }
    function refresh() {
      var source = input.value;
      if (source !== previous) {
        previous = source;
        var lines = source.split('\n').length;
        if (lines !== count) {
          count = lines;
          drawNumbers();
        }
        var enabled = source.length <= MAX_HIGHLIGHT_CHARS;
        root.dataset.highlight = String(enabled);
        mirror.replaceChildren();
        if (enabled) {
          var fragment = doc.createDocumentFragment();
          tokenize(source).forEach(function (token) {
            if (!token.kind) fragment.append(doc.createTextNode(token.text));
            else {
              var span = element('span', 'mms-syntax-' + token.kind);
              span.textContent = token.text;
              fragment.append(span);
            }
          });
          fragment.append(doc.createTextNode('\u200b'));
          mirror.append(fragment);
        }
      }
      scroll();
    }

    function dismiss() {
      suggestion = null;
      menu.hidden = true;
      input.removeAttribute('aria-activedescendant');
    }
    function positionMenu() {
      var bounds = pane.getBoundingClientRect(), rect = null, at = input.selectionEnd;
      var walker = doc.createTreeWalker(mirror, g.NodeFilter.SHOW_TEXT), text;
      while ((text = walker.nextNode())) {
        if (at <= text.length) {
          var range = doc.createRange();
          range.setStart(text, at);
          range.collapse(true);
          rect = range.getBoundingClientRect();
          break;
        }
        at -= text.length;
      }
      var left = rect ? rect.left - bounds.left : 12;
      var top = rect ? rect.bottom - bounds.top + 4 : 12;
      if (top + menu.offsetHeight > pane.clientHeight && rect) top = rect.top - bounds.top - menu.offsetHeight - 4;
      menu.style.left = Math.max(0, Math.min(left, pane.clientWidth - menu.offsetWidth)) + 'px';
      menu.style.top = Math.max(0, Math.min(top, pane.clientHeight - menu.offsetHeight)) + 'px';
    }
    function select(index) {
      selected = (index + suggestion.matches.length) % suggestion.matches.length;
      Array.from(menu.children).forEach(function (option, i) {
        option.setAttribute('aria-selected', String(i === selected));
      });
      input.setAttribute('aria-activedescendant', id + '-' + selected);
    }
    function show(manual) {
      var hasSelection = input.selectionStart !== input.selectionEnd;
      // Native undo may restore the replaced prefix as a selected word. Allow
      // explicit completion there, while avoiding automatic replacement of
      // arbitrary user selections.
      if (composing || root.dataset.highlight !== 'true' || (hasSelection &&
          (!manual || !/^[a-z][\w-]*$/i.test(input.value.slice(input.selectionStart, input.selectionEnd))))) {
        dismiss(); return;
      }
      suggestion = completions(input.value, input.selectionEnd, manual);
      if (!suggestion) { dismiss(); return; }
      menu.replaceChildren();
      suggestion.matches.forEach(function (word, i) {
        var option = element('div', 'mms-editor-completion');
        option.id = id + '-' + i;
        option.setAttribute('role', 'option');
        option.textContent = word;
        option.dataset.index = String(i);
        menu.append(option);
      });
      menu.hidden = false;
      select(0);
      positionMenu();
    }
    function accept(index) {
      if (!suggestion) return;
      var value = suggestion.matches[index], start = suggestion.start, end = suggestion.end;
      dismiss();
      input.focus();
      input.setSelectionRange(start, end);
      // The native editing command preserves the textarea's undo history.
      if (!doc.execCommand('insertText', false, value)) {
        input.setRangeText(value, start, end, 'end');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      refresh();
      dismiss();
    }
    function handleKey(event) {
      if (event.target !== input || event.isComposing || composing || event.keyCode === 229) return false;
      var trigger = (event.ctrlKey || event.metaKey) && (event.code === 'Space' || event.key === ' ');
      if (trigger || (suggestion && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(event.key) &&
          !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (trigger) show(true);
        else if (event.key === 'ArrowDown') select(selected + 1);
        else if (event.key === 'ArrowUp') select(selected - 1);
        else if (event.key === 'Escape') dismiss();
        else accept(selected);
        return true;
      }
      if (suggestion && ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) dismiss();
      return false;
    }
    on(input, 'scroll', function () { scroll(); if (suggestion) positionMenu(); });
    on(input, 'input', function (event) {
      refresh();
      if (!event.inputType || event.inputType === 'insertText' || event.inputType === 'deleteContentBackward') show(false);
      else dismiss();
    });
    on(input, 'compositionstart', function () { composing = true; root.dataset.composing = 'true'; dismiss(); });
    on(input, 'compositionend', function () { composing = false; delete root.dataset.composing; refresh(); });
    on(input, 'pointerdown', dismiss);
    on(input, 'blur', dismiss);
    on(menu, 'pointerdown', function (event) { event.preventDefault(); });
    on(menu, 'click', function (event) {
      var option = event.target.closest('[data-index]');
      if (option) accept(Number(option.dataset.index));
    });
    refresh();
    return { root: root, refresh: refresh, handleKey: handleKey, dismiss: dismiss, markError: markError,
      dispose: function () { events.abort(); } };
  }

  MMS.editorInput = { tokenize: tokenize, completions: completions, create: createDraftInput };
})(globalThis);
