/* Settings editor: two independent drafts, one atomic preference write. */
(function (g) {
  'use strict';
  var MMS = g.__MMS__, P = MMS.palette;
  MMS.createPaletteSettings = function (React, app) {
    var h = React.createElement;
    var names = P.roles.concat('line');
    var labels = { input: '读取配置', check: '校验通过？', work: '执行任务', error: '报告错误', output: '导出结果', aux: '日志', end: '完成' };
    function sample(theme, colors, role) {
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
        var x = positions[r][0], y = positions[r][1], c = colors[r], selected = r === role;
        elements.push(h('g', {key: r},
          r === 'check' ? h('polygon', { points: x+','+(y-25)+' '+(x+51)+','+y+' '+x+','+(y+25)+' '+(x-51)+','+y, fill: c.fill, stroke: c.stroke, strokeWidth: selected ? 2.5 : 1.5 })
            : h('rect', { x: x-47, y: y-16, width: 94, height: 32, rx: 7, fill: c.fill, stroke: c.stroke, strokeWidth: selected ? 2.5 : 1.5 }),
          h('text', { x: x, y: y+4, fill: c.text, textAnchor: 'middle', fontSize: 11 }, labels[r])));
      });
      var group = colors[role === 'line' ? 'aux' : role].stroke;
      elements.push(h('rect', { key: 'group', x: 52, y: 282, width: 176, height: 29, rx: 10, fill: group, fillOpacity: theme === 'dark' ? .085 : .065, stroke: group, strokeOpacity: .55 }),
        h('text', { key: 'group-label', x: 140, y: 300, textAnchor: 'middle', fontSize: 10, fill: theme === 'dark' ? '#eee' : '#333' }, '同类分组框'));
      return h('svg', { viewBox: '0 0 280 322', role: 'img', 'aria-label': P.themeLabels[theme] + '七类流程图节点、连线和分组预览' }, elements);
    }

    return function PaletteSettings(props) {
      var current = P.themeKey(app.theme());
      var [theme, setTheme] = React.useState(current);
      var [role, setRole] = React.useState('check');
      var [baseline, setBaseline] = React.useState(P.key(app.config.flowPalette));
      var [draft, setDraft] = React.useState(function () { return P.full(app.config.flowPalette); });
      var [raw, setRaw] = React.useState({});
      var [confirm, setConfirm] = React.useState('');
      var [conflict, setConflict] = React.useState(false);
      var [destination, setDestination] = React.useState(null);
      var redraw = React.useState(0)[1];
      React.useEffect(function () { return MMS.theme.subscribe(function () { redraw(function (n) { return n+1; }); }); }, []);
      var savedKey = P.key(app.config.flowPalette);
      var changed = JSON.stringify(P.compact(draft, true)) !== baseline || Object.keys(raw).length > 0;
      function load(value) {
        setBaseline(P.key(value)); setDraft(P.full(value)); setRaw({}); setConflict(false); setConfirm('');
      }
      React.useEffect(function () {
        if (savedKey !== baseline) {
          if (!changed) load(app.config.flowPalette);
          else setConflict(true);
        } else setConflict(false);
      }, [savedKey, baseline, changed]);
      React.useEffect(function () {
        if (!destination) return;
        var element = g.document.getElementById(destination);
        if (element) element.focus();
        setDestination(null);
      }, [theme, role, destination]);
      React.useEffect(function () {
        return function () { props.api.current = null; };
      }, []);
      function requestClose() {
        if (changed) setConfirm('close'); else props.close();
      }
      function resetAll() {
        load(null);
        props.reset();
      }
      props.api.current = {
        close: requestClose,
        reset: function () { if (changed) setConfirm('reset'); else resetAll(); }
      };
      function id(t, r, f) { return 'mms-palette-' + t + '-' + r + '-' + f; }
      function get(t, r, f) { return r === 'line' ? draft[t].line : draft[t][r][f]; }
      function update(r, f, value) {
        var fieldId = id(theme, r, f), color = P.hex(value);
        setRaw(function (old) {
          var next = { ...old };
          if (color) delete next[fieldId]; else next[fieldId] = { theme: theme, role: r, field: f, value: value };
          return next;
        });
        if (color) setDraft(function (old) {
          var next = { ...old[theme] };
          if (r === 'line') next.line = color;
          else next[r] = { ...next[r], [f]: color };
          return { ...old, [theme]: next };
        });
      }
      function restore(r, field) {
        var targets = r ? [r] : names;
        setDraft(function (old) {
          var next = { ...old[theme] };
          targets.forEach(function (name) {
            if (name === 'line') next.line = P.defaults[theme].line;
            else if (field) next[name] = { ...next[name], [field]: P.defaults[theme][name][field] };
            else next[name] = { ...P.defaults[theme][name] };
          });
          return { ...old, [theme]: next };
        });
        setRaw(function (old) {
          var next = { ...old };
          targets.forEach(function (name) {
            (name === 'line' ? ['line'] : field ? [field] : P.fields).forEach(function (f) { delete next[id(theme, name, f)]; });
          });
          return next;
        });
      }
      var validation = P.validate(draft);
      var invalid = Object.values(raw).map(function (e) { return { ...e, message: P.themeLabels[e.theme] + ' · ' + P.labels[e.role] + ' · ' + P.fieldLabels[e.field] + '：请输入 6 位十六进制颜色，如 #FFF4CC' }; });
      var errors = invalid.concat(validation.errors);
      function apply(overwrite) {
        if (!changed || errors.length) return;
        var result = app.preferences.setFlowPalette(draft, baseline, overwrite);
        if (result.conflict) { setConflict(true); setConfirm('conflict'); return; }
        if (result.invalid) return;
        load(app.config.flowPalette);
        props.feedback(result.saved ? '配色已保存' : '配色仅本窗口有效');
        props.close();
      }
      function button(label, fn, disabled, primary, ariaLabel) {
        return h('button', { type: 'button', className: 'mms-btn mms-pref-action' + (primary ? ' mms-pref-primary' : ''), disabled: !!disabled, onClick: fn, 'aria-label': ariaLabel }, label);
      }
      function jump(e) {
        setTheme(e.theme); setRole(e.role); setDestination(id(e.theme,e.role,e.field));
      }
      var colors = P.resolve(draft, theme, true);
      function roleChanged(name) {
        return name === 'line' ? colors.line !== P.defaults[theme].line : P.fields.some(function (f) { return colors[name][f] !== P.defaults[theme][name][f]; });
      }
      function roleLabel(name) { return P.labels[name] + (roleChanged(name) ? ' · 已修改' : ''); }
      return h('section', { className: 'mms-pref-group mms-palette-panel', id: 'mms-flow-palette-panel', 'aria-label': '流程图配色', onKeyDown: function (event) {
        if (event.key === 'Escape' && !event.defaultPrevented) { event.stopPropagation(); event.preventDefault(); requestClose(); }
      } },
        h('div', { className: 'mms-palette-heading' }, h('h3', null, '流程图配色'), button('收起', requestClose)),
        h('div', { className: 'mms-pref-actions', role: 'group', 'aria-label': '编辑主题' }, P.themes.map(function (t) {
          return h('button', { key:t, type:'button', className:'mms-btn mms-pref-action', 'aria-pressed': theme===t, onClick:function(){setTheme(t);} }, P.themeLabels[t] + (t===current ? ' · 当前使用' : ''));
        })),
        app.config.flowPaletteUnknown && h('p', { role: 'status' }, '已忽略不支持版本的配色，其他偏好保持不变。'),
        !app.config.autoColors && h('p', { className: 'mms-pref-usage' }, '仅对已开启自动配色的流程图生效。'),
        conflict && h('div', { className:'mms-pref-confirm', role:'status' }, '配色已在其他窗口更改。', h('div', { className:'mms-pref-actions' }, button('载入新版', function(){load(app.preferences.latestPalette());}), button('用草稿覆盖', function(){setConfirm('conflict');}, !!errors.length))),
        h('div', {className: 'mms-palette-layout'},
          h('div', {className: 'mms-palette-edit'},
            h('div', {className:'mms-palette-roles', role:'group', 'aria-label':'节点角色'}, names.map(function(name){
              var c = colors[name];
              return h('button', {key:name, type:'button', 'aria-pressed':role===name, onClick:function(){setRole(name);}}, h('span', {className:'mms-palette-swatch', style: name==='line'?{background:c}:{background:c.fill,borderColor:c.stroke,color:c.text}}, name==='line'?'':'Aa'), roleLabel(name));
            })),
            h('label', {className:'mms-palette-role-select'}, '角色', h('select', {value:role, onChange:function(e){setRole(e.target.value);}}, names.map(function(n){return h('option',{key:n,value:n},roleLabel(n));}))),
            h('h4',null,P.labels[role]),
            (role === 'line' ? ['line'] : P.fields).map(function (f) {
              var fieldId = id(theme, role, f), name = P.themeLabels[theme]+' · '+P.labels[role]+' · '+P.fieldLabels[f];
              var value = get(theme, role, f), err = errors.find(function(e){ return e.theme===theme && e.role===role && e.field===f; });
              return h('div',{key:f,className:'mms-palette-field'},
                h('label',{htmlFor:fieldId},P.fieldLabels[f]),
                h('input',{type:'color',value:value,'aria-label':name+'取色器',onChange:function(e){update(role,f,e.target.value);}}),
                h('input',{type:'text',id:fieldId,value:raw[fieldId]?raw[fieldId].value:value, 'aria-label':name,'aria-invalid':!!err,'aria-describedby':err?fieldId+'-error':undefined,spellCheck:false, onChange:function(e){update(role,f,e.target.value);}}),
                button('恢复',function(){restore(role,f);},false,false,'恢复 '+name),
                err && h('small',{id:fieldId+'-error',className:'mms-palette-error'},err.message));
            }),
            role !== 'line' && h('p',{className:'mms-pref-usage'},'边框色也会影响同类分组。')),
          h('div',{className:'mms-palette-preview'},sample(theme, colors,role),h('small',{className:'mms-pref-usage'},'示例仅预览草稿，不更改对话图表。'))),
        errors.length > 0 && h('div',{className:'mms-palette-error',role:'alert'},'请修正配色后应用：',errors.map(function(e,i){return h('div',{key:i},button(e.message,function(){if(e.theme)jump(e);}));})),
        validation.warnings.map(function(e,i){return h('p',{key:i,className:'mms-pref-usage'},e.message);}),
        confirm && h('div',{className:'mms-pref-confirm',role:'group','aria-label':'确认配色操作'},h('p',null,confirm==='conflict'?'覆盖其他窗口保存的新配色？':'未应用的配色草稿将丢弃。'),
          h('div',{className:'mms-pref-actions'},button('继续编辑',function(){setConfirm('');}),button(confirm==='conflict'?'确认覆盖':'放弃修改',function(){if(confirm==='conflict')apply(true);else if(confirm==='reset')resetAll();else props.close();},confirm==='conflict'&&!!errors.length,true))),
        h('div',{className:'mms-pref-actions'},button('恢复此角色',function(){restore(role);}),button('恢复当前主题',function(){restore();}),button('取消',props.close),button('应用配色',function(){if(conflict)setConfirm('conflict');else apply(false);},!changed||!!errors.length,true)));
    };
  };
})(globalThis);
