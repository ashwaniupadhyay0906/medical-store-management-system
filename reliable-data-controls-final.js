/* MSMS final reliable data controls
   Loaded LAST. Uses existing storeData/saveStore and never creates dummy records. */
(function(){
'use strict';
const $=s=>document.querySelector(s);
const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const data=()=>typeof storeData==='function'?storeData():{};
const safeText=v=>String(v??'');
function highlight(v,q){
  const s=safeText(v);
  if(!q) return esc(s);
  const re=new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'ig');
  let out='',last=0,m;
  while((m=re.exec(s))){
    out+=esc(s.slice(last,m.index))+'<mark class="msms-search-hit">'+esc(m[0])+'</mark>';
    last=m.index+m[0].length;
  }
  return out+esc(s.slice(last));
}
function key(r){return String(r?.id??r?.invoice??r?.orderNo??r?.returnNo??((r?.name||'')+'::'+(r?.batch||'')))}
function addTrash(d,type,r){
  d.trash=Array.isArray(d.trash)?d.trash:[];
  const now=Date.now();
  d.trash.unshift({id:`trash-${now}-${Math.random().toString(36).slice(2,9)}`,type,title:r.name||r.invoice||r.orderNo||r.returnNo||type,record:r,deletedAt:now,expiresAt:now+30*24*60*60*1000});
}
function moveRecords(kind, records, type){
  if(!records.length)return 0;
  const d=data(), arr=Array.isArray(d[kind])?d[kind]:[];
  const ids=new Set(records.map(key));
  records.forEach(r=>addTrash(d,type,r));
  d[kind]=arr.filter(r=>!ids.has(key(r)));
  saveStore(d);
  return records.length;
}
function moneySafe(v){return typeof money==='function'?money(Number(v)||0):`₹${Number(v||0).toLocaleString('en-IN')}`}
function daysUntilLocal(v){
  if(typeof daysUntil==='function') return daysUntil(v);
  const t=new Date(v); if(Number.isNaN(t.getTime()))return Infinity;
  return Math.ceil((t.getTime()-Date.now())/86400000);
}
function thresholds(d){
  return {
    low:Number(d.settings?.lowStockLimit ?? d.lowStockLimit ?? currentUser?.lowStock ?? 10)||10,
    expiry:Number(d.settings?.expiryAlertDays ?? d.expiryAlertDays ?? currentUser?.expiryDays ?? 30)||30
  };
}

/* ---------- Medicines + Inventory ---------- */
function catalogPage(kind){
  const d=data(), arr=Array.isArray(d.medicines)?d.medicines:[];
  const inv=kind==='inventory', searchId=inv?'inventory-search':'medicine-search';
  const catId=inv?'inventory-category':'medicine-category', filterId=inv?'inventory-filter':'medicine-filter';
  const q=(document.getElementById(searchId)?.value||'').trim();
  const selectedCat=document.getElementById(catId)?.value||'';
  const selectedFilter=document.getElementById(filterId)?.value||'';
  const cats=[...new Set(arr.map(x=>safeText(x.category||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const {low,expiry}=thresholds(d);
  let rows=arr.filter(x=>{
    const hay=`${x.name||''} ${x.batch||''}`.toLowerCase();
    if(q && !hay.includes(q.toLowerCase()))return false;
    if(selectedCat && safeText(x.category)!==selectedCat)return false;
    if(selectedFilter==='low' && Number(x.qty||0)>low)return false;
    if(selectedFilter==='expiry'){
      const days=daysUntilLocal(x.expiry);
      if(days<0 || days>expiry)return false;
    }
    return true;
  });
  const catOpts=cats.map(c=>`<option value="${esc(c)}"${c===selectedCat?' selected':''}>${esc(c)}</option>`).join('');
  return `<div class="page-head"><div><h2>${inv?'Inventory & Stock':'Medicines'}</h2><p>Live medicine records from your saved store data.</p></div></div>
  <div class="toolbar msms-catalog-toolbar">
    <input class="search" id="${searchId}" value="${esc(q)}" autocomplete="off" placeholder="Search medicine name or batch">
    <select id="${catId}" class="msms-category"><option value="">All category</option>${catOpts}</select>
    <select id="${filterId}" class="msms-filter"><option value="">Filter</option><option value="low"${selectedFilter==='low'?' selected':''}>Low stock</option><option value="expiry"${selectedFilter==='expiry'?' selected':''}>Near expiry</option></select>
    <button type="button" class="secondary" data-export-current>⇩ Export</button>
  </div>
  <div class="panel">
    <div class="bulk-host" data-bulk="${inv?'inventory':'medicines'}">
      <label class="bulk-select-all"><input type="checkbox" data-select-all> Select all</label>
      <span class="bulk-count">0 selected</span>
      <button type="button" class="danger bulk-delete" disabled>Delete selected</button>
      <button type="button" class="danger bulk-delete-all">Delete all</button>
    </div>
    ${rows.length?`<div class="full-table"><table class="table selectable-table"><thead><tr>
      <th></th><th>MEDICINE</th><th>CATEGORY</th><th>BATCH</th><th>MFG / EXPIRY</th><th>UNIT / PACKAGING</th><th>STOCK</th><th>MRP / SELL</th><th>ACTION</th>
    </tr></thead><tbody>${rows.map(r=>{
      const lowHit=Number(r.qty||0)<=low, expHit=daysUntilLocal(r.expiry)>=0&&daysUntilLocal(r.expiry)<=expiry;
      return `<tr class="${lowHit||expHit?'msms-alert-row':''}">
        <td><input type="checkbox" data-select data-msms-key="${esc(key(r))}" data-msms-index="${arr.indexOf(r)}" value="${esc(key(r))}"></td>
        <td><strong>${highlight(r.name,q)}</strong></td>
        <td>${highlight(r.category||'Other',selectedCat)}</td>
        <td>${highlight(r.batch||'—',q)}</td>
        <td>${esc(r.mfg||'—')}<small>Exp: ${esc(r.expiry||'—')}</small></td>
        <td>${esc(r.unit||'Unit')}<small>${esc(r.packaging||'—')} ${esc(r.packagingUnit||'')}</small></td>
        <td><strong>${Number(r.qty||0)}</strong></td>
        <td>${moneySafe(r.mrp||r.price)}<small>Sell: ${moneySafe(r.price)}</small></td>
        <td><div class="history-actions"><button type="button" class="more" onclick="openMedicineDetails('${esc(r.id)}')">View</button><button type="button" class="more" onclick="editMedicineRecord('${esc(r.id)}')">Edit</button></div></td>
      </tr>`}).join('')}</tbody></table></div>`:'<div class="empty"><strong>No matching medicine</strong><span>Try another search, category or filter.</span></div>'}
  </div>`;
}
function bindCatalog(kind){
  const root=$('#content'); if(!root)return;
  const sid=kind==='inventory'?'inventory-search':'medicine-search',cid=kind==='inventory'?'inventory-category':'medicine-category',fid=kind==='inventory'?'inventory-filter':'medicine-filter';
  const search=root.querySelector('#'+sid),cat=root.querySelector('#'+cid),filter=root.querySelector('#'+fid);
  const redraw=(keepSearch=true)=>{
    const q=search?.value||'', pos=search?.selectionStart??q.length;
    root.innerHTML=catalogPage(kind); bindCatalog(kind);
    const s=root.querySelector('#'+sid);
    if(s && keepSearch){s.focus();s.setSelectionRange(Math.min(pos,s.value.length),Math.min(pos,s.value.length))}
  };
  search?.addEventListener('input',()=>redraw(true));
  cat?.addEventListener('change',()=>redraw(false));
  filter?.addEventListener('change',()=>redraw(false));
  const host=root.querySelector('.bulk-host'); if(!host)return;
  const boxes=()=>[...host.closest('.panel').querySelectorAll('input[data-select]')];
  const sync=()=>{
    const bs=boxes(),checked=bs.filter(x=>x.checked),all=host.querySelector('[data-select-all]'),count=host.querySelector('.bulk-count'),del=host.querySelector('.bulk-delete');
    if(all){all.checked=bs.length>0&&checked.length===bs.length;all.indeterminate=checked.length>0&&checked.length<bs.length}
    if(count)count.textContent=`${checked.length} selected`;
    if(del)del.disabled=!checked.length;
  };
  host.querySelector('[data-select-all]')?.addEventListener('change',e=>{boxes().forEach(b=>b.checked=e.target.checked);sync()});
  boxes().forEach(b=>b.addEventListener('change',sync));
  host.querySelector('.bulk-delete')?.addEventListener('click',()=>{
    const selected=boxes().filter(b=>b.checked);
    const d=data(), arr=Array.isArray(d.medicines)?d.medicines:[];
    const records=selected.map(b=>{
      const k=String(b.dataset.msmsKey||b.value||'');
      let r=arr.find(x=>key(x)===k);
      if(!r){const i=Number(b.dataset.msmsIndex);if(Number.isInteger(i)&&i>=0)r=arr[i];}
      return r;
    }).filter(Boolean).filter((r,i,a)=>a.indexOf(r)===i);
    if(!records.length){notify('No records selected');return}
    if(!confirm(`Move ${records.length} selected medicine record(s) to Trash?`))return;
    moveRecords('medicines',records,'Medicine');render(kind);notify(`${records.length} medicine record(s) moved to Trash`);
  });
  host.querySelector('.bulk-delete-all')?.addEventListener('click',()=>{
    const d=data(),arr=Array.isArray(d.medicines)?d.medicines:[];
    if(!arr.length){notify('No medicine records available');return}
    if(!confirm(`Move all ${arr.length} medicine records to Trash?`))return;
    moveRecords('medicines',arr,'Medicine');render(kind);notify('All medicine records moved to Trash');
  });
  sync();
}

/* ---------- Customers + Suppliers ---------- */
function entityCatalog(kind){
  const d=data(), arr=Array.isArray(d[kind])?d[kind]:[], label=kind==='customers'?'Customer':'Supplier';
  return `<div class="page-head"><div><h2>${label}s</h2><p>Only saved ${label.toLowerCase()} records are shown.</p></div></div>
  <div class="toolbar"><input class="search" id="${kind}-search" autocomplete="off" placeholder="Search ${label.toLowerCase()} name, mobile or address"><button type="button" class="secondary" data-export-current>⇩ Export</button></div>
  <div class="panel"><div class="bulk-host" data-bulk="${kind}">
    <label class="bulk-select-all"><input type="checkbox" data-select-all> Select all</label><span class="bulk-count">0 selected</span>
    <button type="button" class="danger bulk-delete" disabled>Delete selected</button><button type="button" class="danger bulk-delete-all">Delete all</button>
  </div><div id="${kind}-results" class="full-table"></div></div>`;
}
function bindEntities(kind){
  const root=$('#content');if(!root)return;
  const input=root.querySelector('#'+kind+'-search'), results=root.querySelector('#'+kind+'-results');
  const draw=()=>{
    const q=(input?.value||'').trim().toLowerCase(), arr=data()[kind]||[];
    const items=arr.filter(x=>`${x.name||''} ${x.mobile||''} ${x.address||''} ${x.email||''}`.toLowerCase().includes(q));
    results.innerHTML=items.length?`<table class="table selectable-table"><thead><tr><th></th><th>${kind==='customers'?'CUSTOMER':'SUPPLIER'}</th><th>MOBILE</th><th>ADDRESS</th><th>EMAIL</th><th>DETAILS</th><th>ACTION</th></tr></thead><tbody>${items.map(x=>`<tr>
      <td><input type="checkbox" data-select data-msms-key="${esc(key(x))}" data-msms-index="${arr.indexOf(x)}" value="${esc(key(x))}"></td>
      <td><strong>${highlight(x.name,q)}</strong></td><td>${highlight(x.mobile||'—',q)}</td><td>${highlight(x.address||'—',q)}</td><td>${highlight(x.email||'—',q)}</td>
      <td>${esc(kind==='customers'?(x.doctor||'—'):(x.gstin||'—'))}</td>
      <td><div class="history-actions"><button type="button" class="more" onclick="openEntityDetails('${kind}','${esc(x.id)}')">View</button><button type="button" class="more" onclick="editEntityRecord('${kind}','${esc(x.id)}')">Edit</button></div></td>
    </tr>`).join('')}</tbody></table>`:'<div class="empty"><strong>No ${labelLower(kind)} record found</strong><span>Try another search.</span></div>';
    bindEntityBulk(root,kind);
  };
  input?.addEventListener('input',()=>{const pos=input.selectionStart??input.value.length;draw();const n=root.querySelector('#'+kind+'-search');n?.focus();n?.setSelectionRange(Math.min(pos,n.value.length),Math.min(pos,n.value.length))});
  draw();
}
function labelLower(k){return k==='customers'?'customer':'supplier'}
function bindEntityBulk(root,kind){
  const host=root.querySelector('.bulk-host'), panel=host?.closest('.panel');if(!host||!panel)return;
  const boxes=()=>[...panel.querySelectorAll('input[data-select]')];
  const sync=()=>{const bs=boxes(),ch=bs.filter(b=>b.checked),a=host.querySelector('[data-select-all]'),c=host.querySelector('.bulk-count'),del=host.querySelector('.bulk-delete');if(a){a.checked=bs.length>0&&ch.length===bs.length;a.indeterminate=ch.length>0&&ch.length<bs.length}if(c)c.textContent=`${ch.length} selected`;if(del)del.disabled=!ch.length};
  host.querySelector('[data-select-all]')?.addEventListener('change',e=>{boxes().forEach(b=>b.checked=e.target.checked);sync()});
  boxes().forEach(b=>b.addEventListener('change',sync));
  host.querySelector('.bulk-delete')?.addEventListener('click',()=>{
    const selected=boxes().filter(b=>b.checked),d=data(),arr=Array.isArray(d[kind])?d[kind]:[];
    const chosen=selected.map(b=>{
      const k=String(b.dataset.msmsKey||b.value||'');
      let r=arr.find(x=>key(x)===k);
      if(!r){const i=Number(b.dataset.msmsIndex);if(Number.isInteger(i)&&i>=0)r=arr[i];}
      return r;
    }).filter(Boolean).filter((r,i,a)=>a.indexOf(r)===i);
    if(!chosen.length){notify('No records selected');return}
    if(!confirm(`Move ${chosen.length} ${labelLower(kind)} record(s) to Trash?`))return;
    moveRecords(kind,chosen,kind==='customers'?'Customer':'Supplier');render(kind);notify(`${chosen.length} record(s) moved to Trash`);
  });
  host.querySelector('.bulk-delete-all')?.addEventListener('click',()=>{
    const d=data(),arr=d[kind]||[];if(!arr.length){notify(`No ${labelLower(kind)} records available`);return}
    if(!confirm(`Move all ${arr.length} ${labelLower(kind)} records to Trash?`))return;
    moveRecords(kind,arr,kind==='customers'?'Customer':'Supplier');render(kind);notify(`All ${labelLower(kind)} records moved to Trash`);
  });
  sync();
}

/* ---------- Trash ---------- */
function trashCatalog(){
  const d=data(),arr=Array.isArray(d.trash)?d.trash:[];
  return `<div class="page-head"><div><h2>Trash</h2><p>Deleted records remain available for restoration until permanently deleted or expired.</p></div></div>
  <div class="toolbar"><input class="search" id="trash-search" autocomplete="off" placeholder="Search deleted records"></div>
  <div class="panel"><div class="bulk-host" data-bulk="trash">
    <label class="bulk-select-all"><input type="checkbox" data-select-all> Select all</label><span class="bulk-count">0 selected</span>
    <button type="button" class="secondary bulk-restore" disabled>Restore selected</button>
    <button type="button" class="danger bulk-delete" disabled>Permanent delete selected</button>
    <button type="button" class="danger bulk-delete-all">Permanent delete all</button>
    <button type="button" class="secondary bulk-restore-all">Restore all</button>
  </div><div id="trash-results" class="full-table"></div></div>`;
}
function bindTrash(){
  const root=$('#content'),input=root?.querySelector('#trash-search'),results=root?.querySelector('#trash-results'),host=root?.querySelector('.bulk-host');if(!root||!results||!host)return;
  const draw=()=>{
    const q=(input?.value||'').trim().toLowerCase(),arr=data().trash||[],items=arr.filter(x=>`${x.type||''} ${x.title||''} ${x.record?.name||''}`.toLowerCase().includes(q));
    results.innerHTML=items.length?`<table class="table selectable-table"><thead><tr><th></th><th>TYPE</th><th>DELETED RECORD</th><th>DELETED ON</th><th>ACTION</th></tr></thead><tbody>${items.map(x=>`<tr>
      <td><input type="checkbox" data-select value="${esc(x.id)}"></td><td>${esc(x.type)}</td><td><strong>${highlight(x.title||x.record?.name||'Record',q)}</strong></td><td>${x.deletedAt?new Date(x.deletedAt).toLocaleString():'—'}</td>
      <td><div class="history-actions"><button type="button" class="secondary" data-one-restore="${esc(x.id)}">Restore</button><button type="button" class="danger" data-one-permanent="${esc(x.id)}">Permanent delete</button></div></td>
    </tr>`).join('')}</tbody></table>`:'<div class="empty"><strong>Trash is empty</strong><span>No deleted records match your search.</span></div>';
    bindTrashBulk(root);
  };
  input?.addEventListener('input',()=>{const pos=input.selectionStart??input.value.length;draw();const n=root.querySelector('#trash-search');n?.focus();n?.setSelectionRange(Math.min(pos,n.value.length),Math.min(pos,n.value.length))});
  draw();
}
function bindTrashBulk(root){
  const host=root.querySelector('.bulk-host'),panel=host?.closest('.panel');if(!host||!panel)return;
  const boxes=()=>[...panel.querySelectorAll('input[data-select]')];
  const sync=()=>{const bs=boxes(),ch=bs.filter(b=>b.checked),a=host.querySelector('[data-select-all]'),c=host.querySelector('.bulk-count'),r=host.querySelector('.bulk-restore'),d=host.querySelector('.bulk-delete');if(a){a.checked=bs.length>0&&ch.length===bs.length;a.indeterminate=ch.length>0&&ch.length<bs.length}if(c)c.textContent=`${ch.length} selected`;if(r)r.disabled=!ch.length;if(d)d.disabled=!ch.length};
  host.querySelector('[data-select-all]')?.addEventListener('change',e=>{boxes().forEach(b=>b.checked=e.target.checked);sync()});
  boxes().forEach(b=>b.addEventListener('change',sync));
  host.querySelector('.bulk-restore')?.addEventListener('click',()=>restoreTrashIds(boxes().filter(b=>b.checked).map(b=>b.value)));
  host.querySelector('.bulk-delete')?.addEventListener('click',()=>permanentTrashIds(boxes().filter(b=>b.checked).map(b=>b.value)));
  host.querySelector('.bulk-delete-all')?.addEventListener('click',()=>permanentTrashAll());
  host.querySelector('.bulk-restore-all')?.addEventListener('click',()=>restoreTrashAll());
  root.querySelectorAll('[data-one-restore]').forEach(b=>b.addEventListener('click',()=>restoreTrashIds([b.dataset.oneRestore])));
  root.querySelectorAll('[data-one-permanent]').forEach(b=>b.addEventListener('click',()=>permanentTrashIds([b.dataset.onePermanent])));
  sync();
}
function restoreTrashIds(ids){
  const d=data(),arr=d.trash||[],chosen=arr.filter(x=>ids.includes(String(x.id)));if(!chosen.length){notify('No records selected');return}
  const map={Medicine:'medicines',Customer:'customers',Supplier:'suppliers',Invoice:'sales','Purchase order':'purchases','Return invoice':'returns',Expense:'expenses'};
  chosen.forEach(x=>{const target=map[x.type];if(target){d[target]=Array.isArray(d[target])?d[target]:[];d[target].unshift(x.record)}});
  const set=new Set(chosen.map(x=>String(x.id)));d.trash=arr.filter(x=>!set.has(String(x.id)));saveStore(d);render('trash');notify(`${chosen.length} record(s) restored`);
}
function restoreTrashAll(){
  const d=data(),arr=d.trash||[];if(!arr.length){notify('Trash is empty');return}
  if(!confirm(`Restore all ${arr.length} deleted record(s)?`))return;
  restoreTrashIds(arr.map(x=>String(x.id)));
}
function permanentTrashIds(ids){
  const d=data(),arr=d.trash||[],chosen=arr.filter(x=>ids.includes(String(x.id)));if(!chosen.length){notify('No records selected');return}
  if(!confirm(`Permanently delete ${chosen.length} record(s)? This cannot be undone.`))return;
  const set=new Set(chosen.map(x=>String(x.id)));d.trash=arr.filter(x=>!set.has(String(x.id)));saveStore(d);render('trash');notify(`${chosen.length} record(s) permanently deleted`);
}
function permanentTrashAll(){
  const d=data(),arr=d.trash||[];if(!arr.length){notify('Trash is empty');return}
  if(!confirm(`Permanently delete all ${arr.length} trash record(s)? This cannot be undone.`))return;
  d.trash=[];saveStore(d);render('trash');notify('All Trash records permanently deleted');
}

/* ---------- Last render owner: only real data, no dummy fallback ---------- */
const previousRender=window.render;
window.render=function(page='dashboard'){
  if(['medicines','inventory','customers','suppliers','trash'].includes(page)){
    const root=$('#content'); if(!root)return;
    if(page==='medicines'||page==='inventory'){root.innerHTML=catalogPage(page);bindCatalog(page)}
    else if(page==='customers'||page==='suppliers'){root.innerHTML=entityCatalog(page);bindEntities(page)}
    else {root.innerHTML=trashCatalog();bindTrash()}
    return;
  }
  return previousRender(page);
};

/* Search highlighting styles */
const st=document.createElement('style');
st.textContent=`mark.msms-search-hit{background:#fff08a;color:inherit;border-radius:3px;padding:0 2px;font-weight:800}.msms-alert-row{background:rgba(255,241,170,.22)}.msms-catalog-toolbar{display:grid!important;grid-template-columns:minmax(0,1fr) auto auto auto;align-items:center;gap:8px}.msms-catalog-toolbar .search{min-width:0}.msms-category,.msms-filter{min-width:150px;padding:10px 12px;border:1px solid #dce7e7;border-radius:8px;background:#fff;color:#39545d;font:600 12px 'DM Sans',sans-serif}@media(max-width:700px){.msms-catalog-toolbar{grid-template-columns:minmax(0,1fr) auto auto}.msms-catalog-toolbar .search{grid-column:1/-1}.msms-catalog-toolbar [data-export-current]{grid-column:1/-1}.msms-category,.msms-filter{min-width:0;width:100%;font-size:11px}.bulk-host{display:flex!important;align-items:center;gap:8px;flex-wrap:wrap}.bulk-host .bulk-count{margin-right:auto}}`;
document.head.appendChild(st);
window.__msmsReliableDataControlsFinal=true;
})();
