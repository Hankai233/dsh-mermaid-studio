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

  function registerLogSettings(slots, require, exporter) {
    var slot = 'plugins.bundle.config';
    slots.inject(slot, function () {
      var React = require('react');
      var h = React.createElement;
      function LogSettings() {
        var feedback = React.useState('');
        function exportLogs() {
          try {
            exporter.exportLogs();
            feedback[1]('已发起日志下载');
          } catch (error) {
            feedback[1]('日志导出失败，请重试');
          }
        }
        return h('section', { className: 'mms-log-settings' },
          h('button', { className: 'mms-btn mms-log-export', type: 'button', onClick: exportLogs }, '导出日志'),
          h('p', null, '下载当前窗口的 Mermaid 诊断日志，用于排查渲染问题。'),
          h('span', { role: 'status' }, feedback[0]));
      }
      return slots.register({ name: slot, key: ID }, function (props) {
        return props && props.view === 'summary' ? null : h(LogSettings);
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
                registerLogSettings(scoped.slots, require, started.app.exporter);
              } catch (error) {
                started.logger.warn('settings.logs.unavailable', '无法注册日志导出设置', null, error);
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
