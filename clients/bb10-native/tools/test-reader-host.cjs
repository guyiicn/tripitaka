// Run with jsdom installed (e.g. NODE_PATH=/tmp/tripitaka-dom/node_modules).
// Feed real decoded corpus fixtures as JSON on stdin. No BAR or device writes.
const {JSDOM} = require('jsdom');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname,'..');
const html = fs.readFileSync(path.join(root,'build/web/reader.html'),'utf8').replace(
  '<script src="bridge.js"></script>', () => '<script>'+fs.readFileSync(path.join(root,'assets/bridge.js'),'utf8')+'</script>');
(async function () {
  for (const {id,meta,part,chapter} of JSON.parse(fs.readFileSync(0,'utf8'))) {
    const requests=[]; const stages=[]; const positions=[]; let controls=0, contents;
    let finish;
    const result=new Promise(resolve=>{finish=resolve;});
    const dom=new JSDOM(html,{url:'local:///assets/web/reader.html?t='+id+'&g=42&j='+part+'&ci=18', runScripts:'dangerously',
      beforeParse(w){
        w.Object.assign=undefined; w.Array.from=undefined; w.URLSearchParams=undefined;
        w.DOMTokenList.prototype.toggle=function(){throw Error('forced toggle unavailable');};
        w.navigator.cascades={postMessage(raw){
          const m=JSON.parse(raw); assert.equal(m.generation,42);
          if(m.action==='script-error') finish(m.detail);
          if(m.action==='reader-controls') ++controls;
          if(m.action==='position') positions.push([m.part,m.ci]);
          if(m.action==='toc') contents=m;
          if(m.action==='stage'){stages.push(m.stage); if(m.stage==='rendered') finish(null);}
          if(m.action==='read'){
            requests.push(m.path); const data=m.path===`data/${id}/_meta.json`?meta:m.path===`data/${id}/${part}.json`?chapter:null;
            w.setTimeout(()=>w.bbReply(m.token,data?Buffer.from(JSON.stringify(data)).toString('base64'):''),0);
          }
        }};
      }});
    const timer=setTimeout(()=>finish('timed out'),2000);
    try {
      assert.equal(await result,null); assert.deepEqual(requests,[`data/${id}/_meta.json`,`data/${id}/${part}.json`]);
      assert.deepEqual(stages,['request-meta','data-parse','request-chapter','data-parse','column-model','window-dom','rendered']);
      assert.deepEqual(contents.volumes,meta.juans);
      assert.deepEqual(contents.sections,chapter.fen.map(f=>f[1]||''));
      assert.deepEqual(positions,[[part,18]]); // restored locator is not reset to the beginning
      const d=dom.window.document;
      assert.ok(d.querySelector('#sutra .col .c'));
      // Match Android precedence: gaiji replace the cell; 句 wins over 讀.
      const gaiji=new Set((chapter.gx||[]).map(g=>g[0]));
      const ju=new Set(chapter.ju), dou=new Set(chapter.dou), chars=Array.from(chapter.text);
      const columns=Array.from(dom.window.bbColumns), cells=columns.flatMap(col=>Array.from(col.cells||[]));
      assert.deepEqual(cells.filter(c=>c.k==='c'&&c.m==='ju'&&!gaiji.has(c.i)).map(c=>c.i), chars.map((_,i)=>i).filter(i=>ju.has(i)&&!gaiji.has(i)));
      assert.deepEqual(cells.filter(c=>c.k==='c'&&c.m==='dou'&&!gaiji.has(c.i)).map(c=>c.i), chars.map((_,i)=>i).filter(i=>dou.has(i)&&!ju.has(i)&&!gaiji.has(i)));
      assert.ok(d.querySelectorAll('#sutra .col[data-ci]').length<=dom.window.bbWindowSize);
      if(columns.length>2*dom.window.bbWindowSize){
        const anchor=columns[2*dom.window.bbWindowSize].anchor;
        const start=dom.window.bbWindowFor(anchor);
        assert.ok(start>0);
        dom.window.render(anchor); assert.equal(dom.window.bbWindow,start);
        assert.equal(d.querySelector('#sutra .coverleaf'),null);
        assert.ok(d.querySelectorAll('#sutra .col[data-ci]').length<=dom.window.bbWindowSize);
        const sc=d.getElementById('scroll');
        Object.defineProperty(sc,'scrollLeft',{configurable:true,get:()=>0,set:()=>{}});
        dom.window.bbMovePage(-1);
        assert.equal(dom.window.bbWindow,start+dom.window.bbWindowSize < columns.length? start+dom.window.bbWindowSize:start);
        dom.window.bbMovePage(1);
        assert.ok(dom.window.bbWindow<=start);
      }
      if(chapter.note.length) {
        const pc=columns.findIndex(c=>Array.from(c.cells||[]).some(c=>c.k==='pc'));
        assert.ok(pc>=0); dom.window.bbDrawWindow(Math.floor(pc/dom.window.bbWindowSize)*dom.window.bbWindowSize,0,false);
        assert.ok(d.querySelector('#sutra .pc b + b'));
      }
      assert.equal(d.getElementById('htoggle'),null);
      assert.equal(d.getElementById('bmbtn'),null);
      dom.window.bbFullscreen(true); assert.ok(d.body.classList.contains('bb-full'));
      dom.window.bbFullscreen(false); assert.ok(!d.body.classList.contains('bb-full'));
      dom.window.bbApplyPreferences(3,20,false);
      assert.match(d.getElementById('sutra').style.fontFamily,/JGSong/);
      assert.equal(d.querySelector('#sutra .pc'),null);
      dom.window.go('../invalid'); assert.equal(requests.length,2);
      const w=dom.window, scroll=d.getElementById('scroll');
      scroll.getBoundingClientRect=()=>({left:0,right:100});
      const touch=(type,x)=>{const e=new w.Event(type,{cancelable:true}); const p={clientX:x,clientY:60}; e.touches=type==='touchstart'?[p]:[]; e.changedTouches=[p]; scroll.dispatchEvent(e);};
      touch('touchstart',50);touch('touchend',51);
      scroll.dispatchEvent(new w.MouseEvent('click',{clientX:51})); // synthesized click must not toggle again
      touch('touchstart',5);touch('touchend',6);
      touch('touchstart',50);touch('touchend',95);
      touch('touchstart',50);touch('touchcancel',50);touch('touchend',50);
      assert.equal(controls,1);
      console.log('PASS', id, part, chapter.title);
    } finally {clearTimeout(timer);dom.window.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
