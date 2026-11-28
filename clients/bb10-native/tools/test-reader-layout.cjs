// Real browser geometry check for the legacy-compatible physical column layout.
// CHROMIUM points to a local headless executable. Read decoded fixtures on stdin.
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--allow-file-access-from-files']});
  try {
    for(const f of JSON.parse(fs.readFileSync(0,'utf8'))){
      for(const height of [580,670]){
        const page=await browser.newPage({viewport:{width:720,height}});
        try {
          await page.exposeFunction('fixture',p=>p.endsWith('_meta.json')?f.meta:f.chapter);
          await page.addInitScript(()=>{navigator.cascades={postMessage(raw){const m=JSON.parse(raw);if(m.action==='read')window.fixture(m.path).then(data=>bbReply(m.token,btoa(unescape(encodeURIComponent(JSON.stringify(data))))));}};});
          const url=pathToFileURL(path.resolve(__dirname,'../build/web/reader.html'));
          // Use an anchor inside the text, not a cover plate.
          url.searchParams.set('t',f.id);url.searchParams.set('j',f.part);url.searchParams.set('ci','350');
          await page.goto(url.href);
          await page.waitForFunction(()=>document.getElementById('bb-status').style.display==='none');
          const m=await page.evaluate(()=>{
            const sc=document.getElementById('scroll'), sb=sc.getBoundingClientRect();
            const cols=Array.from(document.querySelectorAll('.col[data-ci]'));
            const visible=cols.filter(c=>{const r=c.getBoundingClientRect();return r.left>=sb.left-1&&r.right<=sb.right+1;});
            const col=visible[0], glyphs=col?Array.from(col.querySelectorAll('.c')):[];
            return {h:sc.clientHeight,font:parseFloat(getComputedStyle(document.getElementById('sutra')).fontSize),cols:visible.length,layout:glyphs.slice(0,2).map(x=>x.getBoundingClientRect().toJSON())};
          });
          assert.equal(m.h,height); assert.ok(m.font>25);assert.ok(m.cols>=5);
          assert.equal(m.layout.length,2);assert.ok(m.layout[1].top>m.layout[0].top);assert.equal(m.layout[0].left,m.layout[1].left);
          console.log('PASS',f.id,height+'px viewport',m.font+'px font',m.cols+' visible columns');
        } finally {await page.close();}
      }
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
