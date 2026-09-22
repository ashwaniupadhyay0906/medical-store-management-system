/* MSMS final dashboard render stability guard */
(function(){
  'use strict';
  function install(){
    if(typeof window.render!=="function" || window.__msmsStableRenderInstalled)return;
    const base=window.render;
    window.__msmsStableRenderInstalled=true;
    let rendering=false;
    let lastDashboardRender=0;
    window.render=function(page='dashboard'){
      const now=performance.now();
      if(rendering)return;
      if(page==='dashboard' && now-lastDashboardRender<140)return;
      rendering=true;
      try{
        const result=base.apply(this,arguments);
        if(page==='dashboard')lastDashboardRender=performance.now();
        return result;
      }finally{rendering=false}
    };
    window.__msmsStableRenderReset=function(){lastDashboardRender=0};
  }
  install();
  if(typeof window.render!=='function')setTimeout(install,0);
})();
