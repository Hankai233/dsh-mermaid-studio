import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const preferenceKey = 'mms:preferences';
const example = { version: 1, light: { check: { fill: '#fff4cc', stroke: '#986000', text: '#593500' } } };
const copy = value => JSON.parse(JSON.stringify(value));
async function load(options = {}) {
  const store = new Map(), events = new Map();
  let writes = 0;
  const storage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => { writes++; if (options.denied) throw Error('denied'); store.set(key, value); },
    removeItem: key => store.delete(key)
  };
  const context = vm.createContext({ localStorage: storage, addEventListener: (name, cb) => events.set(name, cb),
    removeEventListener: name => events.delete(name), __DSH_MMS_CONFIG__: {explicit: ['autoColors', 'flowPalette'], autoColors: false, flowPalette: example} });
  for (const file of ['palette', 'config', 'diagram', 'card']) {
    vm.runInContext(await readFile(new URL('../src/client/'+file+'.js', import.meta.url), 'utf8'), context);
  }
  const api = context.__MMS__;
  function inject(values) { store.set(preferenceKey, JSON.stringify({schema: 1, values})); }
  return { api, store, events, inject, writes: () => writes };
}

test('default palettes, sparse uppercase normalization, role fallback and own-property whitelist', async () => {
  const {api:{palette:p}} = await load();
  const patched = p.compact(example);
  assert.deepEqual(copy(patched), {version:1,light:{check:{fill:'#FFF4CC',stroke:'#986000',text:'#593500'}}});
  assert.equal(p.key(patched, 'dark'), p.key(null, 'dark'));
  assert.equal(p.compact(p.full(null)), null);
  assert.equal(p.compact({version: 2, light: example.light}), null);
  assert.equal(p.compact({version: 1, light: {check: {fill:'url(evil)',stroke:'#FDE68A'}}}), null);
  assert.equal(p.compact({version: 1, dark: [], light: Object.create({check: example.light.check})}), null);
  assert.equal(p.resolve(example,'default').check.fill, '#FFF4CC');
  assert.equal(p.validate(example).errors.length, 0);
  assert.equal(p.validate({version:1,light:{check:{stroke:'#FDE68A'}}}).errors[0].field,'stroke');
  assert.ok(p.validate({version:1,light:{check:{fill:'transparent'}}}).errors.length);
  assert.ok(p.validate({version:1,dark:[]}).errors.length);
  assert.ok(p.validate({version:1,light:{line:'#FFFFFF'}}).warnings.length);
});

test('TOML terminal palettes map accents to readable semantic colors and reject invalid files', async () => {
  const {api:{palette:p}} = await load();
  for (const theme of ['light','dark']) {
    const template=p.templateToml(theme);
    const colors=p.fromToml('\uFEFF'+template.replace(/\n/g,'\r\n')+'\r\n[colors.bright]\r\nred = "#FFFFFF" # optional\r\n',theme);
    assert.equal(p.validate({version:1,[theme]:colors}).errors.length,0);
    assert.equal(p.validate({version:1,[theme]:colors}).warnings.length,0);
    assert.notEqual(colors.input.fill,colors.error.fill);
    assert.deepEqual(copy(colors),copy(p.fromToml(template.replace(/"#/g,"'0x").replace(/"\n/g,"'\n"),theme)));
    assert.throws(()=>p.fromToml(template.replace(/red = "[^"]+"/,'red = "url(evil)"'),theme),/red/);
    assert.throws(()=>p.fromToml(template.replace(/blue = "[^"]+"\n/,''),theme),/blue/);
    assert.throws(()=>p.fromToml(template+'red = "#123456"\n',theme),/重复/);
    assert.throws(()=>p.fromToml(template+'\n[colors.normal]\n',theme),/重复/);
    assert.throws(()=>p.fromToml('import = ["secret.toml"]\n'+template,theme),/第 1 行/);
    assert.throws(()=>p.fromToml(' '.repeat(p.maxThemeSize+1),theme),/64 KiB/);
    const lowContrast=template.replace(/#[0-9A-F]{6}/g,'#777777');
    const resolved=p.fromToml(lowContrast,theme);
    for (const r of p.roles) {
      assert.ok(p.contrast(resolved[r].fill,resolved[r].stroke)>=3);
      assert.ok(p.contrast(resolved[r].fill,resolved[r].text)>=4.5);
    }
  }
});

test('one atomic save merges other settings, no-op events compare by value, no palette host lock', async () => {
  const t = await load(), {api, events, inject, store} = t;
  inject({fontSize:18,flowPalette:{version:9}});
  const config = api.resolveConfig(), prefs = api.createPreferences(config), changes=[];
  prefs.subscribe(keys => changes.push([...keys]));
  assert.equal(config.flowPaletteUnknown,true);
  assert.equal(config.flowPalette,null);
  assert.equal(config.autoColors,false);
  assert.equal(t.writes(),0);
  assert.equal(prefs.setFlowPalette(example,api.palette.key(null)).saved,true);
  assert.equal(t.writes(),1);
  assert.equal(config.flowPalette.light.check.fill,'#FFF4CC');
  assert.deepEqual(changes.pop(),['flowPalette']);
  const document = JSON.parse(store.get(preferenceKey));
  assert.equal(document.values.fontSize,18);
  inject({fontSize:20,flowPalette:example});
  events.get('storage')({key:preferenceKey});
  assert.deepEqual(changes.pop(),['fontSize']);
  assert.equal(prefs.setFlowPalette(null,api.palette.key(null)).conflict,true);
  assert.equal(t.writes(),1);
  assert.equal(prefs.setFlowPalette(null,api.palette.key(null),true).saved,true);
  assert.equal(Object.hasOwn(JSON.parse(store.get(preferenceKey)).values,'flowPalette'),false);
  prefs.dispose();
});

test('rejected draft does not persist, storage failure uses temporary palette, reset clears it', async () => {
  const t = await load({denied:true}), {api} = t;
  const config = api.resolveConfig(), prefs = api.createPreferences(config);
  assert.equal(prefs.setFlowPalette({version:1, light:{line:'red'}},api.palette.key(null)).invalid,true);
  assert.equal(t.writes(),0);
  assert.equal(prefs.setFlowPalette(example,api.palette.key(null)).saved,false);
  assert.equal(prefs.sources.flowPalette,'本窗口');
  assert.equal(config.flowPalette.light.check.stroke,'#986000');
  assert.equal(prefs.reset(),false);
  assert.equal(config.flowPalette,null);
});
