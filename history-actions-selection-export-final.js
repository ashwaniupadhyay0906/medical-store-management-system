/* Final history/bulk-selection/scroll/export repair. Loaded last so it owns these interactions. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>\"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','\\':'&#92;','"':'&quot;'}[m]));
  const data=()=>storeData();
  const moneySafe=v=>typeof money==='function'?money(Number(v)||0):`₹${Number(v||0).toLocaleString('en-IN')}`;
  const titleFor=key=>({medicines:'Medicines Directory',inventory:'Inventory Directory',customers:'Customers Directory',suppliers:'Suppliers Directory',sales:'Invoice Bills',purchases:'Purchase Orders',returns:'Returns Directory'})[key]||'MSMS Directory';

  function addTrash(d,type,record,title){
    d.trash=Array.isArray(d.trash)?d.trash:[];
    const now=Date.now();
    d.trash.unshift({id:`trash-${now}-${Math.random().toString(36).slice(2,9)}`,type,title:title||record.name||record.invoice||record.orderNo||record.returnNo||type,record,deletedAt:now,expiresAt:now+30*24*60*60*1000});
  }
  function moveToTrash(key,records,type){
    if(!records.length)return;
    const d=data(),ids=new Set(records.map(r=>String(r.id??r.invoice??r.orderNo??r.returnNo)));
    d[key]=Array.isArray(d[key])?d[key]:[];
    records.forEach(r=>addTrash(d,type,r,r.name||r.invoice||r.orderNo||r.returnNo||type));
    d[key]=d[key].filter(r=>!ids.has(String(r.id??r.invoice??r.orderNo??r.returnNo)));
    saveStore(d);
  }
  function recordKey(r){return String(r.id??r.invoice??r.orderNo??r.returnNo)}
  function scopeFor(host){return host?.closest('.account-card,.panel')||host?.parentElement||document}
  function boxesFor(host){return [...scopeFor(host).querySelectorAll('input[data-select]')];}
  function updateBulk(host){
    if(!host)return;
    const boxes=boxesFor(host), checked=boxes.filter(b=>b.checked), all=host.querySelector('[data-select-all]'), count=host.querySelector('.bulk-count'), del=host.querySelector('.bulk-delete');
    if(all){all.checked=boxes.length>0&&checked.length===boxes.length;all.indeterminate=checked.length>0&&checked.length<boxes.length}
    if(count)count.textContent=`${checked.length} selected`;
    if(del){del.disabled=!checked.length;del.classList.toggle('bulk-enabled',checked.length>0)}
    host.querySelectorAll('.bulk-restore').forEach(b=>{b.disabled=!checked.length;b.classList.toggle('bulk-enabled',checked.length>0)});
  }
  function hostKind(host){return host?.dataset?.bulk||''}
  function getCollection(kind){
    const d=data();
    if(kind==='history')return null;
    if(kind==='returns')return d.returns||[];
    if(kind==='trash')return d.trash||[];
    return d[kind]||[];
  }
  function doDelete(kind,ids,all){
    const d=data();
    if(kind==='trash'){
      const arr=d.trash||[];const chosen=all?arr:arr.filter(r=>ids.includes(recordKey(r)));
      if(!chosen.length)return;
      if(!confirm(`Permanently delete ${chosen.length} record${chosen.length===1?'':'s'}? This cannot be undone.`))return;
      const set=new Set(chosen.map(recordKey));d.trash=arr.filter(r=>!set.has(recordKey(r)));saveStore(d);renderTrash();notify(`${chosen.length} record(s) permanently deleted`);return;
    }
    if(kind==='history')return;
    const arr=d[kind]||[];const chosen=all?arr:arr.filter(r=>ids.includes(recordKey(r)));if(!chosen.length){notify('No records selected');return}
    if(!confirm(`Move ${chosen.length} record${chosen.length===1?'':'s'} to Trash?`))return;
    const type={medicines:'Medicine',inventory:'Medicine',customers:'Customer',suppliers:'Supplier',returns:'Return invoice',sales:'Invoice',purchases:'Purchase order'}[kind]||kind;
    moveToTrash(kind==='inventory'?'medicines':kind,chosen,type);
    const page=kind==='sales'||kind==='purchases'?'dashboard':kind==='returns'?'returns':kind==='inventory'?'inventory':kind;
    if(typeof render==='function')render(page);notify(`${chosen.length} record(s) moved to Trash`);
  }
  function doRestore(ids,all){
    const d=data(),arr=d.trash||[],chosen=all?arr:arr.filter(r=>ids.includes(String(r.id)));if(!chosen.length)return;
    const map={Medicine:'medicines',Customer:'customers',Supplier:'suppliers',Invoice:'sales','Purchase order':'purchases','Return invoice':'returns',Expense:'expenses'};
    chosen.forEach(e=>{const key=map[e.type];if(key){d[key]=Array.isArray(d[key])?d[key]:[];d[key].unshift(e.record)}});
    const set=new Set(chosen.map(e=>String(e.id)));d.trash=arr.filter(e=>!set.has(String(e.id)));saveStore(d);render('trash');notify(`${chosen.length} record(s) restored`);
  }

  /* Delegated bulk controls: fixes the old toolbar/table sibling-scope bug. */
  document.addEventListener('change',e=>{
    const all=e.target.closest?.('[data-select-all]');
    if(all){const host=all.closest('.bulk-host');if(host){boxesFor(host).forEach(b=>b.checked=all.checked);updateBulk(host)}}
    if(e.target.matches?.('input[data-select]')){const host=e.target.closest('.panel,.account-card')?.querySelector('.bulk-host');if(host)updateBulk(host)}
  },true);
  document.addEventListener('click',e=>{
    if(e.target.closest?.('#msms-export-pdf-preview,#msms-ultimate-document-viewer')) return;
    const b=e.target.closest?.('.bulk-delete,.bulk-delete-all,.bulk-restore');if(!b)return;
    const host=b.closest('.bulk-host');if(!host)return;
    e.preventDefault();e.stopImmediatePropagation();
    const kind=hostKind(host), boxes=boxesFor(host), ids=boxes.filter(x=>x.checked).map(x=>String(x.value||x.dataset.select||''));
    if(b.classList.contains('bulk-restore')){doRestore(ids,false);return}
    if(b.classList.contains('bulk-delete-all')){doDelete(kind,[],true);return}
    doDelete(kind,ids,false);
  },true);

  function actionButtons(type,index){
    const name=type==='invoice'?'Invoice':'Purchase';
    return `<div class="history-actions"><button type="button" class="more" onclick="openSaved${name}(${index},'preview')">View</button><button type="button" class="more" onclick="editSaved${name}(${index})">Edit</button><button type="button" class="more" onclick="openSaved${name}(${index},'print')">Print</button></div>`;
  }
  function history(kind){
    const invoice=kind==='invoice',key=invoice?'sales':'purchases',title=invoice?'Invoice bills':'Purchase orders',prefix=invoice?'invoice':'purchase';
    modal(title,'View, edit, print, select and manage saved records.',`<div class="history-toolbar"><input id="${prefix}-history-search" placeholder="Search ${invoice?'invoice or customer':'order or supplier'}"><div class="bulk-host" data-bulk="${key}"><label class="bulk-select-all"><input type="checkbox" data-select-all> Select all</label><span class="bulk-count">0 selected</span><button type="button" class="danger bulk-delete" disabled>Delete selected</button><button type="button" class="danger bulk-delete-all">Delete all</button></div></div><div id="${prefix}-history-results" class="full-table history-table-wrap" style="margin-top:12px"></div>`,'');
    const input=$(`#${prefix}-history-search`),root=$(`#${prefix}-history-results`);
    const draw=()=>{const q=(input?.value||'').toLowerCase(),items=(data()[key]||[]).filter(x=>`${invoice?x.invoice:x.orderNo} ${invoice?x.customer:x.supplier}`.toLowerCase().includes(q));root.innerHTML=items.length?`<table class="table selectable-table"><thead><tr><th></th><th>${invoice?'INVOICE':'ORDER'}</th><th>${invoice?'CUSTOMER':'SUPPLIER'}</th><th>DATE</th><th>PAYMENT</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${items.map(x=>{const idx=(data()[key]||[]).indexOf(x);return `<tr><td><input type="checkbox" data-select value="${esc(recordKey(x))}"></td><td><strong>${esc(invoice?x.invoice:x.orderNo)}</strong></td><td>${esc(invoice?x.customer:x.supplier)}</td><td>${esc(x.date||'—')}</td><td>${esc(x.payment||'—')}</td><td>${moneySafe(invoice?x.amount:x.total)}</td><td>${actionButtons(kind,idx)}</td></tr>`}).join('')}</tbody></table>`:'<div class="empty">No record found.</div>';const host=$('.bulk-host');updateBulk(host)};
    input.oninput=draw;draw();
  }
  window.invoiceHistory=()=>history('invoice');
  window.purchaseHistory=()=>history('purchase');

  function editReturn(type,index){
    const items=(data().returns||[]).filter(x=>x.type===type),entry=items[index];if(!entry)return;
    modal(`Edit ${esc(entry.returnNo||'Return')}`,'Update return reason and returned quantities.',`<label>Reason<input id="edit-return-reason" value="${esc(entry.reason||'')}"></label><div class="full-table"><table class="table"><thead><tr><th>Medicine</th><th>Batch</th><th>Qty</th><th>Rate</th></tr></thead><tbody>${(entry.items||[]).map((x,i)=>`<tr><td>${esc(x.name)}</td><td>${esc(x.batch||'—')}</td><td><input type="number" min="1" data-return-edit="${i}" value="${Number(x.qty)||1}"></td><td>${moneySafe(x.price||x.purchaseRate)}</td></tr>`).join('')}</tbody></table></div>`,'Save changes');
    $('#modal-save').onclick=()=>{const d=data(),target=(d.returns||[]).find(x=>x===entry||String(x.returnNo)===String(entry.returnNo));if(!target)return;target.reason=$('#edit-return-reason').value.trim();let total=0;(target.items||[]).forEach((x,i)=>{const q=Math.max(1,Number(document.querySelector(`[data-return-edit="${i}"]`)?.value)||1);x.qty=q;x.amount=q*Number(x.price||x.purchaseRate||0);total+=x.amount});target.amount=total;target.revisedAmount=Math.max(0,Number(target.originalAmount||0)-total);saveStore(d);$('#account-modal').classList.add('hidden');notify('Return updated');viewReturns(kind)};
  }
  window.editSavedReturn=editReturn;
  function returnsHistory(type){
    const label=type==='sale'?'Sales return':'Purchase return',items=()=>((data().returns||[]).filter(x=>x.type===type));
    modal(`${label}s`,'View, edit, print and manage return records.',`<div class="history-toolbar"><input id="return-history-search" placeholder="Search return number or reference"><div class="bulk-host" data-bulk="returns"><label><input type="checkbox" data-select-all> Select all</label><span class="bulk-count">0 selected</span><button type="button" class="danger bulk-delete" disabled>Delete selected</button><button type="button" class="danger bulk-delete-all">Delete all</button></div></div><div id="return-history-results" class="full-table history-table-wrap" style="margin-top:12px"></div>`,'');
    const input=$('#return-history-search'),root=$('#return-history-results');
    const draw=()=>{const q=(input?.value||'').toLowerCase(),arr=items().filter(x=>`${x.returnNo||''} ${x.reference||''} ${x.customer||''} ${x.supplier||''}`.toLowerCase().includes(q));root.innerHTML=arr.length?`<table class="table selectable-table"><thead><tr><th></th><th>RETURN NO.</th><th>REFERENCE</th><th>PARTY</th><th>DATE</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${arr.map(x=>{const idx=items().indexOf(x);return `<tr><td><input type="checkbox" data-select value="${esc(recordKey(x))}"></td><td><strong>${esc(x.returnNo||'—')}</strong></td><td>${esc(x.reference||'—')}</td><td>${esc(type==='sale'?x.customer:x.supplier||'—')}</td><td>${esc(x.date||'—')}</td><td>${moneySafe(x.amount)}</td><td><div class="history-actions"><button type="button" class="more" onclick="openSavedReturn('${type}',${idx},'preview')">View</button><button type="button" class="more" onclick="editSavedReturn('${type}',${idx})">Edit</button><button type="button" class="more" onclick="openSavedReturn('${type}',${idx},'print')">Print</button></div></td></tr>`}).join('')}</tbody></table>`:'<div class="empty">No return record found.</div>';updateBulk($('.bulk-host'))};
    input.oninput=draw;draw();
  }
  window.viewMultiReturns=returnsHistory;

  /* Scrolling is handled by universal-touchpad-scroll.js. Do not install a second global wheel handler here. */

  /* Professional CSV + styled Excel-compatible XLS + PDF with bold yellow headers. */
  function csv(rows){return '\uFEFF'+rows.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\r\n')}
  function dl(content,name,type){const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)}
  function xls(rows,title){const shop=currentUser?.shop||'Pragati Medical Store',addr=[currentUser?.address,currentUser?.city,currentUser?.state,currentUser?.pin].filter(Boolean).join(', ');return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial}.shop{font-size:20px;font-weight:bold}.title{font-size:16px;font-weight:bold}.head{font-weight:bold;background:#fff200}.tbl{border-collapse:collapse;width:100%}.tbl th,.tbl td{border:1px solid #999;padding:7px}.meta{color:#555}</style></head><body><div class="shop">${esc(shop)}</div><div class="meta">${esc(addr)}</div><div class="title">${esc(titleFor(title))}</div><br><table class="tbl"><thead>${rows.length?`<tr>${rows[0].map(v=>`<th class="head">${esc(v)}</th>`).join('')}</tr>`:''}</thead><tbody>${rows.slice(1).map(r=>`<tr>${r.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`}
  function pdfText(v){return String(v??'').replace(/₹/g,'Rs.').replace(/[^\x20-\x7E]/g,' ').replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)')}
  function makePdf(rows,title){
    const shop=currentUser?.shop||'Pragati Medical Store',addr=[currentUser?.address,currentUser?.city,currentUser?.state,currentUser?.pin].filter(Boolean).join(', ')||'Address not set',report=titleFor(title);
    const clean=(rows||[]).map(r=>r.map(v=>String(v??''))); if(!clean.length)clean.push(['No data available']);
    const cols=Math.max(1,...clean.map(r=>r.length));
    const widths=Array.from({length:cols},(_,c)=>Math.max(52,Math.min(120,Math.max(...clean.map(r=>(r[c]||'').length))*4+16)));
    const total=widths.reduce((a,b)=>a+b,0), maxW=515, scale=Math.min(1,maxW/total), w=widths.map(x=>x*scale), tableW=w.reduce((a,b)=>a+b,0);
    const pageW=595,pageH=842,left=40,top=48,rowH=19,headerH=24,bottom=44;
    const usable=pageH-top-bottom-88; const rowsPerPage=Math.max(8,Math.floor((usable-headerH)/rowH));
    const header=clean[0]||[], body=clean.slice(1), chunks=[]; for(let i=0;i<body.length;i+=rowsPerPage)chunks.push(body.slice(i,i+rowsPerPage)); if(!chunks.length)chunks.push([]);
    const objs=[];objs[1]='<< /Type /Catalog /Pages 2 0 R >>';objs[3]='<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';objs[4]='<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';let obj=5,pageRefs=[];
    chunks.forEach(chunk=>{
      const pageObj=obj++,contentObj=obj++;pageRefs.push(pageObj);let y=pageH-top;
      const c=['BT','/F2 16 Tf',`${left} ${y} Td`,`(${pdfText(shop)}) Tj`,'/F1 9 Tf','0 -15 Td',`(${pdfText(addr)}) Tj`,'/F2 12 Tf','0 -20 Td',`(${pdfText(report)}) Tj`,'/F1 8 Tf','0 -14 Td',`(Generated: ${pdfText(new Date().toLocaleString('en-IN'))}) Tj`,'ET'];
      y-=72;
      // Header fill + complete row/column grid.
      c.push('q','0.99 0.95 0.0 rg',`${left} ${y-headerH} ${tableW} ${headerH} re f`,'Q','q','0.45 G','0.6 w');
      c.push(`${left} ${y-headerH} ${tableW} ${headerH} re S`);let x=left;w.forEach(cw=>{x+=cw;c.push(`${x} ${y-headerH} m ${x} ${y} l S`)});c.push('Q');
      c.push('BT','/F2 7 Tf');x=left;header.forEach((cell,i)=>{c.push(`${x+4} ${y-15} Td`,`(${pdfText(cell).slice(0,42)}) Tj`,`${-(x+4)} 0 Td`);x+=w[i]||w[w.length-1]});c.push('ET');y-=headerH;
      chunk.forEach(row=>{c.push('q','0.65 G','0.45 w',`${left} ${y-rowH} ${tableW} ${rowH} re S`);x=left;w.forEach(cw=>{x+=cw;c.push(`${x} ${y-rowH} m ${x} ${y} l S`)});c.push('Q','BT','/F1 7 Tf');x=left;row.forEach((cell,i)=>{c.push(`${x+4} ${y-13} Td`,`(${pdfText(cell).slice(0,42)}) Tj`,`${-(x+4)} 0 Td`);x+=w[i]||w[w.length-1]});c.push('ET');y-=rowH});
      c.push('BT','/F1 7 Tf',`${left} ${bottom-12} Td`,`(Computer generated report - ${pdfText(shop)}) Tj`,'ET');
      const stream=c.join('\n');objs[contentObj]=`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;objs[pageObj]=`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObj} 0 R >>`;
    });
    objs[2]=`<< /Type /Pages /Kids [${pageRefs.map(x=>x+' 0 R').join(' ')}] /Count ${pageRefs.length} >>`;
    let pdf='%PDF-1.4\n',offs=[0];for(let i=1;i<objs.length;i++){if(!objs[i])continue;offs[i]=pdf.length;pdf+=`${i} 0 obj\n${objs[i]}\nendobj\n`}const xref=pdf.length;pdf+=`xref\n0 ${objs.length}\n0000000000 65535 f \n`;for(let i=1;i<objs.length;i++)pdf+=offs[i]!==undefined?String(offs[i]).padStart(10,'0')+' 00000 n \n':'0000000000 00000 f \n';pdf+=`trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;return pdf;
  }
  window.exportRows=function(filename,rows){const title=(filename||'MSMS Report').replace(/\.[^.]+$/,'').replace(/[-_]/g,' ').replace(/\b\w/g,c=>c.toUpperCase());rows=rows&&rows.length?rows:[['Report'],'No data available'];modal('Export Report','Choose CSV/Excel or a professional PDF.',`<div class="export-choice-list"><button type="button" class="export-choice" id="final-xls"><span>📊</span><span><strong>CSV + Excel</strong><small>CSV plus formatted Excel-compatible file with bold yellow headings.</small></span><b>↓</b></button><button type="button" class="export-choice" id="final-pdf"><span>📄</span><span><strong>Professional PDF</strong><small>Shop name, address, directory title and row/column table.</small></span><b>↓</b></button></div>`,'');$('#final-xls').onclick=()=>{const base=title.toLowerCase().replace(/[^a-z0-9]+/g,'-');dl(csv(rows),base+'.csv','text/csv;charset=utf-8');dl(xls(rows,title),base+'.xls','application/vnd.ms-excel');$('#account-modal').classList.add('hidden');notify('CSV and Excel files downloaded')};$('#final-pdf').onclick=()=>{const base=title.toLowerCase().replace(/[^a-z0-9]+/g,'-');dl(makePdf(rows,title),base+'.pdf','application/pdf');$('#account-modal').classList.add('hidden');notify('Professional PDF downloaded')}};
  document.addEventListener('click',e=>{const b=e.target.closest?.('[data-export-current]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();const table=b.closest('#content')?.querySelector('table');const rows=table?[...table.querySelectorAll('tr')].map(tr=>[...tr.querySelectorAll('th,td')].map(c=>c.innerText.replace(/\s+/g,' ').trim()).filter((_,i)=>i!==0&&i!==tr.querySelectorAll('th,td').length-1)):[];window.exportRows((document.querySelector('#content h2')?.innerText||'MSMS Directory')+'.csv',rows)},true);
  window.__msmsHistoryFinal=true;
})();
