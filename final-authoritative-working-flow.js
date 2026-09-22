/* MSMS FINAL WORKING-FLOW RELEASE
 * Keeps the approved UI and makes the remaining cross-module behavior authoritative.
 * Loaded last so legacy wrappers cannot replace these final guards.
 */
(function(){
  'use strict';
  if(window.__MSMS_FINAL_WORKING_FLOW_RELEASE__)return;
  window.__MSMS_FINAL_WORKING_FLOW_RELEASE__=true;

  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(String(v??'')):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN',{minimumFractionDigits:0,maximumFractionDigits:2})}`;
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,options={})=>{
    const headers={'Accept':'application/json',...(options.body!==undefined?{'Content-Type':'application/json'}:{}),...(options.headers||{})};
    const t=token();if(t)headers.Authorization=`Bearer ${t}`;
    const r=await fetch(url,{...options,headers,cache:'no-store'}),d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||`Request failed (${r.status})`);return d;
  };

  /* Purchase UI guard: if a legacy renderer ever wins the render chain, restore
     only the missing subtotal-discount control/summary without changing the layout. */
  function ensurePurchaseDiscountUI(){
    if(!document.getElementById('purchase-supplier'))return;
    if(!document.getElementById('purchase-subtotal-discount')){
      const paid=document.getElementById('purchase-paid');
      if(paid?.parentElement){
        paid.parentElement.insertAdjacentHTML('afterend','<label>Subtotal Discount Received (%)<input id="purchase-subtotal-discount" type="number" min="0" max="100" step="0.01" value="0" placeholder="0"><small>Applies after individual discounts</small></label>');
        document.getElementById('purchase-subtotal-discount').oninput=()=>{if(typeof purchaseInfo!=='undefined')purchaseInfo.subtotalDiscount=document.getElementById('purchase-subtotal-discount').value};
      }
    }
  }

  /* Keep the existing render chain and add a final post-render guard only. */
  const baseRender=window.render;
  if(typeof baseRender==='function'){
    window.render=function(page='dashboard'){
      const out=baseRender.apply(this,arguments);
      if(page==='purchases')setTimeout(ensurePurchaseDiscountUI,20);
      return out;
    };
  }

  /* A single refresh action on Purchase. If duplicate legacy buttons are present,
     remove only exact duplicate refresh controls; no cards/table/layout are changed. */
  function cleanDuplicatePurchaseRefresh(){
    if(!document.getElementById('purchase-supplier'))return;
    const buttons=[...document.querySelectorAll('button')].filter(b=>/^↻?\s*Refresh purchase$/i.test((b.textContent||'').trim()));
    buttons.slice(1).forEach(b=>b.remove());
  }

  /* Make the notification bell tabs real filters while preserving the existing popover. */
  function patchNotificationBell(){
    const btn=document.querySelector('.header-actions .notification');
    if(!btn||btn.dataset.finalFlowBound)return;
    btn.dataset.finalFlowBound='1';
    /* screenshot-live-sections already owns the bell. We only ensure keyboard/title clarity. */
    btn.setAttribute('aria-label','Notifications');
  }

  const mo=new MutationObserver(()=>{
    if(document.getElementById('purchase-supplier')){ensurePurchaseDiscountUI();cleanDuplicatePurchaseRefresh()}
    patchNotificationBell();
  });
  mo.observe(document.body,{subtree:true,childList:true});
  patchNotificationBell();

  window.MSMSWorkingFlow={
    refresh:async()=>{
      const page=typeof window.currentPageName==='function'?window.currentPageName():'';
      if(page)window.render?.(page);
    },
    api
  };
})();
