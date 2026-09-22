/* MSMS user-requested final repair: restore bulk controls, professional same-window views,
   and chooser PDF->print behavior with orientation support. Loaded last intentionally. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const getData=()=>typeof storeData==='function'?storeData():{};
  const save=()=>{try{if(typeof saveStore==='function')saveStore(getData())}catch{}};
  const notifySafe=m=>{try{if(typeof notify==='function')notify(m)}catch{}};

  /* ---------- Same-window professional document viewer/print ---------- */
  function withPrintCss(markup,orientation){
    const o=orientation==='landscape'?'landscape':'portrait';
    const css=`<style id="msms-print-orientation">@page{size:A4 ${o};margin:10mm}html,body{margin:0} @media print{html,body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style>`;
    if(/<\/head>/i.test(markup)) return markup.replace(/<\/head>/i,css+'</head>');
    return `<!doctype html><html><head><meta charset="utf-8">${css}</head><body>${markup}</body></html>`;
  }
  function printHtml(markup,title,orientation='portrait'){
    const frame=document.createElement('iframe');
    frame.setAttribute('aria-hidden','true');
    frame.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;';
    frame.srcdoc=withPrintCss(markup,orientation);
    document.body.appendChild(frame);
    const cleanup=()=>setTimeout(()=>frame.remove(),1500);
    frame.onload=()=>{
      setTimeout(()=>{
        try{frame.contentWindow.focus();frame.contentWindow.print()}catch(e){notifySafe('Print preview could not be opened')}
        cleanup();
      },180);
    };
    /* srcdoc can be ready before onload in some Chromium builds */
    setTimeout(()=>{
      if(document.body.contains(frame)){
        try{frame.contentWindow.focus();frame.contentWindow.print()}catch{}
        cleanup();
      }
    },900);
  }

  function documentViewer(title,markup,autoPrint){
    const content=`<div class="msms-doc-toolbar">
      <label>Orientation
        <select id="msms-doc-orientation"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select>
      </label>
      <button type="button" class="secondary" id="msms-doc-print">Print</button>
    </div>
    <iframe id="msms-doc-frame" title="${esc(title)}"></iframe>`;
    modal(title,'Preview in the current window. Choose orientation before printing.','<div class="msms-document-preview">'+content+'</div>','Close');
    const frame=$('#msms-doc-frame');
    const orientation=$('#msms-doc-orientation');
    const load=()=>{
      if(!frame)return;
      frame.srcdoc=withPrintCss(markup,orientation?.value||'portrait');
    };
    load();
    $('#msms-doc-print')?.addEventListener('click',()=>{
      const o=orientation?.value||'portrait';
      if(frame){
        frame.srcdoc=withPrintCss(markup,o);
        setTimeout(()=>{try{frame.contentWindow.focus();frame.contentWindow.print()}catch{printHtml(markup,title,o)}},250);
      }else printHtml(markup,title,o);
    });
    if(autoPrint)setTimeout(()=>$('#msms-doc-print')?.click(),350);
    $('#modal-save')?.addEventListener('click',()=>$('#account-modal').classList.add('hidden'),{once:true});
  }

  window.invoiceOutput=function(mode){
    const d=getData(),sale=window.latestGeneratedSale||d.sales?.[0];
    if(!sale){notifySafe('Invoice not found');return}
    const markup=typeof professionalInvoiceMarkup==='function'?professionalInvoiceMarkup(sale):(typeof invoiceMarkup==='function'?invoiceMarkup(sale):'');
    if(!markup){notifySafe('Invoice format is not available');return}
    documentViewer('Invoice '+(sale.invoice||''),markup,mode==='print');
  };
  window.purchaseOutput=function(mode){
    const d=getData(),order=window.latestPurchase||d.purchases?.[0];
    if(!order){notifySafe('Purchase order not found');return}
    const markup=typeof professionalPurchaseMarkup==='function'?professionalPurchaseMarkup(order):(typeof purchaseMarkup==='function'?purchaseMarkup(order):'');
    if(!markup){notifySafe('Purchase order format is not available');return}
    documentViewer('Purchase Order '+(order.orderNo||''),markup,mode==='print');
  };
  window.returnOutput=function(mode){
    const entry=window.latestGeneratedReturn;
    if(!entry){notifySafe('Return invoice not found');return}
    const markup=typeof returnInvoiceMarkup==='function'?returnInvoiceMarkup(entry):'';
    if(!markup){notifySafe('Return invoice format is not available');return}
    documentViewer((entry.type==='sale'?'Sales Return ':'Purchase Return ')+(entry.returnNo||''),markup,mode==='print');
  };
  window.openSavedInvoice=function(index,mode){
    const d=getData();window.latestGeneratedSale=(d.sales||[])[Number(index)];window.invoiceOutput(mode||'preview');
  };
  window.openSavedPurchase=function(index,mode){
    const d=getData();window.latestPurchase=(d.purchases||[])[Number(index)];window.purchaseOutput(mode||'preview');
  };
  window.openSavedReturn=function(type,index,mode){
    const d=getData();
    const entries=(d.returns||[]).filter(r=>String(r.type||'').toLowerCase()===String(type).toLowerCase());
    window.latestGeneratedReturn=entries[Number(index)];
    window.returnOutput(mode||'preview');
  };
  window.msmsPrintReturn=function(index,type){window.openSavedReturn(type,index,'print')};

  /* ---------- Restore Select all / Delete selected / Delete all ---------- */
  function keyForHeading(){
    const h=($('#content h2')?.textContent||'').toLowerCase();
    if(h.includes('inventory'))return 'medicines';
    if(h.includes('medicine'))return 'medicines';
    if(h.includes('customer'))return 'customers';
    if(h.includes('supplier'))return 'suppliers';
    return null;
  }
  function recordKey(r){return String(r?.id??r?.invoice??r?.orderNo??r?.returnNo??((r?.name||'')+'::'+(r?.batch||'')));}
  function addTrash(d,type,r){
    d.trash=Array.isArray(d.trash)?d.trash:[];
    const now=Date.now();
    d.trash.unshift({id:`trash-${now}-${Math.random().toString(36).slice(2,8)}`,type,title:r?.name||r?.invoice||r?.orderNo||r?.returnNo||type,record:r,deletedAt:now,expiresAt:now+30*24*60*60*1000});
  }
  function moveBulk(kind,records,type){
    if(!records.length)return;
    const d=getData(),arr=Array.isArray(d[kind])?d[kind]:[],ids=new Set(records.map(recordKey));
    arr.forEach(r=>{if(ids.has(recordKey(r)))addTrash(d,type,r)});
    d[kind]=arr.filter(r=>!ids.has(recordKey(r)));
    save();notifySafe(`${records.length} selected record(s) moved to Trash`);
  }
  function ensureBulkControls(){
    const content=$('#content');
    if(!content)return;
    const kind=keyForHeading();
    if(!kind)return;
    const table=content.querySelector('table.selectable-table, table');
    if(!table)return;
    const boxes=[...table.querySelectorAll('tbody input[data-select]')];
    if(!boxes.length)return;
    let host=content.querySelector('[data-msms-bulk-host]') || content.querySelector('.bulk-host');
    if(!host){
      host=document.createElement('div');
      host.className='bulk-toolbar';
      host.setAttribute('data-msms-bulk-host','1');
      table.parentElement?.insertBefore(host,table);
    }
    if(host.dataset.bound==='1' && host._msmsTable===table){
      const current=[...table.querySelectorAll('tbody input[data-select]')];
      const all=host.querySelector('[data-msms-select-all]');
      const count=host.querySelector('[data-msms-count]');
      const del=host.querySelector('[data-msms-delete]');
      const n=current.filter(x=>x.checked).length;
      if(count)count.textContent=`${n} selected`;
      if(all){all.checked=current.length>0&&n===current.length;all.indeterminate=n>0&&n<current.length}
      if(del)del.disabled=n===0;
      return;
    }
    host.dataset.bound='1';
    host._msmsTable=table;
    host.innerHTML=`<label class="bulk-select-label"><input type="checkbox" data-msms-select-all> <span>Select all</span></label><span data-msms-count>0 selected</span><button type="button" class="danger" data-msms-delete disabled>Delete selected</button><button type="button" class="danger" data-msms-delete-all>Delete all</button>`;
    const all=host.querySelector('[data-msms-select-all]');
    const count=host.querySelector('[data-msms-count]');
    const del=host.querySelector('[data-msms-delete]');
    const sync=()=>{
      const current=[...table.querySelectorAll('tbody input[data-select]')],n=current.filter(x=>x.checked).length;
      if(all){all.checked=current.length>0&&n===current.length;all.indeterminate=n>0&&n<current.length}
      if(count)count.textContent=`${n} selected`;
      if(del)del.disabled=n===0;
    };
    all.onchange=()=>{table.querySelectorAll('tbody input[data-select]').forEach(x=>x.checked=all.checked);sync()};
    table.addEventListener('change',e=>{if(e.target.matches('input[data-select]'))sync()});
    del.onclick=()=>{
      const current=[...table.querySelectorAll('tbody input[data-select]:checked')];
      const ids=current.map(x=>String(x.value||x.dataset.select||''));
      const data=getData(),arr=data[kind]||[],chosen=arr.filter(r=>ids.includes(recordKey(r)));
      if(!chosen.length){notifySafe('Select at least one record');return}
      if(!confirm(`Move ${chosen.length} selected record(s) to Trash?`))return;
      moveBulk(kind,chosen,kind==='medicines'?'Medicine':kind==='customers'?'Customer':'Supplier');
      if(typeof render==='function')render(kind==='medicines'?'medicines':kind);
    };
    host.querySelector('[data-msms-delete-all]').onclick=()=>{
      const data=getData(),arr=Array.isArray(data[kind])?data[kind]:[];
      if(!arr.length){notifySafe('No records available');return}
      if(!confirm(`Move all ${arr.length} ${kind} records to Trash?`))return;
      arr.forEach(r=>addTrash(data,kind==='medicines'?'Medicine':kind==='customers'?'Customer':'Supplier',r));
      data[kind]=[];
      save();notifySafe('All records moved to Trash');
      if(typeof render==='function')render(kind==='medicines'?'medicines':kind);
    };
  }

  /* ---------- History: selection + View/Edit/Print in same window ---------- */
  function historyModal(kind){
    const sale=kind==='sales',d=getData(),arr=d[kind]||[];
    const title=sale?'Invoice bills':'Purchase orders';
    const label=sale?'Invoice bill':'Purchase order';
    modal(title,`Search, select, delete, view, edit or print ${sale?'invoice bills':'purchase orders'}.`,`<div class="msms-history-tools"><input id="msms-history-search" class="search" placeholder="Search ${sale?'invoice or customer':'order or supplier'}"><label><input type="checkbox" id="msms-history-all"> Select all</label><span id="msms-history-count">0 selected</span><button type="button" class="danger" id="msms-history-delete" disabled>Delete selected</button><button type="button" class="danger" id="msms-history-delete-all">Delete all</button></div><div id="msms-history-results" class="full-table"></div>`,'Close');
    const input=$('#msms-history-search'),root=$('#msms-history-results');
    function draw(){
      const q=(input.value||'').toLowerCase().trim();
      const items=arr.map((r,i)=>({r,i})).filter(x=>`${sale?x.r.invoice:x.r.orderNo} ${sale?x.r.customer:x.r.supplier} ${x.r.mobile||''} ${x.r.date||''}`.toLowerCase().includes(q));
      root.innerHTML=items.length?`<table class="table selectable-table"><thead><tr><th></th><th>${sale?'INVOICE':'ORDER'}</th><th>${sale?'CUSTOMER':'SUPPLIER'}</th><th>DATE</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${items.map(x=>`<tr><td><input type="checkbox" data-hidx="${x.i}"></td><td><strong>${esc(sale?x.r.invoice:x.r.orderNo)}</strong></td><td>${esc(sale?x.r.customer:x.r.supplier)}</td><td>${esc(x.r.date||'—')}</td><td>${typeof money==='function'?money(sale?x.r.amount:x.r.total):'₹'+Number(sale?x.r.amount:x.r.total||0).toLocaleString('en-IN')}</td><td><button type="button" class="more" onclick="openSaved${sale?'Invoice':'Purchase'}(${x.i},'preview')">View</button> <button type="button" class="more" onclick="editSaved${sale?'Invoice':'Purchase'}(${x.i})">Edit</button> <button type="button" class="more" onclick="openSaved${sale?'Invoice':'Purchase'}(${x.i},'print')">Print</button></td></tr>`).join('')}</tbody></table>`:'<div class="empty">No matching records found.</div>';
      sync();
    }
    function sync(){
      const checks=[...root.querySelectorAll('input[data-hidx]')],n=checks.filter(x=>x.checked).length;
      $('#msms-history-count').textContent=`${n} selected`;
      $('#msms-history-delete').disabled=n===0;
      const all=$('#msms-history-all');all.checked=checks.length>0&&n===checks.length;all.indeterminate=n>0&&n<checks.length;
    }
    $('#msms-history-all').onchange=e=>{root.querySelectorAll('input[data-hidx]').forEach(x=>x.checked=e.target.checked);sync()};
    root.addEventListener('change',e=>{if(e.target.matches('input[data-hidx]'))sync()});
    $('#msms-history-delete').onclick=()=>{
      const idx=[...root.querySelectorAll('input[data-hidx]:checked')].map(x=>Number(x.dataset.hidx)).sort((a,b)=>b-a);
      if(!idx.length)return;
      if(!confirm(`Move ${idx.length} selected ${label.toLowerCase()} records to Trash?`))return;
      const data=getData(),items=data[kind]||[];idx.forEach(i=>{const r=items[i];if(r)addTrash(data,label,r)});idx.forEach(i=>items.splice(i,1));save();notifySafe(`${idx.length} selected record(s) moved to Trash`);draw();
    };
    $('#msms-history-delete-all').onclick=()=>{
      const data=getData(),items=data[kind]||[];
      if(!items.length){notifySafe('No records available');return}
      if(!confirm(`Move all ${items.length} ${label.toLowerCase()} records to Trash?`))return;
      items.forEach(r=>addTrash(data,label,r));data[kind]=[];save();notifySafe('All records moved to Trash');$('#account-modal').classList.add('hidden');
    };
    input.oninput=draw;draw();
  }
  window.invoiceHistory=()=>historyModal('sales');
  window.purchaseHistory=()=>historyModal('purchases');

  /* ---------- Returns: selection + View/Edit/Print ---------- */
  function returnsHistory(type){
    const d=getData(),all=d.returns||[],label=type==='sale'?'Sales return':'Purchase return';
    modal(`${label}s`,`Search, select, delete, view, edit or print return invoices.`,`<div class="msms-history-tools"><input id="msms-return-search" class="search" placeholder="Search return number, reference or medicine"><label><input type="checkbox" id="msms-return-all"> Select all</label><span id="msms-return-count">0 selected</span><button type="button" class="danger" id="msms-return-delete" disabled>Delete selected</button><button type="button" class="danger" id="msms-return-delete-all">Delete all</button></div><div id="msms-return-results" class="full-table"></div>`,'Close');
    const input=$('#msms-return-search'),root=$('#msms-return-results');
    function draw(){
      const items=all.map((r,i)=>({r,i})).filter(x=>String(x.r.type||'').toLowerCase()===type).filter(x=>`${x.r.returnNo||''} ${x.r.reference||''} ${x.r.medicine||''} ${x.r.date||''}`.toLowerCase().includes((input.value||'').toLowerCase().trim()));
      root.innerHTML=items.length?`<table class="table selectable-table"><thead><tr><th></th><th>RETURN NO.</th><th>REFERENCE</th><th>MEDICINE</th><th>QTY</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${items.map(x=>`<tr><td><input type="checkbox" data-ridx="${x.i}"></td><td>${esc(x.r.returnNo||'—')}</td><td>${esc(x.r.reference||'—')}</td><td>${esc(x.r.medicine||x.r.items?.[0]?.name||'—')}</td><td>${esc(x.r.qty??x.r.items?.reduce((s,i)=>s+(Number(i.qty)||0),0)??0)}</td><td>${typeof money==='function'?money(x.r.amount||0):'₹'+Number(x.r.amount||0).toLocaleString('en-IN')}</td><td><button type="button" class="more" onclick="openSavedReturn('${type}',${x.i},'preview')">View</button> <button type="button" class="more" onclick="msmsEditReturn(${x.i},'${type}')">Edit</button> <button type="button" class="more" onclick="openSavedReturn('${type}',${x.i},'print')">Print</button></td></tr>`).join('')}</tbody></table>`:'<div class="empty">No return records found.</div>';
      sync();
    }
    function sync(){const c=[...root.querySelectorAll('input[data-ridx]')],n=c.filter(x=>x.checked).length;$('#msms-return-count').textContent=`${n} selected`;$('#msms-return-delete').disabled=n===0;const a=$('#msms-return-all');a.checked=c.length>0&&n===c.length;a.indeterminate=n>0&&n<c.length}
    $('#msms-return-all').onchange=e=>{root.querySelectorAll('input[data-ridx]').forEach(x=>x.checked=e.target.checked);sync()};
    root.addEventListener('change',e=>{if(e.target.matches('input[data-ridx]'))sync()});
    $('#msms-return-delete').onclick=()=>{
      const idx=[...root.querySelectorAll('input[data-ridx]:checked')].map(x=>Number(x.dataset.ridx)).sort((a,b)=>b-a);
      if(!idx.length)return;
      if(!confirm(`Move ${idx.length} selected ${label.toLowerCase()} records to Trash?`))return;
      const data=getData(),items=data.returns||[];idx.forEach(i=>{const r=items[i];if(r)addTrash(data,'Return invoice',r)});idx.forEach(i=>items.splice(i,1));save();notifySafe(`${idx.length} selected return(s) moved to Trash`);draw();
    };
    $('#msms-return-delete-all').onclick=()=>{
      const data=getData(),items=data.returns||[],chosen=items.filter(r=>String(r.type||'').toLowerCase()===type);
      if(!chosen.length){notifySafe('No records available');return}
      if(!confirm(`Move all ${chosen.length} ${label.toLowerCase()} records to Trash?`))return;
      chosen.forEach(r=>addTrash(data,'Return invoice',r));data.returns=items.filter(r=>String(r.type||'').toLowerCase()!==type);save();notifySafe('All records moved to Trash');$('#account-modal').classList.add('hidden');
    };
    input.oninput=draw;draw();
  }
  window.viewMultiReturns=returnsHistory;
  window.viewReturns=returnsHistory;

  /* ---------- Export chooser: CSV / PDF download. PDF opens print dialog, no auto tab. ---------- */
  function collectRows(){
    const table=$('#content table:not([style*="display:none"])')||$('#content table');
    if(!table)return [['Report','No data available']];
    return [...table.querySelectorAll('tr')].map(tr=>[...tr.querySelectorAll('th,td')].map(c=>c.innerText.replace(/\s+/g,' ').trim()));
  }
  function csvText(rows){return '\uFEFF'+rows.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\r\n')}
  function reportMarkup(rows,title){
    const shop=esc(window.currentUser?.shop||'Pragati Medical Store');
    const address=esc([window.currentUser?.address,window.currentUser?.city,window.currentUser?.state,window.currentUser?.pin].filter(Boolean).join(', '));
    const bodyRows=rows.slice(1).map(r=>`<tr>${r.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('');
    const head=rows[0]||[];
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:A4 portrait;margin:12mm}*{box-sizing:border-box}body{margin:0;font:11px Arial,sans-serif;color:#173b38}.sheet{border:1px solid #b9d9d1;border-radius:4px;overflow:hidden}.head{padding:18px 20px;background:#0b7769;color:#fff;display:flex;justify-content:space-between}.head h1{margin:0;font-size:23px}.head p{margin:5px 0 0;font-size:10px}.report{font-weight:800;font-size:18px;text-align:right}.meta{padding:8px 12px;background:#eef8f5;border-bottom:1px solid #cfe2dd}.meta b{margin-right:6px}table{width:100%;border-collapse:collapse}th,td{padding:7px 6px;border:1px solid #cfe2dd;text-align:left;vertical-align:top;word-break:break-word}th{background:#e1f3ee;color:#075d51;font-size:10px;text-transform:uppercase}footer{padding:10px 12px;color:#56726d;font-size:10px;border-top:1px solid #cfe2dd}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body><main class="sheet"><header class="head"><div><h1>${shop}</h1><p>${address}</p></div><div class="report">${esc(title)}</div></header><div class="meta"><b>Generated:</b>${esc(new Date().toLocaleString('en-IN'))}</div><table><thead><tr>${head.map(v=>`<th>${esc(v)}</th>`).join('')}</tr></thead><tbody>${bodyRows}</tbody></table><footer>Computer generated report · ${shop}</footer></main></body></html>`;
  }
  function exportDialog(rows,title){
    const base=(title||'MSMS Report').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'msms-report';
    modal('Export','Choose what you want to do. No file opens or prints until you select an option.',`<div class="export-choice-list">
      <button type="button" class="export-choice" id="msms-csv-download"><span>📊</span><span><strong>CSV download</strong><small>Download the current table as CSV.</small></span><b>↓</b></button>
      <button type="button" class="export-choice" id="msms-pdf-download"><span>📄</span><span><strong>PDF download</strong><small>Opens the print dialog. Choose Portrait/Landscape and Save as PDF or your printer.</small></span><b>🖨</b></button>
    </div>`,'Close');
    $('#msms-csv-download').onclick=()=>{
      const blob=new Blob([csvText(rows)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download=base+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);
      $('#account-modal').classList.add('hidden');notifySafe('CSV downloaded');
    };
    $('#msms-pdf-download').onclick=()=>{
      const markup=reportMarkup(rows,title);
      $('#account-modal').classList.add('hidden');
      printHtml(markup,title,'portrait');
    };
  }
  window.exportRows=function(filename,rows){
    const title=(filename||$('#content h2')?.textContent||'MSMS Report').replace(/\.[^.]+$/,'').replace(/[-_]/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
    exportDialog(rows||collectRows(),title);
  };
  window.showUnifiedExportChooser=(rows,title)=>exportDialog(rows||collectRows(),title||$('#content h2')?.textContent||'MSMS Report');

  /* ---------- Repair any older export chooser that loaded before this patch ---------- */
  function currentExportRows(){
    const table=$('#content table:not([style*="display:none"])')||$('#content table');
    if(!table)return [['Report','No data available']];
    return [...table.querySelectorAll('tr')].map(tr=>[...tr.querySelectorAll('th,td')].map(c=>c.innerText.replace(/\s+/g,' ').trim()));
  }
  function currentExportTitle(){
    return ($('#content h2')?.textContent||'MSMS Report').trim();
  }
  function repairExportModal(){
    const root=$('#account-modal-content');
    if(!root)return;
    const pdf=root.querySelector('#v5-export-pdf,#final-export-pdf');
    const csv=root.querySelector('#v5-export-csv,#final-export-csv');
    if(!pdf&&!csv)return;
    if(csv && csv.dataset.msmsExportRepair!=='1'){
      csv.dataset.msmsExportRepair='1';
      const label=csv.querySelector('strong'); if(label)label.textContent='CSV download';
      csv.onclick=()=>{
        const rows=currentExportRows(),base=currentExportTitle().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'msms-report';
        const blob=new Blob([csvText(rows)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
        a.href=url;a.download=base+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);
        $('#account-modal')?.classList.add('hidden');notifySafe('CSV downloaded');
      };
    }
    if(pdf && pdf.dataset.msmsExportRepair!=='1'){
      pdf.dataset.msmsExportRepair='1';
      const label=pdf.querySelector('strong'); if(label)label.textContent='PDF download';
      const small=pdf.querySelector('small'); if(small)small.textContent='Open print dialog; choose Portrait or Landscape, then print or Save as PDF.';
      pdf.onclick=()=>{const rows=currentExportRows(),title=currentExportTitle();$('#account-modal')?.classList.add('hidden');printHtml(reportMarkup(rows,title),title,'portrait')};
    }
  }
  const exportModalObserver={disconnect(){}};  /* Export modal is repaired immediately after opening; no body observer. */
  setTimeout(repairExportModal,100);

  /* ---------- Ensure controls survive every re-render ---------- */
  function ensureAll(){
    ensureBulkControls();
  }
  const renderWrap=window.render;
  if(typeof renderWrap==='function'&&!window.__msmsFinalRepairRenderWrapped){
    window.__msmsFinalRepairRenderWrapped=true;
    window.render=function(){
      const out=renderWrap.apply(this,arguments);
      setTimeout(ensureAll,20);
      return out;
    };
  }
  document.addEventListener('click',e=>{
    if(e.target.closest?.('#msms-export-pdf-preview,#msms-ultimate-document-viewer')) return;
    const b=e.target.closest?.('[data-export-current]');
    if(b){e.preventDefault();e.stopImmediatePropagation();exportDialog(collectRows(),$('#content h2')?.textContent?.trim()||'MSMS Directory')}
  },true);
  setTimeout(ensureAll,80);
  const mo={disconnect(){}}; /* Bulk controls are restored by render hooks. */

  const style=document.createElement('style');
  style.textContent=`.msms-history-tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 0;margin-bottom:10px;border-bottom:1px solid #e4ecea}.msms-history-tools .search{flex:1;min-width:210px}.msms-history-tools label{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700}.msms-history-tools span{font-size:11px;color:#71858c}.msms-document-preview{background:#f4f7f6;border:1px solid #dce9e6;border-radius:10px;padding:10px}.msms-document-preview .msms-doc-toolbar{display:flex;justify-content:flex-end;align-items:center;gap:10px;margin-bottom:10px}.msms-document-preview .msms-doc-toolbar label{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700}.msms-document-preview iframe{width:100%;height:68vh;min-height:520px;border:1px solid #dce7e7;border-radius:8px;background:#fff}.bulk-select-label{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700}.bulk-toolbar[data-msms-bulk-host]{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 0;margin-bottom:8px;border-bottom:1px solid #e4ecea}.bulk-toolbar[data-msms-bulk-host] [data-msms-count]{font-size:11px;color:#71858c;margin-right:auto}.bulk-toolbar[data-msms-bulk-host] button[disabled]{opacity:.45;cursor:not-allowed}.export-choice-list{display:grid;gap:10px}.export-choice{width:100%;display:flex;align-items:center;gap:12px;padding:15px;border:1px solid #dce9e6;border-radius:10px;background:#fff;text-align:left;cursor:pointer}.export-choice:hover{border-color:#0a9a85;background:#f5fbf9}.export-choice span:nth-child(2){flex:1}.export-choice strong{display:block;color:#173f4b;font-size:14px}.export-choice small{display:block;color:#71858c;margin-top:3px}`;
  document.head.appendChild(style);
})();