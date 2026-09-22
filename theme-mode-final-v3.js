/* =========================================================
   MSMS THEME MODE FINAL V3 runtime guard — 2026-09-16
   Important: once a legacy white element is guarded, do NOT
   inspect the dark computed color and remove the guard again.
   That self-removal caused the previous white/black flicker.
   ========================================================= */
(function(){
  'use strict';
  if(window.__MSMS_THEME_FINAL_V3__) return;
  window.__MSMS_THEME_FINAL_V3__=true;
  const KEY='pragatiThemeMode';
  const root=document.documentElement;
  const GUARD='msms-theme-dark-surface-guard';
  const DARK=new Set(['dark','night']);
  const isDark=()=>{
    const mode=root.getAttribute('data-msms-theme')||localStorage.getItem(KEY)||'light';
    return DARK.has(mode)||(mode==='system'&&root.getAttribute('data-msms-system-dark')==='1');
  };
  const skip=el=>{
    const t=el.tagName;
    return t==='HTML'||t==='HEAD'||t==='BODY'||t==='SCRIPT'||t==='STYLE'||t==='LINK'||t==='META'||
      t==='IMG'||t==='SVG'||t==='PATH'||t==='CANVAS'||t==='VIDEO'||t==='IFRAME';
  };
  const whiteish=bg=>{
    if(!bg||bg==='transparent'||bg==='rgba(0, 0, 0, 0)') return false;
    const m=bg.match(/rgba?\(([^)]+)\)/i);
    if(m){
      const p=m[1].split(/[,\s\/]+/).map(Number);
      return p.length>=3&&p[0]>=245&&p[1]>=245&&p[2]>=245&&(p.length<4||isNaN(p[3])||p[3]>.05);
    }
    const v=bg.toLowerCase().replace(/\s/g,'');
    return ['#fff','#ffffff','white','#f8f9fa','#f7fbfa','#f6f8fb','#f5f7fa','#f3faf8','#f5fbf9','#fbfefd','#fbfdfd'].includes(v);
  };
  function scan(){
    const dark=isDark();
    const all=document.querySelectorAll('body *');
    for(const el of all){
      if(!(el instanceof HTMLElement)||skip(el)) continue;
      if(!dark){
        if(el.classList.contains(GUARD)) el.classList.remove(GUARD);
        continue;
      }
      /* Preserve an existing guard. The guard's own dark computed
         background must never be used as a reason to remove it. */
      if(el.classList.contains(GUARD)) continue;
      let cs;
      try{cs=getComputedStyle(el)}catch{continue}
      if(whiteish(cs.backgroundColor)) el.classList.add(GUARD);
    }
  }
  let queued=false;
  function queue(){
    if(queued) return;
    queued=true;
    requestAnimationFrame(()=>{queued=false;scan()});
  }
  function boot(){
    queue();
    const bodyObs=new MutationObserver(queue);
    bodyObs.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['style','class','hidden']});
    const rootObs=new MutationObserver(queue);
    rootObs.observe(root,{attributes:true,attributeFilter:['data-msms-theme','data-msms-system-dark']});
    const media=window.matchMedia?.('(prefers-color-scheme: dark)');
    media?.addEventListener?.('change',queue);
    window.addEventListener('load',queue,{once:true});
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
