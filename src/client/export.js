/* ── export.js — downloads for sanitized SVGs and plugin diagnostics ────────
 *
 * The optional PNG path takes a bounded snapshot of the same filtered tree.
 * Re-rendering with htmlLabels:false changed the diagram and could freeze DSH.
 *
 * A standalone .svg opens as a top-level document with no host CSP, so the only
 * safe source is that filtered tree; never a raw string from the cache.
 */
(function (g) {
  'use strict';
  var MMS = g.__MMS__ || (g.__MMS__ = {});
  var NOOP_LOGGER = { debug: function () {}, info: function () {}, warn: function () {}, error: function () {} };

  var FALLBACK_FONT = '"Maple Mono NF CN", ui-monospace, SFMono-Regular, Menlo, monospace';

  function readViewBox(svg) {
    var value = svg.getAttribute('viewBox');
    if (!value) return null;
    var parts = value.trim().split(/[\s,]+/).map(Number);
    return parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0
      ? { width: parts[2], height: parts[3] } : null;
  }

  function svgSize(svg) {
    var size = readViewBox(svg);
    if (size) return size;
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

    var viewBox = readViewBox(clone);
    var size = viewBox || opts.size;
    if (!size) size = sizeFromAttributes(clone);
    if (!size) size = svgSize(clone);
    if (!viewBox) clone.setAttribute('viewBox', '0 0 ' + size.width + ' ' + size.height);
    clone.setAttribute('width', String(opts.snapshot ? size.width : Math.round(size.width * scale)));
    clone.setAttribute('height', String(opts.snapshot ? size.height : Math.round(size.height * scale)));
    if (opts.snapshot) return clone;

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
    if (MMS.diagram) MMS.diagram.clearMarks(clone);
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + new g.XMLSerializer().serializeToString(clone);
  }

  function imageError(code) {
    var error = new Error(code);
    error.code = code;
    return error;
  }

  function snapshotSize(svg) {
    if (!svg) return null;
    return readViewBox(svg) || (!svg.hasAttribute('viewBox') && sizeFromAttributes(svg)) || null;
  }

  function pngUnavailableReason(svg) {
    if (!svg) return 'not-ready';
    // Blob-backed SVG images containing foreignObject taint Chromium's canvas.
    // Blocking this before decode also avoids exporting missing HTML labels.
    return svg.querySelector('foreignObject') ? 'html-labels' : null;
  }

  function pngDimensions(size, scale) {
    if (!size || ![1, 2, 3].includes(scale)) return null;
    var width = Math.ceil(size.width * scale);
    var height = Math.ceil(size.height * scale);
    if (!(width > 0 && height > 0 && width <= MMS.CONFIG.PNG_MAX_SIDE &&
        height <= MMS.CONFIG.PNG_MAX_SIDE && width * height <= MMS.CONFIG.PNG_MAX_PIXELS)) return null;
    return { width: width, height: height };
  }

  function prepareSnapshot(svg, size) {
    var clone = normalizeRoot(svg.cloneNode(true), { size: size, snapshot: true });
    // The stage owns these sizing overrides. Preserve authored fills and fonts.
    ['width', 'height', 'max-width'].forEach(function (name) { clone.style.removeProperty(name); });
    clone.querySelectorAll('[data-mms-export-ignore]').forEach(function (node) { node.remove(); });
    if (MMS.diagram) MMS.diagram.clearMarks(clone);
    return new Blob([new g.XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' });
  }

  function waitFor(promise, signal, timeout, timeoutCode) {
    return new Promise(function (resolve, reject) {
      var timer;
      function finish(callback, value) {
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
        callback(value);
      }
      function abort() { finish(reject, imageError('cancelled')); }
      Promise.resolve(promise).then(function (value) { finish(resolve, value); }, function (error) {
        finish(reject, error);
      });
      if (signal.aborted) return abort();
      signal.addEventListener('abort', abort, { once: true });
      timer = setTimeout(function () { finish(reject, imageError(timeoutCode)); }, timeout);
    });
  }

  async function renderPng(snapshot, output, background, signal) {
    var fonts = g.document.fonts;
    if (fonts) await waitFor(fonts.ready, signal, MMS.CONFIG.PNG_FONT_TIMEOUT_MS, 'fonts');
    if (signal.aborted) throw imageError('cancelled');
    var url = URL.createObjectURL(snapshot);
    var image;
    var canvas;
    try {
      image = new g.Image();
      image.src = url;
      await waitFor(image.decode(), signal, 10000, 'decode');
      canvas = g.document.createElement('canvas');
      canvas.width = output.width;
      canvas.height = output.height;
      var context = canvas.getContext('2d');
      if (!context) throw imageError('canvas');
      if (background) {
        context.fillStyle = background;
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      context.getImageData(0, 0, 1, 1);
      var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, 'image/png'); });
      if (signal.aborted) throw imageError('cancelled');
      if (!blob || !blob.size || blob.type !== 'image/png') throw imageError('encode');
      return blob;
    } finally {
      if (image) image.removeAttribute('src');
      URL.revokeObjectURL(url);
      if (canvas) canvas.width = canvas.height = 0;
    }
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
    var config = (options && options.config) || {};
    var imageTask = false;
    var imagePreferences = { scale: 2, background: 'diagram' };

    function canCopyImage() {
      var Item = g.ClipboardItem;
      var clipboard = g.navigator && g.navigator.clipboard;
      return config.pngEnabled && config.imageClipboardEnabled && Item && clipboard &&
        typeof clipboard.write === 'function' && (!Item.supports || Item.supports('image/png'));
    }

    async function makePng(svg, preferences, background, signal) {
      if (!config.pngEnabled) throw imageError('unsupported');
      var unavailable = pngUnavailableReason(svg);
      if (unavailable) throw imageError(unavailable);
      var size = snapshotSize(svg);
      var output = pngDimensions(size, preferences.scale);
      if (!output) throw imageError('size');
      if (imageTask) throw imageError('busy');
      imageTask = true;
      var start = g.performance.now();
      try {
        if (signal.aborted) throw imageError('cancelled');
        return await renderPng(prepareSnapshot(svg, size), output, background, signal);
      } catch (error) {
        var code = error.name === 'SecurityError' ? 'canvas' : error.code;
        if (!['cancelled', 'fonts', 'canvas', 'encode', 'decode'].includes(code)) code = 'decode';
        log.debug('share.png.error', '生成 PNG 失败', { category: code, width: output.width,
          height: output.height, ms: Math.round(g.performance.now() - start) });
        throw imageError(code);
      } finally {
        imageTask = false;
      }
    }

    function downloadPng(blob, hash) {
      download(blob, filename('png', hash));
      noteExport();
      log.debug('share.png.download', '已发起 PNG 下载', { bytes: blob.size });
    }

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
      pngEnabled: config.pngEnabled === true,
      defaultFormat: function () { return config.downloadFormat; },
      setImageDefaults: function () { imagePreferences = { scale: config.pngScale || 2, background: config.pngBackground || 'diagram' }; },
      pngUnavailableReason: pngUnavailableReason,
      isImageBusy: function () { return imageTask; },
      canCopyImage: canCopyImage,
      get imagePreferences() { return imagePreferences; },
      set imagePreferences(value) { imagePreferences = value; },
      makePng: makePng,
      downloadPng: downloadPng,
      serializeSvg: serializeSvg,
      downloadPaletteTemplate: function (theme) {
        theme = MMS.palette.themeKey(theme);
        download(new Blob([MMS.palette.templateToml(theme)], { type: 'text/plain;charset=utf-8' }), 'mermaid-' + theme + '.toml');
      },
      downloadSource: function (source, hash) {
        download(new Blob([source], { type: 'text/plain;charset=utf-8' }), filename('mmd', hash));
      },
      filename: filename
    };
  }

  MMS.createExporter = createExporter;
  MMS.exportInternals = { serializeSvg: serializeSvg, filename: filename, snapshotSize: snapshotSize,
    pngDimensions: pngDimensions };
})(typeof globalThis !== 'undefined' ? globalThis : this);
