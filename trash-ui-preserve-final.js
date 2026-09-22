/* Pragati Medical Store — Trash UI restoration.
 * Restores the screenshot-aligned Trash layout while keeping the authoritative
 * MySQL Trash API and real restore/permanent-delete workflows.
 */
(function(){
  'use strict';
  if(window.__PRAGATI_TRASH_UI_PRESERVE_FINAL__)return;
  window.__PRAGATI_TRASH_UI_PRESERVE_FINAL__=true;

  const state={rows:[],selected:new Set(),filter:'ALL',search:'',request:0};
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,options={})=>{
    const headers=new Headers(options.headers||{});
    headers.set('Accept','application/json');
    if(options.body!==undefined&&!headers.has('Content-Type'))headers.set('Content-Type','application/json');
    const t=token();if(t)headers.set('Authorization',`Bearer ${t}`);
    const r=await fetch(url,{cache:'no-store',...options,headers});
    const out=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(out.error||`Request failed (${r.status})`);
    return out;
  };
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const notify=m=>typeof window.notifySafe==='function'?window.notifySafe(m):typeof window.notify==='function'?window.notify(m):alert(m);
  const fmtDateTime=v=>{const d=new Date(String(v||''));return Number.isNaN(d.getTime())?String(v||'—'):d.toLocaleDateString('en-GB')+' '+d.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})};
  const initials=name=>String(name||'A').trim().split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase()||'A';
  const label=t=>({INVOICE:'Sales Invoice',CUSTOMER:'Customer',SUPPLIER:'Supplier',PURCHASE:'Purchase Order',EXPENSE:'Expense',INCOME:'Income',RETURN:'Return',MEDICINE:'Medicine',PAYMENT:'Payment',STOCK_MOVEMENT:'Stock Movement',STOCK_TRANSFER:'Stock Transfer',DAMAGE:'Damage',DOCUMENT:'Document'})[String(t||'').toUpperCase()]||String(t||'—');
  const daysLeft=r=>Math.max(0,Math.ceil((new Date(r.expiresAt).getTime()-Date.now())/86400000));

  function card(icon,title,value,sub,kind){
    return `<article class="msms-stat ${kind}"><span class="msms-stat-icon">${icon}</span><div><small>${esc(title)}</small><strong>${esc(value)}</strong><em>${esc(sub)}</em></div></article>`;
  }
  function empty(){return `<div class="msms-empty"><strong>Trash is empty.</strong><span>Data is loaded from the live database.</span></div>`;}

  function page(){
    const root=document.getElementById('content');if(!root)return;
    root.innerHTML=`<div class="trash-preserve-page">
      <div class="msms-live-head"><div><h2>Trash</h2><p>Deleted records remain available for restoration until permanently deleted or expired.</p></div><div class="msms-head-actions">
        <button type="button" class="secondary" id="pm-trash-restore-selected">↻ Restore selected</button>
        <button type="button" class="danger" id="pm-trash-delete-selected">♜ Permanent delete selected</button>
        <button type="button" class="danger" id="pm-trash-delete-all">♜ Permanent delete all</button>
      </div></div>
      <div class="msms-stats">
        ${card('♻','Total Deleted Records',state.rows.length,'All modules','red')}
        ${card('▣','Can Be Restored',state.rows.filter(r=>daysLeft(r)>0).length,'Within 30 days','blue')}
        ${card('◷','Expired Records',state.rows.filter(r=>daysLeft(r)<=0).length,'Auto removed after 30 days','orange')}
        ${card('◈','Space Used','Database','Live storage','purple')}
      </div>
      <div class="msms-filter">
        <input id="pm-trash-search" placeholder="Search deleted records..." value="${esc(state.search)}">
        <select id="pm-trash-filter"><option value="ALL">All Modules</option>${['INVOICE','CUSTOMER','SUPPLIER','PURCHASE','EXPENSE','INCOME','RETURN','MEDICINE'].map(x=>`<option value="${x}" ${state.filter===x?'selected':''}>${label(x)}</option>`).join('')}</select>
        <button type="button" class="secondary" id="pm-trash-reset">Reset</button>
      </div>
      <div class="msms-two-col">
        <div class="msms-panel">
          <div class="msms-tabs">${['ALL','INVOICE','CUSTOMER','SUPPLIER','PURCHASE','EXPENSE','RETURN','MEDICINE'].map(x=>`<button type="button" class="${state.filter===x?'active':''}" data-pm-trash-tab="${x}">${x==='ALL'?'All Records':label(x)}</button>`).join('')}</div>
          <div class="msms-table-wrap"><table class="msms-table"><thead><tr><th></th><th>DATE DELETED</th><th>MODULE</th><th>RECORD / DETAILS</th><th>DELETED BY</th><th>TIME LEFT</th><th>ACTION</th></tr></thead><tbody id="pm-trash-rows"></tbody></table></div>
        </div>
        <aside class="msms-side" id="pm-trash-side"><div class="msms-side-empty">Select a deleted record to inspect its details.</div></aside>
      </div>
    </div>`;
    bindPage();draw();
  }

  function filtered(){
    const q=state.search.trim().toLowerCase();
    return state.rows.filter(r=>{
      if(state.filter!=='ALL'&&String(r.entityType||'').toUpperCase()!==state.filter)return false;
      if(!q)return true;
      return `${r.title||''} ${r.entityType||''} ${r.deletedFrom||''} ${r.originalLocation||''} ${JSON.stringify(r.snapshot||{})}`.toLowerCase().includes(q);
    });
  }

  function draw(){
    const root=document.getElementById('content');if(!root?.querySelector('.trash-preserve-page'))return;
    const rows=filtered(),body=document.getElementById('pm-trash-rows');
    if(!body)return;
    body.innerHTML=rows.length?rows.map(r=>{
      const id=Number(r.id),left=daysLeft(r),checked=state.selected.has(id);
      return `<tr><td><input type="checkbox" data-pm-trash-select="${id}" ${checked?'checked':''}></td><td>${esc(fmtDateTime(r.deletedAt))}</td><td><span class="msms-chip">${esc(label(r.entityType))}</span></td><td><strong>${esc(r.title||'—')}</strong><small>${esc(r.deletedFrom||r.originalLocation||'')}</small></td><td>${esc(r.deletedBy||window.currentUser?.name||'Administrator')}</td><td><span class="msms-status ${left>0?'success':'danger'}">${left>0?`${left} days left`:'Expired'}</span></td><td><button type="button" class="secondary" data-pm-trash-restore="${id}">Restore</button><button type="button" class="icon-action" title="Permanent delete" data-pm-trash-delete="${id}">♜</button></td></tr>`;
    }).join(''):`<tr><td colspan="7">${empty()}</td></tr>`;
    drawSide();
    document.querySelectorAll('[data-pm-trash-select]').forEach(b=>b.onchange=()=>{const id=Number(b.dataset.pmTrashSelect);if(b.checked)state.selected.add(id);else state.selected.delete(id);draw();});
    document.querySelectorAll('[data-pm-trash-restore]').forEach(b=>b.onclick=()=>restoreOne(Number(b.dataset.pmTrashRestore)));
    document.querySelectorAll('[data-pm-trash-delete]').forEach(b=>b.onclick=()=>deleteOne(Number(b.dataset.pmTrashDelete)));
  }

  function drawSide(){
    const side=document.getElementById('pm-trash-side');if(!side)return;
    const id=[...state.selected][0];const r=state.rows.find(x=>Number(x.id)===Number(id));
    if(!r){side.innerHTML='<div class="msms-side-empty">Select a deleted record to inspect its details.</div>';return;}
    const snap=r.snapshot||{};const rec=(snap.record&&typeof snap.record==='object')?snap.record:(snap.medicine&&typeof snap.medicine==='object'?snap.medicine:snap);
    const entries=Object.entries(rec||{}).filter(([k])=>!['password','token'].includes(String(k).toLowerCase())).slice(0,8);
    side.innerHTML=`<div class="msms-side-head"><h3>Record Details</h3><button type="button" id="pm-trash-side-close">×</button></div>
      <div class="msms-profile"><span>${initials(r.title)}</span><div><strong>${esc(r.title||'Deleted Record')}</strong><small>${esc(label(r.entityType))}</small></div></div>
      <div class="msms-mini-grid"><span>Deleted On<strong>${esc(fmtDateTime(r.deletedAt))}</strong></span><span>Deleted By<strong>${esc(r.deletedBy||window.currentUser?.name||'Administrator')}</strong></span><span>Reason<strong>${esc(r.reason||'Deleted record')}</strong></span><span>Time Left<strong>${daysLeft(r)>0?`${daysLeft(r)} days`:'Expired'}</strong></span></div>
      <h4>Record Snapshot</h4><div class="msms-side-empty">${entries.length?entries.map(([k,v])=>`<div style="display:flex;justify-content:space-between;gap:10px;padding:5px 0"><span>${esc(k)}</span><strong>${esc(typeof v==='object'?JSON.stringify(v):v)}</strong></div>`).join(''):'No snapshot details available.'}</div>
      <button type="button" class="primary wide" id="pm-trash-side-restore">↻ Restore Record</button><button type="button" class="danger wide" id="pm-trash-side-delete">♜ Permanent Delete</button>`;
    document.getElementById('pm-trash-side-close')?.addEventListener('click',()=>{state.selected.clear();draw()});
    document.getElementById('pm-trash-side-restore')?.addEventListener('click',()=>restoreOne(Number(id)));
    document.getElementById('pm-trash-side-delete')?.addEventListener('click',()=>deleteOne(Number(id)));
  }

  async function load(){
    const seq=++state.request;
    try{
      const out=await api(`/api/trash?search=${encodeURIComponent(state.search)}`);
      if(seq!==state.request)return;
      state.rows=Array.isArray(out.records)?out.records:[];
      const visible=new Set(state.rows.map(r=>Number(r.id)));
      for(const id of [...state.selected])if(!visible.has(id))state.selected.delete(id);
      page();
    }catch(e){notify(`Trash load failed: ${e.message}`);page();}
  }

  async function restoreOne(id){
    if(!confirm('Restore this record to its original location?'))return;
    try{await api('/api/trash/restore',{method:'POST',body:JSON.stringify({id})});state.selected.delete(id);await load();notify('Record restored successfully.');}
    catch(e){notify(`Restore failed: ${e.message}`)}
  }
  async function restoreSelected(){
    const ids=[...state.selected];if(!ids.length){notify('Select at least one Trash record.');return;}
    if(!confirm(`Restore ${ids.length} selected record${ids.length===1?'':'s'}?`))return;
    try{await api('/api/trash/restore-selected',{method:'POST',body:JSON.stringify({ids})});state.selected.clear();await load();notify('Selected records restored successfully.');}
    catch(e){notify(`Restore failed: ${e.message}`)}
  }
  async function deleteOne(id){
    if(!confirm('Permanently delete this Trash record? This cannot be undone.'))return;
    try{await api(`/api/trash/${id}`,{method:'DELETE'});state.selected.delete(id);await load();notify('Record permanently deleted.');}
    catch(e){notify(`Permanent delete failed: ${e.message}`)}
  }
  async function deleteSelected(){
    const ids=[...state.selected];if(!ids.length){notify('Select at least one Trash record.');return;}
    if(!confirm(`Permanently delete ${ids.length} selected Trash record${ids.length===1?'':'s'}? This cannot be undone.`))return;
    try{await api('/api/trash/delete-selected',{method:'POST',body:JSON.stringify({ids})});state.selected.clear();await load();notify('Selected records permanently deleted.');}
    catch(e){notify(`Permanent delete failed: ${e.message}`)}
  }
  async function deleteAll(){
    if(!state.rows.length){notify('Trash is already empty.');return;}
    if(!confirm('Permanently delete ALL Trash records? This cannot be undone.'))return;
    try{await api('/api/trash/delete-all',{method:'POST',body:'{}'});state.selected.clear();await load();notify('All Trash records permanently deleted.');}
    catch(e){notify(`Permanent delete failed: ${e.message}`)}
  }

  function bindPage(){
    const search=document.getElementById('pm-trash-search');
    search?.addEventListener('input',()=>{state.search=search.value;state.selected.clear();load()});
    document.getElementById('pm-trash-filter')?.addEventListener('change',e=>{state.filter=e.target.value;state.selected.clear();draw()});
    document.getElementById('pm-trash-reset')?.addEventListener('click',()=>{state.search='';state.filter='ALL';state.selected.clear();load()});
    document.querySelectorAll('[data-pm-trash-tab]').forEach(b=>b.addEventListener('click',()=>{state.filter=b.dataset.pmTrashTab;state.selected.clear();draw()}));
    document.getElementById('pm-trash-restore-selected')?.addEventListener('click',restoreSelected);
    document.getElementById('pm-trash-delete-selected')?.addEventListener('click',deleteSelected);
    document.getElementById('pm-trash-delete-all')?.addEventListener('click',deleteAll);
  }

  const previousRender=window.render;
  window.render=function(pageName='dashboard'){
    if(String(pageName)==='trash'){
      state.selected.clear();
      page();
      void load();
      return;
    }
    return typeof previousRender==='function'?previousRender.apply(this,arguments):undefined;
  };
  window.__PRAGATI_TRASH_UI_RENDER__=page;
})();
