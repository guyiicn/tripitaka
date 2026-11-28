/* Adapter for the Android renderer's offline data requests. */
(function () {
    var waiting = {}, serial = 0;
    var match = /[?&]g=([0-9]+)/.exec(location.search), generation = match ? Number(match[1]) : 0;
    function post(message) {
        message.generation = generation;
        if (!navigator.cascades) return false;
        navigator.cascades.postMessage(JSON.stringify(message));
        return true;
    }
    window.bbSend = function (action) { post({action:action}); };
    window.bbGeometry = function(vw,vh,w,h,visible){post({action:'geometry',vw:vw,vh:vh,w:w,h:h,visible:visible});};
    window.bbPosition = function (part,ci) {
        if (typeof ci==='number'&&isFinite(ci)&&ci>=0&&Math.floor(ci)===ci) post({action:'position',part:part,ci:ci});
    };
    window.bbStage = function (stage, elapsed) {
        var status = document.getElementById('bb-status');
        if (status && (stage==='rendered'||stage==='error'||stage==='request-meta'||stage==='request-chapter')) {
            status.style.display = stage === 'rendered' ? 'none' : 'block';
            status.textContent = stage === 'error' ? '經文載入失敗，請返回總目錄重試。' : '正在讀取經文…';
        }
        post({action:'stage', stage:stage, ms:elapsed||0});
    };
    window.addEventListener('error', function (event) {
        if (event.message) { bbStage('error'); post({action:'script-error', line:event.lineno, detail:String(event.message).slice(0,160)}); }
    }, false);
    window.bbSetToc = function (part,volumes,sections) {post({action:'toc',part:part,volumes:volumes,sections:sections});};
    var memory = {}, frame = window.requestAnimationFrame || window.webkitRequestAnimationFrame;
    window.requestAnimationFrame = frame ? function(fn){ return frame.call(window,fn); } : function(fn){return setTimeout(fn,16);};
    window.bbStorage = {
        getItem:function(key){try { return window.localStorage.getItem(key); } catch(e) { return memory[key] || null; }},
        setItem:function(key,value){memory[key]=String(value);try { window.localStorage.setItem(key,value); } catch(e) {}}
    };
    window.bbClass = function(el,name,on){if(on)el.classList.add(name);else el.classList.remove(name);};
    window.bbFont = function(font){document.getElementById('sutra').style.fontFamily="'"+font+"','JGSong','HANA1','HANA2','Noto Serif CJK TC',serif";};
    window.bbStyle = function(style){
        var rules={off:'transparent',weak:'rgba(120,90,50,.12)',normal:'rgba(120,90,50,.22)',strong:'rgba(120,90,50,.40)'};
        var sheet=document.getElementById('bb-layout');
        if(!sheet){sheet=document.createElement('style'); sheet.id='bb-layout'; document.head.appendChild(sheet);}
        var rule=Object.prototype.hasOwnProperty.call(rules,style.rule)?rules[style.rule]:rules.normal;
        var cover=style.coverImg==='cover-ciqing.jpg'?'cover-ciqing.jpg':'cover-cichi.jpg';
        sheet.textContent='.sutra{padding-top:'+(style.tiandi?'16px':'9px')+';padding-bottom:'+(style.tiandi?'6px':'9px')+'}.col{border-right-color:'+rule+'}.coverleaf{background-image:url(plate/'+cover+')}';
        bbClass(document.body,'folds',!!style.folds);
    };
    window.bbEscape = function (s) { return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); };
    window.URLSearchParams = window.URLSearchParams || function (value) {
        var parts = value.replace(/^\?/, '').split('&');
        this.get = function (name) {
            for (var i = 0; i < parts.length; ++i) {
                var equal = parts[i].indexOf('=');
                if (parts[i].slice(0, equal) === name) return decodeURIComponent(parts[i].slice(equal + 1));
            }
            return null;
        };
    };
    Array.from = Array.from || function (s) {
        var a = [];
        for (var i=0; i<s.length; ++i) {
            var c=s.charCodeAt(i), d=s.charCodeAt(i+1);
            a.push(c>=0xd800&&c<=0xdbff&&d>=0xdc00&&d<=0xdfff?s.charAt(i)+s.charAt(++i):s.charAt(i));
        }
        return a;
    };
    window.fetch = function (path) {
        var token = ++serial, chain = [], fail;
        var pending = {then:function (fn) {chain.push(fn);return pending;},'catch':function (fn) {fail=fn;return pending;}};
        waiting[token] = function (encoded) {
            try {
                if (!encoded) throw new Error('SD read failed');
                var parseStart=Date.now(), data = JSON.parse(decodeURIComponent(escape(atob(encoded))));
                bbStage('data-parse',Date.now()-parseStart);
                if (data.juans && (!Array.isArray(data.juans) || data.juans.some(function(j){return !/^[A-Za-z0-9_]{1,24}$/.test(j);}))) throw new Error('Invalid chapter list');
                var val = {json:function () {return data;}};
                for (var i=0;i<chain.length;++i) val=chain[i](val);
            } catch (error) {
                if(fail) fail(error); else bbFail(error);
            }
        };
        post({action:'read', path:path, token:token});
        setTimeout(function () { if (waiting[token]) { delete waiting[token]; var error=new Error('SD request timed out'); if(fail) fail(error); else bbFail(error); } }, 12000);
        return pending;
    };
    window.bbFail = function (error) {
        bbStage('error');
        post({action:'script-error', detail:String(error).slice(0,160)});
    };
    window.bbReply = function (token, encoded) {var callback=waiting[token];delete waiting[token];if(callback)callback(encoded);};
    window.bbFullscreen = function (on) {
        if (window.savePos) savePos();
        if(on) document.body.classList.add('bb-full'); else document.body.classList.remove('bb-full');
        if(window.toggleBar) toggleBar(false);
    };

    document.addEventListener('DOMContentLoaded',function () {
        var start=null, lastTouch=0, scroll=document.getElementById('scroll');
        function tap(x) {
            var selection=window.getSelection&&window.getSelection();
            if(selection&&!selection.isCollapsed&&String(selection))return false;
            var box=scroll.getBoundingClientRect(), width=box.right-box.left;
            if(width<=0)return false;
            var ratio=(x-box.left)/width;
            if(ratio>=0.3&&ratio<=0.7){bbSend('reader-controls');return true;}
            return false; // Keep existing side taps and swipe behavior unchanged.
        }
        scroll.addEventListener('touchstart',function(e){start=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY,left:this.scrollLeft}:null;},false);
        scroll.addEventListener('touchcancel',function(){start=null;},false);
        scroll.addEventListener('touchend',function(e){
            var down=start;start=null;lastTouch=Date.now();
            if(!down||!e.changedTouches.length)return;
            var p=e.changedTouches[0],x=p.clientX-down.x,y=p.clientY-down.y;
            var moved=Math.abs(this.scrollLeft-down.left);
            if(Math.abs(x)<24&&Math.abs(y)<24&&moved<8){if(tap(p.clientX)&&e.cancelable)e.preventDefault();return;}
            if(Math.abs(x)>50&&Math.abs(x)>Math.abs(y)*1.5&&moved<12&&window.DATA&&window.pageMove)pageMove(x>0?-1:1);
        },false);
        scroll.addEventListener('click',function(e){if(Date.now()-lastTouch>600)tap(e.clientX);},false);
    },false);
}());
