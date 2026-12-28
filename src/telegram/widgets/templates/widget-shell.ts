export interface IWidgetShellOptions {
  hasSeg?: boolean
  hasToggle?: boolean
  hasLegend?: boolean
  hasHint?: boolean
}

const BASE_CSS = `:root{--b:#F7F6F3;--s:#FFFFFF;--t:#F2F1EC;--i:#1A1A19;--m:#575652;--u:#8C8B85;--h:rgba(26,26,25,.08)}
@media(prefers-color-scheme:dark){html:not(.lt){--b:#0F0F11;--s:#17171A;--t:#202024;--i:#EFEFEE;--m:#A8A7A1;--u:#72716C;--h:rgba(239,239,238,.08)}}
html.dk{--b:#0F0F11;--s:#17171A;--t:#202024;--i:#EFEFEE;--m:#A8A7A1;--u:#72716C;--h:rgba(239,239,238,.08)}
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;background:var(--b);color:var(--i);font:13px/1.3 sans-serif;overflow:hidden}
.c,.tr,.ct{display:flex;flex-direction:column;gap:7px}
.c{height:100%;padding:12px;background:var(--s);border:1px solid var(--h);border-radius:16px}
.hd,.rw,.cl,.ac{display:flex;align-items:center;gap:5px}
.hd,.rw,.cl{justify-content:space-between}
.fm,.pl,.cl b{font-family:monospace}
.ti{font:600 15px/1.2 sans-serif}
.pl,.bt{border:1px solid var(--h);border-radius:99px;font-size:11px;background:var(--t);color:var(--m)}
.pl{padding:4px 9px;color:var(--i);font-weight:600;white-space:nowrap}
.bt{width:28px;height:28px;background:var(--s);display:grid;place-items:center;cursor:pointer;transition:.14s}
.bt:active{transform:scale(.9)}.bt.ok{color:#5C8D6B;border-color:#5C8D6B}
.vz{position:relative;flex:1;min-height:140px;display:flex;align-items:center;justify-content:center}
.vz>*{width:100%;height:100%;display:block}
.tr{background:var(--t);border-radius:12px;padding:9px}
.fm{font-size:10px;color:var(--u);text-transform:uppercase}
.gr{display:grid;grid-template-columns:repeat(auto-fit,minmax(84px,1fr));gap:7px 10px}
.ct{gap:3px}.cl{font-size:10px;color:var(--m)}.cl b{color:var(--i)}
.sl{position:relative;height:20px;display:flex;align-items:center;cursor:pointer;touch-action:pan-y;user-select:none}
.sk{width:100%;height:4px;border-radius:99px;background:var(--h);position:relative;overflow:hidden}
.sf{position:absolute;inset:0 auto 0 0}
.th{position:absolute;width:14px;height:14px;border-radius:99px;background:#fff;border:2px solid #4D7CA8;margin-left:-7px;box-shadow:0 1px 3px #0003}`

const SEG_CSS = `.sg{display:flex;background:var(--s);border:1px solid var(--h);border-radius:99px;padding:2px}.sb{cursor:pointer;font-size:11px;padding:4px 9px;border-radius:99px;background:0;border:0;color:var(--m)}.sb.on{background:var(--t);color:var(--i);font-weight:600}`
const TOGGLE_CSS = `.tb{cursor:pointer;font-size:11px;padding:4px 9px;border-radius:99px;background:var(--s);border:1px solid var(--h);color:var(--m);display:inline-flex;align-items:center;gap:5px}.tb.on{border-color:#4D7CA8;color:var(--i)}.tb i{width:6px;height:6px;border-radius:99px;background:var(--u)}.tb.on i{background:#4D7CA8}`
const LEGEND_CSS = `.lg{display:flex;justify-content:center;flex-wrap:wrap;gap:5px}.li{border-radius:99px;background:var(--t);color:var(--m);padding:3px 8px;display:inline-flex;align-items:center;gap:4px;font-size:10px}.dt{width:7px;height:7px;border-radius:99px}`
const HINT_CSS = `.ht{position:absolute;bottom:4px;left:50%;transform:translateX(-50%);background:var(--s);border:1px solid var(--h);border-radius:99px;padding:2px 8px;font-size:10px;color:var(--u);pointer-events:none;width:auto;height:auto}`

const SEG_JS = `sg=function(k,o){var w=C('div','sg');o.forEach(function(l,i){var b=C('button','sb',w);b.dataset.t=k;b.dataset.v=i;b.textContent=l;b.onclick=function(){hp();st(k,i)}});return w},`
const TOGGLE_JS = `tb=function(k,l){var b=C('button','tb');b.dataset.t=k;b.dataset.v=1;b.innerHTML='<i></i>'+q(l);b.onclick=function(){hp();st(k,S[k]?0:1)};return b},`

