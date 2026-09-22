/* MSMS THEME HARD LOCK V4 — runtime support for dynamic/re-rendered UI. */
(function(){
  'use strict';
  if(window.__MSMS_THEME_HARD_LOCK_V4__)return;
  window.__MSMS_THEME_HARD_LOCK_V4__=true;
  const root=document.documentElement;
  const app=()=>document.getElementById('app');
  const protectedClass=/^(profile-avatar|.*icon.*|.*avatar.*|.*logo.*|.*qr.*)$/i;
  const skip=(el)=>{
    if(!(el instanceof HTMLElement))return true;
    const tag=el.tagName;
    if(['HTML','HEAD','BODY','SCRIPT','STYLE','LINK','META','IMG','SVG','PATH','CANVAS','VIDEO','IFRAME','OPTION'].includes(tag))return true;
    if(el.closest('#public-home,#auth'))return true;
    if(protectedClass.test(String(el.className||'')))return true;
    if(el.matches('.msms-v4-theme-surface'))return true;
    return false;
  };
  const isDark=()=>{
    const m=root.getAttribute('data-msms-theme')||'light';
    return m==='dark'||m==='night'||(m==='system'&&root.getAttribute('data-msms-system-dark')==='1');
  };
  const pale=(c)=>{
    if(!c||c==='transparent')return false;
    const m=String(c).match(/rgba?\(([^)]+)\)/i);
    if(m){
      const p=m[1].split(/[ ,/]+/).map(Number);
      return p.length>=3 && p[0]>=235 && p[1]>=235 && p[2]>=235 && (p.length<4 || !Number.isFinite(p[3]) || p[3]>0.05);
    }
    const x=String(c).toLowerCase().replace(/\s/g,'');
    return ['#fff','#ffffff','white','#f8f9fa','#f7fbfa','#f6f8fb','#f5f7fa','#f5fbf9','#f4faf8','#f3faf8','#f2faf8','#fbfefd','#fbfffe','#f7faf9','#f4f7f6'].includes(x);
  };
  let queued=false;
  function normalize(){
    queued=false;
    const host=app();
    if(!host||!isDark()){
      if(host)host.querySelectorAll('.msms-v4-theme-surface').forEach(x=>x.classList.remove('msms-v4-theme-surface'));
      return;
    }
    host.querySelectorAll('*').forEach(el=>{
      if(skip(el))return;
      let cs;try{cs=getComputedStyle(el)}catch(e){return;}
      if(pale(cs.backgroundColor))el.classList.add('msms-v4-theme-surface');
      else if(el.classList.contains('msms-v4-theme-surface'))el.classList.remove('msms-v4-theme-surface');
    });
  }
  function queue(){if(queued)return;queued=true;requestAnimationFrame(normalize)}
  const mo=new MutationObserver(queue);
  function boot(){
    if(app())mo.observe(app(),{subtree:true,childList:true,attributes:true,attributeFilter:['style','class']});
    mo.observe(root,{attributes:true,attributeFilter:['data-msms-theme','data-msms-system-dark']});
    queue();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
  window.addEventListener('load',queue);
})();
