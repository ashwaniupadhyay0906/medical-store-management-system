/* Final dashboard startup guard.
 * Never paint the legacy/local/demo dashboard before the authoritative live
 * dashboard summary is available. Other pages keep their existing renderers.
 */
(function(){
  'use strict';
  const root=()=>document.getElementById('content');
  const isDashboard=()=>typeof window.currentPageName!=='function'||window.currentPageName()==='dashboard';
  const clearForLive=()=>{
    const el=root();
    if(!el)return;
    el.innerHTML='<div class="dashboard-live-bootstrap" aria-live="polite" aria-busy="true" style="min-height:520px"></div>';
    el.dataset.msmsDashboardPending='1';
    delete el.dataset.msmsDurableDashboard;
    delete el.dataset.msmsDashboardSource;
  };

  /* Replace the current render entry point with a dashboard-only live gate.
     Non-dashboard pages continue through the renderer that existed before this
     guard was installed. */
  const baseRender=window.render;
  if(typeof baseRender==='function'&&!window.__msmsNoDummyRenderGuard){
    window.__msmsNoDummyRenderGuard=true;
    window.__msmsRenderBeforeDummyGuard=baseRender;
    window.render=function(page='dashboard'){
      if(page==='dashboard'){
        clearForLive();
        if(typeof window.refreshSingleSourceDashboard==='function'){
          window.refreshSingleSourceDashboard();
        }else if(typeof window.refreshDurableDashboard==='function'){
          window.refreshDurableDashboard();
        }
        return;
      }
      return baseRender.apply(this,arguments);
    };
  }

  /* Do not allow dashboard() itself to expose the old local/demo markup to any
     caller that asks for the dashboard HTML directly. */
  window.dashboard=function(){
    return '<div class="dashboard-live-bootstrap" aria-live="polite" aria-busy="true" style="min-height:520px"></div>';
  };

  /* On the initial app reveal, clear immediately and request the live summary.
     This runs after all deferred scripts, so no legacy renderer can repaint it
     before this guard is installed. */
  function boot(){
    const app=document.getElementById('app');
    if(!app||app.classList.contains('hidden')||!isDashboard())return;
    clearForLive();
    if(typeof window.refreshSingleSourceDashboard==='function')window.refreshSingleSourceDashboard();
    else if(typeof window.refreshDurableDashboard==='function')window.refreshDurableDashboard();
  }
  document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,0));
  window.addEventListener('pageshow',boot);
})();
