/* Scoped restore: Dashboard > View invoice bills / View purchase orders bulk actions only. */
(function(){
  'use strict';
  if(window.__msmsDashboardHistoryBulkRestore)return;
  window.__msmsDashboardHistoryBulkRestore=true;

  const $=s=>document.querySelector(s);
  const data=()=>typeof window.storeData==='function'?window.storeData():{};
  const save=d=>typeof window.saveStore==='function'&&window.saveStore(d);
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN')}`;
  const notify=m=>(window.notifySafe||window.notify||function(){})(m);
  const key=(r,kind)=>String(r?.id??(kind==='sales'?r?.invoice:r?.orderNo)??'');

  function moveToTrash(collection,records,type){
    if(!records.length)return 0;
    const d=data();
    const arr=Array.isArray(d[collection])?d[collection]:[];
    d.trash=Array.isArray(d.trash)?d.trash:[];
    const ids=new Set(records.map(r=>key(r,collection)));
    const now=Date.now();
    records.forEach((r,i)=>d.trash.unshift({
      id:`trash-${now}-${i}-${Math.random().toString(36).slice(2,8)}`,
      type,
      title:r.invoice||r.orderNo||type,
      record:r,
      deletedAt:now,
      expiresAt:now+30*86400000
    }));
    d[collection]=arr.filter(r=>!ids.has(key(r,collection)));
    save(d);
    return records.length;
  }

  function history(kind){
    const sale=kind==='sales';
    const collection=sale?'sales':'purchases';
    const title=sale?'Invoice bills':'Purchase orders';
    const label=sale?'Invoice bill':'Purchase order';
    const id=sale?'dashboard-invoice-history':'dashboard-purchase-history';

    modal(title,'Search, select, delete, view, edit or print saved records.',`
      <div id="${id}" class="dashboard-history-bulk" style="display:flex;flex-direction:column;gap:10px">
        <div class="history-toolbar" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <input id="${id}-search" class="search" type="search" autocomplete="off" placeholder="Search ${sale?'invoice, customer, date or payment':'order, supplier, date or payment'}" style="flex:1;min-width:220px">
          <label style="display:flex;align-items:center;gap:7px;white-space:nowrap;font-weight:700"><input id="${id}-all" type="checkbox"> Select all</label>
          <span id="${id}-count" class="muted" style="white-space:nowrap">0 selected</span>
          <button id="${id}-delete" type="button" class="danger" disabled>Delete selected</button>
          <button id="${id}-delete-all" type="button" class="danger">Delete all</button>
        </div>
        <div id="${id}-results" class="full-table history-table-wrap" style="margin-top:2px;max-height:430px;overflow:auto"></div>
      </div>`,'');

    const root=$(`#${id}`),input=$(`#${id}-search`),results=$(`#${id}-results`),all=$(`#${id}-all`),count=$(`#${id}-count`),del=$(`#${id}-delete`),delAll=$(`#${id}-delete-all`);
    if(!root||!input||!results)return;

    const getSource=()=>Array.isArray(data()[collection])?data()[collection]:[];
    const getVisible=()=>{
      const q=(input.value||'').trim().toLowerCase();
      return getSource().filter(r=>{
        const hay=`${sale?r.invoice||'':r.orderNo||''} ${sale?r.customer||'':r.supplier||''} ${r.date||''} ${r.payment||r.paymentMode||''}`.toLowerCase();
        return !q||hay.includes(q);
      });
    };
    const sync=()=>{
      const boxes=[...results.querySelectorAll('input[data-dashboard-history-select]')];
      const n=boxes.filter(b=>b.checked).length;
      count.textContent=`${n} selected`;
      del.disabled=n===0;
      all.checked=boxes.length>0&&n===boxes.length;
      all.indeterminate=n>0&&n<boxes.length;
    };
    const draw=()=>{
      const source=getSource(),items=getVisible();
      results.innerHTML=items.length?`<table class="table selectable-table"><thead><tr>
        <th></th><th>${sale?'INVOICE':'ORDER'}</th><th>${sale?'CUSTOMER':'SUPPLIER'}</th><th>DATE</th><th>PAYMENT</th><th>AMOUNT</th><th>ACTION</th>
      </tr></thead><tbody>${items.map(r=>{
        const i=source.indexOf(r);
        return `<tr><td><input type="checkbox" data-dashboard-history-select value="${esc(key(r,collection))}"></td>
          <td><strong>${esc(sale?r.invoice:r.orderNo)}</strong></td>
          <td>${esc(sale?r.customer:r.supplier)}</td>
          <td>${esc(r.date||'—')}</td>
          <td>${esc(r.payment||r.paymentMode||'—')}</td>
          <td>${money(sale?r.amount:r.total)}</td>
          <td><button type="button" class="more" onclick="${sale?'openSavedInvoice':'openSavedPurchase'}(${i},'preview')">View</button>
          <button type="button" class="more" onclick="${sale?'editSavedInvoice':'editSavedPurchase'}(${i})">Edit</button>
          <button type="button" class="more" onclick="${sale?'openSavedInvoice':'openSavedPurchase'}(${i},'print')">Print</button></td></tr>`;
      }).join('')}</tbody></table>`:'<div class="empty">No matching records found.</div>';
      sync();
    };

    all.onchange=()=>{results.querySelectorAll('input[data-dashboard-history-select]').forEach(b=>b.checked=all.checked);sync()};
    results.addEventListener('change',e=>{if(e.target.matches('input[data-dashboard-history-select]'))sync()});
    input.oninput=draw;
    del.onclick=()=>{
      const boxes=[...results.querySelectorAll('input[data-dashboard-history-select]:checked')];
      if(!boxes.length)return;
      const ids=new Set(boxes.map(b=>String(b.value)));
      const chosen=getVisible().filter(r=>ids.has(key(r,collection)));
      if(!chosen.length)return;
      if(!confirm(`Move ${chosen.length} selected ${label.toLowerCase()} record${chosen.length===1?'':'s'} to Trash?`))return;
      moveToTrash(collection,chosen,label);
      draw();
      notify(`${chosen.length} record${chosen.length===1?'':'s'} moved to Trash`);
    };
    delAll.onclick=()=>{
      const source=getSource();
      if(!source.length){notify(`No ${label.toLowerCase()} records to delete`);return}
      if(!confirm(`Move all ${source.length} ${label.toLowerCase()} records to Trash?`))return;
      moveToTrash(collection,source.slice(),label);
      draw();
      notify(`All ${label.toLowerCase()} records moved to Trash`);
    };
    draw();
    setTimeout(()=>input.focus(),30);
  }

  // Only these two dashboard history actions are overridden.
  window.invoiceHistory=()=>history('sales');
  window.purchaseHistory=()=>history('purchases');
})();
