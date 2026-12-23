/* Extract a few structural features without invoking Mermaid. */
(function (g) {
  'use strict';
  var MMS = g.__MMS__ || (g.__MMS__ = {});
  var NODE = /^[\p{L}\p{N}_][\p{L}\p{N}_-]*$/u;
  var FLOW_EDGE = /<?(?:--[-ox>]|==[=>]|-\.-[>ox]?|~~~)/g;
  var SEQUENCE_EDGE = /^\s*([\p{L}\p{N}_.-]+?)\s*(?:<<)?(?:--?>>?|--?[x)]|--)(?:>>)?[+-]?\s*([\p{L}\p{N}_.-]+)\s*:/u;

  // Opaque labels and comments are removed before looking for edges. Use a
  // single pass so an unterminated quote or label does not cause backtracking.
  function structuralText(source) {
    var clean = '';
    var labelMax = 0;
    var labelAt = -1;
    var quote = '';
    var delimiters = [];
    var groups = { '[': ']', '{': '}', '(': ')' };
    var flow = /^\s*(?:%%[^\n]*\n\s*)*(?:flowchart|graph)\b/i.test(source);
    for (var i = 0; i < source.length; i += 1) {
      var ch = source[i];
      if (ch === '\\' && i + 1 < source.length) {
        i += 1;
        continue;
      }
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"') {
        quote = ch;
      } else if (delimiters.length && ch === delimiters[delimiters.length - 1]) {
        delimiters.pop();
      } else if (flow && groups[ch]) {
        delimiters.push(groups[ch]);
      } else if (flow && ch === '|' && !delimiters.length) {
        quote = ch;
      } else if (!delimiters.length && ch === '%' && source[i + 1] === '%') {
        var directive = source[i + 2] === '{';
        var end = source.indexOf(directive ? '}%%' : '\n', i + 2);
        if (end < 0) break;
        i = directive ? end + 2 : end - 1;
        continue;
      } else if (!delimiters.length) {
        clean += ch;
        continue;
      }
      if (labelAt < 0) labelAt = i;
      if (!quote && !delimiters.length) {
        labelMax = Math.max(labelMax, i - labelAt - 1);
        labelAt = -1;
      }
    }
    return { text: clean, labelMax: labelMax, incomplete: !!(quote || delimiters.length) };
  }

  function classify(source) {
    var body = source.trimStart();
    if (/^---[ \t]*\r?\n/.test(body)) {
      var closing = /\n---[ \t]*(?:\r?\n|$)/.exec(body);
      if (closing) body = body.slice(closing.index + closing[0].length);
    }
    var cleaned = structuralText(body);
    var lines = cleaned.text.split('\n').map(function (line) { return line.trim(); }).filter(Boolean);
    var lineCount = lines.length;
    var header = lines.shift() || '';
    var type = /^(?:flowchart|graph)\b/i.test(header) ? 'flowchart'
      : /^sequenceDiagram\b/i.test(header) ? 'sequence' : 'other';
    var ids = new Set();
    var depth = 0;
    var maxDepth = 0;
    var edges = 0;
    var low = cleaned.incomplete;
    function nesting(delta) {
      depth += delta;
      maxDepth = Math.max(maxDepth, depth);
      if (depth < 0) low = true;
    }
    if (type === 'flowchart') {
      // Mermaid also accepts semicolons between statements, including after its header.
      lines = header.split(';').slice(1).concat(lines).join('\n').split(/[;\n]/);
      lines.forEach(function (line) {
        var part = line.trim();
        if (!part) return;
        if (/^subgraph\b/i.test(part)) return nesting(1);
        if (/^end$/i.test(part)) return nesting(-1);
        if (/^(?:direction|classDef|class|style|linkStyle|click|accTitle|accDescr)\b/i.test(part)) return;
        var endpoints = part.split(FLOW_EDGE);
        edges += endpoints.length - 1;
        endpoints.forEach(function (endpoint) {
          var id = endpoint.trim().split(':::')[0];
          if (NODE.test(id)) ids.add(id);
          else low = true;
        });
      });
    } else if (type === 'sequence') {
      lines.forEach(function (line) {
        var participant = /^(?:participant|actor)\s+([\p{L}\p{N}_.-]+)/iu.exec(line);
        if (participant) return ids.add(participant[1]);
        if (/^(?:loop|alt|opt|par|critical|break|rect|box)\b/i.test(line)) return nesting(1);
        if (/^end\b/i.test(line)) return nesting(-1);
        if (/^(?:else|and|option|note|activate|deactivate|title|autonumber|accTitle|accDescr)\b/i.test(line)) return;
        var message = SEQUENCE_EDGE.exec(line);
        if (!message) { low = true; return; }
        ids.add(message[1]);
        ids.add(message[2]);
        edges += 1;
      });
    }
    if (depth !== 0) low = true;
    var tier = 'unknown';
    var reason = type === 'other' ? 'unsupported-type' : 'partial-syntax';
    var heavy = type === 'flowchart' ? ids.size >= 80 || edges >= 120 || maxDepth >= 4 : edges >= 100;
    if (type !== 'other' && heavy) {
      tier = 'heavy';
      reason = 'structure';
    } else if (type !== 'other' && !low && (ids.size || edges)) {
      var light = type === 'flowchart' ? ids.size <= 20 && edges <= 30 : edges <= 20;
      tier = light && maxDepth <= 1 && source.length <= 1500 ? 'light' : 'medium';
      reason = 'structure';
    }
    return { type: type, tier: tier, confidence: type !== 'other' && !low && (ids.size || edges) ? 'high' : 'low',
      reason: reason, chars: source.length, lines: lineCount,
      nodes: ids.size, edges: edges, depth: maxDepth, labelMax: cleaned.labelMax };
  }

  function createCostObserver(now) {
    var revisions = new Map();
    var buckets = new Map();
    var timeouts = new Set();
    var samples = [];
    var rank = { light: 0, medium: 1, heavy: 2, unknown: 2 };
    function boundedPut(map, key, value, cap) {
      map.delete(key);
      map.set(key, value);
      if (map.size > cap) map.delete(map.keys().next().value);
    }
    function estimateCost(source, revision, version) {
      var estimate = revisions.get(revision);
      var started = now();
      if (!estimate) {
        try {
          estimate = classify(source);
        } catch (error) {
          estimate = { type: 'other', tier: 'unknown', confidence: 'low', reason: 'analysis-failed' };
        }
        if (revision !== undefined) boundedPut(revisions, revision, estimate, 128);
      }
      var bucket = [version, estimate.type, estimate.tier,
        estimate.chars <= 1500 ? 'small' : estimate.chars <= 4096 ? 'standard' : 'large',
        estimate.depth >= 2 ? 'nested' : 'flat'].join('/');
      var prediction = Object.assign({}, estimate, { bucket: bucket, analysisMs: now() - started });
      var history = buckets.get(bucket);
      if (history && history.length >= 5) {
        var sorted = history.slice().sort(function (a, b) { return a - b; });
        var mid = Math.floor(sorted.length / 2);
        var median = (sorted[mid] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
        var observed = median >= 150 ? 'heavy' : median >= 50 ? 'medium' : 'light';
        prediction.predictedMs = median;
        if (rank[observed] > rank[prediction.tier]) {
          prediction.tier = observed;
          prediction.reason = 'observed';
        }
      }
      prediction.backgroundTimedOut = timeouts.has(bucket);
      return prediction;
    }
    function observe(estimate, outcome, layoutMs, cold, background) {
      if (!estimate) return;
      if (outcome === 'timeout') timeouts.add(estimate.bucket);
      if (outcome === 'ready' && !cold && Number.isFinite(layoutMs)) {
        var history = buckets.get(estimate.bucket) || [];
        history.push(layoutMs);
        if (history.length > 20) history.shift();
        boundedPut(buckets, estimate.bucket, history, 32);
      }
      samples.push(Object.assign({}, estimate, { outcome: outcome, layoutMs: layoutMs, cold: !!cold, background: !!background }));
      if (samples.length > 256) samples.shift();
    }
    return { estimateCost: estimateCost, observe: observe, samples: samples };
  }

  MMS.createCostObserver = createCostObserver;
  MMS.classifyCost = classify;
})(typeof globalThis !== 'undefined' ? globalThis : this);
