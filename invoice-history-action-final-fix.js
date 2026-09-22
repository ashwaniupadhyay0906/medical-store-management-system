/* FINAL INVOICE HISTORY ACTION FIX
   Uses the saved invoice's stable identifier/value instead of a volatile array index.
   Fixes View / Edit / Print returning "Invoice not found" after history re-renders.
*/
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${Number(v||0).toLocaleString('en-IN')}`;
  const data=()=>typeof window.storeData==='function'?window.storeData():{};
  const save=d=>typeof window.saveStore==='function'&&window.saveStore(d);
  const notify=m=>typeof window.notify==='function'&&window.notify(m);
  const key=r=>String(r?.id??'');
  const findByKey=k=>{
    const arr=Array.isArray(data().sales)?data().sales:[];
    const wanted=decodeURIComponent(String(k||''));
    return arr.find(r=>key(r)===wanted || String(r?.invoice??'')===wanted) || null;
  };
  const enc=v=>encodeURIComponent(String(v??''));

  function openByKey(k,mode){
    const sale=findByKey(k);
    if(!sale){notify('Invoice not found');return false;}
    window.latestGeneratedSale=sale;
    if(typeof window.invoiceOutput!=='function'){notify('Invoice preview is unavailable');return false;}
    window.invoiceOutput(mode||'preview');
    return true;
  }

  function editByKey(k){
    const d=data(),sale=findByKey(k);
    if(!sale){notify('Invoice not found');return;}
    if(typeof window.modal!=='function'){notify('Invoice editor is unavailable');return;}
    modal(`Edit ${sale.invoice||'Invoice'}`,'Update the selected saved invoice only.',`
      <div class="form-grid">
        <label>Customer<input id="final-inv-customer" value="${esc(sale.customer||'')}"></label>
        <label>Payment mode<input id="final-inv-payment" value="${esc(sale.payment||sale.paymentMode||'')}"></label>
        <label>Amount<input id="final-inv-amount" type="number" min="0" step="0.01" value="${Number(sale.amount)||0}"></label>
        <label>Invoice date<input id="final-inv-date" value="${esc(sale.date||'')}"></label>
      </div>`, 'Save changes');
    const btn=$('#modal-save');
    if(!btn)return;
    btn.onclick=()=>{
      sale.customer=$('#final-inv-customer')?.value.trim()||'';
      sale.payment=$('#final-inv-payment')?.value.trim()||'';
      sale.amount=Number($('#final-inv-amount')?.value)||0;
      sale.date=$('#final-inv-date')?.value.trim()||'';
      if(Number(sale.amountPaid||0)>sale.amount)sale.amountPaid=sale.amount;
      sale.balance=Math.max(0,sale.amount-Number(sale.amountPaid||0));
      sale.paymentStatus=sale.balance<=0?'Paid':Number(sale.amountPaid||0)>0?'Partially paid':'Pending';
      save(d);
      $('#account-modal')?.classList.add('hidden');
      notify('Invoice updated successfully');
      setTimeout(()=>window.invoiceHistory?.(),0);
    };
  }

  window.openSavedInvoiceByStableKey=openByKey;
  window.editSavedInvoiceByStableKey=editByKey;
  window.openSavedInvoice=function(index,mode){
    const arr=Array.isArray(data().sales)?data().sales:[];
    const sale=arr[Number(index)];
    if(sale)openByKey(key(sale)||sale.invoice,mode);
    else notify('Invoice not found');
  };
  window.editSavedInvoice=function(index){
    const arr=Array.isArray(data().sales)?data().sales:[];
    const sale=arr[Number(index)];
    if(sale)editByKey(key(sale)||sale.invoice);
    else notify('Invoice not found');
  };

  window.invoiceHistory=function(){
    const title='Invoice bills';
    modal(title,'Search, select, delete, view, edit or print saved invoice bills.',`
      <div id="final-invoice-history-wrap" class="final-history-wrap">
        <div class="history-toolbar">
          <input id="final-invoice-history-search" class="search" type="search" autocomplete="off" placeholder="Search invoice, customer, date or payment">
          <div class="bulk-host">
            <label><input type="checkbox" id="final-invoice-select-all"> Select all</label>
            <span id="final-invoice-selected-count">0 selected</span>
            <button type="button" class="danger" id="final-invoice-delete-selected" disabled>Delete selected</button>
            <button type="button" class="danger" id="final-invoice-delete-all">Delete all</button>
          </div>
        </div>
        <div id="final-invoice-history-results" class="full-table history-table-wrap" style="margin-top:12px;max-height:430px;overflow:auto"></div>
      </div>`, '');

    const input=$('#final-invoice-history-search'),root=$('#final-invoice-history-results');
    const getRows=()=>{
      const q=(input?.value||'').trim().toLowerCase();
      const arr=Array.isArray(data().sales)?data().sales:[];
      return arr.filter(r=>`${r.invoice||''} ${r.customer||''} ${r.date||''} ${r.payment||r.paymentMode||''}`.toLowerCase().includes(q));
    };
    const sync=()=>{
      const boxes=[...root.querySelectorAll('input[data-invoice-key]')];
      const n=boxes.filter(b=>b.checked).length;
      const all=$('#final-invoice-select-all'),count=$('#final-invoice-selected-count'),del=$('#final-invoice-delete-selected');
      if(all){all.checked=boxes.length>0&&n===boxes.length;all.indeterminate=n>0&&n<boxes.length;}
      if(count)count.textContent=`${n} selected`;
      if(del)del.disabled=!n;
    };
    const draw=()=>{
      const rows=getRows();
      root.innerHTML=rows.length?`<table class="table selectable-table"><thead><tr><th></th><th>INVOICE</th><th>CUSTOMER</th><th>DATE</th><th>PAYMENT</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${rows.map(r=>{
        const stable=enc(key(r)||r.invoice||'');
        return `<tr><td><input type="checkbox" data-invoice-key="${esc(stable)}"></td><td><strong>${esc(r.invoice||'—')}</strong></td><td>${esc(r.customer||'—')}</td><td>${esc(r.date||'—')}</td><td>${esc(r.payment||r.paymentMode||'—')}</td><td>${money(r.amount)}</td><td><div class="stable-history-actions"><button type="button" class="more" onclick="openSavedInvoiceByStableKey('${stable}','preview')">View</button> <button type="button" class="more" onclick="editSavedInvoiceByStableKey('${stable}')">Edit</button> <button type="button" class="more" onclick="openSavedInvoiceByStableKey('${stable}','print')">Print</button></div></td></tr>`;
      }).join('')}</tbody></table>`:'<div class="empty">No invoice bills generated yet.</div>';
      sync();
    };
    input&&(input.oninput=draw);
    root.addEventListener('change',e=>{if(e.target.matches('input[data-invoice-key]'))sync();});
    $('#final-invoice-select-all').onchange=e=>{root.querySelectorAll('input[data-invoice-key]').forEach(b=>b.checked=e.target.checked);sync();};
    $('#final-invoice-delete-selected').onclick=()=>{
      const checked=[...root.querySelectorAll('input[data-invoice-key]:checked')].map(b=>decodeURIComponent(b.getAttribute('data-invoice-key')||''));
      if(!checked.length)return;
      const d=data(),arr=Array.isArray(d.sales)?d.sales:[],chosen=arr.filter(r=>checked.includes(key(r)||String(r.invoice||'')));
      if(!chosen.length)return notify('No invoice selected');
      if(!confirm(`Move ${chosen.length} selected invoice${chosen.length===1?'':'s'} to Trash?`))return;
      d.trash=Array.isArray(d.trash)?d.trash:[];
      const now=Date.now();
      chosen.forEach((r,i)=>d.trash.unshift({id:`trash-${now}-${i}-${Math.random().toString(36).slice(2,8)}`,type:'Invoice',title:r.invoice||'Invoice',record:r,deletedAt:now,expiresAt:now+30*86400000}));
      d.sales=arr.filter(r=>!chosen.includes(r));save(d);notify(`${chosen.length} invoice${chosen.length===1?'':'s'} moved to Trash`);draw();
    };
    $('#final-invoice-delete-all').onclick=()=>{
      const arr=Array.isArray(data().sales)?data().sales:[];if(!arr.length)return notify('No invoices to delete');
      if(!confirm(`Move all ${arr.length} invoices to Trash?`))return;
      const d=data(),now=Date.now();d.trash=Array.isArray(d.trash)?d.trash:[];arr.forEach((r,i)=>d.trash.unshift({id:`trash-${now}-${i}-${Math.random().toString(36).slice(2,8)}`,type:'Invoice',title:r.invoice||'Invoice',record:r,deletedAt:now,expiresAt:now+30*86400000}));d.sales=[];save(d);notify('All invoice bills moved to Trash');draw();
    };
    draw();
    setTimeout(()=>input?.focus(),0);
  };
})();
