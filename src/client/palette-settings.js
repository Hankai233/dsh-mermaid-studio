/* Settings editor: two independent drafts, one atomic preference write. */
(function (g) {
  'use strict';
  var MMS = g.__MMS__, P = MMS.palette;
  MMS.createPaletteSettings = function (React, app) {
    var h = React.createElement;

    var labels = { input: '读取配置', check: '校验通过？', work: '执行任务', error: '报告错误', output: '导出结果', aux: '日志', end: '完成' };
    function sample(theme, colors) {
      var bg = theme === 'dark' ? '#202124' : '#FFFFFF';
      var line = colors.line;
      var positions = { input: [110, 30], check: [110, 88], work: [110, 145], error: [219, 145], output: [110, 200], aux: [219, 200], end: [110, 255] };
      var elements = [
        h('rect', { key: 'bg', x: 0, y: 0, width: 280, height: 322, rx: 8, fill: bg }),
        h('defs', { key: 'defs' }, h('marker', { id: 'mms-palette-preview-arrow', markerWidth: 7, markerHeight: 7, refX: 6, refY: 3.5, orient: 'auto' }, h('path', { d: 'M0 0 L7 3.5 L0 7 Z', fill: line }))),
        ...['M110 46 V63','M110 113 V129','M161 88 H219 V129','M110 161 V184','M110 216 V239','M157 145 H169 V200 H172'].map(function (d, i) {
          return h('path', { key: 'edge'+i, d: d, fill: 'none', stroke: line, strokeWidth: 1.5, strokeDasharray: i === 5 ? '4 3' : undefined, markerEnd: 'url(#mms-palette-preview-arrow)' });
        })
      ];
      Object.keys(positions).forEach(function (r) {
        var x = positions[r][0], y = positions[r][1], c = colors[r];
        elements.push(h('g', {key: r},
          r === 'check' ? h('polygon', { points: x+','+(y-25)+' '+(x+51)+','+y+' '+x+','+(y+25)+' '+(x-51)+','+y, fill: c.fill, stroke: c.stroke, strokeWidth: 1.5 })
            : h('rect', { x: x-47, y: y-16, width: 94, height: 32, rx: 7, fill: c.fill, stroke: c.stroke, strokeWidth: 1.5 }),
          h('text', { x: x, y: y+4, fill: c.text, textAnchor: 'middle', fontSize: 11 }, labels[r])));
      });
      var group = colors.aux.stroke;
      elements.push(h('rect', { key: 'group', x: 52, y: 282, width: 176, height: 29, rx: 10, fill: group, fillOpacity: theme === 'dark' ? .085 : .065, stroke: group, strokeOpacity: .55 }),
        h('text', { key: 'group-label', x: 140, y: 300, textAnchor: 'middle', fontSize: 10, fill: theme === 'dark' ? '#eee' : '#333' }, '同类分组框'));
      return h('svg', { viewBox: '0 0 280 322', role: 'img', 'aria-label': P.themeLabels[theme] + '七类流程图节点、连线和分组预览' }, elements);
    }

    return function PaletteSettings(props) {
      var current = P.themeKey(app.theme());
      var [theme, setTheme] = React.useState(current);
      var [baseline, setBaseline] = React.useState(P.key(app.config.flowPalette));
      var [draft, setDraft] = React.useState(function () { return P.full(app.config.flowPalette); });
      var [files, setFiles] = React.useState({});
      var [error, setError] = React.useState('');
      var [reading, setReading] = React.useState(false);
      var [dragging, setDragging] = React.useState(false);
      var [confirm, setConfirm] = React.useState('');
      var [conflict, setConflict] = React.useState(false);
      var readId = React.useRef(0);
      var fileInput = React.useRef(null);
      var dragDepth = React.useRef(0);
      var redraw = React.useState(0)[1];
      React.useEffect(function () { return MMS.theme.subscribe(function () { redraw(function (n) { return n+1; }); }); }, []);
      var savedKey = P.key(app.config.flowPalette);
      var changed = P.key(draft) !== baseline;
      function load(value) {
        readId.current++;
        setBaseline(P.key(value)); setDraft(P.full(value)); setFiles({});
        setError(''); setReading(false); setConflict(false); setConfirm('');
        clearDrag();
      }
      React.useEffect(function () {
        if (savedKey !== baseline) {
          if (!changed && !reading) load(app.config.flowPalette);
          else setConflict(true);
        } else setConflict(false);
      }, [savedKey, baseline, changed, reading]);
      React.useEffect(function () {
        return function () { readId.current++; props.api.current = null; };
      }, []);
      function requestClose() {
        if (changed || reading) setConfirm('close'); else props.close();
      }
      function resetAll() { load(null); props.reset(); }
      props.api.current = {
        close: requestClose,
        reset: function () { if (changed || reading) setConfirm('reset'); else resetAll(); }
      };
      function clearDrag() {
        dragDepth.current = 0;
        setDragging(false);
      }
      function fileDrag(event) {
        var transfer = event.dataTransfer;
        return transfer && (Array.from(transfer.types || []).includes('Files') ||
          Array.from(transfer.items || []).some(function (item) { return item.kind === 'file'; }) ||
          (transfer.files && transfer.files.length));
      }
      function dragEnter(event) {
        if (!fileDrag(event)) return;
        event.preventDefault(); event.stopPropagation();
        dragDepth.current++;
        if (!reading) setDragging(true);
      }
      function dragOver(event) {
        if (!fileDrag(event)) return;
        event.preventDefault(); event.stopPropagation();
        event.dataTransfer.dropEffect = reading ? 'none' : 'copy';
        if (!reading) setDragging(true);
      }
      function dragLeave(event) {
        if (!dragDepth.current && !dragging && !fileDrag(event)) return;
        event.stopPropagation();
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDragging(false);
      }
      function dropFile(event) {
        if (!fileDrag(event)) { clearDrag(); return; }
        event.preventDefault(); event.stopPropagation();
        clearDrag();
        return importFiles(event.dataTransfer.files);
      }
      function importFile(event) {
        var input = event.target, selected = Array.from(input.files || []);
        input.value = '';
        return importFiles(selected);
      }
      async function importFiles(selected) {
        if (reading || !selected || !selected.length) return;
        if (selected.length !== 1) { setError('每次只能导入一个 .toml 主题文件'); return; }
        var file = selected[0];
        clearDrag();
        var target = theme, id = ++readId.current;
        setError(''); setReading(true);
        try {
          if (!/\.toml$/i.test(file.name)) throw Error('请选择 .toml 主题文件');
          if (file.size > P.maxThemeSize) throw Error('主题文件不能超过 64 KiB');
          var colors = P.fromToml(await file.text(), target);
          if (readId.current !== id) return;
          setDraft(function (old) { return { ...old, [target]: colors }; });
          setFiles(function (old) { return { ...old, [target]: file.name }; });
        } catch (e) {
          if (readId.current === id) setError(e.message || '无法读取主题文件');
        } finally {
          if (readId.current === id) setReading(false);
        }
      }
      function restore() {
        setDraft(function (old) { return { ...old, [theme]: P.resolve(null, theme) }; });
        setFiles(function (old) { var next = { ...old }; delete next[theme]; return next; });
        setError('');
      }
      function apply(overwrite) {
        if (!changed || reading || error) return;
        var result = app.preferences.setFlowPalette(draft, baseline, overwrite);
        if (result.conflict) { setConflict(true); setConfirm('conflict'); return; }
        if (result.invalid) { setError('主题校验失败，请重新导入'); return; }
        load(app.config.flowPalette);
        props.feedback(result.saved ? '配色已保存' : '配色仅本窗口有效');
        props.close();
      }
      function button(label, fn, disabled, primary) {
        return h('button', { type: 'button', className: 'mms-btn mms-pref-action' + (primary ? ' mms-pref-primary' : ''), disabled: !!disabled, onClick: fn }, label);
      }
      var colors = P.resolve(draft, theme);
      var custom = P.key(draft, theme) !== P.key(null, theme);
      return h('section', { className: 'mms-pref-group mms-palette-panel', id: 'mms-flow-palette-panel', 'aria-label': '流程图配色', onKeyDown: function (event) {
        if (event.key === 'Escape' && !event.defaultPrevented) { event.stopPropagation(); event.preventDefault(); requestClose(); }
      } },
        h('div', { className: 'mms-palette-heading' }, h('h3', null, '流程图配色'), button('收起', requestClose)),
        h('div', { className: 'mms-pref-actions', role: 'group', 'aria-label': '导入目标主题' }, P.themes.map(function (t) {
          return h('button', { key:t, type:'button', className:'mms-btn mms-pref-action', disabled:reading, 'aria-pressed': theme===t, onClick:function(){setTheme(t);setError('');} }, P.themeLabels[t] + (t===current ? ' · 当前使用' : ''));
        })),
        app.config.flowPaletteUnknown && h('p', { role: 'status' }, '已忽略不支持版本的配色，其他偏好保持不变。'),
        !app.config.autoColors && h('p', { className: 'mms-pref-usage' }, '仅对已开启自动配色的流程图生效。'),
        conflict && h('div', { className:'mms-pref-confirm', role:'status' }, '配色已在其他窗口更改。', h('div', { className:'mms-pref-actions' }, button('载入新版', function(){load(app.preferences.latestPalette());}), button('用草稿覆盖', function(){setConfirm('conflict');}, reading||!!error))),
        h('div', {className: 'mms-palette-layout'},
          h('div', {className: 'mms-palette-import'},
            h('p', {className:'mms-pref-usage'}, '导入 Alacritty 风格的独立 TOML 色板，自动生成整套流程图配色。'),
            h('div', {className:'mms-palette-file', role:'group', 'aria-label':'导入主题文件',
              'data-dragging': dragging && !reading ? 'true' : undefined, 'aria-busy': reading,
              onDragEnter:dragEnter, onDragOver:dragOver, onDragLeave:dragLeave, onDrop:dropFile},
              h('input', {type:'file', ref:fileInput, className:'mms-palette-file-input', hidden:true, accept:'.toml', disabled:reading, 'aria-label':'导入主题文件', onChange:importFile}),
              h('span', {className:'mms-palette-drop-title'}, dragging && !reading ? '松开以导入主题' : '将 TOML 文件拖到这里'),
              button('选择文件',function(){if(fileInput.current) fileInput.current.click();},reading),
              h('small', {className:'mms-pref-usage'}, '.toml · 最大 64 KiB')),
            h('p', {role:'status', className:'mms-palette-filename'}, reading ? '正在读取主题…' : files[theme] || (custom ? '已自定义' : '内置配色')),
            h('div', {className:'mms-pref-actions'},
              button('下载 TOML 模板',function(){
                try { app.exporter.downloadPaletteTemplate(theme); }
                catch (e) { props.feedback('模板下载失败，请重试'); }
              }),
              button('恢复当前主题', restore, reading || (!custom && !error))),
            error && h('p',{className:'mms-palette-error',role:'alert'},error)),
          h('div',{className:'mms-palette-preview'},sample(theme, colors),h('small',{className:'mms-pref-usage'},'预览 · 应用后才会更新对话图表。'))),
        confirm && h('div',{className:'mms-pref-confirm',role:'group','aria-label':'确认配色操作'},h('p',null,confirm==='conflict'?'覆盖其他窗口保存的新配色？':'未应用的配色草稿将丢弃。'),
          h('div',{className:'mms-pref-actions'},button('继续编辑',function(){setConfirm('');}),button(confirm==='conflict'?'确认覆盖':'放弃修改',function(){if(confirm==='conflict')apply(true);else if(confirm==='reset')resetAll();else {readId.current++;props.close();}},confirm==='conflict'&&(reading||!!error),true))),
        h('div',{className:'mms-pref-actions'},button('取消',requestClose),button('应用配色',function(){if(conflict)setConfirm('conflict');else apply(false);},!changed||reading||!!error,true)));
    };
  };
})(globalThis);
