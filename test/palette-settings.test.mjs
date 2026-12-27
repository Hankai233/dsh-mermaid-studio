import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

// Exercise the settings editor's actual callbacks with a deterministic hook
// runner. Browser/real React layout is checked separately by the host QA.
test('palette settings drafts are staged across themes and only Apply persists', async () => {
  const context = vm.createContext({ document: {getElementById(){return null;}} });
  for (const name of ['palette','palette-settings']) {
    vm.runInContext(await readFile(new URL('../src/client/'+name+'.js',import.meta.url),'utf8'),context);
  }
  const MMS = context.__MMS__, P = MMS.palette;
  MMS.theme = {subscribe(){return ()=>{};}};
  let current = 0, slots = [], effects = [], writes = 0, closed = 0, reset = 0;
  const React = {
    createElement(type,props,...children){return {type,props:props||{},children:children.flat(Infinity).filter(x=>x!=null&&x!==false)};},
    useState(initial){
      const index = current++;
      if (!Object.hasOwn(slots,index)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index],v=>{slots[index]=typeof v==='function'?v(slots[index]):v;}];
    },
    useEffect(fn,deps){
      const i=current++;
      if(!slots[i]||deps.some((d,j)=>d!==slots[i][j])){slots[i]=deps;effects.push(fn);}
    }
  };
  const app = {config:{flowPalette:null,autoColors:true},theme:()=> 'default',
    preferences:{
      latestPalette:()=>app.config.flowPalette,
      setFlowPalette(value,expected,overwrite){
        if(!overwrite && expected!==P.key(app.config.flowPalette))return {conflict:true};
        writes++;app.config.flowPalette=P.compact(value);return {saved:true};
      }
    }
  };
  const props={api:{current:null},close:()=>closed++,reset:()=>reset++,feedback(){}};
  const Component=MMS.createPaletteSettings(React,app);
  let tree;
  function draw(){current=0;tree=Component(props);effects.splice(0).forEach(fn=>fn());}
  function all(node, match) {
    if (!node || typeof node!=='object')return [];
    return (match(node)?[node]:[]).concat((node.children||[]).flatMap(c=>all(c,match)));
  }
  function button(label){const b=all(tree,n=>n.type==='button'&&n.children.join('')===label)[0];assert.ok(b,label);return b;}
  function click(label){button(label).props.onClick();draw();}
  function fill(label,value){
    const input=all(tree,n=>n.type==='input'&&n.props['aria-label']===label)[0];
    assert.ok(input,label);input.props.onChange({target:{value}});draw();
  }
  draw();
  assert.equal(button('应用配色').props.disabled,true);
  fill('浅色 · 判断 · 填充','#fff4cc');
  fill('浅色 · 判断 · 边框','#986000');
  fill('浅色 · 判断 · 文字','#593500');
  assert.equal(writes,0);
  click('深色');
  fill('深色 · 判断 · 边框','red');
  assert.equal(button('应用配色').props.disabled,true);
  click('浅色 · 当前使用');
  assert.equal(button('应用配色').props.disabled,true,'invalid other theme blocks Apply');
  click('深色');
  const restore=all(tree,n=>n.type==='button'&&n.children.join('')==='恢复')[1];
  restore.props.onClick();draw();
  assert.equal(button('应用配色').props.disabled,false);
  props.api.current.close();draw();
  assert.ok(button('放弃修改'));
  click('继续编辑');
  assert.equal(closed,0);
  assert.equal(writes,0);
  click('应用配色');
  assert.equal(writes,1);
  assert.equal(closed,1);
  assert.equal(app.config.flowPalette.light.check.fill,'#FFF4CC');
  assert.equal(app.config.flowPalette.dark,undefined);
});
