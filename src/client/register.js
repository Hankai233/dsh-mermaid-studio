/* ── register.js — hand the browser half to the host's module loader ────────
 *
 * Lazy-CJS protocol: `factory(require)` returns Cordis-plugin exports, and the
 * host calls `apply(ctx)` with the real plugin context. Verified against the
 * shipped bundles in this host version (both the minified mermaid plugin and
 * @liustack/modsearch's hand-written one use exactly this shape).
 *
 * `ctx.effect` is the dispose hook: returning a function unregisters everything
 * this plugin ever put in the document, the store or localStorage.
 */
(function (g) {
  'use strict';
  var MMS = g.__MMS__;
  // Must equal package.json `name` exactly: the host keys the client module
  // row by package name, and a shorter id makes the loader treat this bundle
  // as "loaded without registering", re-execute it, and die on the duplicate.
  var ID = '@hankai233/dsh-mermaid-studio';

  function registerSettings(slots, require, app) {
    var slot = 'plugins.bundle.config';
    slots.inject(slot, function () {
      var React = require('react');
      var h = React.createElement;
      var PaletteSettings = MMS.createPaletteSettings(React, app);
      function Settings() {
        var [feedback, setFeedback] = React.useState('');
        var [paletteOpen, setPaletteOpen] = React.useState(false);
        var paletteApi = React.useRef(null);
        var paletteTrigger = React.useRef(null);
        function closePalette() { setPaletteOpen(false); if (paletteTrigger.current) paletteTrigger.current.focus(); }
        React.useEffect(function () {
          return MMS.theme.subscribe(function () { redraw(function (n) { return n+1; }); });
        }, []);
        function resetPreferences() {
          setFeedback(app.preferences.reset() ? '已恢复本地默认值' : '仅本次窗口有效');
        }
        function paletteEntry() {
          var theme = MMS.palette.themeKey(app.theme());
          var colors = MMS.palette.resolve(app.config.flowPalette, theme);
          return h('div', {className:'mms-pref-row'},
            h('span',{className:'mms-pref-label'},'流程图配色',
              h('small',null,app.config.flowPaletteUnknown ? '内置 · 配色版本不支持' : app.config.flowPalette && app.config.flowPalette[theme] ? '已自定义' : '内置')),
            h('button',{type:'button',className:'mms-btn mms-pref-action mms-palette-entry',ref:paletteTrigger,'aria-expanded':paletteOpen,'aria-controls':'mms-flow-palette-panel',onClick:function(){
              if(paletteOpen && paletteApi.current) paletteApi.current.close(); else setPaletteOpen(true);
            }}, MMS.palette.roles.map(function(role){return h('span',{key:role,className:'mms-palette-dot',style:{background:colors[role].fill,borderColor:colors[role].stroke}});}),paletteOpen?'收起':'编辑'));
        }
        var [usage, setUsage] = React.useState(null);
        var [confirm, setConfirm] = React.useState('');
        var [busy, setBusy] = React.useState(false);
        var redraw = React.useState(0)[1];
        React.useEffect(function () { return app.preferences.subscribe(function () { redraw(function (n) { return n + 1; }); }); }, []);
        function exportLogs() {
          try {
            app.exporter.exportLogs();
            setFeedback('已发起日志下载');
          } catch (error) {
            setFeedback('日志导出失败，请重试');
          }
        }

        function button(label, action, kind) {
          return h('button', { className: 'mms-btn mms-pref-action' + (kind ? ' mms-pref-' + kind : ''),
            type: 'button', onClick: action, disabled: busy }, label);
        }

        function field(key, label, options) {
          var source = app.preferences.sources[key];
          var value = app.config[key];
          var description = source === '宿主' ? '由宿主控制' : source === '本窗口' ? '仅本窗口有效' : '';
          var disabled = source === '宿主' || busy;
          var control = options ? h('select', {
              'aria-label': label, value: String(value), disabled: disabled,
              title: description || '来源：' + source,
              onChange: function (event) {
                var selected = options.find(function (pair) { return String(pair[0]) === event.target.value; });
                if (selected) update(key, selected[0]);
              }
            }, options.map(function (entry) { return h('option', { key: String(entry[0]), value: String(entry[0]) }, entry[1]); }))
            : h('button', { type: 'button', className: 'mms-pref-switch', role: 'switch', 'aria-label': label,
              'aria-checked': !!value, disabled: disabled, title: description || '来源：' + source,
              onClick: function () { update(key, !value); }
            }, h('span', { 'aria-hidden': 'true' }));
          return h('label', { className: 'mms-pref-row' },
            h('span', { className: 'mms-pref-label' }, label, description && h('small', null, description)),
            h('span', { className: 'mms-pref-control' }, control));
        }

        function save(key, value) {
          setConfirm('');
          setFeedback(app.preferences.set(key, value) ? '已保存' : '仅本次窗口有效');
        }

        function update(key, value) {
          if ((key === 'cacheEnabled' && value === false) || (key === 'cacheMB' && value < app.config.cacheMB)) {
            setConfirm({ key: key, value: value });
          } else save(key, value);
        }

        function group(title, options) {
          return h('section', { className: 'mms-pref-group', 'aria-label': title },
            h('h3', null, title), ...options);
        }

        async function clearCache() {
          setConfirm('');
          setBusy(true);
          try {
            var cleared = await app.clearCache();
            setUsage(await app.cache.usage());
            setFeedback(cleared ? 'Mermaid 缓存已清理' : '已清理内存，磁盘缓存状态暂不可用');
          } finally { setBusy(false); }
        }

        function bytes(value) {
          return value === null ? '暂不可用' : (value / 1024 / 1024).toFixed(2) + ' MiB';
        }

        var theme = [['follow', '跟随宿主'], ['light', '浅色'], ['dark', '深色']];
        var heights = Array.from({ length: 51 }, function (_, n) { return [n + 40, (n + 40) + '%']; });
        var fonts = [[0, '继承']].concat(Array.from({ length: 13 }, function (_, n) { return [n + 12, (n + 12) + ' px']; }));
        return h('section', { className: 'mms-log-settings mms-preferences' },
          h('h2', { className: 'mms-pref-heading' }, '图表设置'),
          h('div', { className: 'mms-pref-grid' },
            group('外观', [field('theme', '图表主题', theme), field('autoColors', '自动配色'), paletteEntry(),
              field('autoVertical', '自动纵排'), field('cardHeight', '卡片限高', heights), field('fontSize', '字号', fonts)]),
            group('交互', [field('highlight', '节点关联高亮'),
              field('minimap', '全屏小地图', [['auto', '自动'], ['always', '总是显示'], ['off', '关闭']]),
              field('doubleClick', '双击画布', [['toggle', '适应与原大切换'], ['off', '关闭']]),
              field('repair', '语法纠错', [['off', '关闭'], ['suggest', '提供建议'], ['auto', '自动尝试']])])),
          paletteOpen && h(PaletteSettings, {api:paletteApi,close:closePalette,reset:resetPreferences,feedback:setFeedback}),
          app.config.pngEnabled && group('导出', [
            h('div', { className: 'mms-pref-grid mms-pref-grid-rows' },
              field('downloadFormat', '默认下载格式', [['svg', 'SVG'], ['png', 'PNG']]),
              field('pngScale', 'PNG 倍率', [[1, '1×'], [2, '2×'], [3, '3×']]),
              field('pngBackground', 'PNG 背景', [['diagram', '跟随图表'], ['transparent', '透明'], ['white', '白色']]))]),
          h('details', { className: 'mms-pref-group mms-pref-advanced' }, h('summary', null, '性能与缓存'),
            h('div', { className: 'mms-pref-grid mms-pref-grid-rows' },
              field('performance', '性能策略', [['conservative', '保守'], ['balanced', '均衡'], ['active', '积极']]),
              field('prerender', '后台预渲染'), field('cacheEnabled', '启用缓存'),
              field('cacheMB', '磁盘额度', [16, 32, 64, 128].map(function (n) { return [n, n + ' MiB']; }))),
            h('div', { className: 'mms-pref-actions' },
              button('查看缓存占用', async function () { setUsage(await app.cache.usage()); }),
              button('清理缓存', function () { setConfirm({ key: 'clear' }); }),
              usage && h('span', { className: 'mms-pref-usage', role: 'status' },
                '内存 ' + usage.entries + ' 项 · ' + bytes(usage.memory) + '，磁盘估算 ' + bytes(usage.disk))),
            confirm && h('div', { className: 'mms-pref-confirm', role: 'group', 'aria-label': '确认缓存操作' },
              h('p', null, confirm.key === 'cacheMB' ? '降低额度可能淘汰较旧的 Mermaid 缓存。' :
                '操作将清理 Mermaid 的内存和磁盘缓存。已显示图表仍可阅读。'),
              h('div', { className: 'mms-pref-actions' },
                button('取消', function () { setConfirm(''); }),
                button('确认', function () { if (confirm.key === 'clear') clearCache(); else save(confirm.key, confirm.value); }, 'primary')))),
          h('section', { className: 'mms-pref-footer', 'aria-label': '诊断与重置' },
            h('h3', null, '诊断与重置'),
            h('div', { className: 'mms-pref-actions' },
              h('button', { className: 'mms-btn mms-pref-action mms-log-export', type: 'button', onClick: exportLogs }, '导出日志'),
              button('恢复偏好默认值', function () {
                if (paletteOpen && paletteApi.current) paletteApi.current.reset(); else resetPreferences();
              }))),
          h('div', { className: 'mms-pref-feedback', role: 'status' }, feedback));
      }
      return slots.register({ name: slot, key: ID }, function (props) {
        return props && props.view === 'summary' ? null : h(Settings);
      });
    });
  }

  function boot() {
    if (!g.__ModuleLoader__ || typeof g.__ModuleLoader__.load !== 'function') {
      if (MMS && typeof MMS.createLogger === 'function') {
        MMS.createLogger(null, { name: ID }).error('lifecycle.boot.error', '__ModuleLoader__ unavailable; client half not registered');
      } else {
        console.error('[mms] __ModuleLoader__ unavailable; client half not registered');
      }
      return;
    }

    g.__ModuleLoader__.load({
      id: ID,
      factory: function (require) {
        var module = { exports: {} };
        var instance = null;

        function dispose() {
          if (!instance) return;
          try {
            instance.dispose();
          } catch (error) {
            if (instance.logger) instance.logger.error('lifecycle.dispose.error', 'dispose failed', null, error);
            else console.error('[mms] dispose failed:', error);
          }
          instance = null;
        }

        function start(ctx) {
          if (instance) return;
          if (!g.document || g.document.readyState === 'loading') {
            g.document.addEventListener(
              'DOMContentLoaded',
              function () {
                if (!instance) begin(ctx);
              },
              { once: true }
            );
            return;
          }
          begin(ctx);
        }

        function begin(ctx) {
          var log = MMS && typeof MMS.createLogger === 'function' ? MMS.createLogger(ctx, { name: ID }) : null;
          try {
            instance = MMS.createApp(ctx);
            instance.start();
          } catch (error) {
            if (log) log.error('lifecycle.start.error', '插件启动失败', null, error);
            else console.error('[mms] start failed:', error);
            instance = null;
            return;
          }
          if (ctx && typeof ctx.inject === 'function') {
            var started = instance;
            ctx.inject(['slots'], function (scoped) {
              try {
                registerSettings(scoped.slots, require, started.app);
              } catch (error) {
                started.logger.warn('settings.logs.unavailable', '无法注册日志导出设置', null, error);
              }
            });
            ctx.inject(['slots', 'sidebarRightTabs', 'sidebarRight'], function (scoped) {
              if (!scoped.sidebarRightTabs || !scoped.sidebarRight) return;
              try {
                MMS.registerSidebar(scoped, require, started.app, ID);
              } catch (error) {
                started.logger.warn('sidebar.unavailable', '无法注册 Mermaid 图表侧栏', null, error);
              }
            });
          }
        }

        function apply(ctx) {
          start(ctx);
          if (ctx && typeof ctx.effect === 'function') {
            ctx.effect(function () {
              return dispose;
            }, ID + ': lifecycle');
          } else {
            // No effect hook: still clean up when the page unloads.
            g.addEventListener('pagehide', dispose, { once: true });
          }
        }

        module.exports.apply = apply;
        module.exports.inject = [];
        return module.exports;
      }
    });
  }

  boot();
})(typeof globalThis !== 'undefined' ? globalThis : this);
