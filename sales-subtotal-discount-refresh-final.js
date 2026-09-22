/* SALES & BILLING — authoritative subtotal-discount calculation + full section refresh
   Final fix: event delegation is used because the Sales page has several legacy
   renderers. The visible form is always the source of truth. */
(function(){
  'use strict';
  const qs=s=>document.querySelector(s);
  const qsa=s=>Array.from(document.querySelectorAll(s));
  const num=v=>Math.max(0,Number(v)||0);
  const money=v=>typeof window.money==='function'?window.money(num(v)):`₹${num(v).toLocaleString('en-IN',{minimumFractionDigits:0,maximumFractionDigits:2})}`;

  function currentTotals(){
    /* saleTotals from sales-unit-fractional-fix is the authoritative calculator.
       Before calling it, copy the visible subtotal discount into the draft. */
    const field=qs('#bill-subtotal-discount');
    try{
      if(typeof invoiceDraft!=='undefined'&&field)invoiceDraft.subtotalDiscount=field.value;
    }catch{}
    if(typeof window.saleTotals==='function')return window.saleTotals();
    return {subtotal:0,itemDiscountAmount:0,subtotalDiscountRate:num(field?.value),subtotalDiscountAmount:0,cgst:0,sgst:0,roundOff:0,grandTotal:0,totalItems:0,totalQty:0};
  }

  function setRow(label,value,negative=false){
    const rows=qsa('#content .sale-summary-panel .summary-line');
    const row=rows.find(r=>{
      const text=String(r.firstElementChild?.textContent||'').trim();
      return new RegExp('^'+label.replace(/[.*+?^${}()|[\\]\\]/g,'\\$&')+'(?:\\s|$)','i').test(text);
    });
    if(row?.lastElementChild)row.lastElementChild.textContent=(negative?'− ':'')+money(value);
    return row;
  }

  function paintSummary(){
    const panel=qs('#content .sale-summary-panel');
    if(!panel)return;
    try{
      const t=currentTotals();
      setRow('Total items',t.totalItems);
      setRow('Total quantity',t.totalQty);
      setRow('Sub total',t.subtotal);
      setRow('Individual discount',t.itemDiscountAmount||0,true);
      const sd=setRow('Subtotal discount',t.subtotalDiscountAmount||0,true);
      if(sd?.firstElementChild)sd.firstElementChild.textContent=`Subtotal discount (${num(t.subtotalDiscountRate)}%)`;
      setRow('CGST',t.cgst||0);
      setRow('SGST',t.sgst||0);
      setRow('Round off',t.roundOff||0);
      setRow('Grand total',t.grandTotal||0);
      let paid=0;
      try{paid=typeof invoiceDraft!=='undefined'&&invoiceDraft.paid!==''?num(invoiceDraft.paid):(invoiceDraft?.payment==='Credit'?0:t.grandTotal)}catch{paid=t.grandTotal}
      setRow('Balance',Math.max(0,t.grandTotal-paid));
      return t;
    }catch(e){console.warn('Sales summary calculation failed:',e);return null}
  }

  function saveVisibleDraft(){
    try{
      if(typeof invoiceDraft==='undefined')return;
      const ids=['bill-customer','bill-mobile','bill-email','bill-address','bill-city','bill-state','bill-pin','bill-doctor','bill-prescription','bill-gstin','bill-paid','bill-discount','bill-subtotal-discount','bill-gst'];
      const keys=['customer','mobile','email','address','city','state','pin','doctor','prescription','gstin','paid','itemDiscount','subtotalDiscount','gst'];
      const next={...invoiceDraft};
      ids.forEach((id,i)=>{const el=qs('#'+id);if(el)next[keys[i]]=el.value});
      const payment=qs('#bill-payment');if(payment)next.payment=payment.value;
      invoiceDraft=next;
    }catch(e){console.debug('Sales draft sync skipped:',e.message)}
  }

  function recalculate(){saveVisibleDraft();paintSummary();try{window.updateSaleEstimate?.()}catch{}}

  function resetSales(){
    try{window.__msmsSaleRefreshGeneration=Number(window.__msmsSaleRefreshGeneration||0)+1;window.__msmsSaleRefreshLock=true}catch{}
    try{if(typeof saleDraft!=='undefined')saleDraft=[]}catch{}
    try{if(typeof latestGeneratedSale!=='undefined')latestGeneratedSale=null}catch{}
    try{if(typeof saleDetails!=='undefined')saleDetails={customer:'',mobile:'',email:'',address:'',city:'',state:'',pin:'',customerId:'',customerType:'Retail',payment:'Cash'}}catch{}
    try{if(typeof invoiceDraft!=='undefined')invoiceDraft={customer:'',mobile:'',customerId:'',customerType:'Retail',email:'',address:'',city:'',state:'',pin:'',gstin:'',doctor:'',prescription:'',payment:'Cash',paid:'',itemDiscount:0,discount:0,subtotalDiscount:0,gst:0}}catch{}
    try{window.render('billing')}catch(e){console.warn('Sales refresh render failed:',e)}
    setTimeout(()=>{
      const root=qs('#content');if(!root)return;
      ['bill-customer','bill-mobile','bill-email','bill-address','bill-city','bill-state','bill-pin','bill-customer-id','bill-doctor','bill-prescription','bill-gstin','bill-paid','bill-unit-price','bill-mrp','sale-medicine-search'].forEach(id=>{const e=qs('#'+id);if(e)e.value=''});
      const type=qs('#bill-customer-type');if(type)type.value='Retail';
      const payment=qs('#bill-payment');if(payment)payment.value='Cash';
      const qty=qs('#bill-qty');if(qty)qty.value='1';
      const disc=qs('#bill-discount');if(disc)disc.value='0';
      const sub=qs('#bill-subtotal-discount');if(sub)sub.value='0';
      const gst=qs('#bill-gst');if(gst)gst.value='0';
      const search=qs('#sale-medicine-search');if(search)search.value='';
      const hidden=qs('#sale-medicine-select');if(hidden)hidden.value='';
      qs('#bill-sale-unit')?.replaceChildren(Object.assign(document.createElement('option'),{value:'',textContent:'Select sale unit'}));
      qsa('.sale-medicine-options').forEach(x=>x.classList.add('hidden'));
      qsa('.sale-medicine-check').forEach(x=>x.checked=false);
      try{window.updateSaleEstimate?.()}catch{}
      paintSummary();
      try{window.__msmsSaleRefreshLock=false}catch{}
      window.notify?.('Sales & Billing refreshed. Saved bills were not deleted.');
    },60);
  }

  /* Event delegation survives every Sales renderer re-render. */
  document.addEventListener('input',e=>{
    const id=e.target?.id;
    if(id==='bill-subtotal-discount'||id==='bill-discount'||id==='bill-gst'||id==='bill-paid')recalculate();
  },true);
  document.addEventListener('change',e=>{
    const id=e.target?.id;
    if(id==='bill-subtotal-discount'||id==='bill-discount'||id==='bill-gst'||id==='bill-paid'||id==='bill-payment')recalculate();
  },true);

  /* One refresh button. Capture phase prevents older onclick handlers from winning. */
  document.addEventListener('click',e=>{
    const b=e.target?.closest?.('#content button');
    if(!b)return;
    if(/^↻?\s*refresh\s+sales$/i.test((b.textContent||'').trim())){
      e.preventDefault();e.stopImmediatePropagation();resetSales();
    }
  },true);

  function installButton(){
    const content=qs('#content');if(!content)return;
    qsa('#content button').forEach(b=>{if(/^↻?\s*refresh\s+sales$/i.test((b.textContent||'').trim()))b.remove()});
    const actions=content.querySelector('.sale-summary-panel .bill-actions');
    if(actions&&!actions.querySelector('#final-sales-refresh')){
      const b=document.createElement('button');b.type='button';b.id='final-sales-refresh';b.className='secondary';b.textContent='↻ Refresh sales';b.setAttribute('onclick','window.__finalSalesRefresh?.();return false;');actions.appendChild(b);
    }
    recalculate();
  }

  /* The single render authority may repaint Sales without using window.billing.
     Hook the current authority after all existing scripts, then repair the DOM. */
  const base=window.render;
  if(typeof base==='function'&&!window.__MSMS_FINAL_SALES_RENDER_V3){
    window.__MSMS_FINAL_SALES_RENDER_V3=true;
    window.render=function(page='dashboard'){
      const out=base.apply(this,arguments);
      if(page==='billing'){
        requestAnimationFrame(installButton);
        setTimeout(installButton,50);
        setTimeout(installButton,180);
      }
      return out;
    };
  }

  window.__MSMS_SALE_SUBTOTAL_CHANGED=recalculate;
  window.__finalSalesRefresh=resetSales;
  window.refreshSales=resetSales;
  window.__finalSalesSummaryRefresh=paintSummary;
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(installButton,100),{once:true});
  else setTimeout(installButton,100);
})();
