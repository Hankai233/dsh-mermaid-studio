/* ── logger.js — the plugin's structured log facade over Cordis ─────────────
 *
 * Rendering and exporting happen in the browser half, while DSH already owns a
 * logging service (`ctx.logger(name)` in Cordis). This module forwards the same
 * four levels there, but keeps a bounded in-memory ring so a desktop user with
 * no DevTools can still inspect what happened through `__mmsDebug.logs()`.
 *
 * Two rules make logging safe to put on hot paths:
 *   - a logger failure is swallowed; it must never break a render or export;
 *   - diagram source and SVG text are never logged, only sizes, keys and ids.
 */
(function (g) {
  'use strict';
  var MMS = g.__MMS__ || (g.__MMS__ = {});

  var LOGGER_NAME = 'dsh-mermaid-studio';
  var PREFIX = '[mms]';
  var LEVELS = ['debug', 'info', 'warn', 'error'];
  var hasOwn = Object.prototype.hasOwnProperty;

  function noop() {}
  var noopLogger = {
    name: LOGGER_NAME,
    backend: 'none',
    debug: noop,
    info: noop,
    warn: noop,
    error: noop,
    entries: function () { return []; },
    tail: function () { return []; },
    dump: function () { return ''; },
    clear: noop
  };

  function resolveCordis(source, name) {
    var candidate = source;
    try {
      if (candidate && candidate.logger) candidate = candidate.logger;
      if (!candidate) return null;
      if (typeof candidate === 'function') {
        var named = candidate(name);
        return named && typeof named.error === 'function' ? named : null;
      }
      if (typeof candidate.error === 'function' && typeof candidate.warn === 'function') return candidate;
    } catch (error) {
      /* no Cordis logger: console fallback below */
    }
    return null;
  }

  function capText(value, max) {
    var text = String(value === undefined || value === null ? '' : value);
    return text.length > max ? text.slice(0, max) + '…' : text;
  }

  function errorInfo(error) {
    if (error === undefined || error === null) return null;
    if (typeof error === 'object' && (typeof error.message === 'string' || Object.prototype.toString.call(error) === '[object Error]')) {
      var info = {
        name: String(error.name || 'Error'),
        message: capText(error.message, 1000)
      };
      if (error.stack) info.stack = capText(error.stack, 6000);
      if (error.code !== undefined) info.code = capText(error.code, 80);
      if (error.cause !== undefined && error.cause !== null) {
        info.cause = error.cause && typeof error.cause.message === 'string'
          ? capText(error.cause.message, 500)
          : capText(error.cause, 500);
      }
      return info;
    }
    return { name: 'Thrown', message: capText(error, 1000) };
  }

  /** Only primitives and short JSON snapshots: records stay safe to clone/dump. */
  function normalizeData(data) {
    if (!data || typeof data !== 'object') return null;
    var out = {};
    var has = false;
    for (var key in data) {
      if (!hasOwn.call(data, key)) continue;
      var value = data[key];
      if (value === undefined || typeof value === 'function' || typeof value === 'symbol') continue;
      if (typeof value === 'string') out[key] = capText(value, 500);
      else if (typeof value === 'number') out[key] = isFinite(value) ? value : String(value);
      else if (typeof value === 'boolean' || value === null) out[key] = value;
      else {
        try {
          out[key] = capText(JSON.stringify(value), 500);
        } catch (error) {
          out[key] = '[unserializable]';
        }
      }
      has = true;
    }
    return has ? out : null;
  }

  function scalar(value) {
    if (value === null) return 'null';
    var text = capText(value, 500).replace(/\s+/g, ' ');
    return /[\s"=]/.test(text) ? JSON.stringify(text) : text;
  }

  function formatRecord(record) {
    var line = PREFIX + ' ' + record.event;
    if (record.message) line += ' ' + record.message;
    if (record.data) {
      for (var key in record.data) {
        if (hasOwn.call(record.data, key)) line += ' ' + key + '=' + scalar(record.data[key]);
      }
    }
    return line;
  }

  function fullText(record) {
    var line = formatRecord(record);
    if (record.error && record.error.stack) line += '\n' + record.error.stack;
    return line;
  }

  function cloneRecords(list) {
    return list.map(function (record) {
      return JSON.parse(JSON.stringify(record));
    });
  }

  function isoTime(ts) {
    try {
      return new Date(ts).toISOString();
    } catch (error) {
      return null;
    }
  }

  function createLogger(ctx, options) {
    options = options || {};
    var name = options.name || LOGGER_NAME;
    var cordis = resolveCordis(ctx, name);
    var consoleSink = options.console !== undefined ? options.console : (typeof console !== 'undefined' ? console : null);
    var now = typeof options.now === 'function' ? options.now : function () { return Date.now(); };
    var configuredMax = options.maxEntries !== undefined
      ? options.maxEntries
      : (MMS.CONFIG && MMS.CONFIG.LOG_MAX_ENTRIES);
    var maxEntries = typeof configuredMax === 'number' && isFinite(configuredMax)
      ? Math.max(1, Math.floor(configuredMax))
      : 200;
    var records = [];
    var seq = 0;

    function emit(level, event, message, data, error) {
      var ts = now();
      var record = {
        seq: (seq += 1),
        ts: ts,
        time: isoTime(ts),
        level: level,
        event: capText(event || 'log', 100).replace(/\s+/g, ' '),
        message: capText(message, 500).replace(/\s+/g, ' ').trim(),
        data: normalizeData(data),
        error: errorInfo(error)
      };
      records.push(record);
      if (records.length > maxEntries) records.splice(0, records.length - maxEntries);

      var text = fullText(record);
      try {
        if (cordis && typeof cordis[level] === 'function') {
          // `%s` keeps percent signs inside messages/stack traces literal; Cordis
          // would otherwise treat them as printf placeholders.
          cordis[level]('%s', text);
        } else if (consoleSink) {
          var method = level === 'debug' ? (consoleSink.debug || consoleSink.log) : consoleSink[level];
          if (typeof method === 'function') method.call(consoleSink, text);
        }
      } catch (ignored) {
        /* logging must never break the caller */
      }
      return record;
    }

    var logger = {
      name: name,
      backend: cordis ? 'cordis' : consoleSink ? 'console' : 'none',
      debug: function (event, message, data, error) { return emit('debug', event, message, data, error); },
      info: function (event, message, data, error) { return emit('info', event, message, data, error); },
      warn: function (event, message, data, error) { return emit('warn', event, message, data, error); },
      error: function (event, message, data, error) { return emit('error', event, message, data, error); },
      entries: function () { return cloneRecords(records); },
      tail: function (limit) {
        var count = typeof limit === 'number' && limit > 0 ? Math.floor(limit) : maxEntries;
        return cloneRecords(records.slice(Math.max(0, records.length - count)));
      },
      dump: function () { return records.map(fullText).join('\n'); },
      clear: function () { records.length = 0; }
    };
    return logger;
  }

  MMS.LOGGER_NAME = LOGGER_NAME;
  MMS.LOG_LEVELS = LEVELS.slice();
  MMS.createLogger = createLogger;
  MMS.noopLogger = noopLogger;
  MMS.loggerInternals = { formatRecord: formatRecord, errorInfo: errorInfo };
})(typeof globalThis !== 'undefined' ? globalThis : this);
