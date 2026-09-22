/* Public landing page guard: export/account modals must never cover or alter the public render page. */
(function(){
  const $=s=>document.querySelector(s);
  const publicVisible=()=>{const p=$('#public-home');return !!p && !p.classList.contains('hidden');};
  const hideOverlay=()=>{
    const modal=$('#account-modal');
    if(modal) modal.classList.add('hidden');
    const menu=$('#profile-menu');
    if(menu) menu.classList.add('hidden');
  };

  // Keep the public landing page clean whenever it is shown.
  const originalShowPublicHome=window.showPublicHome;
  window.showPublicHome=function(){
    if(typeof originalShowPublicHome==='function') originalShowPublicHome.apply(this,arguments);
    hideOverlay();
    const app=$('#app'); if(app) app.classList.add('hidden');
    const auth=$('#auth'); if(auth) auth.classList.add('hidden');
  };

  // Auth navigation must also close any dashboard modal left open before navigation.
  const originalShowPublicAuth=window.showPublicAuth;
  window.showPublicAuth=function(mode){
    hideOverlay();
    if(typeof originalShowPublicAuth==='function') originalShowPublicAuth.apply(this,arguments);
  };

  // Do not let dashboard export handlers intercept clicks on the public landing page.
  document.addEventListener('click',function(e){
    if(e.target.closest?.('#msms-export-pdf-preview,#msms-ultimate-document-viewer')) return;
    if(!publicVisible()) return;
    const target=e.target.closest?.('button,a,[role="button"]');
    if(!target) return;
    const text=(target.innerText||target.textContent||target.getAttribute('aria-label')||'').trim().toLowerCase();
    const id=(target.id||'').toLowerCase();
    if(/export|download.*pdf|download.*csv|professional pdf|csv.*excel/.test(text+' '+id)){
      e.stopImmediatePropagation();
      e.preventDefault();
      hideOverlay();
    }
  },true);

  // If a legacy script opens account-modal while public page is visible, close it
  // on the relevant navigation lifecycle events. Avoid a document-wide attribute
  // observer because hiding an overlay itself changes classes and can cause a hot
  // mutation loop on the public page.

  // Initial state and browser back/forward navigation.
  function clean(){ if(publicVisible()) hideOverlay(); }
  document.addEventListener('DOMContentLoaded',clean);
  window.addEventListener('pageshow',clean);
  setTimeout(clean,0); setTimeout(clean,250); setTimeout(clean,1000);
  // Defensive guard for any legacy/programmatic export UI that fires before the
  // click interceptor. The authenticated #app must be visible for export UI.
  const publicExportGuard=()=>{
    if(publicVisible()) document.querySelector('#msmsExportChooser')?.remove();
    const app=document.querySelector('#app');
    const publicHome=document.querySelector('#public-home');
    const auth=document.querySelector('#auth');
    const appVisible=app && !app.classList.contains('hidden');
    if(!appVisible){
      document.querySelector('#msmsExportChooser')?.remove();
      document.querySelectorAll('#final-export-csv,#final-export-pdf,#final-xls,#final-pdf').forEach(el=>el.closest('.account-modal')?.classList.add('hidden'));
    }
  };
  document.addEventListener('DOMContentLoaded',publicExportGuard);
  window.addEventListener('pageshow',publicExportGuard);

})();
