(function(){
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>\"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
  const moneySafe=v=>typeof money==='function'?money(Number(v)||0):`₹${Number(v||0).toLocaleString('en-IN')}`;
  const trashEntry=(type,record,title)=>{const data=storeData();data.trash=Array.isArray(data.trash)?data.trash:[];const now=Date.now();data.trash.unshift({id:`trash-${now}-${Math.random().toString(36).slice(2,9)}`,type,title:title||record.invoice||record.orderNo||record.returnNo||type,record,deletedAt:now,expiresAt:now+30*24*60*60*1000});return data};
  function moveSelected(key,type,label,indices){
    const data=storeData(),items=data[key]||[],idx=[...new Set(indices.map(Number))].filter(i=>i>=0&&i<items.length).sort((a,b)=>b-a);
    if(!idx.length){notify('Select at least one record');return}
    if(!confirm(`Move ${idx.length} selected ${label} to Trash?`))return;
    data.trash=Array.isArray(data.trash)?data.trash:[];const now=Date.now();
    idx.forEach((i,n)=>{const rec=items[i];data.trash.unshift({id:`trash-${now}-${n}-${Math.random().toString(36).slice(2,8)}`,type,title:rec.invoice||rec.orderNo||rec.returnNo||rec.name||label,record:rec,deletedAt:now,expiresAt:now+30*24*60*60*1000});});
    idx.forEach(i=>items.splice(i,1));
    saveStore(data);notify(`${idx.length} ${label} moved to Trash`);
  }
  function selectedFrom(root){return [...document.querySelectorAll(`${root} input[data-select]:checked`)].map(x=>x.dataset.select)}
  function historyModal(kind){
    const isInvoice=kind==='invoice', key=isInvoice?'sales':'purchases', label=isInvoice?'Invoice':'Purchase order', title=isInvoice?'Invoice bills':'Purchase orders', searchId=isInvoice?'invoice-history-search':'purchase-history-search', resultsId=isInvoice?'invoice-history-results':'purchase-history-results';
    modal(title,`Search, view, edit, print or move ${isInvoice?'invoices':'purchase orders'} to Trash.`,`<div class="history-toolbar"><input id="${searchId}" placeholder="Search ${isInvoice?'invoice or customer':'order or supplier'}"><label class="history-select-all"><input type="checkbox" id="${isInvoice?'invoice':'purchase'}-select-all"> Select all</label><button class="danger" id="${isInvoice?'invoice':'purchase'}-delete-selected" disabled>Delete selected</button><button class="danger" id="${isInvoice?'invoice':'purchase'}-delete-all">Delete all</button></div><div id="${resultsId}" style="margin-top:14px"></div>`,'');
    const input=$(`#${searchId}`), root=$(`#${resultsId}`), prefix=isInvoice?'invoice':'purchase';
    const draw=()=>{
      const query=(input.value||'').toLowerCase(), items=(storeData()[key]||[]).filter(item=>`${isInvoice?item.invoice:item.orderNo} ${isInvoice?item.customer:item.supplier}`.toLowerCase().includes(query));
      root.innerHTML=items.length?`<div class="full-table history-table-wrap"><table class="table"><thead><tr><th><input type="checkbox" id="${prefix}-visible-all" title="Select all visible"></th><th>${isInvoice?'INVOICE':'ORDER'}</th><th>${isInvoice?'CUSTOMER':'SUPPLIER'}</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${items.map(item=>{const index=(storeData()[key]||[]).indexOf(item);return `<tr><td><input type="checkbox" data-select="${index}"></td><td><strong>${esc(isInvoice?item.invoice:item.orderNo)}</strong></td><td>${esc(isInvoice?item.customer:item.supplier)}</td><td>${moneySafe(isInvoice?item.amount:item.total)}</td><td><div class="history-actions"><button class="more" onclick="openSaved${isInvoice?'Invoice':'Purchase'}(${index},'preview')">View</button><button class="more" onclick="editSaved${isInvoice?'Invoice':'Purchase'}(${index})">Edit</button><button class="more" onclick="openSaved${isInvoice?'Invoice':'Purchase'}(${index},'print')">Print</button></div></td></tr>`}).join('')}</tbody></table></div>`:`<div class="empty">No ${isInvoice?'invoice':'purchase order'} found.</div>`;
      const visible=$(`#${prefix}-visible-all`);if(visible)visible.onchange=()=>{root.querySelectorAll('input[data-select]').forEach(x=>x.checked=visible.checked);sync()};
      root.querySelectorAll('input[data-select]').forEach(x=>x.onchange=sync);sync();
    };
    const sync=()=>{const checked=root.querySelectorAll('input[data-select]:checked').length,total=root.querySelectorAll('input[data-select]').length;const btn=$(`#${prefix}-delete-selected`);if(btn)btn.disabled=!checked;const all=$(`#${prefix}-select-all`);if(all){all.checked=total>0&&checked===total;all.indeterminate=checked>0&&checked<total}};
    $(`#${prefix}-select-all`).onchange=e=>{root.querySelectorAll('input[data-select]').forEach(x=>x.checked=e.target.checked);sync()};
    $(`#${prefix}-delete-selected`).onclick=()=>{moveSelected(key,label,label,[...root.querySelectorAll('input[data-select]:checked')].map(x=>x.dataset.select));draw()};
    $(`#${prefix}-delete-all`).onclick=()=>{const count=(storeData()[key]||[]).length;if(!count){notify(`No ${label.toLowerCase()} available`);return}if(!confirm(`Move all ${count} ${label.toLowerCase()} records to Trash?`))return;moveSelected(key,label,label,(storeData()[key]||[]).map((_,i)=>i));draw()};
    input.oninput=draw;draw();
  }
  window.invoiceHistory=()=>historyModal('invoice');
  window.purchaseHistory=()=>historyModal('purchase');

  window.editSavedInvoice=function(index){const data=storeData(),item=(data.sales||[])[index];if(!item)return;modal(`Edit ${esc(item.invoice||'Invoice')}`,'Update saved invoice details.',`<div class="form-grid"><label>Customer<input id="hist-edit-name" value="${esc(item.customer||'')}"></label><label>Mobile<input id="hist-edit-mobile" value="${esc(item.mobile||'')}"></label><label>Address<input id="hist-edit-address" value="${esc(item.address||'')}"></label><label>Payment mode<input id="hist-edit-payment" value="${esc(item.payment||'')}"></label><label>Amount<input id="hist-edit-amount" type="number" min="0" step="0.01" value="${Number(item.amount)||0}"></label><label>Invoice date<input id="hist-edit-date" value="${esc(item.date||'')}"></label></div>`,'Save changes');$('#modal-save').onclick=()=>{Object.assign(item,{customer:$('#hist-edit-name').value.trim(),mobile:$('#hist-edit-mobile').value.trim(),address:$('#hist-edit-address').value.trim(),payment:$('#hist-edit-payment').value.trim(),amount:Number($('#hist-edit-amount').value)||0,date:$('#hist-edit-date').value.trim()});saveStore(data);$('#account-modal').classList.add('hidden');notify('Invoice updated');invoiceHistory()}};
  window.editSavedPurchase=function(index){const data=storeData(),item=(data.purchases||[])[index];if(!item)return;modal(`Edit ${esc(item.orderNo||'Purchase order')}`,'Update saved purchase order details.',`<div class="form-grid"><label>Supplier<input id="hist-edit-name" value="${esc(item.supplier||'')}"></label><label>Mobile<input id="hist-edit-mobile" value="${esc(item.mobile||'')}"></label><label>Address<input id="hist-edit-address" value="${esc(item.supplierAddress||item.address||'')}"></label><label>Payment mode<input id="hist-edit-payment" value="${esc(item.payment||'')}"></label><label>Total<input id="hist-edit-amount" type="number" min="0" step="0.01" value="${Number(item.total)||0}"></label><label>Purchase date<input id="hist-edit-date" value="${esc(item.date||'')}"></label></div>`,'Save changes');$('#modal-save').onclick=()=>{Object.assign(item,{supplier:$('#hist-edit-name').value.trim(),mobile:$('#hist-edit-mobile').value.trim(),supplierAddress:$('#hist-edit-address').value.trim(),payment:$('#hist-edit-payment').value.trim(),total:Number($('#hist-edit-amount').value)||0,date:$('#hist-edit-date').value.trim()});saveStore(data);$('#account-modal').classList.add('hidden');notify('Purchase order updated');purchaseHistory()}};

  function professionalDirectory(title,rows){
    const shop=currentUser?.shop||'Pragati Medical Store';
    const address=[currentUser?.address,currentUser?.city,currentUser?.state,currentUser?.pin].filter(Boolean).join(', ')||'Address not set';
    const html=`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:A4 portrait;margin:10mm}*{box-sizing:border-box}body{margin:0;font:10px Arial,sans-serif;color:#173940;background:#fff;overflow-wrap:anywhere}.sheet{border:1px solid #b7d9d2}.head{padding:18px 20px;background:#0b7469;color:#fff;display:flex;justify-content:space-between;gap:20px}.head h1{margin:0 0 4px;font-size:22px}.head p{margin:0;line-height:1.5}.dir{text-align:right;font-size:18px;font-weight:800}.meta{padding:10px 20px;background:#f1faf7;border-bottom:1px solid #cfe3df}.table{width:100%;border-collapse:collapse;table-layout:fixed;word-break:break-word}.table th{background:#dff3ee;color:#075b52;font-size:10px;text-transform:uppercase;letter-spacing:.4px}.table th,.table td{padding:6px 6px;border:1px solid #cfe2dd;text-align:left;vertical-align:top;overflow-wrap:anywhere;word-break:break-word}.table tr:nth-child(even) td{background:#fbfefd}.foot{padding:12px 20px;color:#66807b;border-top:1px solid #d7e7e4}@media print{@page{size:A4 portrait;margin:10mm}html,body{width:100%;margin:0}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.sheet{width:100%;max-width:none}.table{width:100%;table-layout:fixed;word-break:break-word}.table th,.table td{overflow-wrap:anywhere;word-break:break-word}}</style></head><body><main class="sheet"><header class="head"><div><h1>${esc(shop)}</h1><p>${esc(address)}<br>Mobile: ${esc(currentUser?.mobile||'Not set')}</p></div><div class="dir">${esc(title)}</div></header><div class="meta">Generated: ${new Date().toLocaleString('en-IN')}</div><table class="table">${rows}</table><footer class="foot">Computer generated report · ${esc(shop)}</footer></main></body></html>`;
    const popup=window.open('','_blank');if(!popup){notify('Allow pop-ups to print/save PDF');return}popup.document.write(html);popup.document.close();popup.focus();setTimeout(()=>popup.print(),250);
  }
  function directoryRows(kind){
    const data=storeData();
    if(kind==='medicines'||kind==='inventory'){const items=data.medicines||[];return `<thead><tr><th>S.No</th><th>Medicine</th><th>Category</th><th>Batch</th><th>MFG</th><th>Expiry</th><th>Unit</th><th>Packaging</th><th>Qty</th><th>MRP</th><th>Selling Rate</th></tr></thead><tbody>${items.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.name)}</td><td>${esc(x.category||'')}</td><td>${esc(x.batch||'')}</td><td>${esc(x.mfg||'')}</td><td>${esc(x.expiry||'')}</td><td>${esc(x.unit||'')}</td><td>${esc(`${x.packaging||''} ${x.packagingUnit||''}`)}</td><td>${esc(x.qty)}</td><td>${moneySafe(x.mrp||x.price)}</td><td>${moneySafe(x.price)}</td></tr>`).join('')}</tbody>`}
    if(kind==='customers'||kind==='suppliers'){const items=data[kind]||[],customer=kind==='customers';return `<thead><tr><th>S.No</th><th>${customer?'Name':'Supplier'}</th><th>Mobile</th><th>Email</th><th>Address</th><th>City</th><th>State</th><th>PIN</th><th>${customer?'Doctor':'GSTIN'}</th></tr></thead><tbody>${items.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.name)}</td><td>${esc(x.mobile||'')}</td><td>${esc(x.email||'')}</td><td>${esc(x.address||'')}</td><td>${esc(x.city||'')}</td><td>${esc(x.state||'')}</td><td>${esc(x.pin||'')}</td><td>${esc(customer?x.doctor||'':x.gstin||'')}</td></tr>`).join('')}</tbody>`}
    return '';
  }
  window.exportProfessionalDirectory=function(kind,title){professionalDirectory(title,directoryRows(kind))};

  // Generic export actions are handled by final-requested-fix-v5.js.

  // Restore natural scrolling on every pointer/touch surface; only the content regions remain scroll containers.
  const style=document.createElement('style');style.textContent=`#app,.app-shell,.main,.content,#content{min-height:0;touch-action:auto!important}#content{overflow:visible!important}.account-modal{overflow:auto!important;-webkit-overflow-scrolling:touch!important;align-items:flex-start}.account-card{max-height:calc(100vh - 40px)!important;overflow:auto!important;-webkit-overflow-scrolling:touch}.history-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.history-toolbar input:not([type=checkbox]){flex:1;min-width:170px}.history-select-all{display:flex!important;align-items:center;gap:6px;margin:0!important;white-space:nowrap}.history-actions{display:flex;gap:5px;align-items:center;white-space:nowrap}.history-actions button{margin:0!important;padding:7px 10px!important}.history-table-wrap{overflow-x:auto!important;overflow-y:clip!important;-webkit-overflow-scrolling:touch}.history-table-wrap table{min-width:650px}.history-toolbar button:disabled{opacity:.45;cursor:not-allowed}.account-modal .table{min-width:620px}@media(max-width:700px){.history-toolbar{gap:6px}.history-toolbar button{padding:7px 9px!important}.history-actions button{padding:6px 8px!important}.account-card{width:min(96vw,460px)!important}.history-table-wrap{margin-inline:-4px}}`;document.head.appendChild(style);

  // Trash is database-backed; keep the existing page shell and delegate rendering/actions
  // to the authoritative controller loaded later in the script chain.
  window.renderTrash=async function(){
    const root=$('#trash-results');if(!root)return;
    try{
      const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
      const headers=token?{Authorization:`Bearer ${token}`}:{};
      const q=encodeURIComponent($('#trash-search')?.value||'');
      const r=await fetch(`/api/trash?search=${q}`,{headers,cache:'no-store'});
      const out=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(out.error||`Request failed (${r.status})`);
      if(typeof window.__PRAGATI_RENDER_DB_TRASH==='function')window.__PRAGATI_RENDER_DB_TRASH(out.records||[]);
    }catch(e){root.innerHTML=`<div class="empty">${esc(e.message||'Trash could not be loaded.')}</div>`}
  };
  const oldRender=window.render;if(oldRender)window.render=function(page='dashboard'){oldRender(page);if(page==='trash'){setTimeout(()=>{const input=$('#trash-search');if(input)input.oninput=renderTrash;renderTrash()},0)}};
})();
