/* DSH's native right sidebar tab, with an editor scoped to that tab. */
(function (g) {
  'use strict';
  var MMS = g.__MMS__;
  var kind = 'mermaid-studio';
  var slot = 'sidebar.right.pane.tab';

  function currentRoot(sessionId) {
    var roots = Array.from(g.document.querySelectorAll(MMS.fence.SELECTORS.root)).filter(function (root) {
      // DSH's flow anchor is display:contents. Its parent is the visual box.
      var host = root.parentElement;
      return host && host.getClientRects().length && host.checkVisibility?.() !== false &&
        !root.closest('[hidden],[inert],[aria-hidden="true"]');
    });
    var scoped = roots.filter(function (root) {
      var anchor = root.closest('[data-session-id],[data-conversation-id]');
      return anchor && (anchor.dataset.sessionId === sessionId || anchor.dataset.conversationId === sessionId);
    });
    if (scoped.length) return scoped.length === 1 ? scoped[0] : null;
    return roots.length === 1 && !roots[0].closest('[data-session-id],[data-conversation-id]') ? roots[0] : null;
  }

  function registerSidebar(ctx, require, app, id) {
    var React = require('react');
    var h = React.createElement;
    var pending = null;
    var sequence = 0;

    function GuideIcon(props) {
      return h('svg', { viewBox: '0 0 16 16', width: props.size || 16, height: props.size || 16,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round', 'aria-hidden': true },
      h('path', { d: 'M5 2h6v4H5z M2 10h5v4H2z M9 10h5v4H9z M8 6v2 M4.5 10V8h7v2' }));
    }

    function Body(props) {
      var tab = props.useTabInfo().tab;
      var mount = React.useRef(null);
      var instance = React.useRef(null);
      React.useEffect(function () {
        var target = mount.current;
        var directoryMount = g.document.createElement('div');
        var editorMount = g.document.createElement('div');
        directoryMount.className = 'mms-sidebar-page';
        editorMount.className = 'mms-sidebar-page';
        editorMount.hidden = true;
        target.append(directoryMount, editorMount);
        var directory = MMS.createDirectory(app.mountedCards);
        var editor = MMS.createEditor(app);
        var root = null;
        var edited = null;

        function sync() {
          var next = currentRoot(props.sessionId);
          if (next === root && directoryMount.firstChild) return;
          directory.close();
          root = next;
          if (!root) {
            var message = g.document.createElement('p');
            message.textContent = '当前对话暂无可读取的图表。';
            directoryMount.replaceChildren(message);
            return;
          }
          directoryMount.replaceChildren();
          directory.open(null, { root: root, mount: directoryMount, onEdit: edit });
        }

        function edit(card, source) {
          if (!root || !card.el.isConnected || card.el.closest(MMS.fence.SELECTORS.root) !== root) return;
          if (editor.isOpen()) {
            if (edited && edited.card === card && edited.source === source) editor.open(card, source);
            else editor.requestClose(function () { edit(card, source); });
            return;
          }
          edited = { card: card, source: source };
          directoryMount.hidden = true;
          editorMount.hidden = false;
          editor.open(card, source, { mount: editorMount, onClose: function () {
            edited = null;
            editorMount.hidden = true;
            directoryMount.hidden = false;
            directory.restore(card);
          } });
        }

        instance.current = { sync: sync, edit: edit, directory: editor.requestClose };
        return function () {
          instance.current = null;
          editor.dispose();
          directory.close();
          target.replaceChildren();
        };
      }, [tab.id, props.sessionId]);

      React.useEffect(function () {
        var body = instance.current;
        if (!tab.visible || !body) return;
        body.sync();
        var request = tab.navigation.params && tab.navigation.params.request;
        if (pending && pending.id === request) {
          var action = pending;
          pending = null;
          if (action.edit) body.edit(action.card, action.source);
          else body.directory();
        }
        var timer = g.setInterval(body.sync, 300);
        return function () { g.clearInterval(timer); };
      }, [tab.id, tab.visible, tab.navigation.revision, props.sessionId]);

      return h('div', { ref: mount, className: 'mms-sidebar-tools' });
    }

    ctx.effect(function () {
      return ctx.sidebarRightTabs.register({ id: id, kind: kind, keepMounted: true,
        title: function () { return 'Mermaid 图表'; },
        guide: [{ id: 'conversation', order: 50, title: function () { return '本对话图表'; }, icon: GuideIcon }]
      });
    }, 'Mermaid Studio: sidebar type');
    ctx.effect(function () {
      return ctx.slots.inject(slot, function () {
        return ctx.slots.register({ name: slot, key: id }, Body);
      });
    }, 'Mermaid Studio: sidebar body');
    ctx.effect(function () {
      app.openSidebar = function (card, edit, source) {
        var id = ++sequence;
        pending = { id: id, card: card, edit: edit, source: source };
        try {
          ctx.sidebarRight.openTab(kind, { params: { request: id } });
          return true;
        } catch (error) {
          pending = null;
          return false;
        }
      };
      return function () { pending = null; app.openSidebar = null; };
    }, 'Mermaid Studio: sidebar access');
  }

  MMS.registerSidebar = registerSidebar;
})(globalThis);
