/* FINAL THEME/REMINDER UI REPAIR — 2026-09-14 */
(function(){
  'use strict';
  if(window.__MSMS_THEME_UI_FINAL_FIX__)return;
  window.__MSMS_THEME_UI_FINAL_FIX__=true;
  const root=document.documentElement;
  const apply=window.__MSMS_APPLY_THEME__;
  const KEY='pragatiThemeMode';
  const get=()=>localStorage.getItem(KEY)||root.dataset.msmsTheme||'light';
  const sync=()=>{const mode=get();if(typeof apply==='function')apply(mode,false);else root.dataset.msmsTheme=mode;};

  /*
   * Keep the user's in-progress radio selection. The old repair loop read
   * localStorage on every DOM mutation, so a newly selected radio could be
   * silently changed back to the previously saved mode before Apply was pressed.
   */
  function repairModeDialog(){
    const modal=document.getElementById('account-modal');
    if(!modal||modal.classList.contains('hidden'))return;
    const radios=modal.querySelectorAll('input[name="msms-theme-mode"]');
    if(!radios.length)return;
    const pending=modal.dataset.msmsPendingTheme;
    const value=pending||get();
    radios.forEach(r=>{r.checked=r.value===value});
    if(!modal.dataset.msmsThemeBound){
      modal.dataset.msmsThemeBound='1';
      modal.addEventListener('change',event=>{
        const radio=event.target?.closest?.('input[name="msms-theme-mode"]');
        if(radio)modal.dataset.msmsPendingTheme=radio.value;
      });
    }
  }

  function bindHelp(){
    const help=document.querySelector('.sidebar .help');
    if(!help||help.dataset.msmsHelpBound)return;
    help.dataset.msmsHelpBound='1';
    help.setAttribute('role','button');
    help.setAttribute('tabindex','0');
    const open=()=>document.querySelector('#help-support')?.click();
    help.addEventListener('click',open);
    help.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}});
  }

  function bindThemeRefresh(){
    const media=window.matchMedia?.('(prefers-color-scheme: dark)');
    media?.addEventListener?.('change',()=>{if(get()==='system')sync();repairModeDialog()});
    const observer=new MutationObserver(()=>{bindHelp();repairModeDialog()});
    observer.observe(document.body,{subtree:true,childList:true});
    bindHelp();
    repairModeDialog();
  }

  document.addEventListener('DOMContentLoaded',()=>{sync();bindThemeRefresh()},{once:true});
  sync();
})();
