/* Final history search / select-all / immediate-trash fix. Loaded last so it wins over earlier history overrides. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${Number(v||0).toLocaleString('en-IN')}`;
  const getData=()=>typeof window.storeData==='function'?window.storeData():{};
  const save=d=>typeof window.saveStore==='function'?window.saveStore(d):null;
  const recordKey=r=>String(r?.id??r?.invoice??r?.orderNo??r?.returnNo??'');
  const mark=(v,q)=>{const text=String(v??'—'); if(!q)return esc(text); const safeQ=q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); return esc(text).replace(new RegExp(safeQ,'ig'),m=>`<mark>${m}</mark>`)};
  function moveImmediately(collection,records,type){
    if(!records.length)return 0;
    const d=getData();
    const arr=Array.isArray(d[collection])?d[collection]:[];
    const ids=new Set(records.map(recordKey));
    d.trash=Array.isArray(d.trash)?d.trash:[];
    const now=Date.now();
    records.forEach((r,i)=>d.trash.unshift({id:`trash-${now}-${i}-${Math.random().toString(36).slice(2,8)}`,type,title:r.name||r.invoice||r.orderNo||r.returnNo||type,record:r,deletedAt:now,expiresAt:now+30*86400000}));
    d[collection]=arr.filter(r=>!ids.has(recordKey(r)));
    save(d);
    return records.length;
  }
  function bindBulk(host, getVisible, redraw){
    if(!host)return;
    const all=host.querySelector('[data-final-select-all]');
    const count=host.querySelector('[data-final-count]');
    const del=host.querySelector('[data-final-delete]');
    const delAll=host.querySelector('[data-final-delete-all]');
    const sync=()=>{
      const boxes=[...host.closest('.final-history-wrap').querySelectorAll('input[data-final-select]')];
      const n=boxes.filter(b=>b.checked).length;
      if(count)count.textContent=`${n} selected`;
      if(del)del.disabled=!n;
      if(all){all.checked=boxes.length>0&&n===boxes.length;all.indeterminate=n>0&&n<boxes.length}
    };
    if(all)all.onchange=()=>{const boxes=[...host.closest('.final-history-wrap').querySelectorAll('input[data-final-select]')];boxes.forEach(b=>b.checked=all.checked);sync()};
    if(del)del.onclick=()=>{const visible=getVisible();const boxes=[...host.closest('.final-history-wrap').querySelectorAll('input[data-final-select]:checked')];const ids=new Set(boxes.map(b=>String(b.value)));const chosen=visible.filter(r=>ids.has(recordKey(r)));if(!chosen.length)return;if(!confirm(`Move ${chosen.length} selected record${chosen.length===1?'':'s'} to Trash?`))return;moveImmediately(host.dataset.collection,chosen,host.dataset.type);redraw();(window.notifySafe||window.notify)(`${chosen.length} record${chosen.length===1?'':'s'} moved to Trash`)};
    if(delAll)delAll.onclick=()=>{const visible=getVisible();if(!visible.length){(window.notifySafe||window.notify)('No records to delete');return}if(!confirm(`Move all ${visible.length} records to Trash?`))return;moveImmediately(host.dataset.collection,visible,host.dataset.type);redraw();(window.notifySafe||window.notify)(`All ${host.dataset.type.toLowerCase()} records moved to Trash`)};
    host.closest('.final-history-wrap').addEventListener('change',e=>{if(e.target.matches('input[data-final-select]'))sync()});
    sync();
  }
  function historyModal(kind){
    const sale=kind==='sales', collection=sale?'sales':'purchases', title=sale?'Invoice bills':'Purchase orders', prefix=sale?'sales':'purchases';
    const wrapId=`final-${prefix}-history-wrap`, searchId=`final-${prefix}-search`, resultsId=`final-${prefix}-results`;
    modal(title,'Search, view, edit, print and manage saved records.',`<div id="${wrapId}" class="final-history-wrap"><div class="history-toolbar"><input id="${searchId}" class="search" type="search" autocomplete="off" placeholder="Search ${sale?'invoice, customer, date or payment':'order, supplier, date or payment'}"><div class="bulk-host" data-collection="${collection}" data-type="${sale?'Invoice':'Purchase order'}"><label><input type="checkbox" data-final-select-all> Select all</label><span data-final-count>0 selected</span><button type="button" class="danger" data-final-delete disabled>Delete selected</button><button type="button" class="danger" data-final-delete-all>Delete all</button></div></div><div id="${resultsId}" class="full-table history-table-wrap" style="margin-top:12px;max-height:430px;overflow:auto"></div></div>`,'');
    const input=$(`#${searchId}`),root=$(`#${resultsId}`),wrap=$(`#${wrapId}`),host=wrap?.querySelector('.bulk-host');
    const getVisible=()=>{const q=(input?.value||'').trim().toLowerCase(),src=Array.isArray(getData()[collection])?getData()[collection]:[];return src.filter(r=>`${sale?r.invoice:r.orderNo||''} ${sale?r.customer:r.supplier||''} ${r.date||''} ${r.payment||r.paymentMode||''}`.toLowerCase().includes(q))};
    const draw=()=>{const q=(input?.value||'').trim();const src=Array.isArray(getData()[collection])?getData()[collection]:[];const items=getVisible();root.innerHTML=items.length?`<table class="table selectable-table"><thead><tr><th></th><th>${sale?'INVOICE':'ORDER'}</th><th>${sale?'CUSTOMER':'SUPPLIER'}</th><th>DATE</th><th>PAYMENT</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${items.map(r=>{const i=src.indexOf(r);return `<tr><td><input type="checkbox" data-final-select value="${esc(recordKey(r))}"></td><td><strong>${mark(sale?r.invoice:r.orderNo,q)}</strong></td><td>${mark(sale?r.customer:r.supplier,q)}</td><td>${mark(r.date||'—',q)}</td><td>${mark(r.payment||r.paymentMode||'—',q)}</td><td>${money(sale?r.amount:r.total)}</td><td><button type="button" class="more" onclick="${sale?`openSavedInvoice(${i},'preview')`:`openSavedPurchase(${i},'preview')`}">View</button> <button type="button" class="more" onclick="${sale?`editSavedInvoice(${i})`:`editSavedPurchase(${i})`}">Edit</button> <button type="button" class="more" onclick="${sale?`openSavedInvoice(${i},'print')`:`openSavedPurchase(${i},'print')`}">Print</button></td></tr>`}).join('')}</tbody></table>`:'<div class="empty">No record found.</div>';bindBulk(host,getVisible,draw)};
    input.oninput=draw;draw();setTimeout(()=>input.focus(),0);
  }
  function returnsModal(type){
    const sale=String(type).toLowerCase()==='sale', label=sale?'Sales returns':'Purchase returns', prefix=sale?'sales':'purchase', wrapId=`final-${prefix}-return-wrap`, searchId=`final-${prefix}-return-search`, resultsId=`final-${prefix}-return-results`;
    modal(label,'Search, view, edit, print and manage return records.',`<div id="${wrapId}" class="final-history-wrap"><div class="history-toolbar"><input id="${searchId}" class="search" type="search" autocomplete="off" placeholder="Search return number, reference, party or medicine"><div class="bulk-host" data-collection="returns" data-type="${sale?'Sales return':'Purchase return'}"><label><input type="checkbox" data-final-select-all> Select all</label><span data-final-count>0 selected</span><button type="button" class="danger" data-final-delete disabled>Delete selected</button><button type="button" class="danger" data-final-delete-all>Delete all</button></div></div><div id="${resultsId}" class="full-table history-table-wrap" style="margin-top:12px;max-height:430px;overflow:auto"></div></div>`,'');
    const input=$(`#${searchId}`),root=$(`#${resultsId}`),wrap=$(`#${wrapId}`),host=wrap?.querySelector('.bulk-host');
    const matches=r=>{const t=String(r.type||'').toLowerCase(),want=sale?'sale':'purchase';return t===want||t.startsWith(want)||want.startsWith(t)};
    const getVisible=()=>{const q=(input?.value||'').trim().toLowerCase(),src=Array.isArray(getData().returns)?getData().returns:[];return src.filter(matches).filter(r=>`${r.returnNo||''} ${r.reference||''} ${sale?r.customer:r.supplier||''} ${r.medicine||r.items?.[0]?.name||''} ${r.date||''}`.toLowerCase().includes(q))};
    const draw=()=>{const q=(input?.value||'').trim();const src=Array.isArray(getData().returns)?getData().returns:[],items=getVisible();root.innerHTML=items.length?`<table class="table selectable-table"><thead><tr><th></th><th>RETURN NO.</th><th>REFERENCE</th><th>PARTY</th><th>MEDICINE</th><th>QTY</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${items.map(r=>{const i=src.indexOf(r);return `<tr><td><input type="checkbox" data-final-select value="${esc(recordKey(r))}"></td><td>${mark(r.returnNo||'—',q)}</td><td>${mark(r.reference||'—',q)}</td><td>${mark(sale?r.customer:r.supplier||'—',q)}</td><td>${mark(r.medicine||r.items?.[0]?.name||'—',q)}</td><td>${r.qty??r.items?.[0]?.qty??0}</td><td>${money(r.amount)}</td><td><button type="button" class="more" onclick="openSavedReturn('${type}',${i},'preview')">View</button> <button type="button" class="more" onclick="editSavedReturn('${type}',${i})">Edit</button> <button type="button" class="more" onclick="openSavedReturn('${type}',${i},'print')">Print</button></td></tr>`}).join('')}</tbody></table>`:'<div class="empty">No matching return records found.</div>';bindBulk(host,getVisible,draw)};
    input.oninput=draw;draw();setTimeout(()=>input.focus(),0);
  }
  window.invoiceHistory=()=>historyModal('sales');
  window.purchaseHistory=()=>historyModal('purchases');
  window.viewReturns=returnsModal;
  window.viewMultiReturns=returnsModal;
})();
