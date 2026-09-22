/* Supplier ID authority fix v15.
 * New Supplier IDs are allocated only by the live MySQL API.
 * Existing supplier IDs are read from the live supplier directory.
 * Browser/localStorage IDs are never trusted for a new supplier.
 */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const norm=v=>String(v??'').trim().toLowerCase();
  const token=()=>typeof window.getAuthToken==='function'?window.getAuthToken():(window.authToken||localStorage.getItem('msmsToken')||localStorage.getItem('token')||'');
  const apiCall=async(url,options={})=>{
    if(typeof window.api==='function')return window.api(url,options);
    const headers={'Content-Type':'application/json',...(options.headers||{})};const t=token();if(t)headers.Authorization=`Bearer ${t}`;
    const r=await fetch(url,{...options,headers});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||`Request failed (${r.status})`);return data;
  };
  let serverSuppliers=[];
  let loading=null;

  async function loadAuthoritativeSuppliers(){
    if(loading)return loading;
    if(!token())return serverSuppliers;
    loading=(async()=>{
      try{
        const out=await apiCall('/api/entities?type=suppliers');
        serverSuppliers=Array.isArray(out.records)?out.records:[];
        // Replace stale duplicate browser records with the authoritative DB list.
        try{
          if(typeof storeData==='function'&&typeof saveStore==='function'){
            const d=storeData();
            if(d&&Array.isArray(d.suppliers)){
              d.suppliers=serverSuppliers.map(s=>({...s}));
              saveStore(d);
            }
          }
        }catch{}
      }catch(e){console.warn('Authoritative supplier load:',e.message)}
      finally{loading=null}
      return serverSuppliers;
    })();
    return loading;
  }

  function findSupplier(name,mobile=''){
    const n=norm(name),m=String(mobile||'').trim();
    if(!n)return null;
    return serverSuppliers.find(s=>norm(s.name)===n&&(!m||String(s.mobile||'').trim()===m))
      ||serverSuppliers.find(s=>norm(s.name)===n)
      ||null;
  }

  function setPurchaseId(id){const el=$('#purchase-supplier-id');if(el)el.value=String(id||'');}

  function bindPurchaseSupplier(){
    const name=$('#purchase-supplier');if(!name)return;
    let id=$('#purchase-supplier-id');
    if(!id){
      const anchor=$('#purchase-mobile')?.parentElement||name.parentElement;
      anchor?.insertAdjacentHTML('afterend','<label>Supplier ID<input id="purchase-supplier-id" value="" placeholder="Auto-generated" readonly></label>');
      id=$('#purchase-supplier-id');
    }
    if(!name.dataset.authoritativeSupplierIdBound){
      name.dataset.authoritativeSupplierIdBound='1';
      const refresh=()=>{
        const mobile=String($('#purchase-mobile')?.value||'').trim();
        const s=findSupplier(name.value,mobile);
        // Important: a new supplier gets NO ID merely by typing its name.
        // The live server allocates an ID only when the purchase is saved.
        setPurchaseId(s?.supplierId||'');
      };
      name.addEventListener('input',()=>setTimeout(refresh,0));
      name.addEventListener('change',()=>setTimeout(refresh,0));
      $('#purchase-mobile')?.addEventListener('input',()=>setTimeout(refresh,0));
      $('#purchase-mobile')?.addEventListener('change',()=>setTimeout(refresh,0));
    }
    const s=findSupplier(name.value,String($('#purchase-mobile')?.value||'').trim());
    setPurchaseId(s?.supplierId||'');
  }

  const originalGeneratePurchase=window.generatePurchaseOrder;
  if(typeof originalGeneratePurchase==='function'&&!window.__supplierIdAuthorityV15){
    window.__supplierIdAuthorityV15=true;
    window.generatePurchaseOrder=async function(){
      const name=String($('#purchase-supplier')?.value||'').trim();
      const mobile=String($('#purchase-mobile')?.value||'').trim();
      if(name){
        await loadAuthoritativeSuppliers();
        let existing=findSupplier(name,mobile);
        if(existing){
          setPurchaseId(existing.supplierId);
        }else{
          // Leave new suppliers blank here. The existing purchase workflow will
          // perform the single authoritative MySQL allocation immediately before
          // saving. This prevents double-allocation and skipped IDs.
          setPurchaseId('');
        }
      }else setPurchaseId('');
      const result=await originalGeneratePurchase.apply(this,arguments);
      // The purchase API is the final authority for a newly created supplier.
      // Reload it so the field shows the actual persisted ID, not a browser guess.
      try{await loadAuthoritativeSuppliers();const saved=findSupplier(name,mobile);if(saved?.supplierId)setPurchaseId(saved.supplierId)}catch{}
      return result;
    };
  }

  async function sync(){
    await loadAuthoritativeSuppliers();
    bindPurchaseSupplier();
  }

  const oldRender=window.render;
  if(typeof oldRender==='function'&&!window.__supplierIdRenderAuthorityV15){
    window.__supplierIdRenderAuthorityV15=true;
    window.render=function(page){
      const result=oldRender.apply(this,arguments);
      if(page==='purchases')setTimeout(sync,30);
      else setTimeout(()=>loadAuthoritativeSuppliers(),30);
      return result;
    };
  }

  const observer=new MutationObserver(()=>{
    if($('#purchase-supplier'))bindPurchaseSupplier();
  });
  observer.observe(document.body,{childList:true,subtree:true});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',sync,{once:true});else setTimeout(sync,0);
  setTimeout(sync,250);
  setTimeout(sync,1000);
})();
