/* Purchase medicine live-autofill authority.
   Loaded last so legacy purchase render/picker scripts cannot replace the
   authoritative MySQL-backed medicine selection behaviour. */
(function(){
  'use strict';
  if(window.__MSMS_PURCHASE_AUTOFILL_AUTHORITY__)return;
  window.__MSMS_PURCHASE_AUTOFILL_AUTHORITY__=true;

  const root=()=>document.getElementById('content');
  const safe=(fn,...args)=>{try{return typeof fn==='function'?fn(...args):undefined}catch(e){console.warn('Purchase autofill:',e.message)}};

  function activate(){
    if(typeof window.purchasePage!=='function'||!root())return false;
    root().innerHTML=window.purchasePage();
    safe(window.repairPurchaseBindings);

    /* Important: bind only the live MySQL picker. This deliberately replaces
       the old localStorage picker by assigning the input handlers again. */
    safe(window.bindSupplier);
    safe(window.bindMedicinePicker);
    safe(window.loadLiveSuppliers);

    /* Preload live inventory silently. The picker itself opens only after
       an explicit click on the Medicine Name field. */
    safe(window.loadLiveInventory);

    safe(window.loadPurchaseRows);
    safe(window.__MSMSPurchaseTotals__);
    return true;
  }

  /* Wrap the final render function after every other deferred script has had
     a chance to install its own renderer. */
  const previous=window.render;
  window.render=function(page='dashboard'){
    if(String(page)==='purchases'){
      if(activate())return;
    }
    return typeof previous==='function'?previous(page):undefined;
  };

  window.__MSMS_RENDER_PURCHASE_AUTHORITY__=activate;
})();
