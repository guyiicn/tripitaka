/* Model all columns as small arrays; create DOM only for one bounded window. */
var bbColumns=[], bbWindow=0, bbLayoutSerial=0, bbWindowSize=32;
function bbBuildColumns(cells, glyphs) {
    var columns=[], col=null, count=0, xr=false, fold=0, verse=false, anchor=0;
    for(var at=0;at<cells.length;++at){
        var c=cells[at];
        if(c.k==='fen'){columns.push({section:c.i,anchor:c.i}); col=null; continue;}
        if(c.k==='br'||c.k==='vbr'){col=null;if(c.k==='vbr')verse=true;continue;}
        if(c.k==='sp'){if(col&&count>0&&count+1<=N+0.01){col.cells.push(c);++count;}continue;}
        if(c.k==='c'){xr=inXr(c.i);anchor=c.i;}
        var weight=c.k==='pc'?0.5:1;
        if(!col||(count>0&&count+weight>N+0.01)){
            col={cells:[],anchor:anchor,fold:++fold%6===0,verse:verse,xr:xr};
            columns.push(col);count=0;verse=false;
        }
        if(c.k==='c'&&Object.prototype.hasOwnProperty.call(glyphs,c.i))c.glyph=glyphs[c.i];
        col.cells.push(c);count+=weight;
    }
    return columns;
}
function bbWindowFor(ci){
    var lo=0,hi=bbColumns.length;
    while(lo<hi){var mid=(lo+hi)>>1;if(bbColumns[mid].anchor<=ci)lo=mid+1;else hi=mid;}
    var first=Math.max(0,lo-1);
    while(first>0&&bbColumns[first-1].anchor===bbColumns[first].anchor)--first;
    return Math.floor(first/bbWindowSize)*bbWindowSize;
}
function bbDrawWindow(first, ci, atEnd){
    var su=$('sutra'), batch=document.createDocumentFragment(), sc=$('scroll');
    var serial=++bbLayoutSerial, start=Date.now();
    bbWindow=first;
    if(first===0&&DATA.juan===META.juans[0]){
        if(STYLE.cover)addCover(batch);
        if(STYLE.fri)addFri(batch,'shuofa');
        addPlate(batch,'kaijing');
        var title=Array.from(stripBr(DATA.title)||DATA.title), n=Math.max(1,Math.round(N/1.16));
        for(var i=0;i<title.length;i+=n){var tc=addCol(batch,'title');for(var j=i;j<Math.min(i+n,title.length);++j)addC(tc,title[j]);}
        if(DATA.by){var author=Array.from(stripBr(DATA.by)), ac=addCol(batch,'trans');for(var a=0;a<author.length;++a)addC(ac,author[a]);}
    }
    var end=Math.min(first+bbWindowSize,bbColumns.length);
    for(var c=first;c<end;++c){
        var spec=bbColumns[c];
        if(spec.section!==undefined){
            DATA.fen.forEach(function(f,index){if(f[0]!==spec.section)return;var fc=addCol(batch,f[2]||'fen');fc.id='fen'+index;var ft=Array.from(stripBr(f[1])||f[1]);for(var j=0;j<ft.length;++j)addC(fc,ft[j]);});
            continue;
        }
        var col=addCol(batch,(spec.xr?'xub ':'')+(spec.verse?'verse ':'')+(spec.fold?'fold':''));
        col.setAttribute('data-ci',spec.anchor);
        for(var k=0;k<spec.cells.length;++k){
            var cell=spec.cells[k];
            if(cell.k==='pc')addPC(col,cell.r,cell.l);
            else if(cell.k==='sp')addC(col,'　');
            else if(cell.glyph!==undefined)addGaiji(col,cell.glyph);
            else addC(col,cell.ch,cell.m);
        }
    }
    if(end===bbColumns.length&&DATA.juan===META.juans[META.juans.length-1]){addPlate(batch,'huixiang');if(STYLE.fri)addFri(batch,'weituo');}
    su.innerHTML='';su.appendChild(batch);bbStage('window-dom',Date.now()-start);
    sizeFont();
    if(atEnd){
        var last=su.lastElementChild;
        if(last)sc.scrollLeft+=last.getBoundingClientRect().left-sc.getBoundingClientRect().left;
    }
    else if(ci>0){toStart();scrollToCI(ci);}
    else toStart();
    requestAnimationFrame(function(){
        if(serial!==bbLayoutSerial)return;
        var vp=$('bb-viewport'), sr=sc.getBoundingClientRect(), visible=0;
        for(var node=su.firstElementChild;node;node=node.nextElementSibling){
            var box=node.getBoundingClientRect();
            if(box.width>=8&&box.height>=32&&box.right>sr.left&&box.left<sr.right&&box.bottom>sr.top&&box.top<sr.bottom)++visible;
        }
        bbGeometry(vp.clientWidth,vp.clientHeight,sc.clientWidth,sc.clientHeight,visible);
        if(sc.clientWidth<64||sc.clientHeight<64||!visible)return;
        bbStage('window-layout',Date.now()-start);
        requestAnimationFrame(function(){if(serial===bbLayoutSerial)bbStage('window-frame',Date.now()-start);});
    });
}
function bbMovePage(dir){
    if(!DATA||!bbColumns.length)return;
    var s=$('scroll'), before=s.scrollLeft, cw=colW()||42;
    s.scrollLeft+=dir*Math.max(1,Math.floor(s.clientWidth*0.86/cw))*cw;
    if(Math.abs(s.scrollLeft-before)<2){
        if(dir<0&&bbWindow+bbWindowSize<bbColumns.length)bbDrawWindow(bbWindow+bbWindowSize,0,false);
        else if(dir>0&&bbWindow>0)bbDrawWindow(Math.max(0,bbWindow-bbWindowSize),0,true);
        else if(dir<0&&META.juans.indexOf(JN)<META.juans.length-1)go(META.juans[META.juans.indexOf(JN)+1]);
        else if(dir>0&&META.juans.indexOf(JN)>0)go(META.juans[META.juans.indexOf(JN)-1]);
    }
    savePos();
}
