/* HARD FINAL: saved Invoice/Purchase history actions only.
   Scope is limited to View/Edit/Print resolution for Dashboard history modals.
   No layout, responsive, data calculation, or unrelated workflow changes. */
(function(){
  'use strict';
  const data=()=>typeof window.storeData==='function'?(window.storeData()||{}):{};
  const norm=v=>String(v==null?'':v).trim();
  const notify=m=>{if(typeof window.notify==='function')window.notify(m)};
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function resolve(kind,ref){
    const arr=Array.isArray(data()[kind])?data()[kind]:[];
    if(ref&&typeof ref==='object'&&arr.includes(ref))return ref;
    let raw=norm(ref),decoded=raw;
    try{decoded=decodeURIComponent(raw)}catch{}
    const keys=[];
    if(decoded.startsWith(kind+':id:'))keys.push(['id',decoded.slice((kind+':id:').length)]);
    if(kind==='sales'&&decoded.startsWith('sales:invoice:'))keys.push(['invoice',decoded.slice('sales:invoice:'.length)]);
    if(kind==='purchases'&&decoded.startsWith('purchases:order:'))keys.push(['orderNo',decoded.slice('purchases:order:'.length)]);
    for(const [field,value] of keys){const r=arr.find(x=>norm(x[field])===norm(value));if(r)return r}
    let r=arr.find(x=>norm(x.id)===decoded||norm(x.invoice)===decoded||norm(x.invoiceNo)===decoded||norm(x.orderNo)===decoded);
    if(r)return r;
    if(/^\d+$/.test(decoded)){const i=Number(decoded);if(Number.isInteger(i)&&arr[i])return arr[i]}
    return null;
  }

  function output(kind,ref,mode){
    const r=resolve(kind,ref);
    if(!r){notify(kind==='sales'?'Invoice not found':'Purchase order not found');return}
    if(kind==='sales')window.latestGeneratedSale=r;else window.latestPurchase=r;
    const fn=kind==='sales'?window.invoiceOutput:window.purchaseOutput;
    if(typeof fn!=='function'){notify(kind==='sales'?'Invoice preview is unavailable':'Purchase order preview is unavailable');return}
    fn(mode||'preview');
  }

  function edit(kind,ref){
    const r=resolve(kind,ref),d=data();
    if(!r){notify(kind==='sales'?'Invoice not found':'Purchase order not found');return}
    if(typeof window.modal!=='function'){notify('Edit form is unavailable');return}
    if(kind==='sales'){
      window.modal(`Edit ${esc(r.invoice||'Invoice')}`,'Update the selected saved invoice only.',`
        <div class="form-grid">
          <label>Customer<input id="hard-inv-customer" value="${esc(r.customer||'')}"></label>
          <label>Payment mode<input id="hard-inv-payment" value="${esc(r.payment||r.paymentMode||'')}"></label>
          <label>Amount<input id="hard-inv-amount" type="number" min="0" step="0.01" value="${Number(r.amount)||0}"></label>
          <label>Invoice date<input id="hard-inv-date" value="${esc(r.date||'')}"></label>
        </div>`,'Save changes');
      const b=document.querySelector('#modal-save');if(!b)return;
      b.onclick=()=>{r.customer=document.querySelector('#hard-inv-customer').value.trim();r.payment=document.querySelector('#hard-inv-payment').value.trim();r.amount=Number(document.querySelector('#hard-inv-amount').value)||0;r.date=document.querySelector('#hard-inv-date').value.trim();if(typeof window.saveStore==='function')window.saveStore(d);document.querySelector('#account-modal')?.classList.add('hidden');notify('Invoice updated');window.invoiceHistory?.()};
    }else{
      window.modal(`Edit ${esc(r.orderNo||'Purchase Order')}`,'Update the selected saved purchase order only.',`
        <div class="form-grid">
          <label>Supplier<input id="hard-po-supplier" value="${esc(r.supplier||'')}"></label>
          <label>Payment mode<input id="hard-po-payment" value="${esc(r.payment||r.paymentMode||'')}"></label>
          <label>Total<input id="hard-po-total" type="number" min="0" step="0.01" value="${Number(r.total)||0}"></label>
          <label>Purchase date<input id="hard-po-date" value="${esc(r.date||'')}"></label>
        </div>`,'Save changes');
      const b=document.querySelector('#modal-save');if(!b)return;
      b.onclick=()=>{r.supplier=document.querySelector('#hard-po-supplier').value.trim();r.payment=document.querySelector('#hard-po-payment').value.trim();r.total=Number(document.querySelector('#hard-po-total').value)||0;r.date=document.querySelector('#hard-po-date').value.trim();if(typeof window.saveStore==='function')window.saveStore(d);document.querySelector('#account-modal')?.classList.add('hidden');notify('Purchase order updated');window.purchaseHistory?.()};
    }
  }

  window.openSavedInvoice=function(ref,mode){output('sales',ref,mode)};
  window.openSavedPurchase=function(ref,mode){output('purchases',ref,mode)};
  window.editSavedInvoice=function(ref){edit('sales',ref)};
  window.editSavedPurchase=function(ref){edit('purchases',ref)};
  window.openSavedInvoiceByKey=function(ref,mode){output('sales',ref,mode)};
  window.openSavedPurchaseByKey=function(ref,mode){output('purchases',ref,mode)};
  window.editSavedInvoiceByKey=function(ref){edit('sales',ref)};
  window.editSavedPurchaseByKey=function(ref){edit('purchases',ref)};
})();
