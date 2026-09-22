/* One-time migration for records deleted by older browser-local Trash workflows. */
(function(){
  'use strict';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,options={})=>{
    const headers=new Headers(options.headers||{});headers.set('Accept','application/json');
    if(options.body!==undefined&&!headers.has('Content-Type'))headers.set('Content-Type','application/json');
    const t=token();if(t)headers.set('Authorization',`Bearer ${t}`);
    const r=await fetch(url,{...options,headers});const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||`Request failed (${r.status})`);return d;
  };
  let running=false;
  function readLegacyTrash(){
    try{
      if(typeof window.storeData!=='function')return [];
      const d=window.storeData();
      return Array.isArray(d?.trash)?d.trash.filter(Boolean):[];
    }catch{return []}
  }
  function removeMigrated(keys){
    if(!keys?.length||typeof window.storeData!=='function'||typeof window.saveStore!=='function')return;
    try{
      const keySet=new Set(keys.map(String)),d=window.storeData(),arr=Array.isArray(d?.trash)?d.trash:[];
      d.trash=arr.filter(r=>!keySet.has(`LEGACY-LOCAL-${String(r?.id||'')}`.slice(0,80)));
      window.saveStore(d);
    }catch{}
  }
  window.__PRAGATI_MIGRATE_LEGACY_TRASH=async function(){
    if(running)return;
    const records=readLegacyTrash();if(!records.length)return;
    running=true;
    try{
      const out=await api('/api/trash/import-legacy',{method:'POST',body:JSON.stringify({records})});
      if(Array.isArray(out.acceptedLegacyKeys))removeMigrated(out.acceptedLegacyKeys);
      if(Number(out.imported||0)>0){setTimeout(()=>window.render?.('trash'),50);}
    }catch(e){console.warn('[Trash] legacy migration failed:',e.message)}
    finally{running=false}
  };
  /* Migration is invoked by the single authoritative Trash controller. */
})();
