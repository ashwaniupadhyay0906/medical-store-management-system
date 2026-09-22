
/* MSMS final category/filter + export chooser repair */
(function(){
  'use strict';
  const $ = window.$ || (s=>document.querySelector(s));

  /* ---------- Category + filter: Medicines and Inventory ---------- */
  const CAT = window.medicineCategories || [
    'Analgesic & Pain Relief','Antibiotic','Antacid & Digestive','Antiallergic',
    'Antidiabetic','Cardiovascular','Dermatology','Gastrointestinal','Respiratory',
    'Vitamins & Supplements','Pediatric','Eye & Ear Care','First Aid','Personal Care','Other'
  ];

  function safe(s){ return window.escapeHtml ? escapeHtml(s ?? '') : String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]); }
  function daysToExpiry(v){
    if(!v) return Infinity;
    const d=new Date(v); if(Number.isNaN(d.getTime())) return Infinity;
    return Math.ceil((d.getTime()-Date.now())/86400000);
  }

  function renderCatalog(page){
    const data=window.storeData();
    const q=(document.querySelector('#medicine-live-search')?.value||'').trim().toLowerCase();
    const cat=document.querySelector('#medicine-live-category')?.value||'';
    const filter=document.querySelector('#medicine-live-filter')?.value||'';
    const low=Number(window.currentUser?.lowStock||100);
    const expiryDays=Number(window.currentUser?.expiryDays||60);

    let items=(data.medicines||[]).filter(m=>{
      const text=`${m.name||''} ${m.batch||''} ${m.category||''}`.toLowerCase();
      return (!q||text.includes(q)) && (!cat||m.category===cat);
    });

    if(filter==='low') items=items.filter(m=>Number(m.qty||0)<=low);
    if(filter==='expiry') items=items.filter(m=>{
      const d=daysToExpiry(m.expiry);
      return d>=0 && d<=expiryDays;
    });

    const root=document.querySelector('#medicine-live-results');
    if(!root)return;

    root.innerHTML=`<div class="panel">
      ${items.length?`<div class="full-table"><table class="table">
        <thead><tr><th>MEDICINE</th><th>CATEGORY</th><th>BATCH</th><th>EXPIRY</th><th>STOCK</th><th>ACTION</th></tr></thead>
        <tbody>${items.map(m=>{
          const isLow=Number(m.qty||0)<=low;
          const exp=daysToExpiry(m.expiry);
          const isExp=exp>=0&&exp<=expiryDays;
          return `<tr class="${(cat&&m.category===cat)?'category-match ':''}${isLow?'low-stock-row ':''}${isExp?'near-expiry-row':''}">
            <td><strong>${safe(m.name)}</strong><small>${safe(m.unit||'Unit')} · ${safe(m.packaging||'—')} ${safe(m.packagingUnit||'')}</small></td>
            <td><span class="catalog-category-badge ${cat&&m.category===cat?'selected-category':''}">${safe(m.category||'Other')}</span></td>
            <td>${safe(m.batch||'—')}</td><td>${safe(m.expiry||'—')}</td><td>${m.qty??0}</td>
            <td><button class="more" type="button" onclick="openMedicineDetails(${Number(m.id)})">View details</button></td>
          </tr>`;
        }).join('')}</tbody></table></div>`:
        `<div class="empty"><strong>No matching medicine</strong><span>${cat?`No ${safe(cat)} medicine is currently in stock.`:filter==='low'?'No low-stock medicine found.':filter==='expiry'?'No near-expiry medicine found.':'No medicine found.'}</span></div>`}
    </div>`;
  }

  function populateCategoryOptions(){
    const select=document.querySelector('#medicine-live-category');
    if(!select)return;
    const current=select.value;
    select.innerHTML='<option value="">All category</option>'+CAT.map(c=>`<option value="${safe(c)}">${safe(c)}</option>`).join('');
    if(current) select.value=current;
  }

  function bindCatalogControls(){
    const cat=document.querySelector('#medicine-live-category');
    const filter=document.querySelector('#medicine-live-filter');
    const search=document.querySelector('#medicine-live-search');
    if(cat && cat.dataset.msmsBound!=='1'){cat.dataset.msmsBound='1';cat.addEventListener('change',renderCatalog);}
    if(filter && filter.dataset.msmsBound!=='1'){filter.dataset.msmsBound='1';filter.addEventListener('change',renderCatalog);}
    if(search && search.dataset.msmsBound!=='1'){search.dataset.msmsBound='1';search.addEventListener('input',renderCatalog);}
    populateCategoryOptions();
  }

  const originalRender=window.render;
  window.render=function(page='dashboard'){
    originalRender(page);
    if(page==='medicines'||page==='inventory'){
      setTimeout(()=>{bindCatalogControls();renderCatalog(page);},0);
    }
  };

  /* If another renderer replaces the controls, repair them automatically. */
  const observer={disconnect(){}}; /* Catalog controls are refreshed by render hooks. */

  /* ---------- Export chooser: NEVER open PDF/print before choice ---------- */
  function rowsFromCurrentTable(){
    const table=document.querySelector('#content table');
    if(!table)return [['Report'],'No data available'];
    return [...table.querySelectorAll('tr')].map(tr=>[...tr.querySelectorAll('th,td')]
      .map(c=>c.innerText.replace(/\s+/g,' ').trim()));
  }
  function exportChoice(title,rows){
    if(typeof window.exportRows==='function'){
      window.exportRows(title+'.csv',rows);
      return;
    }
    if(typeof window.modal==='function'){
      modal('Export Report','Choose CSV + Excel or Professional PDF.',
        `<div class="export-choice-list">
          <button type="button" class="export-choice" id="msms-export-csv"><span>📊</span><span><strong>CSV + Excel</strong><small>Download CSV and Excel-compatible file.</small></span></button>
          <button type="button" class="export-choice" id="msms-export-pdf"><span>📄</span><span><strong>Professional PDF</strong><small>Download formatted PDF.</small></span></button>
        </div>`,'');
      document.querySelector('#msms-export-csv').onclick=()=>{ if(window.exportRows) window.exportRows(title+'.csv',rows); };
      document.querySelector('#msms-export-pdf').onclick=()=>{ if(window.styledPdf) window.styledPdf(title,rows[0]||[],rows.slice(1)); else if(window.exportRows) window.exportRows(title+'.csv',rows); };
    }
  }

  /* Capture every visible Export button before older handlers. */
  document.addEventListener('click',function(e){
    const b=e.target.closest('button,a');
    if(!b)return;
    const text=(b.innerText||b.textContent||'').replace(/\s+/g,' ').trim().toLowerCase();
    if(!text.includes('export'))return;
    /* Do not intercept export-choice buttons themselves. */
    if(b.closest('.export-choice-list'))return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const page=(document.querySelector('#content h2')?.innerText||'MSMS Directory').trim();
    const rows=rowsFromCurrentTable();
    exportChoice(page,rows);
  },true);

  /* Also neutralize direct global export functions that older scripts expose. */
  function chooserFor(kind,title,rows){
    return function(){ exportChoice(title,rows()); };
  }
  window.exportInventory=chooserFor('inventory','Inventory Directory',()=>{
    const items=window.storeData().medicines||[];
    return [['S.No','Medicine','Category','Batch','MFG','Expiry','Unit','Packaging','Quantity','MRP','Selling Rate'],
      ...items.map((m,i)=>[i+1,m.name,m.category||'Other',m.batch||'—',m.mfg||'—',m.expiry||'—',m.unit||'Unit',`${m.packaging||''} ${m.packagingUnit||''}`.trim(),m.qty??0,m.mrp||m.price||0,m.price||0])];
  });
  window.exportEntity=function(kind){
    const items=window.storeData()[kind]||[], label=kind==='customers'?'Customers Directory':'Suppliers Directory';
    const rows=[['S.No','Name','Mobile','Email','Address','City','State','PIN','GSTIN'],
      ...items.map((x,i)=>[i+1,x.name||'—',x.mobile||'—',x.email||'—',x.address||'—',x.city||'—',x.state||'—',x.pin||'—',x.gstin||'—'])];
    exportChoice(label,rows);
  };
  window.exportSoldItems=function(){
    const rows=[['S.No','Invoice','Date','Medicine','Customer','Qty','Rate','Amount']];
    let n=1;
    (window.storeData().sales||[]).forEach(s=>(s.items||[]).forEach(it=>rows.push([n++,s.invoice||'—',s.date||'—',it.name||'—',s.customer||'—',it.qty||0,it.price||0,(Number(it.qty)||0)*(Number(it.price)||0)])));
    exportChoice('Sold Items Directory',rows);
  };
  window.exportTransactions=function(){
    const rows=[['S.No','Type','Reference','Name','Date','Amount']];
    let n=1;
    const d=window.storeData();
    (d.sales||[]).forEach(x=>rows.push([n++,'Sale',x.invoice||'—',x.customer||'—',x.date||'—',x.amount||0]));
    (d.purchases||[]).forEach(x=>rows.push([n++,'Purchase',x.orderNo||'—',x.supplier||'—',x.date||'—',x.total||0]));
    exportChoice('Transactions Directory',rows);
  };
  window.exportLiveReport=function(){
    const d=window.storeData();
    const rows=[['S.No','Report','Amount'],
      [1,'Total Sales',(d.sales||[]).reduce((s,x)=>s+Number(x.amount||0),0)],
      [2,'Purchase Cost',(d.purchases||[]).reduce((s,x)=>s+Number(x.total||0),0)],
      [3,'Expenses',(d.expenses||[]).reduce((s,x)=>s+Number(x.amount||0),0)]];
    exportChoice('Business Report',rows);
  };

  /* Mark selected category visually and provide explicit filter labels. */
  const st=document.createElement('style');
  st.textContent=`
    #content #medicine-live-category,#content #medicine-live-filter{cursor:pointer}
    #content #medicine-live-category:focus,#content #medicine-live-filter:focus{outline:2px solid rgba(10,154,133,.2);border-color:#0a9a85}
    #content .catalog-category-badge{display:inline-block;padding:3px 7px;border-radius:999px;background:#eef5f4;font-size:10px;font-weight:700}
    #content .catalog-category-badge.selected-category{background:#fff3a3;color:#5b4b00;box-shadow:0 0 0 1px #e4c900 inset}
    #content tr.category-match{background:rgba(255,245,166,.18)}
    #content tr.low-stock-row td:nth-child(5){font-weight:800;color:#c43d49}
    #content tr.near-expiry-row td:nth-child(4){font-weight:800;color:#b26a00}
    #content .toolbar{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
    @media(max-width:700px){#content .toolbar{display:grid;grid-template-columns:minmax(0,1fr) minmax(120px,.7fr);gap:7px}#content .toolbar .search{grid-column:1/-1}#content .toolbar button{min-width:0}}
  `;
  document.head.appendChild(st);
})();
