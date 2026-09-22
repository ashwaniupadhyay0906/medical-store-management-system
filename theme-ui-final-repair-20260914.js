/* FINAL THEME INTERACTION REPAIR — 2026-09-14 */
(function(){
  'use strict';
  if(window.__MSMS_THEME_INTERACTION_REPAIR__)return;
  window.__MSMS_THEME_INTERACTION_REPAIR__=true;
  const KEY='pragatiThemeMode';
  const MODES=new Set(['light','dark','night','system']);
  const root=document.documentElement;
  const stored=()=>{try{return localStorage.getItem(KEY)||'light'}catch{return 'light'}};
  const apply=mode=>{
    const value=MODES.has(mode)?mode:'light';
    if(typeof window.__MSMS_APPLY_THEME__==='function')window.__MSMS_APPLY_THEME__(value,true);
    else{root.dataset.msmsTheme=value;try{localStorage.setItem(KEY,value)}catch{}}
    root.dataset.msmsTheme=value;
    if(value==='system')root.dataset.msmsSystemDark=window.matchMedia?.('(prefers-color-scheme: dark)').matches?'1':'0';
    window.__MSMS_THEME_MODE__=value;
  };

  function bindModeModal(){
    const modal=document.getElementById('account-modal');
    if(!modal||modal.classList.contains('hidden'))return;
    const radios=[...modal.querySelectorAll('input[name="msms-theme-mode"]')];
    if(!radios.length)return;
    const pending=MODES.has(modal.dataset.msmsPendingTheme)?modal.dataset.msmsPendingTheme:stored();
    radios.forEach(r=>{r.checked=r.value===pending});
    if(modal.dataset.msmsInteractionBound==='1')return;
    modal.dataset.msmsInteractionBound='1';
    modal.addEventListener('change',event=>{
      const radio=event.target?.closest?.('input[name="msms-theme-mode"]');
      if(!radio)return;
      modal.dataset.msmsPendingTheme=radio.value;
      radios.forEach(r=>{r.checked=r===radio});
    });
  }

  function bind(){
    bindModeModal();
    const observer=new MutationObserver(bindModeModal);
    observer.observe(document.body,{subtree:true,childList:true});
    window.setTimeout(()=>observer.disconnect(),120000);
  }

  document.addEventListener('DOMContentLoaded',bind,{once:true});
  bind();
})();
