/* Flow palette preferences are independent of Mermaid rendering and cache keys. */
(function (g) {
  'use strict';
  var MMS = g.__MMS__ || (g.__MMS__ = {});
  var themes = ['light', 'dark'];
  var roles = ['input', 'work', 'check', 'output', 'end', 'error', 'aux'];
  var fields = ['fill', 'stroke', 'text'];
  var labels = { input: '输入与准备', work: '处理', check: '判断', output: '输出', end: '起止', error: '异常', aux: '辅助', line: '连线与箭头' };
  var themeLabels = { light: '浅色', dark: '深色' };
  var fieldLabels = { fill: '填充', stroke: '边框', text: '文字', line: '颜色' };
  var tuples = {
    dark: {
      input: ['#193655','#72adf8','#e0efff'], work: ['#123e35','#55c6a1','#d5f9ec'],
      check: ['#372c55','#b29aee','#f0e9ff'], output: ['#48341e','#efb568','#fff0d5'],
      end: ['#123b49','#59c5d9','#d3f8ff'], error: ['#4d262f','#f08798','#ffe3e7'],
      aux: ['#2e3642','#9faec1','#ecf1fa']
    },
    light: {
      input: ['#e7f1ff','#4076bb','#173f74'], work: ['#e0f6ed','#248366','#10533f'],
      check: ['#f0ebff','#8060bd','#4f367d'], output: ['#fff1dc','#b66a16','#743c09'],
      end: ['#def6fa','#227f92','#104e5e'], error: ['#ffeaed','#bf4d61','#852236'],
      aux: ['#edf1f6','#6f7e92','#344359']
    }
  };
  var defaults = {};
  themes.forEach(function (theme) {
    defaults[theme] = { line: theme === 'dark' ? '#B6C6D9' : '#526782' };
    roles.forEach(function (role) {
      var row = {};
      fields.forEach(function (field, i) { row[field] = tuples[theme][role][i].toUpperCase(); });
      defaults[theme][role] = Object.freeze(row);
      Object.freeze(tuples[theme][role]);
    });
    Object.freeze(defaults[theme]);
    Object.freeze(tuples[theme]);
  });
  Object.freeze(defaults);

  function record(value) { return value && typeof value === 'object' && !Array.isArray(value); }
  function own(object, key) {
    return record(object) && Object.hasOwn(object, key) ? object[key] : undefined;
  }
  function hex(value) {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toUpperCase() : null;
  }
  function luminance(value) {
    return value.slice(1).match(/../g).reduce(function (sum, part, i) {
      var x = parseInt(part, 16) / 255;
      return sum + [0.2126, 0.7152, 0.0722][i] * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    }, 0);
  }
  function contrast(a, b) {
    var x = luminance(a) + 0.05, y = luminance(b) + 0.05;
    return Math.max(x / y, y / x);
  }
  function themeKey(theme) { return theme === 'dark' ? 'dark' : 'light'; }

  // Sparse input is merged through the whitelist; invalid stored combinations
  // fall back as a role. Draft preview may deliberately show a low-contrast role.
  function resolve(value, theme, allowLowContrast) {
    theme = themeKey(theme);
    var base = defaults[theme];
    var patch = own(value, 'version') === 1 ? own(value, theme) : undefined;
    var result = {};
    roles.forEach(function (role) {
      var row = {}, custom = own(patch, role);
      fields.forEach(function (field) { row[field] = hex(own(custom, field)) || base[role][field]; });
      if (!allowLowContrast && (contrast(row.fill, row.stroke) < 3 || contrast(row.fill, row.text) < 4.5)) row = { ...base[role] };
      result[role] = row;
    });
    result.line = hex(own(patch, 'line')) || base.line;
    return result;
  }
  function full(value) {
    return { version: 1, light: resolve(value, 'light'), dark: resolve(value, 'dark') };
  }
  function compact(value, allowLowContrast) {
    var result = { version: 1 };
    themes.forEach(function (theme) {
      var row = resolve(value, theme, allowLowContrast), patch = {};
      roles.forEach(function (role) {
        var custom = {};
        fields.forEach(function (field) {
          if (row[role][field] !== defaults[theme][role][field]) custom[field] = row[role][field];
        });
        if (Object.keys(custom).length) patch[role] = custom;
      });
      if (row.line !== defaults[theme].line) patch.line = row.line;
      if (Object.keys(patch).length) result[theme] = patch;
    });
    return Object.keys(result).length > 1 ? result : null;
  }
  function key(value, theme) {
    return JSON.stringify(theme ? resolve(value, theme) : compact(value));
  }
  // Validate both themes, including sparse inputs. Unknown fields are ignored,
  // but invalid values in any supported field prevent a write.
  function validate(value) {
    var errors = [], warnings = [];
    function issue(theme, role, field, message, warning) {
      (warning ? warnings : errors).push({ theme: theme, role: role, field: field, message: themeLabels[theme] + ' · ' + labels[role] + '的' + fieldLabels[field] + '：' + message });
    }
    if (value != null && own(value, 'version') !== 1) {
      return { errors: [{ message: '不支持的配色版本' }], warnings: [] };
    }
    themes.forEach(function (theme) {
      var patch = own(value, theme);
      if (patch !== undefined && !record(patch)) {
        errors.push({ message: themeLabels[theme] + '配色格式无效' });
        return;
      }
      var row = resolve(value, theme, true);
      roles.concat('line').forEach(function (role) {
        var custom = own(patch, role);
        if (role !== 'line' && custom !== undefined && !record(custom)) {
          issue(theme, role, 'fill', '角色配色格式无效');
          return;
        }
        (role === 'line' ? ['line'] : fields).forEach(function (field) {
          var color = role === 'line' ? custom : own(custom, field);
          if (color !== undefined && !hex(color)) issue(theme, role, field, '请输入 6 位十六进制颜色，如 #FFF4CC');
        });
        if (role === 'line') {
          var ratio = contrast(row.line, theme === 'dark' ? '#202124' : '#FFFFFF');
          if (ratio < 3) issue(theme, role, 'line', '示例背景对比度为 ' + ratio.toFixed(2) + '∶1，请检查', true);
          return;
        }
        ['stroke', 'text'].forEach(function (field) {
          var ratio = contrast(row[role].fill, row[role][field]), minimum = field === 'stroke' ? 3 : 4.5;
          if (ratio < minimum) issue(theme, role, field, '对比度为 ' + ratio.toFixed(2) + '∶1，至少需要 ' + minimum + '∶1');
        });
      });
    });
    return { errors: errors, warnings: warnings };
  }

  // Standalone Alacritty-style theme files: only single-line quoted strings
  // in [colors.*] tables. No imports, arbitrary configuration or evaluation.
  var ansiNames = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
  var maxThemeSize = 64 * 1024;
  function parseToml(text) {
    if (typeof text !== 'string' || text.length > maxThemeSize) throw Error('主题文件不能超过 64 KiB');
    var tables = Object.create(null), table;
    text.replace(/^\uFEFF/, '').split(/\r?\n/).forEach(function (line, i) {
      var value = line.trim();
      if (!value || value.startsWith('#')) return;
      var header = /^\[\s*(colors\.[a-zA-Z0-9_-]+)\s*\]\s*(?:#.*)?$/.exec(value);
      if (header) {
        var section = header[1];
        if (Object.hasOwn(tables, section)) throw Error('第 ' + (i+1) + ' 行：重复的表 ' + section);
        table = tables[section] = Object.create(null);
        return;
      }
      var pair = /^([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"\\]*)"|'([^']*)')\s*(?:#.*)?$/.exec(value);
      if (!table || !pair) throw Error('第 ' + (i+1) + ' 行：仅支持 [colors.*] 表及单行引号字符串');
      var name = pair[1];
      if (Object.hasOwn(table, name)) throw Error('第 ' + (i+1) + ' 行：重复的键 ' + name);
      table[name] = pair[2] === undefined ? pair[3] : pair[2];
    });
    function get(section, name) {
      var raw = tables[section] && tables[section][name];
      if (raw === undefined) throw Error('缺少 [' + section + '] 的 ' + name);
      var color = hex(raw.replace(/^0x/i, '#'));
      if (!color) throw Error('[' + section + '] 的 ' + name + ' 必须是 #RRGGBB 或 0xRRGGBB');
      return color;
    }
    var normal = {};
    ansiNames.forEach(function (name) { normal[name] = get('colors.normal', name); });
    return { background: get('colors.primary', 'background'), foreground: get('colors.primary', 'foreground'), normal: normal };
  }
  function blend(a, b, amount) {
    return '#' + [1, 3, 5].map(function (i) {
      var x = parseInt(a.slice(i, i+2), 16), y = parseInt(b.slice(i, i+2), 16);
      return Math.round(x + (y-x)*amount).toString(16).padStart(2, '0');
    }).join('').toUpperCase();
  }
  function ensureContrast(color, background, minimum) {
    if (contrast(color, background) >= minimum) return color;
    var end = contrast('#000000', background) >= contrast('#FFFFFF', background) ? '#000000' : '#FFFFFF';
    for (var i=1; i<=20; i++) {
      var candidate = blend(color, end, i/20);
      if (contrast(candidate, background) >= minimum) return candidate;
    }
    return end;
  }
  function fromToml(text, theme) {
    var scheme = parseToml(text), bg = scheme.background, fg = scheme.foreground, normal = scheme.normal;
    var accents = { input: normal.blue, work: normal.green, check: normal.magenta, output: normal.yellow,
      end: normal.cyan, error: normal.red, aux: contrast(normal.black,bg) > contrast(normal.white,bg) ? normal.black : normal.white };
    var result = {};
    roles.forEach(function (role) {
      var accent = accents[role], fill = blend(bg, accent, .16);
      result[role] = { fill: fill, stroke: ensureContrast(accent, fill, 3), text: ensureContrast(fg, fill, 4.5) };
    });
    result.line = ensureContrast(fg, themeKey(theme) === 'dark' ? '#202124' : '#FFFFFF', 3);
    return result;
  }
  function templateToml(theme) {
    var dark = themeKey(theme) === 'dark';
    var normal = dark ? ['#45475A','#F38BA8','#A6E3A1','#F9E2AF','#89B4FA','#CBA6F7','#94E2D5','#CDD6F4']
      : ['#343A40','#A63245','#24744E','#9D650A','#3266A8','#7952A6','#227987','#E8EBF0'];
    return '# Mermaid Studio / Alacritty-style color scheme\n[colors.primary]\nbackground = "' +
      (dark ? '#1E1E2E' : '#FFFFFF') + '"\nforeground = "' + (dark ? '#CDD6F4' : '#303846') +
      '"\n\n[colors.normal]\n' + ansiNames.map(function (name, i) { return name + ' = "' + normal[i] + '"'; }).join('\n') + '\n';
  }

  MMS.palette = { themes, roles, fields, labels, themeLabels, fieldLabels, defaults, tuples,
    hex, contrast, themeKey, resolve, full, compact, key, validate, fromToml, templateToml, maxThemeSize,
    unknownVersion: function (value) { return value != null && own(value, 'version') !== 1; },
    isFlow: function (source) { return /^[ \t]*(?:flowchart|graph)\b/im.test(source); } };
})(typeof globalThis !== 'undefined' ? globalThis : this);
