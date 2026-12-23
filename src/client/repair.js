/* Parser locations and conservative single-label repair candidates. */
(function (g) {
  'use strict';
  var MMS = g.__MMS__;

  function classify(error, source) {
    var message = String(error && error.message || '');
    var hash = error && error.hash;
    var line = /^(?:Parse error|Lexical error) on line (\d+):/i.exec(message);
    if (!line || !hash || !hash.loc) return null;
    return { kind: 'syntax', line: Number(line[1]), token: String(hash.token || ''),
      found: String(hash.text || '').slice(0, 8), source: source };
  }

  function locate(info, raw) {
    if (!info || !Number.isInteger(info.line) || info.line < 1 || info.line > 50000) return null;
    var fallback = { line: info.line, original: false, context: [], candidate: null };
    var rendered = info.source.replace(/^---[ \t]*\n[\s\S]*?\n---[ \t]*(?:\n|$)/, '')
      .replace(/%%\{[\s\S]*?\}%%/g, '')
      .replace(/^\s*%%(?!\{)[^\n]+\n?/gm, '').trimStart();
    var renderedLine = rendered.split('\n')[info.line - 1];
    if (!renderedLine || !renderedLine.trim()) return fallback;
    var lines = raw.replace(/\r\n?/g, '\n').split('\n');
    var hits = [];
    var first = lines.findIndex(function (line) { return line.trim(); });
    var fenceEnd = first >= 0 && lines[first].trim() === '---'
      ? lines.findIndex(function (line, i) { return i > first && line.trim() === '---'; }) : -1;
    // Only exact, unique surviving source lines get a raw location.
    for (var i = fenceEnd + 1; i < lines.length; i += 1) {
      if (lines[i].trim() === renderedLine.trim()) hits.push(i);
    }
    if (hits.length !== 1) return fallback;
    var at = hits[0];
    var start = Math.max(0, at - 2);
    var context = lines.slice(start, at + 3).map(function (text, i) {
      return { line: start + i + 1, text: text.slice(0, 300) };
    });
    var candidate = suggest(info, rendered, renderedLine, raw, at);
    return { line: at + 1, original: true, context: context, candidate: candidate };
  }

  function suggest(info, rendered, renderedLine, raw, at) {
    if (!/^(flowchart|graph)\s+[A-Z]{2}\b/i.test(rendered) || info.token !== 'PS' || info.found !== '(') return null;
    // A standalone rectangular declaration or one edge between two simple
    // node declarations. No nested shapes, comments or ambiguous edge syntax.
    var node = String.raw`[\p{L}\p{N}_][\p{L}\p{N}_-]*(?:\[[^\[\]"'&<>\\;|%\x00-\x1f]+\])?`;
    var allowed = new RegExp('^\\s*' + node + '(?:\\s*-->\\s*' + node + ')?\\s*$', 'u');
    if (!allowed.test(renderedLine)) return null;
    var invalid = Array.from(renderedLine.matchAll(/\[([^\[\]]*\([^\[\]]*)\]/g));
    if (invalid.length !== 1) return null;
    var label = invalid[0][1];
    if (!/^[^()]*(?:\([^()]+\)[^()]*)+$/.test(label) || /--|==|\.->/.test(label)) return null;
    var parts = raw.split(/(\r\n|\r|\n)/);
    var original = parts[at * 2];
    var before = '[' + label + ']';
    var after = '["' + label + '"]';
    parts[at * 2] = original.replace(before, function () { return after; });
    return { text: parts.join(''), before: original, after: parts[at * 2] };
  }

  function prepare(text) {
    if (text.length > MMS.CONFIG.MAX_SOURCE_CHARS) return { error: '源码超过 50000 字符' };
    var result = MMS.fence.stripGovernanceKeys(text);
    if (result.rejected) return { error: '源码包含被禁用的配置项' };
    if (!MMS.fence.hasDiagramBody(result.source)) return { error: '请输入 Mermaid 源码' };
    // Drafts may change diagram text, but cannot override execution config.
    var source = result.source.replace(/%%\{[\s\S]*?\}%%/g, '').replace(/^---[ \t]*\n[\s\S]*?\n---[ \t]*(?:\n|$)/, '');
    return { source: MMS.fence.normalizeSource(source) };
  }

  MMS.repair = { classify, locate, prepare };
})(globalThis);
