/* MSMS FINAL THEME WHITE-LEAK GUARD
   Theme-only runtime repair. Does not change layout, sizing, markup, or business logic. */
(function(){
  'use strict';
  if(window.__MSMS_WHITE_LEAK_GUARD__) return;
  window.__MSMS_WHITE_LEAK_GUARD__=true;

  const KEY='pragatiThemeMode';
  const DARK_MODES=new Set(['dark','night']);
  const guardClass='msms-theme-dark-surface-guard';
  const root=document.documentElement;

  function isDark(){
    const m=root.dataset.msmsTheme || localStorage.getItem(KEY) || 'light';
    return DARK_MODES.has(m) || (m==='system' && root.dataset.msmsSystemDark==='1');
  }
  function isSkippable(el){
    const tag=el.tagName;
    return tag==='HTML'||tag==='HEAD'||tag==='BODY'||tag==='SCRIPT'||tag==='STYLE'||
           tag==='LINK'||tag==='META'||tag==='IMG'||tag==='SVG'||tag==='PATH'||
           tag==='CANVAS'||tag==='VIDEO'||tag==='IFRAME';
  }
  function looksWhite(bg){
    const m=bg && bg.match(/rgba?\(\s*([\d.]+)[, ]+\s*([\d.]+)[, ]+\s*([\d.]+)(?:[, /]+\s*([\d.]+))?/i);
    if(!m) return false;
    const r=+m[1],g=+m[2],b=+m[3],a=m[4]===undefined?1:+m[4];
    return a>0.02 && r>=245 && g>=245 && b>=245;
  }
  function scan(){
    if(!isDark()){
      document.querySelectorAll('.'+guardClass).forEach(el=>el.classList.remove(guardClass));
      return;
    }
    const all=document.querySelectorAll('body *');
    for(const el of all){
      if(!(el instanceof HTMLElement) || isSkippable(el)) continue;
      const cs=getComputedStyle(el);
      if(el.classList.contains(guardClass)) continue;
      if(looksWhite(cs.backgroundColor)) el.classList.add(guardClass);
    }
  }
  let queued=false;
  function schedule(){
    if(queued)return;
    queued=true;
    requestAnimationFrame(()=>{queued=false;scan();});
  }
  document.addEventListener('DOMContentLoaded',()=>{
    schedule();
    const obs=new MutationObserver(schedule);
    obs.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','hidden']});
    const media=window.matchMedia?.('(prefers-color-scheme: dark)');
    media?.addEventListener?.('change',schedule);
    const themeObs=new MutationObserver(schedule);
    themeObs.observe(root,{attributes:true,attributeFilter:['data-msms-theme','data-msms-system-dark']});
  },{once:true});
  schedule();
})();