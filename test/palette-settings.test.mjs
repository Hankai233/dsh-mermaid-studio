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
    useRef(initial){
      const index = current++;
      if (!Object.hasOwn(slots,index)) slots[index] = {current:initial};
      return slots[index];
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
  function fileInput(){return all(tree,n=>n.type==='input'&&n.props.type==='file')[0];}
  function dropzone(){return all(tree,n=>n.props.className==='mms-palette-file')[0];}
  function drag(handler, files, types=['Files']){
    const event={dataTransfer:{types,files,dropEffect:'none'},prevented:false,stopped:false,
      preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;}};
    const pending=dropzone().props[handler](event);
    draw();
    return {event,pending};
  }
  function file(text,name='theme.toml',size=text.length){return {name,size,text:async()=>text};}
  async function importFile(text,name='theme.toml',size=text.length){
    const input=fileInput();
    assert.ok(input);const target={files:[file(text,name,size)],value:name};
    const result=input.props.onChange({target}); draw();
    assert.equal(button('应用配色').props.disabled,true);
    await result; draw();
    assert.equal(target.value,'');
  }
  draw();
  assert.equal(button('应用配色').props.disabled,true);
  assert.equal(all(tree,n=>n.type==='input'&&n.props.type==='color').length,0);
  assert.equal(fileInput().props.hidden,true);
  assert.equal(fileInput().props.accept,'.toml');
  assert.ok(button('选择文件').props.className.includes('mms-pref-action'));
  let chooserClicks=0;
  fileInput().props.ref.current={click(){chooserClicks++;}};
  click('选择文件');
  assert.equal(chooserClicks,1);
  const light=P.templateToml('light'), dark=P.templateToml('dark');
  // Only file drags are consumed, including transitions across child elements.
  assert.equal(drag('onDragOver',[],['text/plain']).event.prevented,false);
  assert.equal(drag('onDragEnter',[]).event.prevented,true);
  assert.equal(dropzone().props['data-dragging'],'true');
  drag('onDragEnter',[]);
  assert.equal(drag('onDragOver',[]).event.dataTransfer.dropEffect,'copy');
  drag('onDragLeave',[]);
  assert.equal(dropzone().props['data-dragging'],'true');
  drag('onDragLeave',[]);
  assert.equal(dropzone().props['data-dragging'],undefined);
  drag('onDragEnter',[]);
  const multi=drag('onDrop',[file(light),file(dark)]);
  await multi.pending;draw();
  assert.equal(multi.event.prevented,true);
  assert.equal(multi.event.stopped,true);
  assert.equal(dropzone().props['data-dragging'],undefined);
  assert.equal(button('应用配色').props.disabled,true);
  assert.ok(all(tree,n=>n.props.role==='alert').length);
  const dropped=drag('onDrop',[file(light,'dragged.toml')]);
  assert.equal(dropped.event.prevented,true);
  assert.equal(button('选择文件').props.disabled,true);
  assert.equal(drag('onDragOver',[]).event.dataTransfer.dropEffect,'none');
  await dropped.pending;draw();
  assert.ok(all(tree,n=>n.props.role==='status'&&n.children.includes('dragged.toml')).length);
  assert.equal(button('应用配色').props.disabled,false);
  assert.equal(writes,0);
  click('深色');
  await importFile('[colors.normal]\nred = "invalid"');
  assert.equal(button('应用配色').props.disabled,true);
  assert.ok(all(tree,n=>n.props.role==='alert').length);
  await importFile(dark,'theme.txt');
  assert.equal(button('应用配色').props.disabled,true);
  await importFile(dark,'theme.toml',P.maxThemeSize+1);
  assert.equal(button('应用配色').props.disabled,true);
  await importFile(dark);
  assert.equal(button('应用配色').props.disabled,false);
  click('恢复当前主题');
  assert.equal(button('应用配色').props.disabled,false);
  props.api.current.close();draw();
  assert.ok(button('放弃修改'));
  click('继续编辑');
  assert.equal(closed,0);
  assert.equal(writes,0);
  click('应用配色');
  assert.equal(writes,1);
  assert.equal(closed,1);
  assert.equal(P.key(app.config.flowPalette,'light'),P.key({version:1,light:P.fromToml(light,'light')},'light'));
  assert.equal(app.config.flowPalette.dark,undefined);
});