export function buildWidgetShellHtml(
  configJson: string,
  chartJs: string,
  extraRuntimeJs = '',
  options: IWidgetShellOptions = {},
): string {
  const css = BASE_CSS
    + (options.hasSeg ? SEG_CSS : '')
    + (options.hasToggle ? TOGGLE_CSS : '')
    + (options.hasLegend ? LEGEND_CSS : '')
    + (options.hasHint ? HINT_CSS : '')
  const legendHtml = options.hasLegend ? '<div class=lg id=lg></div>' : ''
  const helperJs = (options.hasSeg ? SEG_JS : '') + (options.hasToggle ? TOGGLE_JS : '')
  const toggleUp = (options.hasSeg || options.hasToggle)
    ? `d.querySelectorAll('[data-t]').forEach(function(b){b.classList.toggle('on',M.round(+(S[b.dataset.t]||0))===+b.dataset.v)});`
    : ''

  return `<!doctype html><html><head><style>${css}</style></head><body><div class=c><div class=hd><div class=ti id=ti></div><div class=ac><div class=pl id=pl></div><button class=bt id=ex>↓</button><button class=bt id=rs>↺</button></div></div><div class=vz id=vz></div>${legendHtml}<div class=tr id=tr></div></div><script>(function(){var D=${configJson},TW=window.TelegramWidget,d=document,E=function(i){return d.getElementById(i)},C=function(t,c,p){var e=d.createElement(t);if(c)e.className=c;if(p)p.appendChild(e);return e},S={},I={},tm=0,ls=0,A=['#4D7CA8','#5C8D6B','#C86D56','#C79A4A','#846B9C','#4A8D8B'],M=Math,q=function(s){return String(s).replace(/[&<>"]/g,function(c){return'&#'+c.charCodeAt(0)+';'})},F=function(n,p){return isFinite(n)?+n.toFixed(p!=null?p:M.abs(n)>=10?0:M.abs(n)>=1?1:2):0},th=function(){var c=TW&&TW.colorScheme;d.documentElement.classList.toggle('dk',c==='dark');d.documentElement.classList.toggle('lt',c==='light')},cv=function(){return D.k.map(function(k){return typeof S[k]=='number'?+S[k].toFixed(2):''}).join(',')},ap=function(r){r&&r.split(',').forEach(function(x,i){var n=parseFloat(x);isFinite(n)&&(S[D.k[i]]=n)})},sy=function(){clearTimeout(tm);tm=setTimeout(function(){ls=Date.now();try{TW&&TW.request('ws:'+D.id+':'+cv())}catch(e){}},M.max(1200,5100-(Date.now()-ls)))},hp=function(){TW&&TW.HapticFeedback&&TW.HapticFeedback.selectionChanged()},st=function(k,v){S[k]=v;up();dr();sy()},up=function(){D.ps.forEach(function(p){var v=S[p.id]!=null?S[p.id]:p.v,u=p.mx>p.mn?M.max(0,M.min(1,(v-p.mn)/(p.mx-p.mn)))*100:0;E('v_'+p.id).textContent=F(v)+(p.u||'');E('f_'+p.id).style.width=u+'%';E('h_'+p.id).style.left=u+'%'});${toggleUp}},${helperJs}gr=function(){var g=C('div','gr',tr);D.ps.forEach(function(p){var w=C('div','ct',g),c=A[p.c||0];w.innerHTML='<div class=cl><span>'+q(p.l)+'</span><b id=v_'+p.id+'></b></div><div class=sl><div class=sk><div class=sf id=f_'+p.id+' style=background:'+c+'></div></div><div class=th id=h_'+p.id+' style=border-color:'+c+'></div></div>';var s=w.lastChild,n=0,mv=function(e){var r=s.getBoundingClientRect(),u=M.max(0,M.min(1,(e.clientX-r.left)/(r.width||1))),x=p.st||(p.mx-p.mn)/100;st(p.id,M.max(p.mn,M.min(p.mx,M.round((p.mn+u*(p.mx-p.mn))/x)*x)))};s.onpointerdown=function(e){n=1;s.setPointerCapture(e.pointerId);mv(e)};s.onpointermove=function(e){n&&mv(e)};s.onpointerup=s.onpointercancel=function(){n=0}})};E('ti').textContent=D.ti;Object.assign(I,D.s0);Object.assign(S,I);TW&&ap(TW.chatData);${extraRuntimeJs}var tr=E('tr'),rw=C('div','rw',tr);${chartJs}E('rs').onclick=function(){hp();Object.assign(S,I);up();dr();sy()};E('ex').onclick=function(){hp();var b=E('ex');b.classList.add('ok');setTimeout(function(){b.classList.remove('ok')},900);try{TW&&TW.request('we:'+D.id+':'+cv())}catch(e){}};th();TW&&(TW.onEvent&&(TW.onEvent('themeChanged',th),TW.onEvent('chatDataChanged',function(){ap(TW.chatData);up();dr()})),TW.ready&&TW.ready());up();dr()})()</script></body></html>`
}
