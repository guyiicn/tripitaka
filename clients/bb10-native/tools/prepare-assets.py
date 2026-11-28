#!/usr/bin/env python3
from pathlib import Path
import argparse
import re
import shutil
from fontTools.ttLib import TTFont

parser = argparse.ArgumentParser()
parser.add_argument('--html-only', action='store_true')
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
source = root / 'resource-audit/extracted/assets/web'
assets = root / 'build/web'
(assets / 'font').mkdir(parents=True, exist_ok=True)
shutil.copytree(source/'plate', assets/'plate', dirs_exist_ok=True)
for path in (() if args.html_only else (source/'font').glob('*.woff2')):
    with TTFont(path) as font:
        original = font.getBestCmap()
        font.flavor = 'woff'
        out = assets/'font'/path.with_suffix('.woff').name
        font.save(out)
    with TTFont(out) as test:
        assert test.getBestCmap() == original
html = (source/'reader.html').read_text()
css, rest = html.split('</style>',1)
colors = dict(re.findall(r'(--[\w-]+):\s*([^;\n}]+)', css))
css = re.sub(r'var\((--[\w-]+)(?:,\s*([^)]*))?\)', lambda m:colors.get(m[1],m[2] or '0px').strip(), css)
css = css.replace('100dvh','100%').replace('.woff2','.woff').replace("format('woff2')","format('woff')")
css = css.replace('background-image:0px','background-image:url(plate/cover-cichi.jpg)')
css = re.sub(r'(?<![-\w])inset:\s*0(?=\s*;)', 'top:0;right:0;bottom:0;left:0', css)
css = re.sub(r'(?<![-\w])writing-mode:\s*vertical-rl\s*;(?!\s*-webkit-writing-mode)', '-webkit-writing-mode:vertical-rl;writing-mode:vertical-rl;', css)
css = re.sub(r'display\s*:\s*(inline-flex|flex)(?=\s*[;}])',lambda m:'display:-webkit-'+m[1]+';'+m[0],css)
css = re.sub(r'(?<![-\w])(flex(?:-direction|-wrap|-basis|-shrink|-grow)?|align-items|align-self|justify-content)\s*:\s*([^;{}]+)',lambda m:'-webkit-'+m[0]+';'+m[0],css)
# Lock the viewport and the physical cell axes; old WebKit collapses the
# Android flex/vertical intrinsic height and shrinks the text to a few pixels.
css += '''
html,body{width:100%;height:100%;background-color:#efe4cb}
body{display:block}
.reading{position:absolute;top:0;right:0;bottom:0;left:0;display:block}
#bb-viewport{position:relative;width:100%;height:100%;overflow:hidden}
.rail{display:block;position:absolute;top:0;bottom:0;width:42px;background-color:#e7d8b8}
.rail.left{left:0}.rail.right{right:0}
.rail .fishtail{margin-left:auto;margin-right:auto}.rail .fishtail.b{position:absolute;bottom:0;left:10px}
.earlbl{margin-left:auto;margin-right:auto}
.scroll{position:absolute;top:0;right:42px;bottom:0;left:42px;display:block;padding:0;background-color:#efe4cb;direction:ltr}
.frame{display:block;height:100%;margin:0;padding:12px 18px;background-color:#efe4cb}
.sutra{display:block;direction:ltr;-webkit-writing-mode:horizontal-tb;writing-mode:horizontal-tb}
.sutra>.col,.sutra>.pcol{float:right;margin:0;height:100%}
.col .c,.col .gx{display:block;height:1em;text-align:center}
.col .pc{display:block;position:relative;-webkit-writing-mode:horizontal-tb;writing-mode:horizontal-tb;width:1em;height:.5em;margin:0 auto}
.col .pc>b{display:block;float:right;width:1em;text-align:center}
.pcol img{margin:auto}
@media (max-width:560px){.scroll{left:0;right:0}}
'''
html = css+'</style>'+rest
html = html.replace('width=device-width, initial-scale=1.0, viewport-fit=cover','width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=1,user-scalable=no')
html = html.replace('<script>window.setSafe', '<div id="bb-status" role="status" style="position:fixed;top:15%;left:12%;right:12%;z-index:20;padding:1em;text-align:center;color:#2a2015;background:#efe4cb">正在讀取經文…</div><script src="bridge.js"></script><script>window.setSafe',1)
assert 'Object.assign(' in html and 'render(); apply(); syncBm();' in html
html = html.replace('Object.assign(', 'bbMergeStyle(').replace('localStorage.', 'bbStorage.')
html, safe_count = re.subn(r'window\.setSafe=function\(t,r,b,l\)\{[^\n]+', '', html, count=1)
assert safe_count == 1
html = html.replace("document.documentElement.style.setProperty('--bf', \"'\"+f[1]+\"'\");", 'bbFont(f[1]);')
html, style_count = re.subn(r'function applyStyle\(\)\{.*?\nfunction buildStyleMenu', 'function applyStyle(){ bbStyle(STYLE); }\nfunction buildStyleMenu', html, count=1, flags=re.S)
assert style_count == 1 and '.setProperty(' not in html
html = html.replace("h.classList.toggle('open',open);", "bbClass(h,'open',open);")
html = html.replace('render(); apply(); syncBm();','render(); apply(); syncBm(); bbStage("rendered");')
html = html.replace("window.go=function(jn){ JN=jn; loadJuan(); };", "window.go=function(jn){ if(META&&META.juans.indexOf(jn)>=0){savePos(); JN=jn; loadJuan();} };")
html = html.replace("function loadJuan(){\n  fetch", "var bbChapterRequest=0;\nfunction loadJuan(){\n  var request=++bbChapterRequest;\n  bbStage('request-chapter');\n  fetch")
html = html.replace("    DATA=d; $('jtitle')", "    if(request!==bbChapterRequest)return;\n    if(d.id!==TID||d.juan!==JN||typeof d.text!=='string'||!Array.isArray(d.ju)||!Array.isArray(d.dou)||!Array.isArray(d.fen))throw new Error('Invalid chapter data');\n    DATA=d; $('jtitle')")
html = html.replace("}).catch(function(e){ $('jtitle').textContent='載入失敗'; });", "}).catch(function(e){ if(request===bbChapterRequest)bbFail(e); });")
html = html.replace("fetch('data/'+TID+'/_meta.json')", "bbStage('request-meta'); fetch('data/'+TID+'/_meta.json')", 1)
html = html.replace(" META=m; if(!JN)", " if(!Array.isArray(m.juans)||!m.juans.length)throw new Error('Empty chapter list'); META=m; if(!JN||m.juans.indexOf(JN)<0)")
html = html.replace('} loadJuan(); });', "} loadJuan(); }).catch(bbFail);")
assert 'request!==bbChapterRequest' in html and 'catch(bbFail)' in html
html = html.replace("function getPos(){ try{return JSON.parse(bbStorage.getItem('cbeta_pos')||'{}');}catch(e){return {};} }", "var bbInitialIndex=qs.get('ci'), bbInitialPos=JN&&bbInitialIndex&&/^[0-9]{1,8}$/.test(bbInitialIndex)?{jn:JN,ci:Number(bbInitialIndex)}:null;\nfunction getPos(){ var p; try{p=JSON.parse(bbStorage.getItem('cbeta_pos')||'{}');}catch(e){} if(!p||typeof p!=='object')p={}; if(bbInitialPos)p[TID]=bbInitialPos; return p; }")
html = html.replace('function savePos(){ if(!DATA) return; var ci=curCI();', 'function savePos(){ if(!DATA||DATA.juan!==JN||bbRestoring) return; var ci=curCI();')
html = html.replace("  var p=getPos(); p[TID]={jn:DATA.juan", "  var p=getPos(); bbInitialPos=null; bbPosition(DATA.juan,ci); p[TID]={jn:DATA.juan")
html = html.replace('if(!best && cols.length) best=cols[0];', 'if(sr.right<=sr.left) return null;')
html = html.replace('function apply(){ fit(); sizeFont();', 'var bbRestoring=false,bbApplySerial=0;\nfunction apply(){ var serial=++bbApplySerial; bbRestoring=true; fit(); sizeFont();')
html = html.replace("  setTimeout(function(){ sizeFont(); goPos(); },300);", "  setTimeout(function(){ if(serial!==bbApplySerial)return; sizeFont(); goPos(); bbRestoring=false; savePos(); },300);")
html = html.replace("render(); apply(); syncBm(); bbStage(\"rendered\");", "render(); apply(); syncBm(); bbStage(\"rendered\"); var saved=getPos()[TID]; bbPosition(DATA.juan,saved&&saved.jn===DATA.juan?saved.ci:0);")
html = html.replace('s.scrollLeft += dir*cols*cw; }', 's.scrollLeft += dir*cols*cw; savePos(); }')
html = html.replace('setTimeout(savePos,700)', 'setTimeout(savePos,200)')
html = html.replace("bbSend(&quot;library&quot;);return false;", "savePos();bbSend(&quot;library&quot;);return false;")
assert 'bbPosition(DATA.juan,ci)' in html and 'bbRestoring=false; savePos()' in html
html = html.replace('href="index.html"','href="#" onclick="bbSend(&quot;library&quot;);return false;"')
html = html.replace("(f[2]||'fen')", "bbEscape(f[2]||'fen')").replace("+f[1]+", "+bbEscape(f[1])+")
# Strip Android chrome; keep only its typography, source indices, and plates.
html, header_count = re.subn(r'  <div class="header" id="header">.*?  <div class="reading">', '  <div id="bb-viewport"><div class="reading" id="bb-reading">', html, count=1, flags=re.S)
assert header_count == 1
html = re.sub(r'  <div id="toast"></div>\s*<div class="kbd">[^<]*</div>', '</div>', html, count=1)
html = html.replace("function fit(){ document.body.style.height=window.innerHeight+'px'; }", '''function fit(){
  var viewport=$('bb-viewport'), reading=$('bb-reading');
  var w=viewport.clientWidth,h=viewport.clientHeight;
  function bound(v,d){return typeof d==='number'&&isFinite(d)?Math.min(v,Math.floor(d)):v;}
  w=bound(w,window.innerWidth);h=bound(h,window.innerHeight);
  if(window.visualViewport){w=bound(w,window.visualViewport.width);h=bound(h,window.visualViewport.height);}
  if(w<64||h<64)return false;
  reading.style.width=w+'px';reading.style.height=h+'px';return true;
}''')
controls_start, controls_end = html.index('function buildNav(){'), html.index('function cnum(')
html = html[:controls_start] + '''var FONTS=['JHSong','HW','QJ','JGSong','Wenkai'];
var STYLE={tiandi:true,rule:'normal',folds:true,cover:true,coverImg:'cover-cichi.jpg',verse:true,jing:false,fri:true};
var bbIndex=Number(qs.get('font'))||0;
function applyFont(){bbFont(FONTS[bbIndex]||FONTS[0]);}
function bbApplyPreferences(font,n,notes){
  var anchor=curCI(), old=getPos()[TID];
  if(anchor===null&&old&&DATA&&old.jn===DATA.juan)anchor=old.ci;
  bbIndex=font; N=n; SHOWNOTE=notes; applyFont();
  if(DATA&&DATA.juan===JN){render(anchor||0);savePos();}
}
function go(part){if(META&&META.juans.indexOf(part)>=0&&part!==JN){savePos();JN=part;loadJuan();}}
function jumpFen(index){
  if(!DATA||!DATA.fen[index])return;
  var anchor=DATA.fen[index][0];
  bbDrawWindow(bbWindowFor(anchor),anchor,false);
  var el=$('fen'+index);if(el)scrollToEl(el);savePos();
}
applyFont();bbStyle(STYLE);
''' + html[controls_end:]
html = html.replace("var SHOWNOTE=bbStorage.getItem('cbeta_note')!=='0';", "var SHOWNOTE=qs.get('note')!=='0';")
html = html.replace("function render(){\n  var su=$('sutra'); su.innerHTML=''; if(!DATA) return;", "function render(anchor){\n  if(!DATA)return; var modelStart=Date.now();")
a = html.index('  if(DATA.juan===META.juans[0]){', html.index('function render(anchor)'))
b = html.index('  var t=Array.from(DATA.text)', a)
html = html[:a]+html[b:]
a = html.index('  var col=null,cnt=0,curxr=false,foldN=0,nextVerse=false;')
b = html.index('function addPlate(', a)
html = html[:a] + '''  bbColumns=bbBuildColumns(cells,gxSet);
  bbStage('column-model',Date.now()-modelStart);
  fit();bbDrawWindow(bbWindowFor(anchor||0),anchor||0,false);
}
''' + html[b:]
html = html.replace('try{ sizeFont(); goPos(); }catch(e){}', 'try{ fitPlates(); }catch(e){}')
a,b = html.index('function sizeFont(){'),html.index('function fitPlates(){')
html = html[:a]+'''function sizeFont(){
  var su=$('sutra'), sc=$('scroll'), fr=su.parentElement;
  var w=sc.clientWidth, h=sc.clientHeight;
  if(w<=0||h<=0)return;
  var fullHeight=Math.max(40,h), innerHeight=fullHeight-24;
  var font=Math.max(9,Math.floor((innerHeight-22)/N*0.985));
  var columnWidth=Math.ceil(font*1.37)+2, lineWidth=0;
  for(var node=su.firstElementChild;node;node=node.nextElementSibling){
    var width=node.classList.contains('pcol')?Math.max(40,w-36):columnWidth;
    node.style.width=width+'px';lineWidth+=width;
  }
  fr.style.height=fullHeight+'px';fr.style.width=Math.max(w,lineWidth+36)+'px';
  su.style.fontSize=font+'px';
  fitPlates();fitCover();
}
'''+html[b:]
html = html.replace("if(im.parentElement) im.parentElement.style.width=W+'px';", '')
html = html.replace('Math.min(W/iw, H/ih)', 'Math.min(Math.max(40,W-36)/iw, Math.max(40,H-22)/ih)')
a, b = html.index('function goPos(){'), html.index('function toStart(){')
html = html[:a]+html[b:]
a, b = html.index('var bbRestoring=false'), html.index('function scrollToEl(')
html = html[:a]+'''var bbRestoring=false,bbResizeTimer;
function apply(){
  if(!DATA)return;
  var anchor=curCI();clearTimeout(bbResizeTimer);
  bbResizeTimer=setTimeout(function(){fit();sizeFont();if(anchor!==null)scrollToCI(anchor);else toStart();},60);
}
'''+html[b:]
a, b = html.index('function pageMove(dir)'), html.index('var bbChapterRequest=0;')
# Keep the native preference setup and ear formatter, without the old page scroller.
html = html[:a]+"function pageMove(dir){bbMovePage(dir);}\n"+html[html.index('var FONTS=', a):b]+(root/'assets/reader-window.js').read_text()+html[b:]
a = html.index("    DATA=d; $('jtitle')")
b = html.index('  }).catch(',a)
html = html[:a]+'''    DATA=d;setEars();
    var saved=getPos()[TID], anchor=saved&&saved.jn===DATA.juan?saved.ci:0;
    render(anchor);bbStage('rendered');bbPosition(DATA.juan,anchor);
    bbSetToc(DATA.juan,META.juans,DATA.fen.map(function(f){return f[1]||'';}));
'''+html[b:]
html = re.sub(r'^\[300,800,1500\].*\n', '', html, flags=re.M)
html = html.replace('new ResizeObserver(function(){ toStart(); })', 'new ResizeObserver(function(){ apply(); })').replace('ro.observe($(\'sutra\'));','')
assert '<script src="bridge.js"></script>' in html and 'fetch(\'data/' in html
assert 'bmbtn' not in html and "$('header')" not in html and 'bbBuildColumns(cells,gxSet)' in html
(assets/'reader.html').write_text(html, encoding='utf-8')
print('Prepared seven glyph-preserving WOFFs, Android palette, reader and plates')
