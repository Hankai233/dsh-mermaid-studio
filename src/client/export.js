/* ── export.js — downloads for sanitized SVGs and plugin diagnostics ────────
 *
 * SVG only, by decision: the PNG/JPG path needed a second htmlLabels:false
 * render plus a canvas encode of up to 27.8 Mpx, and that second render + encode
 * was what froze the app during export. This path has neither — it serializes
 * the same DOM node the user is looking at, which already passed the whitelist.
 *
 * A standalone .svg opens as a top-level document with no host CSP, so the only
 * safe source is that filtered tree; never a raw string from the cache.
 */
(function (g) {
  'use strict';
  var MMS = g.__MMS__ || (g.__MMS__ = {});
  var NOOP_LOGGER = { debug: function () {}, info: function () {}, warn: function () {}, error: function () {} };

  var FALLBACK_FONT = '"Maple Mono NF CN", ui-monospace, SFMono-Regular, Menlo, monospace';

  function svgSize(svg) {
    var viewBox = svg.getAttribute('viewBox');
    if (viewBox) {
      var parts = viewBox.split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) return { width: parts[2], height: parts[3] };
    }
    var box = null;
    try {
      box = svg.getBBox();
    } catch (error) {
      box = null;
    }
    if (box && box.width && box.height) return { width: box.width, height: box.height };
    var rect = svg.getBoundingClientRect();
    return { width: Math.max(1, rect.width), height: Math.max(1, rect.height) };
  }

  function sizeFromAttributes(el) {
    var w = parseFloat(el.getAttribute('width'));
    var h = parseFloat(el.getAttribute('height'));
    if (isFinite(w) && isFinite(h) && w > 0 && h > 0) return { width: w, height: h };
    return null;
  }

  /**
   * Make an SVG element standalone: namespaces, definite width/height, viewBox,
   * fallback font stack. Works on a detached element (the exporter's sanitized
   * root) as well as on an injected one, so both export paths agree.
   */
  function normalizeRoot(clone, options) {
    var opts = options || {};
    var scale = opts.scale || 1;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');

    var viewBox = clone.getAttribute('viewBox');
    var size = null;
    if (viewBox) {
      var parts = viewBox.split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) size = { width: parts[2], height: parts[3] };
    }
    if (!size) size = sizeFromAttributes(clone);
    if (!size) size = svgSize(clone);
    if (!viewBox) clone.setAttribute('viewBox', '0 0 ' + size.width + ' ' + size.height);
    clone.setAttribute('width', String(Math.round(size.width * scale)));
    clone.setAttribute('height', String(Math.round(size.height * scale)));

    // Fallback stack inside the diagram's own <style>: a machine without the
    // chat's code font still lays the labels out.
    var rule = '#' + (clone.getAttribute('id') || 'x') + ' text{font-family:' + FALLBACK_FONT + '}';
    var style = clone.getElementsByTagName('style')[0];
    if (style) {
      style.textContent = style.textContent + '\n' + rule;
    } else {
      var created = g.document.createElementNS('http://www.w3.org/2000/svg', 'style');
      created.textContent = rule;
      clone.insertBefore(created, clone.firstChild);
    }
    return clone;
  }

  function serializeSvg(svg, options) {
    var clone = normalizeRoot(svg.cloneNode(true), options);
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + new g.XMLSerializer().serializeToString(clone);
  }

  function filename(ext, hash) {
    var slug = String(hash || 'diagram').replace(/[^A-Za-z0-9]/g, '').slice(0, 6) || 'diagram';
    return 'mermaid-diagram-' + slug + '.' + ext;
  }

  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var anchor;
    try {
      anchor = g.document.createElement('a');
      anchor.href = url;
      anchor.download = name;
      anchor.rel = 'noopener';
      anchor.style.display = 'none';
      g.document.body.appendChild(anchor);
      anchor.click();
    } finally {
      setTimeout(function () {
        URL.revokeObjectURL(url);
        if (anchor && anchor.parentNode) anchor.parentNode.removeChild(anchor);
      }, 4000);
    }
  }

  function createExporter(options) {
    var stats = options && options.stats;
    var log = (options && options.logger) || MMS.noopLogger || NOOP_LOGGER;

    function noteExport() {
      if (stats) stats.note('exportCount');
    }

    /** @returns {Promise<{name: string}>} */
    function exportVector(svg, hash) {
      var name = 'mermaid-diagram.svg';
      try {
        name = filename('svg', hash);
        log.debug('export.start', '开始导出 SVG', { format: 'svg', name: name });
        var text = serializeSvg(svg);
        var blob = new Blob([text], { type: 'image/svg+xml;charset=utf-8' });
        download(blob, name);
        noteExport();
        log.debug('export.ready', 'SVG 已导出', {
          format: 'svg',
          name: name,
          bytes: blob && typeof blob.size === 'number' ? blob.size : text.length
        });
        return Promise.resolve({ name: name, kind: 'svg' });
      } catch (error) {
        log.error('export.error', '导出 SVG 失败', { format: 'svg', name: name }, error);
        return Promise.reject(error);
      }
    }

    function exportLogs() {
      var exportedAt = new Date().toISOString();
      var name = 'mermaid-studio-logs-' + exportedAt.replace(/[:.]/g, '-') + '.json';
      try {
        var entries = log.entries().map(function (entry) {
          // Mermaid parser errors can embed source in the message, cause and
          // stack. Keep the error type and the plugin's own event metadata.
          if (entry.error) entry.error = { name: entry.error.name };
          return entry;
        });
        var text = JSON.stringify({
          plugin: log.name,
          mermaidVersion: g.__MMS_MERMAID_VERSION__ || 'unknown',
          exportedAt: exportedAt,
          entries: entries
        }, null, 2);
        download(new Blob([text], { type: 'application/json;charset=utf-8' }), name);
      } catch (error) {
        log.error('logs.export.error', '导出诊断日志失败', null, error);
        throw error;
      }
      return name;
    }

    return {
      exportVector: exportVector,
      exportLogs: exportLogs,
      serializeSvg: serializeSvg,
      filename: filename
    };
  }

  MMS.createExporter = createExporter;
  MMS.exportInternals = { serializeSvg: serializeSvg, filename: filename };
})(typeof globalThis !== 'undefined' ? globalThis : this);
