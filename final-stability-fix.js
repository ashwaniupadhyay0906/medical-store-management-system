/* MSMS final stability repair: export chooser, history bulk actions, scrolling,
   filters, and persistent profile/document assets. Loaded last intentionally. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const store=()=>storeData();
  const keyOf=r=>String(r?.id??r?.invoice??r?.orderNo??r?.returnNo??'');
  const moneySafe=v=>typeof money==='function'?money(Number(v)||0):`₹${Number(v||0).toLocaleString('en-IN')}`;

  /* ---------- Invoice/Purchase history: fully functional bulk controls ---------- */
  function moveRecordsToTrash(collection, records, type){
    if(!records.length)return;
    const d=store(),arr=Array.isArray(d[collection])?d[collection]:[], ids=new Set(records.map(keyOf));
    d.trash=Array.isArray(d.trash)?d.trash:[];
    records.forEach(r=>d.trash.unshift({
      id:`trash-${Date.now()}-${Math.random().toString(36).slice(2,9)}`,
      type,title:r.invoice||r.orderNo||r.name||r.returnNo||type,record:r,
      deletedAt:Date.now(),expiresAt:Date.now()+30*24*60*60*1000
    }));
    d[collection]=arr.filter(r=>!ids.has(keyOf(r)));
    saveStore(d);
  }
  function historyDialog(kind){
    const invoice=kind==='sales', title=invoice?'Invoice bills':'Purchase orders', prefix=invoice?'invoice':'purchase';
    modal(title,'View, edit, print, select and manage saved records.',`
      <div class="history-toolbar stable-history-toolbar">
        <input id="${prefix}-history-search" placeholder="Search ${invoice?'invoice or customer':'order or supplier'}">
        <div class="stable-bulk-host" data-kind="${kind}">
          <label class="stable-select-all"><input id="${prefix}-select-all" type="checkbox"> Select all</label>
          <span class="stable-bulk-count">0 selected</span>
          <button type="button" class="danger stable-delete-selected" disabled>Delete selected</button>
          <button type="button" class="danger stable-delete-all">Delete all</button>
        </div>
      </div>
      <div id="${prefix}-history-results" class="full-table stable-history-table" style="margin-top:12px"></div>`, '');
    const input=$(`#${prefix}-history-search`),root=$(`#${prefix}-history-results`),host=$('.stable-bulk-host');
    const getItems=()=>((store()[kind]||[]));
    const selectedIds=()=>[...root.querySelectorAll('input[data-history-select]:checked')].map(x=>String(x.value));
    const sync=()=>{
      const boxes=[...root.querySelectorAll('input[data-history-select]')],checked=boxes.filter(x=>x.checked);
      const all=$(`#${prefix}-select-all`),count=host.querySelector('.stable-bulk-count'),del=host.querySelector('.stable-delete-selected');
      if(all){all.checked=boxes.length>0&&checked.length===boxes.length;all.indeterminate=checked.length>0&&checked.length<boxes.length}
      if(count)count.textContent=`${checked.length} selected`;
      if(del)del.disabled=!checked.length;
    };
    const draw=()=>{
      const q=(input.value||'').trim().toLowerCase();
      const items=getItems().filter(x=>`${invoice?x.invoice:x.orderNo} ${invoice?x.customer:x.supplier}`.toLowerCase().includes(q));
      root.innerHTML=items.length?`<table class="table selectable-table"><thead><tr><th><input id="${prefix}-visible-all" type="checkbox" aria-label="Select all visible"></th><th>${invoice?'INVOICE':'ORDER'}</th><th>${invoice?'CUSTOMER':'SUPPLIER'}</th><th>DATE</th><th>PAYMENT</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${items.map(item=>{
        const idx=getItems().indexOf(item);
        return `<tr><td><input type="checkbox" data-history-select value="${esc(keyOf(item))}"></td><td><strong>${esc(invoice?item.invoice:item.orderNo)}</strong></td><td>${esc(invoice?item.customer:item.supplier)}</td><td>${esc(item.date||'—')}</td><td>${esc(item.payment||'—')}</td><td>${moneySafe(invoice?item.amount:item.total)}</td><td><div class="stable-history-actions"><button type="button" class="more" onclick="openSaved${invoice?'Invoice':'Purchase'}(${idx},'preview')">View</button><button type="button" class="more" onclick="editSaved${invoice?'Invoice':'Purchase'}(${idx})">Edit</button><button type="button" class="more" onclick="openSaved${invoice?'Invoice':'Purchase'}(${idx},'print')">Print</button></div></td></tr>`;
      }).join('')}</tbody></table>`:'<div class="empty">No record found.</div>';
      const va=$(`#${prefix}-visible-all`);
      if(va)va.onchange=()=>{root.querySelectorAll('input[data-history-select]').forEach(x=>x.checked=va.checked);sync()};
      root.querySelectorAll('input[data-history-select]').forEach(x=>x.onchange=sync);
      sync();
    };
    input.oninput=draw;
    $(`#${prefix}-select-all`).onchange=e=>{root.querySelectorAll('input[data-history-select]').forEach(x=>x.checked=e.target.checked);sync()};
    host.querySelector('.stable-delete-selected').onclick=()=>{
      const ids=selectedIds(); if(!ids.length)return;
      const d=store(),arr=getItems(),chosen=arr.filter(r=>ids.includes(keyOf(r)));
      if(!confirm(`Move ${chosen.length} selected ${invoice?'invoice':'purchase order'} record${chosen.length===1?'':'s'} to Trash?`))return;
      moveRecordsToTrash(kind,chosen,invoice?'Invoice':'Purchase order');
      draw(); notify(`${chosen.length} record(s) moved to Trash`);
    };
    host.querySelector('.stable-delete-all').onclick=()=>{
      const arr=getItems(); if(!arr.length){notify(`No ${invoice?'invoice':'purchase order'} records found`);return}
      if(!confirm(`Move all ${arr.length} ${invoice?'invoice':'purchase order'} records to Trash?`))return;
      moveRecordsToTrash(kind,arr,invoice?'Invoice':'Purchase order'); draw(); notify(`All ${invoice?'invoice':'purchase order'} records moved to Trash`);
    };
    draw();
  }
  window.invoiceHistory=()=>historyDialog('sales');
  window.purchaseHistory=()=>historyDialog('purchases');

  /* ---------- Restore missing category/filter dialogs ---------- */
  function enhanceCatalogFilters(){
    const page=document.querySelector('#content');
    if(!page||!document.querySelector('#medicine-live-category'))return;
    const category=$('#medicine-live-category'),filter=$('#medicine-live-filter');
    if(!category||!filter||page.dataset.stableFilters==='1')return;
    page.dataset.stableFilters='1';
    const toolbar=category.closest('.toolbar');
    if(!toolbar)return;
    const makeButton=(id,text)=>{const b=document.createElement('button');b.type='button';b.className='secondary stable-filter-button';b.id=id;b.textContent=text;return b};
    const catBtn=makeButton('stable-category-dialog-button','All categories ⌄');
    const filterBtn=makeButton('stable-filter-dialog-button','Filter ▾');
    category.classList.add('hidden');filter.classList.add('hidden');
    category.insertAdjacentElement('afterend',catBtn);filter.insertAdjacentElement('afterend',filterBtn);
    const refreshLabel=()=>{catBtn.textContent=category.value?`${category.value} ⌄`:'All categories ⌄';filterBtn.textContent=filter.value==="low"?'Low stock ▾':filter.value==="expiry"?'Near expiry ▾':'Filter ▾'};
    catBtn.onclick=()=>{
      const cats=[...category.options].map(o=>o.value).filter(Boolean);
      modal('Medicine category','Choose a category to filter the medicine list.',`<div class="filter-dialog-list"><button type="button" class="filter-choice" data-cat="">All categories</button>${cats.map(c=>`<button type="button" class="filter-choice" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>`,'');
      document.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{category.value=b.dataset.cat;category.dispatchEvent(new Event('change'));refreshLabel();$('#account-modal').classList.add('hidden')});
    };
    filterBtn.onclick=()=>{
      modal('Filter medicines','Choose one stock/expiry filter.',`<div class="filter-dialog-list"><button type="button" class="filter-choice" data-filter="">All medicines</button><button type="button" class="filter-choice" data-filter="low">Low stock</button><button type="button" class="filter-choice" data-filter="expiry">Near expiry</button></div>`,'');
      document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter.value=b.dataset.filter;filter.dispatchEvent(new Event('change'));refreshLabel();$('#account-modal').classList.add('hidden')});
    };
    refreshLabel();
  }

  /* ---------- Modal/table scrolling: never send history scroll to dashboard ---------- */
  const css=document.createElement('style');css.textContent=`
    html,body{overflow:auto!important;overscroll-behavior:auto!important}
    #account-modal{overflow:auto!important;overscroll-behavior:contain!important;-webkit-overflow-scrolling:touch!important;touch-action:auto!important}
    #account-modal .account-card{max-height:calc(100vh - 28px)!important;overflow:auto!important;overscroll-behavior:contain!important;-webkit-overflow-scrolling:touch!important;touch-action:auto!important}
    #account-modal .stable-history-table{overflow-x:auto!important;overflow-y:visible!important;-webkit-overflow-scrolling:touch!important}
    #account-modal .stable-history-table table{min-width:780px}
    .stable-history-actions{display:flex!important;align-items:center!important;gap:5px!important;flex-wrap:nowrap!important;white-space:nowrap!important}
    .stable-history-actions button{margin:0!important;white-space:nowrap!important;padding:7px 10px!important}
    .stable-bulk-host{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .stable-bulk-count{color:#718991;font-size:11px;margin-right:auto}
    .stable-bulk-host button:disabled{opacity:.45;cursor:not-allowed}
    .stable-select-all{display:flex!important;align-items:center;gap:5px;white-space:nowrap}
    .filter-dialog-list{display:grid;gap:8px}.filter-choice{border:1px solid #dce9e6;background:#fff;border-radius:9px;padding:11px 12px;text-align:left;font-weight:700;color:#39545d;cursor:pointer}.filter-choice:hover{background:#eef9f6;border-color:#0a9a85;color:#087d70}
    .stable-filter-button{white-space:nowrap}
    @media(max-width:700px){
      #account-modal .account-card{width:min(96vw,560px)!important;max-height:calc(100vh - 18px)!important}
      .stable-history-toolbar{display:flex!important;flex-direction:column!important;align-items:stretch!important}
      .stable-bulk-host{width:100%;display:flex!important;flex-wrap:wrap!important}
      .stable-history-actions button{font-size:11px!important;padding:6px 8px!important}
      #account-modal .stable-history-table table{min-width:780px}
    }
  `;document.head.appendChild(css);

  /*
   * Do not install a global wheel interceptor here. The authoritative
   * universal-touchpad-scroll.js controller handles horizontal gestures and
   * leaves native vertical scrolling alone. Modal content therefore retains
   * normal mouse/touchpad behavior without competing wheel handlers.
   */

  /* ---------- Preserve uploaded profile photo + documents on account-state reload ---------- */
  const originalLoadAssets=window.loadPersistentProfileAssets;
  window.loadPersistentProfileAssets=async function(){
    try{if(typeof originalLoadAssets==='function')await originalLoadAssets()}finally{
      const account=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');
      if(account.photo&&!currentUser.photo)currentUser.photo=account.photo;
      if(account.documentsMeta&&!currentUser.documentsMeta)currentUser.documentsMeta=account.documentsMeta;
      updateUserUI?.();
    }
  };

  /* ---------- Every Export action must open the format chooser first ---------- */
  function currentTableRows(){
    const content=document.querySelector('#content');
    const table=content?.querySelector('table');
    if(!table)return [['Report','No data available']];
    return [...table.querySelectorAll('tr')].map(tr=>[...tr.querySelectorAll('th,td')].map(c=>c.innerText.replace(/\s+/g,' ').trim()));
  }
  function exportInventoryStable(){
    const items=store().medicines||[];
    exportRows('inventory-directory.csv',[["S.No","Medicine","Category","Batch","MFG","Expiry","Unit","Packaging","Quantity","MRP","Selling Rate"],...items.map((x,i)=>[i+1,x.name,x.category||'',x.batch||'',x.mfg||'',x.expiry||'',x.unit||'',`${x.packaging||''} ${x.packagingUnit||''}`.trim(),x.qty||0,x.mrp||x.price||0,x.price||0])]);
  }
  function exportEntityStable(kind){
    const items=store()[kind]||[],customer=kind==='customers',label=customer?'Customer':'Supplier';
    exportRows(`${kind}-directory.csv`,[["S.No",customer?'Name':'Supplier','Mobile','Email','Address','City','State','PIN',customer?'Doctor':'GSTIN'],...items.map((x,i)=>[i+1,x.name||'',x.mobile||'',x.email||'',x.address||'',x.city||'',x.state||'',x.pin||'',customer?x.doctor||'':x.gstin||''])]);
  }
  function exportSoldItemsStable(){
    const rows=[["S.No","Invoice","Date","Medicine","Customer","Quantity","Rate","Amount"]];
    let n=1;(store().sales||[]).forEach(s=>(s.items||[]).forEach(i=>rows.push([n++,s.invoice||'',s.date||'',i.name||'',s.customer||'',i.qty||0,i.price||0,(Number(i.qty)||0)*(Number(i.price)||0)])));
    exportRows('sold-items-directory.csv',rows);
  }
  function exportTransactionsStable(){
    modal('Export transactions','Choose a period, then choose CSV + Excel or Professional PDF.',`<label>Period<select id="stable-transaction-period"><option value="today">Today’s all transactions</option><option value="month">This month transactions</option><option value="six">Last six months transactions</option><option value="year">Last one year transactions</option></select></label><div id="stable-transaction-preview" style="margin-top:14px"></div><button id="stable-transaction-export" class="primary" style="margin-top:12px">Choose export format</button>`,'');
    const select=$('#stable-transaction-period'),preview=$('#stable-transaction-preview');
    const draw=()=>{const items=transactionRows(select.value),rows=[["Type","Reference","Name","Date","Amount"],...items.map(x=>[x.type,x.ref,x.name||'',x.date,x.amount])];preview.innerHTML=items.length?`<div class="summary-line total"><span>Total amount</span><b>${moneySafe(items.reduce((a,x)=>a+Number(x.amount||0),0))}</b></div><div class="full-table" style="overflow:auto"><table class="table"><thead><tr>${rows[0].map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:'<div class="empty">No transaction in this period.</div>';preview.dataset.rows=JSON.stringify(rows)};
    select.onchange=draw;
    $('#stable-transaction-export').onclick=()=>{const rows=JSON.parse(preview.dataset.rows||'[["Report","No data available"]]');exportRows(`transactions-${select.value}.csv`,rows)};
    draw();
  }
  window.exportInventory=exportInventoryStable;
  window.exportEntity=exportEntityStable;
  window.exportSoldItems=exportSoldItemsStable;
  window.exportTransactions=exportTransactionsStable;

  /* Make the final render always restore the category/filter controls after navigation. */
  const previousRender=window.render;
  if(previousRender){
    window.render=function(page){
      const result=previousRender.apply(this,arguments);
      if(page==='medicines'||page==='inventory')setTimeout(enhanceCatalogFilters,0);
      return result;
    };
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest?.('[data-export-current]');
    if(!b)return;
    // final-requirements-fix already owns the export chooser; keep this listener
    // from falling through to browser print/download behavior.
    e.preventDefault();e.stopImmediatePropagation();
  },true);
  setTimeout(enhanceCatalogFilters,50);
  window.__msmsStabilityFix=true;
})();
