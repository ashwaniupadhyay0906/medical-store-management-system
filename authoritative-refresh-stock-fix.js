/* Final authoritative fix for the requested Sales/Purchase/Returns refresh controls
   and Dashboard Stock Value. Refresh clears only the current unsaved form state.
   Saved records are never deleted. */
(function(){
  'use strict';

  const qs=s=>document.querySelector(s);
  const qsa=s=>Array.from(document.querySelectorAll(s));
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';

  function clearElements(selector){
    qsa(selector).forEach(el=>{
      if(el.type==='checkbox'||el.type==='radio') el.checked=false;
      else if(el.tagName==='SELECT') el.selectedIndex=0;
      else el.value='';
      el.dispatchEvent(new Event('input',{bubbles:true}));
      el.dispatchEvent(new Event('change',{bubbles:true}));
    });
  }

  function resetSale(){
    try{if(typeof saleDraft!=='undefined')saleDraft=[];}catch{}
    try{if(typeof latestGeneratedSale!=='undefined')latestGeneratedSale=null;}catch{}
    try{if(typeof saleDetails!=='undefined')saleDetails={customer:'',mobile:'',email:'',address:'',city:'',state:'',pin:'',customerId:'',customerType:'Retail',payment:'Cash'};}catch{}
    try{if(typeof invoiceDraft!=='undefined')invoiceDraft={customer:'',mobile:'',address:'',doctor:'',prescription:'',payment:'Cash',paid:'',discount:undefined,gst:undefined};}catch{}
    if(typeof window.render==='function')window.render('billing');
    requestAnimationFrame(()=>{
      clearElements('#bill-customer,#bill-mobile,#bill-email,#bill-address,#bill-city,#bill-state,#bill-pin,#bill-customer-id,#bill-unit-price,#bill-doctor,#bill-prescription,#bill-paid');
      qsa('.sale-medicine-check').forEach(x=>x.checked=false);
      const qty=qs('#bill-qty');if(qty)qty.value='1';
      const type=qs('#bill-customer-type');if(type)type.value='Retail';
      const payment=qs('#bill-payment');if(payment)payment.value='Cash';
      const discount=qs('#bill-discount');if(discount)discount.value=typeof currentUser!=='undefined'?String(numberValue(currentUser.discount)):'';
      const gst=qs('#bill-gst');if(gst)gst.value='0';
      window.updateSaleEstimate?.();
      addControls('billing');
    });
    window.notify?.('Sales form refreshed. Saved bills were not deleted.');
  }

  function resetPurchase(){
    try{if(typeof purchaseDraft!=='undefined')purchaseDraft=[];}catch{}
    try{if(typeof latestPurchase!=='undefined')latestPurchase=null;}catch{}
    try{if(typeof purchaseInfo!=='undefined')purchaseInfo={supplier:'',supplierId:'',mobile:'',email:'',address:'',city:'',state:'',pin:'',invoice:'',date:'',payment:'Cash',paid:''};}catch{}
    if(typeof window.render==='function')window.render('purchases');
    requestAnimationFrame(()=>{
      clearElements('#purchase-supplier,#purchase-supplier-id,#purchase-mobile,#purchase-email,#purchase-address,#purchase-city,#purchase-state,#purchase-pin,#purchase-invoice,#purchase-medicine,#purchase-batch,#purchase-qty,#purchase-rate,#purchase-selling-rate,#purchase-mrp,#purchase-mfg,#purchase-expiry,#purchase-paid');
      ['#purchase-date','#purchase-unit','#purchase-category','#purchase-packaging-unit','#purchase-payment'].forEach(s=>{const el=qs(s);if(el)el.selectedIndex=0;});
      const packaging=qs('#purchase-packaging');if(packaging)packaging.value='';
      addControls('purchases');
    });
    window.notify?.('Purchase form refreshed. Saved purchase orders were not deleted.');
  }

  function resetReturns(){
    try{if(typeof latestGeneratedReturn!=='undefined')latestGeneratedReturn=null;}catch{}
    if(typeof window.render==='function')window.render('returns');
    requestAnimationFrame(()=>{
      const type=qs('#return-type');if(type)type.value='sale';
      const reference=qs('#return-reference');if(reference)reference.selectedIndex=0;
      const reason=qs('#return-reason');if(reason)reason.value='';
      qsa('.return-line-check').forEach(x=>x.checked=false);
      qsa('.return-line-qty').forEach(x=>x.value='1');
      const lines=qs('#multi-return-lines');if(lines)lines.innerHTML='<div class="empty">Choose a reference to load its medicines.</div>';
      const summary=qs('#return-summary');if(summary)summary.innerHTML='<div class="empty">Choose a reference to load its medicines.</div>';
      addControls('returns');
    });
    window.notify?.('Returns form refreshed. Saved sales and purchase returns were not deleted.');
  }

  function makeButton(id,label,handler){
    const b=document.createElement('button');
    b.type='button';
    b.id=id;
    b.className='secondary';
    b.textContent='↻ '+label;
    b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();handler();});
    return b;
  }

  function removeRefreshButtons(page){
    const ids={
      billing:['sales-section-refresh','authoritative-sales-refresh'],
      purchases:['purchase-section-refresh','authoritative-purchase-refresh'],
      returns:['returns-section-refresh','authoritative-returns-refresh']
    }[page]||[];
    ids.forEach(id=>document.getElementById(id)?.remove());

    /* Remove duplicate buttons from earlier patches, but only inside the current page. */
    const content=qs('#content');if(!content)return;
    const labels={billing:/^↻?\s*refresh\s+sales$/i,purchases:/^↻?\s*refresh\s+purchase$/i,returns:/^↻?\s*refresh\s+returns$/i};
    const re=labels[page];if(!re)return;
    qsa('#content button').forEach(b=>{
      if(re.test((b.textContent||'').trim()))b.remove();
    });
  }

  function addControls(page){
    const content=qs('#content');if(!content)return;
    removeRefreshButtons(page);

    if(page==='billing'){
      const actions=content.querySelector('.sale-summary-panel .bill-actions')||content.querySelector('.page-head .action-group');
      if(actions){
        actions.appendChild(makeButton('authoritative-sales-refresh','Refresh sales',resetSale));
      }
      return;
    }

    if(page==='purchases'){
      const actions=content.querySelector('.sale-summary-panel .bill-actions')||content.querySelector('.page-head .action-group');
      if(actions){
        actions.appendChild(makeButton('authoritative-purchase-refresh','Refresh purchase',resetPurchase));
      }
      return;
    }

    if(page==='returns'){
      /* Keep the existing View Sales Returns + View Purchase Returns buttons.
         Add exactly ONE refresh button below those two buttons. */
      const panels=qsa('#content .sale-summary-panel');
      const panel=panels.find(p=>qsa('button',p).some(b=>/view\s+(sales|purchase)\s+returns/i.test((b.textContent||'').trim())))||panels[0];
      if(!panel)return;

      const viewButtons=qsa('button',panel).filter(b=>/view\s+(sales|purchase)\s+returns/i.test((b.textContent||'').trim()));
      const anchor=viewButtons.length?viewButtons[viewButtons.length-1]:panel.querySelector('.bill-actions');
      const b=makeButton('authoritative-returns-refresh','Refresh returns',resetReturns);
      b.style.cssText='width:100%;margin-top:10px';
      if(anchor)anchor.insertAdjacentElement('afterend',b);else panel.appendChild(b);
    }
  }

  /* Wrap render once so the controls survive page navigation/re-rendering. */
  const originalRender=window.render;
  if(typeof originalRender==='function'&&!window.__authoritativeRefreshRenderV2){
    window.__authoritativeRefreshRenderV2=true;
    window.render=function(page='dashboard'){
      const result=originalRender.apply(this,arguments);
      requestAnimationFrame(()=>addControls(page));
      setTimeout(()=>addControls(page),40);
      return result;
    };
  }

  async function refreshStockValue(){
    if(!qs('#content'))return;
    const cards=qsa('.card');
    const card=cards.find(c=>/stock\s*value/i.test(c.textContent||''));
    if(!card)return;
    try{
      const headers={Accept:'application/json'};
      const t=token();if(t)headers.Authorization=`Bearer ${t}`;
      const response=await fetch('/api/inventory/summary',{headers,cache:'no-store'});
      const data=await response.json();
      if(!response.ok||!data.summary)throw new Error(data.error||'Inventory summary unavailable');
      const amount=Number(data.summary.inventoryValue||0);
      const batches=Number(data.summary.inStock||0);
      const amountEl=card.querySelector('.amount');
      const trend=card.querySelector('.trend,small');
      const formatter=typeof money==='function'?money:v=>`₹${Number(v||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
      if(amountEl)amountEl.textContent=formatter(amount);
      if(trend)trend.textContent=`${batches.toLocaleString('en-IN')} medicine batch${batches===1?'':'es'}`;
    }catch(err){console.warn('Authoritative dashboard stock value unavailable:',err);}
  }

  const renderAfterControls=window.render;
  if(typeof renderAfterControls==='function'&&!window.__authoritativeStockRenderV2){
    window.__authoritativeStockRenderV2=true;
    window.render=function(page='dashboard'){
      const result=renderAfterControls.apply(this,arguments);
      if(page==='dashboard'){requestAnimationFrame(refreshStockValue);setTimeout(refreshStockValue,100);}
      return result;
    };
  }

  function detectPage(){
    const content=qs('#content');if(!content)return'dashboard';
    if(content.querySelector('#bill-customer'))return'billing';
    if(content.querySelector('#purchase-supplier'))return'purchases';
    if(content.querySelector('#return-type'))return'returns';
    return'dashboard';
  }

  function start(){
    const page=detectPage();
    if(page!=='dashboard')addControls(page);
    refreshStockValue();
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
  else start();

  window.__msmsHardRefresh={resetSale,resetPurchase,resetReturns,refreshStockValue};
})();
