/* Final user-request repair: export chooser, filters, modal scrolling, document verification lifecycle. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  async function api(path,options={}){
    const headers=new Headers(options.headers||{}); if(token()) headers.set('Authorization',`Bearer ${token()}`);
    if(options.body && typeof options.body!=='string') {headers.set('Content-Type','application/json');options.body=JSON.stringify(options.body)}
    const r=await fetch(path,{...options,headers}); let d={}; try{d=await r.json()}catch{}
    if(!r.ok)throw new Error(d.error||`Request failed (${r.status})`); return d;
  }

  /* Export actions: never open/print a PDF before the user chooses a format. */
  function rowsFromContent(){
    const table=$('#content table');
    if(!table)return [['Report','No data available']];
    return [...table.querySelectorAll('tr')].map(tr=>[...tr.querySelectorAll('th,td')].map(c=>c.innerText.replace(/\s+/g,' ').trim()))
      .filter(r=>r.length).map(r=>r.filter((_,i)=>i!==0 && i!==r.length-1));
  }
  function exportChooser(title,rows){
    const safeRows=rows?.length?rows:[['Report','No data available']];
    if(typeof window.exportRows==='function') return window.exportRows(`${title||'MSMS Directory'}.csv`,safeRows);
  }
  function transactionRows(){
    const d=typeof storeData==='function'?storeData():{};
    const rows=[['Type','Reference','Name','Date','Amount']];
    (d.sales||[]).forEach(x=>rows.push(['Invoice',x.invoice||'',x.customer||'',x.date||'',x.amount||0]));
    (d.purchases||[]).forEach(x=>rows.push(['Purchase Order',x.orderNo||'',x.supplier||'',x.date||'',x.total||0]));
    return rows;
  }
  window.exportLiveReport=()=>exportChooser('Transactions Directory',transactionRows());
  window.exportTransactions=()=>exportChooser('Transactions Directory',transactionRows());
  window.exportSoldItems=()=>{
    const d=storeData(),rows=[['Invoice','Date','Medicine','Customer','Qty','Rate','Amount']];
    (d.sales||[]).forEach(s=>(s.items||[]).forEach(i=>rows.push([s.invoice||'',s.date||'',i.name||'',s.customer||'',i.qty||0,i.price||0,(Number(i.qty)||0)*(Number(i.price)||0)])));
    exportChooser('Sold Items Directory',rows);
  };
  window.exportInventory=()=>{
    const rows=[['Medicine','Category','Batch No.','MFG Date','Expiry Date','Unit','Packaging Size','Packaging Unit','Quantity','MRP','Selling Rate']];
    (storeData().medicines||[]).forEach(x=>rows.push([x.name,x.category,x.batch,x.mfg,x.expiry,x.unit,x.packaging,x.packagingUnit,x.qty,x.mrp,x.price]));
    exportChooser('Inventory Directory',rows);
  };
  window.exportEntity=kind=>{
    const isCustomer=kind==='customers',label=isCustomer?'Customer':'Supplier';
    const rows=[[label,'Mobile','Email','Address','City','State','PIN Code',isCustomer?'Doctor Name':'GSTIN']];
    (storeData()[kind]||[]).forEach(x=>rows.push([x.name,x.mobile,x.email,x.address,x.city,x.state,x.pin,x[isCustomer?'doctor':'gstin']]));
    exportChooser(`${label} Directory`,rows);
  };

  /* Keep the original action functions available, but make their global export paths chooser-first. */
  const css=document.createElement('style');css.textContent=`
    html,body{overflow:auto!important;overscroll-behavior:auto!important;touch-action:auto!important}
    #account-modal{overflow:auto!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior:contain!important}
    #account-modal .account-card{max-height:calc(100dvh - 28px)!important;overflow-y:auto!important;overflow-x:hidden!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior:contain!important}
    #account-modal .history-table-wrap{overflow-x:auto!important;overflow-y:visible!important;-webkit-overflow-scrolling:touch!important}
    #account-modal .history-actions{display:flex!important;flex-wrap:nowrap!important;white-space:nowrap!important;align-items:center!important;gap:5px!important}
    #account-modal .history-actions button{flex:0 0 auto!important;white-space:nowrap!important}
    .document-notice{padding:12px 14px;border:1px solid #f0df77;background:#fffbea;border-radius:9px;color:#665b19;font-size:11px;line-height:1.55;margin-bottom:12px}
    .document-status-verified{color:#078b73!important;font-weight:800}
  `;document.head.appendChild(css);

  /* Re-open category/filter controls if an older render removed them. */
  function ensureMedicineFilters(){
    const root=$('#inventory-results'); if(!root)return;
    const toolbar=$('#inventory-search')?.closest('.toolbar'); if(!toolbar)return;
    if(!$('#inventory-category')){
      const cats=[...new Set((storeData().medicines||[]).map(x=>x.category).filter(Boolean))];
      const s=document.createElement('select');s.id='inventory-category';s.className='secondary';s.innerHTML='<option value="">All category</option>'+cats.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('');toolbar.insertBefore(s,toolbar.querySelector('button')||null);s.onchange=()=>window.renderStockResults?.();
    }
    if(!$('#inventory-filter')){
      const s=document.createElement('select');s.id='inventory-filter';s.className='secondary';s.innerHTML='<option value="">Filter</option><option value="low">Low stock</option><option value="expiry">Near expiry</option>';toolbar.insertBefore(s,toolbar.querySelector('button')||null);s.onchange=()=>window.renderStockResults?.();
    }
  }
  const originalRender=window.render;
  if(typeof originalRender==='function'){
    window.render=function(page){const r=originalRender.apply(this,arguments);setTimeout(()=>{if(page==='medicines'||page==='inventory')ensureMedicineFilters()},0);return r};
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest?.('button'); if(!b||b.closest('#account-modal'))return;
    const text=(b.innerText||'').trim().toLowerCase();
    if(text==='all categories ⌄'||text==='all categories'){
      e.preventDefault();e.stopImmediatePropagation();
      const cats=[...new Set((storeData().medicines||[]).map(x=>x.category).filter(Boolean))];
      modal('Medicine Categories','Choose a category to filter the visible medicine records.',`<label>Category<select id="category-dialog-select"><option value="">All category</option>${cats.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select></label>`,'Apply filter');
      $('#modal-save').onclick=()=>{const s=$('#inventory-category');if(s){s.value=$('#category-dialog-select').value;s.dispatchEvent(new Event('change'))}$('#account-modal').classList.add('hidden')};
    } else if(text==='filter ▾'||text==='filter'){
      e.preventDefault();e.stopImmediatePropagation();
      modal('Filter Medicines','Filter stock by the configured rules.',`<label>Filter<select id="filter-dialog-select"><option value="">All medicines</option><option value="low">Low stock</option><option value="expiry">Near expiry</option></select></label>`,'Apply filter');
      $('#modal-save').onclick=()=>{const s=$('#inventory-filter');if(s){s.value=$('#filter-dialog-select').value;s.dispatchEvent(new Event('change'))}$('#account-modal').classList.add('hidden')};
    }
  },true);

  /* Persistent documents: pending files remain while logged in, but are removed on logout unless verified. */
  const docTypes={'Drug Licence':'DRUG_LICENSE','GST Certificate':'GSTIN','Pharmacy Registration':'PHARMACY_REGISTRATION','PAN':'OWNER_ID','Other Business Documents':'OTHER'};
  const dkey=n=>n.replace(/\W/g,'');
  const max=10*1024*1024;
  async function uploadFile(file){
    const reader=new FileReader(); const data=await new Promise((res,rej)=>{reader.onload=()=>res(reader.result);reader.onerror=()=>rej(new Error('Could not read file'));reader.readAsDataURL(file)});
    return api('/api/uploads',{method:'POST',body:{fileName:file.name,mimeType:file.type,data}});
  }
  function documentMeta(){currentUser.documentsMeta=currentUser.documentsMeta||{};return currentUser.documentsMeta}
  function downloadDoc(meta){if(!meta?.url)return notify('Document file is not available');const a=document.createElement('a');a.href=String(meta.url).startsWith('/')?location.origin+meta.url:meta.url;a.download=meta.name||'document';document.body.appendChild(a);a.click();a.remove()}
  function viewDoc(meta){
    if(!meta?.url)return notify('Document file is not available');
    const src=String(meta.url).startsWith('/')?location.origin+meta.url:meta.url;
    const pdf=(meta.mime||'').toLowerCase()==='application/pdf'||/\.pdf($|\?)/i.test(meta.name||'');
    modal('Document Preview',meta.name||'Uploaded document',pdf?`<iframe src="${esc(src)}" style="width:100%;height:58vh;border:1px solid #dce7e7;border-radius:8px"></iframe><button id="preview-document-download" class="secondary" type="button">Download attachment</button>`:`<div style="min-height:300px;display:grid;place-items:center;background:#f6f9f9;border:1px solid #dce7e7;border-radius:8px"><img src="${esc(src)}" style="max-width:100%;max-height:56vh;object-fit:contain"></div><button id="preview-document-download" class="secondary" type="button" style="margin-top:10px">Download attachment</button>`,'Close');
    $('#preview-document-download').onclick=()=>downloadDoc(meta);$('#modal-save').onclick=()=>$('#account-modal').classList.add('hidden');
  }
  window.documentsModal=function(){
    const meta=documentMeta();
    const rows=Object.keys(docTypes).map(name=>{const m=meta[dkey(name)];const verified=!!m?.verified;const status=m?(verified?'Verified':'Uploaded — verification required'):'Not uploaded';return `<div class="option-row"><span><strong>${name}</strong><small class="${verified?'document-status-verified':''}">${esc(status)}${m?.name?' · '+esc(m.name):''}</small></span><span style="display:flex;gap:7px;align-items:center;flex-wrap:wrap"><label class="upload-label">Upload<input class="final-doc-upload" data-doc-name="${esc(name)}" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label>${m?`<button class="more final-doc-view" data-doc-name="${esc(name)}" type="button">View</button><button class="more final-doc-download" data-doc-name="${esc(name)}" type="button">Download</button>${verified?'<span class="status okay">Verified</span>':'<button class="primary final-doc-verify" data-doc-name="'+esc(name)+'" type="button">Verify</button>'}`:''}</span></div>`}).join('');
    modal('Documents & Verification','Upload statutory documents and verify them before logout.',`<div class="document-notice"><strong>Document rules</strong><br>Accepted formats: JPG, PNG, WEBP or PDF.<br>Maximum size: 10 MB per document.<br><strong>Verification is required.</strong> An uploaded but unverified document remains pending only while you are logged in. When you log out, pending/unverified documents are removed. Verified documents remain saved.</div>${rows}`,'Done');
    document.querySelectorAll('.final-doc-upload').forEach(input=>input.onchange=async e=>{const file=e.target.files[0],name=e.target.dataset.docName;if(!file)return;if(!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type))return notify('Only JPG, PNG, WEBP or PDF files are accepted');if(file.size>max)return notify('Document must be 10 MB or smaller');try{notify('Uploading document...');const saved=await uploadFile(file);documentMeta()[dkey(name)]={id:null,name:file.name,url:saved.fileUrl,mime:file.type,verified:false,pending:true,uploadedAt:new Date().toISOString()};saveUser({documentsMeta:currentUser.documentsMeta});notify(`${file.name} uploaded. Verify it to keep it after logout.`);documentsModal()}catch(err){notify(err.message)}});
    document.querySelectorAll('.final-doc-view').forEach(b=>b.onclick=()=>viewDoc(documentMeta()[dkey(b.dataset.docName)]));
    document.querySelectorAll('.final-doc-download').forEach(b=>b.onclick=()=>downloadDoc(documentMeta()[dkey(b.dataset.docName)]));
    document.querySelectorAll('.final-doc-verify').forEach(b=>b.onclick=async()=>{const name=b.dataset.docName,m=documentMeta()[dkey(name)];if(!m)return;try{let id=m.id;if(!id){const r=await api('/api/documents',{method:'POST',body:{documentType:docTypes[name],fileName:m.name,fileUrl:m.url,fileMimeType:m.mime}});id=r.id}await api(`/api/documents/${id}`,{method:'PATCH',body:{verificationStatus:'VERIFIED'}});documentMeta()[dkey(name)]={...m,id,verified:true,pending:false,verifiedAt:new Date().toISOString()};saveUser({documentsMeta:currentUser.documentsMeta});notify(`${name} verified`);documentsModal()}catch(err){notify(err.message)}});
    $('#modal-save').onclick=()=>$('#account-modal').classList.add('hidden');
  };
  if($('#documents'))$('#documents').onclick=window.documentsModal;

  async function cleanupPendingDocuments(){
    const meta=currentUser?.documentsMeta||{}; for(const k of Object.keys(meta)){const m=meta[k];if(m&&!m.verified){try{if(m.id)await api(`/api/documents/${m.id}`,{method:'DELETE'});if(m.url)await api('/api/uploads',{method:'DELETE',body:{fileUrl:m.url}})}catch{} delete meta[k]}}
    try{localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}'),documentsMeta:meta}))}catch{}
  }
  window.cleanupPendingDocuments=cleanupPendingDocuments;

  /* Final logout handler: clean pending docs, then revoke only this device session. */
  const logout=$('#logout');
  if(logout){logout.onclick=async e=>{e.preventDefault();e.stopImmediatePropagation();await cleanupPendingDocuments();try{await api('/api/auth/logout',{method:'POST',body:{}})}catch{}localStorage.removeItem('pragatiAuthToken');sessionStorage.removeItem('pragatiCloudSession');$('#app')?.classList.add('hidden');$('#public-home')?.classList.remove('hidden');notify('You have been logged out');setTimeout(()=>location.reload(),250)}}

  /* Profile photo must never be cleared just because a legacy placeholder name is present. */
  const oldStart=window.startApp;
  if(typeof oldStart==='function')window.startApp=function(name){oldStart.apply(this,arguments);const account=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');if(account.photo&&account.photo!==currentUser.photo){currentUser.photo=account.photo;localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...account,photo:account.photo}));updateUserUI()}};
})();
