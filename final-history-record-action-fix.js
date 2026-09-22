/* FINAL SCOPED HISTORY ACTION FIX
   Fixes only saved Invoice / Purchase Order / Sales Return history actions.
   Uses stable record keys instead of filtered-array indexes so every row opens its own record.
*/
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const data=()=>typeof storeData==='function'?storeData():{sales:[],purchases:[],returns:[]};
  const save=d=>typeof saveStore==='function'&&saveStore(d);
  const moneySafe=v=>typeof money==='function'?money(Number(v)||0):'₹'+(Number(v)||0).toLocaleString('en-IN');
  const notifySafe=m=>typeof notify==='function'&&notify(m);

  function recordKey(r,kind){
    if(!r)return '';
    if(r.id!=null&&String(r.id)!=='')return `${kind}:id:${r.id}`;
    if(kind==='sales')return `sales:invoice:${r.invoice||''}`;
    if(kind==='purchases')return `purchases:order:${r.orderNo||''}`;
    return `returns:return:${r.returnNo||''}:ref:${r.reference||''}`;
  }
  function find(kind,key){
    const arr=data()[kind]||[];
    return arr.find(r=>recordKey(r,kind)===String(key))||null;
  }
  function enc(v){return encodeURIComponent(String(v??''));}
  function dec(v){try{return decodeURIComponent(v)}catch{return String(v??'')}}

  // Always resolve the selected record from its stable key.
  window.openSavedInvoiceByKey=function(key,mode){
    const sale=find('sales',dec(key));
    if(!sale){notifySafe('Invoice not found');return}
    window.latestGeneratedSale=sale;
    if(typeof window.invoiceOutput==='function')window.invoiceOutput(mode||'preview');
  };
  window.openSavedPurchaseByKey=function(key,mode){
    const order=find('purchases',dec(key));
    if(!order){notifySafe('Purchase order not found');return}
    window.latestPurchase=order;
    if(typeof window.purchaseOutput==='function')window.purchaseOutput(mode||'preview');
  };
  window.openSavedReturnByKey=function(type,key,mode){
    /* Resolve the exact saved return by its stable key first. Do not reject it
       merely because an older record uses a legacy return-type value. */
    const want=String(type||'').toLowerCase();
    const arr=data().returns||[];
    const decoded=dec(key);
    let r=arr.find(x=>recordKey(x,'returns')===decoded)||null;
    if(!r){
      /* Backward-compatible fallback for older records without a stable id. */
      const m=/^returns:return:(.*):ref:(.*)$/.exec(decoded);
      if(m){
        r=arr.find(x=>String(x.returnNo||'')===m[1]&&String(x.reference||'')===m[2])||null;
      }
    }
    if(!r){notifySafe('Return invoice not found');return}
    const actual=String(r.type||'').toLowerCase();
    const isSale=want==='sale'||want.startsWith('sale')||actual==='sale'||actual.startsWith('sale');
    window.latestGeneratedReturn={...r,type:isSale?'sale':'purchase',items:Array.isArray(r.items)?r.items:[]};
    if(typeof window.returnOutput==='function')window.returnOutput(mode||'preview');
    else notifySafe('Return preview is unavailable');
  };

  // Keep legacy index APIs safe for other existing callers.
  window.openSavedInvoice=function(index,mode){
    const arr=data().sales||[],r=arr[Number(index)];
    if(r)window.openSavedInvoiceByKey(enc(recordKey(r,'sales')),mode);
    else notifySafe('Invoice not found');
  };
  window.openSavedPurchase=function(index,mode){
    const arr=data().purchases||[],r=arr[Number(index)];
    if(r)window.openSavedPurchaseByKey(enc(recordKey(r,'purchases')),mode);
    else notifySafe('Purchase order not found');
  };
  window.openSavedReturn=function(type,index,mode){
    const want=String(type||'').toLowerCase();
    const arr=(data().returns||[]).filter(x=>String(x.type||'').toLowerCase().startsWith(want));
    const r=arr[Number(index)];
    if(r)window.openSavedReturnByKey(type,enc(recordKey(r,'returns')),mode);
    else notifySafe('Return invoice not found');
  };
  window.msmsPrintReturn=function(index,type){window.openSavedReturn(type,index,'print')};

  function editInvoiceByKey(key){
    const d=data(),r=find('sales',dec(key));
    if(!r){notifySafe('Invoice not found');return}
    modal(`Edit ${r.invoice||'Invoice'}`,'Update the selected saved invoice only.',`
      <div class="form-grid">
        <label>Customer<input id="msms-he-customer" value="${esc(r.customer||'')}"></label>
        <label>Payment mode<input id="msms-he-payment" value="${esc(r.payment||r.paymentMode||'')}"></label>
        <label>Amount<input id="msms-he-amount" type="number" min="0" step="0.01" value="${Number(r.amount)||0}"></label>
        <label>Invoice date<input id="msms-he-date" value="${esc(r.date||'')}"></label>
      </div>`,'Save changes');
    $('#modal-save').onclick=()=>{
      r.customer=$('#msms-he-customer').value.trim();
      r.payment=$('#msms-he-payment').value.trim();
      r.amount=Number($('#msms-he-amount').value)||0;
      r.date=$('#msms-he-date').value.trim();
      save(d);$('#account-modal').classList.add('hidden');notifySafe('Invoice updated');window.invoiceHistory();
    };
  }
  function editPurchaseByKey(key){
    const d=data(),r=find('purchases',dec(key));
    if(!r){notifySafe('Purchase order not found');return}
    modal(`Edit ${r.orderNo||'Purchase Order'}`,'Update the selected saved purchase order only.',`
      <div class="form-grid">
        <label>Supplier<input id="msms-hp-supplier" value="${esc(r.supplier||'')}"></label>
        <label>Payment mode<input id="msms-hp-payment" value="${esc(r.payment||r.paymentMode||'')}"></label>
        <label>Total<input id="msms-hp-total" type="number" min="0" step="0.01" value="${Number(r.total)||0}"></label>
        <label>Purchase date<input id="msms-hp-date" value="${esc(r.date||'')}"></label>
      </div>`,'Save changes');
    $('#modal-save').onclick=()=>{
      r.supplier=$('#msms-hp-supplier').value.trim();
      r.payment=$('#msms-hp-payment').value.trim();
      r.total=Number($('#msms-hp-total').value)||0;
      r.date=$('#msms-hp-date').value.trim();
      save(d);$('#account-modal').classList.add('hidden');notifySafe('Purchase order updated');window.purchaseHistory();
    };
  }
  function editReturnByKey(type,key){
    const d=data(),want=String(type||'').toLowerCase(),r=(d.returns||[]).find(x=>recordKey(x,'returns')===dec(key)&&String(x.type||'').toLowerCase().startsWith(want));
    if(!r){notifySafe('Return record not found');return}
    modal(type==='sale'?'Edit sales return':'Edit purchase return','Update the selected return record only.',`
      <div class="form-grid">
        <label>Reference<input id="msms-hr-ref" value="${esc(r.reference||'')}"></label>
        <label>Medicine<input id="msms-hr-med" value="${esc(r.medicine||r.items?.[0]?.name||'')}"></label>
        <label>Quantity<input id="msms-hr-qty" type="number" min="0" value="${Number(r.qty)||0}"></label>
        <label>Amount<input id="msms-hr-amount" type="number" min="0" step="0.01" value="${Number(r.amount)||0}"></label>
        <label>Reason<input id="msms-hr-reason" value="${esc(r.reason||'')}"></label>
      </div>`,'Save changes');
    $('#modal-save').onclick=()=>{
      r.reference=$('#msms-hr-ref').value.trim();
      r.medicine=$('#msms-hr-med').value.trim();
      r.qty=Number($('#msms-hr-qty').value)||0;
      r.amount=Number($('#msms-hr-amount').value)||0;
      r.reason=$('#msms-hr-reason').value.trim();
      save(d);$('#account-modal').classList.add('hidden');notifySafe('Return updated');
      if(type==='sale')window.viewReturns?.('sale');else window.viewReturns?.('purchase');
    };
  }
  window.editSavedInvoiceByKey=editInvoiceByKey;
  window.editSavedPurchaseByKey=editPurchaseByKey;
  window.editSavedReturnByKey=editReturnByKey;
  window.editSavedInvoice=function(index){const r=(data().sales||[])[Number(index)];if(r)editInvoiceByKey(enc(recordKey(r,'sales')))};
  window.editSavedPurchase=function(index){const r=(data().purchases||[])[Number(index)];if(r)editPurchaseByKey(enc(recordKey(r,'purchases')))};
  window.editSavedReturn=function(type,index){const arr=(data().returns||[]).filter(x=>String(x.type||'').toLowerCase().startsWith(String(type||'').toLowerCase())),r=arr[Number(index)];if(r)editReturnByKey(type,enc(recordKey(r,'returns')))};
  window.msmsEditReturn=window.editSavedReturn;

  function history(kind){
    const isSale=kind==='sales',arr=data()[kind]||[];
    modal(isSale?'Invoice bills':'Purchase orders',isSale?'Search, view, edit, print and manage saved invoice bills.':'Search, view, edit, print and manage saved purchase orders.',`
      <div class="toolbar"><input id="msms-final-history-search" class="search" type="search" placeholder="Search ${isSale?'invoice, customer, date or payment':'order, supplier, date or payment'}"></div>
      <div id="msms-final-history-results" class="full-table" style="max-height:430px;overflow:auto"></div>`,'');
    const input=$('#msms-final-history-search'),root=$('#msms-final-history-results');
    const draw=()=>{
      const q=(input.value||'').trim().toLowerCase();
      const rows=arr.filter(r=>`${isSale?r.invoice:r.orderNo} ${isSale?r.customer:r.supplier} ${r.date||''} ${r.payment||''}`.toLowerCase().includes(q));
      root.innerHTML=rows.length?`<table class="table"><thead><tr><th>${isSale?'INVOICE':'ORDER'}</th><th>${isSale?'CUSTOMER':'SUPPLIER'}</th><th>DATE</th><th>PAYMENT</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${rows.map(r=>{const k=enc(recordKey(r,kind));return `<tr><td><strong>${esc(isSale?r.invoice:r.orderNo)}</strong></td><td>${esc(isSale?r.customer:r.supplier)}</td><td>${esc(r.date||'—')}</td><td>${esc(r.payment||r.paymentMode||'—')}</td><td><strong>${moneySafe(isSale?r.amount:r.total)}</strong></td><td><div class="stable-history-actions"><button type="button" class="more" onclick="${isSale?'openSavedInvoiceByKey':'openSavedPurchaseByKey'}('${k}','preview')">View</button> <button type="button" class="more" onclick="${isSale?'editSavedInvoiceByKey':'editSavedPurchaseByKey'}('${k}')">Edit</button> <button type="button" class="more" onclick="${isSale?'openSavedInvoiceByKey':'openSavedPurchaseByKey'}('${k}','print')">Print</button></div></td></tr>`}).join('')}</tbody></table>`:'<div class="empty">No matching records found.</div>';
    };
    input.oninput=draw;draw();setTimeout(()=>input.focus(),30);
  }
  window.invoiceHistory=()=>history('sales');
  window.purchaseHistory=()=>history('purchases');

  function returnHistory(type){
    const isSale=type==='sale',label=isSale?'Sales returns':'Purchase returns',all=data().returns||[];
    const arr=all.filter(r=>String(r.type||'').toLowerCase().startsWith(type));
    modal(label,'Search, view, edit, print and manage saved return records.',`
      <div class="toolbar"><input id="msms-final-return-search" class="search" type="search" placeholder="Search return number, reference or medicine"></div>
      <div id="msms-final-return-results" class="full-table" style="max-height:430px;overflow:auto"></div>`,'');
    const input=$('#msms-final-return-search'),root=$('#msms-final-return-results');
    const draw=()=>{
      const q=(input.value||'').trim().toLowerCase();
      const rows=arr.filter(r=>`${r.returnNo||''} ${r.reference||''} ${r.customer||''} ${r.supplier||''} ${r.medicine||r.items?.[0]?.name||''}`.toLowerCase().includes(q));
      root.innerHTML=rows.length?`<table class="table"><thead><tr><th>RETURN NO.</th><th>REFERENCE</th><th>${isSale?'PARTY':'SUPPLIER'}</th><th>MEDICINE</th><th>QTY</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${rows.map(r=>{const k=enc(recordKey(r,'returns'));return `<tr><td><strong>${esc(r.returnNo||'—')}</strong></td><td>${esc(r.reference||'—')}</td><td>${esc(isSale?r.customer:r.supplier||'—')}</td><td>${esc(r.medicine||r.items?.[0]?.name||'—')}</td><td>${esc(r.qty??r.items?.[0]?.qty??0)}</td><td><strong>${moneySafe(r.amount||0)}</strong></td><td><div class="stable-history-actions"><button type="button" class="more" onclick="openSavedReturnByKey('${type}','${k}','preview')">View</button> <button type="button" class="more" onclick="editSavedReturnByKey('${type}','${k}')">Edit</button> <button type="button" class="more" onclick="openSavedReturnByKey('${type}','${k}','print')">Print</button></div></td></tr>`}).join('')}</tbody></table>`:'<div class="empty">No matching return records found.</div>';
    };
    input.oninput=draw;draw();setTimeout(()=>input.focus(),30);
  }
  window.viewReturns=returnHistory;
  window.viewSalesReturns=()=>returnHistory('sale');
  window.viewPurchaseReturns=()=>returnHistory('purchase');

  // Do not navigate anywhere when the history/return modal is cancelled.
  document.addEventListener('click',e=>{
    const b=e.target?.closest?.('#modal-cancel');
    if(!b)return;
    const title=$('#account-modal-content h2')?.textContent?.trim()||'';
    if(/sales returns|purchase returns|invoice bills|purchase orders|sales return|purchase return/i.test(title)){
      e.preventDefault();e.stopImmediatePropagation();
      $('#account-modal')?.classList.add('hidden');
    }
  },true);
})();
