/* Final stability bridge: preserve the existing UI while refreshing only data-dependent views
   after authoritative transaction writes. No styles or layout are modified. */
(function(){
  if(window.__pragatiFinalStabilityRelease)return;
  window.__pragatiFinalStabilityRelease=true;
  const originalFetch=window.fetch.bind(window);
  const refreshPaths=new Set(['/api/due-payments','/api/due-payments-group','/api/returns/durable','/api/trash/restore','/api/trash/restore-selected','/api/trash/restore-all','/api/trash/delete-selected','/api/trash/delete-all']);
  window.fetch=async function(input,init){
    const response=await originalFetch(input,init);
    try{
      const url=typeof input==='string'?input:(input&&input.url)||'';
      const path=new URL(url,location.href).pathname;
      if(refreshPaths.has(path)&&response.ok){
        setTimeout(()=>{
          try{
            if(typeof window.loadPersistentData==='function')window.loadPersistentData();
            if(typeof window.syncAppState==='function')window.syncAppState();
          }catch{}
          try{if(typeof window.dashboard==='function'&&document.querySelector('.page-head h2')?.textContent?.includes('Today'))window.render?.('dashboard')}catch{}
        },0);
      }
    }catch{}
    return response;
  };
})();
