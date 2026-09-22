/* Pragati Medical Store — clean theme controller. */
(function(){
  'use strict';
  const MODES=['light','dark','night','system'];
  const KEY='pragatiThemeMode';
  const root=document.documentElement;
  const media=window.matchMedia?.('(prefers-color-scheme: dark)');
  function systemDark(){return !!media?.matches;}
  function apply(mode,save=true){
    const value=MODES.includes(mode)?mode:'light';
    root.dataset.msmsTheme=value;
    if(value==='system') root.dataset.msmsSystemDark=systemDark()?'1':'0';
    else delete root.dataset.msmsSystemDark;
    root.style.colorScheme=(value==='light'||(value==='system'&&!systemDark()))?'light':'dark';
    if(save) try{localStorage.setItem(KEY,value)}catch{}
    window.__MSMS_THEME_MODE__=value;
  }
  window.__MSMS_APPLY_THEME__=apply;
  apply(localStorage.getItem(KEY)||'light',false);
  media?.addEventListener?.('change',()=>{if(localStorage.getItem(KEY)==='system')apply('system',false)});
})();
