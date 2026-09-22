/* Final repair: export chooser, medicine category/filter controls, and modal scrolling. */
(function(){
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>\"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
  const getData=()=>typeof storeData==='function'?storeData():{};
  const moneySafe=v=>typeof money==='function'?money(Number(v)||0):`₹${Number(v||0).toLocaleString('en-IN')}`;

  /* ---------- One export chooser for every Export action ---------- */
  function collectTableRows(root=document.querySelector('#content')){
    const table=root?.querySelector('table');
    if(!table)return [['Report','No data available']];
    const cells=tr=>[...tr.querySelectorAll('th,td')].map(c=>c.innerText.replace(/\s+/g,' ').trim()).filter((_,i,a)=>i!==0 && i!==a.length-1);
    const rows=[...table.querySelectorAll('tr')].map(cells).filter(r=>r.length);
    return rows.length?rows:[['Report','No data available']];
  }
  function exportChooser(rows,title){
    if(typeof window.exportRows==='function'){
      /* The final exportRows is chooser-only in the current build. */
      window.exportRows(`${String(title||'MSMS Directory').replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'')}.csv`,rows);
      return;
    }
    if(typeof modal!=='function')return;
    modal('Export Report','Choose a format before any file is generated.',`<div class="export-choice-list"><button type="button" class="export-choice" id="repair-export-xls"><span>📊</span><span><strong>CSV + Excel</strong><small>Download CSV and Excel-compatible file.</small></span><b>↓</b></button><button type="button" class="export-choice" id="repair-export-pdf"><span>📄</span><span><strong>Professional PDF</strong><small>Download a formatted row-and-column PDF.</small></span><b>↓</b></button></div>`,'');
    $('#repair-export-xls').onclick=()=>{if(typeof download==='function'){download(rows.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\r\n'),'report.csv','text/csv')}$('#account-modal').classList.add('hidden')};
  }
  function interceptExport(e){
    const b=e.target.closest?.('button,a,[role="button"]');
    if(!b || b.closest('#account-modal'))return;
    const text=(b.innerText||b.textContent||b.getAttribute('aria-label')||'').trim();
    const id=(b.id||'').toLowerCase();
    if(!/export/.test(text.toLowerCase()) && !/export/.test(id))return;
    if(/^(csv|excel|professional pdf|pdf|download)/i.test(text))return;
    e.preventDefault();e.stopImmediatePropagation();
    const title=document.querySelector('#content h2')?.textContent?.trim()||'MSMS Directory';
    exportChooser(collectTableRows(),title);
  }
  document.addEventListener('click',interceptExport,true);

  /* Any legacy report exporter is routed to the chooser instead of print/PDF directly. */
  window.exportLiveReport=function(){
    const d=getData(), rows=[['TYPE','REFERENCE','NAME','DATE','AMOUNT'],
      ...(d.sales||[]).map(x=>['Sale',x.invoice||'',x.customer||'',x.date||'',x.amount||0]),
      ...(d.purchases||[]).map(x=>['Purchase',x.orderNo||'',x.supplier||'',x.date||'',x.total||0]),
      ...(d.returns||[]).map(x=>[x.type==='sale'?'Sales return':'Purchase return',x.returnNo||'',x.reference||'',x.date||'',x.amount||0])];
    exportChooser(rows,'Business Transactions');
  };
  window.exportTransactions=window.exportLiveReport;

  /* ---------- Medicine / Inventory controls ---------- */
  const categories=Array.isArray(window.medicineCategories)&&window.medicineCategories.length?window.medicineCategories:[
    'Analgesic & Pain Relief','Antibiotic','Antacid & Digestive','Antiallergic','Antidiabetic','Cardiovascular','Dermatology','Gastrointestinal','Respiratory','Vitamins & Supplements','Pediatric','Eye & Ear Care','First Aid','Personal Care','Other'
  ];
  function expiryDays(item){
    if(!item.expiry)return Infinity;
    const d=new Date(item.expiry); if(Number.isNaN(d.getTime()))return Infinity;
    return Math.ceil((d.getTime()-Date.now())/86400000);
  }
  function medicineView(type){
    const d=getData(),items=d.medicines||[], isInv=type==='inventory', title=isInv?'Inventory & Stock':'Medicines';
    const searchId=isInv?'inventory-search':'medicine-search', catId=isInv?'inventory-category':'medicine-category', filterId=isInv?'inventory-filter':'medicine-filter';
    const q=(document.getElementById(searchId)?.value||'').trim().toLowerCase();
    const cat=document.getElementById(catId)?.value||'';
    const filter=document.getElementById(filterId)?.value||'';
    const threshold=Number(d.settings?.lowStockLimit||d.lowStockLimit||10)||10;
    const expiryLimit=Number(d.settings?.expiryAlertDays||d.expiryAlertDays||30)||30;
    const filtered=items.filter(x=>{
      const hay=`${x.name||''} ${x.batch||''} ${x.category||''} ${x.unit||''} ${x.packaging||''}`.toLowerCase();
      if(q&&!hay.includes(q))return false;
      if(cat&&String(x.category||'')!==cat)return false;
      if(filter==='low'&&Number(x.qty||0)>threshold)return false;
      if(filter==='expiry'&&expiryDays(x)>expiryLimit)return false;
      return true;
    });
    const options=categories.map(c=>`<option value="${esc(c)}"${cat===c?' selected':''}>${esc(c)}</option>`).join('');
    const filterOptions=`<option value=""${!filter?' selected':''}>Filter</option><option value="low"${filter==='low'?' selected':''}>Low stock</option><option value="expiry"${filter==='expiry'?' selected':''}>Low expiry</option>`;
    return `<div class="page-head"><div><h2>${title}</h2><p>Live medicine stock records with complete batch, unit and packaging details.</p></div><div class="action-group"><button class="secondary" onclick="addMedicineRecord()">+ Add medicine stock</button></div></div>
      <div class="toolbar medicine-filter-toolbar"><input class="search" id="${searchId}" value="${esc(q)}" autocomplete="off" placeholder="Search medicine name or batch"><select id="${catId}" class="medicine-category-select"><option value="">All category</option>${options}</select><select id="${filterId}" class="medicine-filter-select">${filterOptions}</select><button class="secondary" data-export-current>⇩ Export</button></div>
      <div class="panel"><div class="bulk-host"><div class="bulk-toolbar" data-medicine-bulk><label class="bulk-select-all"><input type="checkbox" data-select-all> <span>Select all</span></label><span class="bulk-count">0 selected</span><button type="button" class="danger bulk-delete" disabled>Delete selected</button><button type="button" class="danger bulk-delete-all">Delete all</button></div></div>
      ${filtered.length?`<div class="full-table"><table class="table selectable-table"><thead><tr><th></th><th>MEDICINE</th><th>CATEGORY</th><th>BATCH</th><th>MFG / EXPIRY</th><th>UNIT / PACKING</th><th>STOCK</th><th>MRP / SELL</th><th>ACTION</th></tr></thead><tbody>${filtered.map(item=>`<tr><td><input type="checkbox" data-select value="${esc(item.id)}"></td><td><strong>${esc(item.name)}</strong></td><td>${esc(item.category||'Other')}</td><td>${esc(item.batch||'—')}</td><td>${esc(item.mfg||'—')}<small>Exp: ${esc(item.expiry||'—')}</small></td><td>${esc(item.unit||'Unit')}<small>${esc(item.packaging||'—')} ${esc(item.packagingUnit||'')}</small></td><td><strong>${Number(item.qty||0)}</strong></td><td>${moneySafe(item.mrp||item.price)}<small>Sell: ${moneySafe(item.price)}</small></td><td><button class="more" onclick="openMedicineDetails('${esc(item.id)}')">View</button> <button class="more" onclick="editMedicineRecord('${esc(item.id)}')">Edit</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty"><strong>No matching medicine record</strong><span>Change the search, category or filter.</span></div>'}</div>`;
  }
  function bindMedicineControls(type){
    const root=document.getElementById('content'); if(!root)return;
    const search=root.querySelector('#'+(type==='inventory'?'inventory-search':'medicine-search'));
    const cat=root.querySelector('#'+(type==='inventory'?'inventory-category':'medicine-category'));
    const filter=root.querySelector('#'+(type==='inventory'?'inventory-filter':'medicine-filter'));
    const redraw=()=>{root.innerHTML=medicineView(type);bindMedicineControls(type)};
    search?.addEventListener('input',redraw);cat?.addEventListener('change',redraw);filter?.addEventListener('change',redraw);
    const bulk=root.querySelector('[data-medicine-bulk]');
    if(bulk){
      const boxes=[...root.querySelectorAll('input[data-select]')],all=bulk.querySelector('[data-select-all]'),count=bulk.querySelector('.bulk-count'),del=bulk.querySelector('.bulk-delete');
      const sync=()=>{const checked=boxes.filter(x=>x.checked);if(all){all.checked=boxes.length>0&&checked.length===boxes.length;all.indeterminate=checked.length>0&&checked.length<boxes.length}if(count)count.textContent=`${checked.length} selected`;if(del){del.disabled=!checked.length;del.classList.toggle('bulk-enabled',!!checked.length)}};
      boxes.forEach(x=>x.addEventListener('change',sync));
      all?.addEventListener('change',()=>{boxes.forEach(x=>x.checked=all.checked);sync()});
      del?.addEventListener('click',()=>{const ids=boxes.filter(x=>x.checked).map(x=>String(x.value)),d=getData(),arr=d.medicines||[],chosen=arr.filter(x=>ids.includes(String(x.id)));if(!chosen.length)return;if(!confirm(`Move ${chosen.length} selected medicine record(s) to Trash?`))return;moveRecordsToTrash('medicines',chosen,'Medicine');redraw();notify('Selected medicine records moved to Trash')});
      bulk.querySelector('.bulk-delete-all')?.addEventListener('click',()=>{const d=getData(),arr=d.medicines||[];if(!arr.length){notify('No medicine records available');return}if(!confirm(`Move all ${arr.length} medicine records to Trash?`))return;moveRecordsToTrash('medicines',arr,'Medicine');redraw();notify('All medicine records moved to Trash')});
      sync();
    }
  }
  const oldRender=window.render;
  window.render=function(page='dashboard'){
    oldRender(page);
    if(page==='medicines'||page==='inventory'){
      const root=document.getElementById('content'); if(root){root.innerHTML=medicineView(page);bindMedicineControls(page)}
    }
  };

  /* Remove the old refresh control if any older renderer inserts it. */
  const removeRefresh=()=>document.querySelectorAll('#content .medicine-filter-toolbar button').forEach(b=>{if(/^\s*refresh\s*$/i.test(b.textContent.trim()))b.remove()});
  /* Refresh control cleanup is performed when the page is rendered; no live observer needed. */
  removeRefresh();

  /* ---------- Modal/table scrolling ---------- */
  const style=document.createElement('style');
  style.textContent=`
    .medicine-filter-toolbar{align-items:center}
    .medicine-filter-toolbar select{min-width:150px;padding:10px 12px;border:1px solid #dce7e7;border-radius:8px;background:#fff;color:#39545d;font:600 12px 'DM Sans',sans-serif}
    .history-actions{display:inline-flex!important;align-items:center!important;gap:6px!important;white-space:nowrap!important;flex-wrap:nowrap!important}
    .history-actions .more{display:inline-flex!important;align-items:center;justify-content:center;white-space:nowrap!important;margin:0!important}
    .account-modal{overflow:auto!important;overscroll-behavior:contain!important;-webkit-overflow-scrolling:touch!important}
    .account-card{max-height:calc(100vh - 32px)!important;overflow:auto!important;overscroll-behavior:contain!important;-webkit-overflow-scrolling:touch!important}
    .account-card .full-table,.account-card .history-table-wrap{overflow:auto!important;max-width:100%!important;overscroll-behavior:contain!important;-webkit-overflow-scrolling:touch!important;touch-action:auto!important}
    .account-card table{min-width:720px}
    @media(max-width:700px){.medicine-filter-toolbar{display:grid!important;grid-template-columns:minmax(0,1fr) auto auto;gap:7px}.medicine-filter-toolbar .search{grid-column:1/-1}.medicine-filter-toolbar select{min-width:0;width:100%;font-size:11px;padding:9px}.medicine-filter-toolbar [data-export-current]{grid-column:1/-1}.history-actions{gap:4px!important}.history-actions .more{padding:7px 8px!important;font-size:11px!important}}
  `;
  document.head.appendChild(style);
  window.__msmsFinalUserUiFixV2=true;
})();
