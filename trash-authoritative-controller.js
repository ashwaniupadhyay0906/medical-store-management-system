/* Pragati Medical Store - single authoritative Trash controller.
 * Database-first: deleted_records is the only source of truth.
 * One renderer + one delegated event controller + one API path.
 */
(function(){
  'use strict';
  if(window.__PRAGATI_TRASH_AUTHORITATIVE_CONTROLLER__) return;
  window.__PRAGATI_TRASH_AUTHORITATIVE_CONTROLLER__=true;

  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,options={})=>{
    const headers=new Headers(options.headers||{});
    headers.set('Accept','application/json');
    if(options.body!==undefined&&!headers.has('Content-Type'))headers.set('Content-Type','application/json');
    const t=token();if(t)headers.set('Authorization',`Bearer ${t}`);
    const response=await fetch(url,{cache:'no-store',...options,headers});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||`Request failed (${response.status})`);
    return data;
  };
  const esc=v=>typeof window.esc==='function'?window.esc(v):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const notify=m=>typeof window.notifySafe==='function'?window.notifySafe(m):typeof window.notify==='function'&&window.notify(m);
  const confirmAction=m=>window.confirm(m);
  const typeLabel=t=>({MEDICINE:'MEDICINE',INVOICE:'INVOICE',PURCHASE:'PURCHASE',RETURN:'RETURN',EXPENSE:'EXPENSE',INCOME:'INCOME',PAYMENT:'PAYMENT',STOCK_MOVEMENT:'STOCK MOVEMENT',STOCK_TRANSFER:'STOCK TRANSFER',DAMAGE:'DAMAGE',CUSTOMER:'CUSTOMER',SUPPLIER:'SUPPLIER',DOCUMENT:'DOCUMENT'}[String(t||'').toUpperCase()]||String(t||'—'));
  const locationFor=r=>r?.originalLocation||r?.deletedFrom||'—';
  const state={rows:[],selected:new Set(),loading:false,request:0};

  function visibleIds(){return state.rows.map(r=>Number(r.id)).filter(Number.isSafeInteger);}
  function selectedIds(){const visible=new Set(visibleIds());return [...state.selected].filter(id=>visible.has(id));}
  function syncSelectionUI(){
    const boxes=[...document.querySelectorAll('#trash-results [data-trash-select]')];
    const master=document.getElementById('trash-select-all');
    const selected=selectedIds();
    const selectedSet=new Set(selected);
    boxes.forEach(b=>{b.checked=selectedSet.has(Number(b.dataset.trashSelect));});
    if(master){master.checked=boxes.length>0&&boxes.every(b=>b.checked);master.indeterminate=boxes.some(b=>b.checked)&&!master.checked;}
    const count=document.querySelector('.trash-selected-count');
    if(count)count.textContent=`${selected.length} selected`;
  }

  function renderRows(){
    const root=document.getElementById('trash-results');if(!root)return;
    const q=(document.getElementById('trash-search')?.value||'').trim().toLowerCase();
    const rows=state.rows;
    root.innerHTML=rows.length?`<div class="full-table"><table class="table"><thead><tr><th></th><th>RECORD TYPE</th><th>RECORD NAME / REFERENCE</th><th>DELETED DATE</th><th>DELETED FROM / LOCATION</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>${rows.map(r=>{
      const hay=`${r.title||''} ${r.entityType||''} ${locationFor(r)}`.toLowerCase();
      if(q&&!hay.includes(q))return '';
      const id=Number(r.id);
      return `<tr><td><input type="checkbox" data-trash-select="${id}" ${state.selected.has(id)?'checked':''}></td><td>${esc(typeLabel(r.entityType))}</td><td><strong>${esc(r.title||'—')}</strong></td><td>${esc(r.deletedAt||'—')}</td><td>${esc(locationFor(r))}</td><td><span class="status warning">Restorable</span></td><td><button type="button" class="secondary" data-trash-restore="${id}">Restore</button> <button type="button" class="danger" data-trash-permanent="${id}">Permanent delete</button></td></tr>`;
    }).join('')}</tbody></table></div>`:'<div class="empty"><strong>Trash is empty</strong><span>Deleted records will appear here.</span></div>';
    syncSelectionUI();
  }

  async function loadTrash(){
    const request=++state.request;state.loading=true;
    try{
      const search=document.getElementById('trash-search')?.value||'';
      const out=await api(`/api/trash?search=${encodeURIComponent(search)}`);
      if(request!==state.request)return;
      state.rows=Array.isArray(out.records)?out.records:[];
      const visible=new Set(state.rows.map(r=>Number(r.id)));
      for(const id of [...state.selected])if(!visible.has(id))state.selected.delete(id);
      renderRows();
    }catch(e){if(request===state.request)notify(`Trash load failed: ${e.message}`)}
    finally{if(request===state.request)state.loading=false;}
  }

  function renderPage(){
    const root=document.getElementById('content');if(!root)return;
    root.innerHTML=`<div class="page-head"><div><h2>Trash</h2><p>Deleted records remain available for restoration until permanently deleted or expired.</p></div></div><div class="toolbar"><input class="search" id="trash-search" placeholder="Search deleted records"><label class="inventory-select-all-control"><input type="checkbox" id="trash-select-all"> <span>Select all</span></label><span class="trash-selected-count" style="font-size:12px;color:#718991">0 selected</span><button type="button" class="secondary" id="trash-restore-selected">Restore selected</button><button type="button" class="danger" id="trash-permanent-selected">Permanent delete selected</button><button type="button" class="danger" id="trash-permanent-all">Permanent delete all</button><button type="button" class="secondary" id="trash-restore-all">Restore all</button></div><div id="trash-results" class="panel"></div>`;
    const search=document.getElementById('trash-search');
    search?.addEventListener('input',()=>{state.selected.clear();loadTrash();});
    loadTrash();
  }

  async function ensureLegacyMigration(){
    try{if(typeof window.__PRAGATI_MIGRATE_LEGACY_TRASH==='function')await window.__PRAGATI_MIGRATE_LEGACY_TRASH();}catch(e){console.warn('[Trash] legacy migration failed:',e.message)}
  }

  async function refresh(){await loadTrash();}
  async function restore(ids,all=false){
    const list=all?[]:ids;
    if(!all&&!list.length){notify('Select at least one Trash record.');return;}
    if(!confirmAction(all?'Restore all restorable Trash records?':`Restore ${list.length} selected record${list.length===1?'':'s'}?`))return;
    try{
      const endpoint=all?'/api/trash/restore-all':'/api/trash/restore-selected';
      await api(endpoint,{method:'POST',body:JSON.stringify(all?{}:{ids:list})});
      state.selected.clear();await refresh();notify(all?'All restorable records restored successfully.':'Selected records restored successfully.');
    }catch(e){notify(`Restore failed: ${e.message}`)}
  }
  async function permanentDelete(ids,all=false){
    const list=all?[]:ids;
    if(!all&&!list.length){notify('Select at least one Trash record.');return;}
    if(!confirmAction(all?'Permanently delete ALL Trash records? This cannot be undone.':`Permanently delete ${list.length} selected Trash record${list.length===1?'':'s'}? This cannot be undone.`))return;
    try{
      const endpoint=all?'/api/trash/delete-all':'/api/trash/delete-selected';
      await api(endpoint,{method:'POST',body:JSON.stringify(all?{}:{ids:list})});
      state.selected.clear();await refresh();notify(all?'All Trash records permanently deleted.':'Selected records permanently deleted.');
    }catch(e){notify(`Permanent delete failed: ${e.message}`)}
  }
  async function restoreOne(id){
    if(!confirmAction('Restore this record to its original location?'))return;
    try{await api('/api/trash/restore',{method:'POST',body:JSON.stringify({id})});state.selected.delete(id);await refresh();notify('Record restored successfully.');}
    catch(e){notify(`Restore failed: ${e.message}`)}
  }
  async function permanentOne(id){
    if(!confirmAction('Permanently delete this Trash record? This cannot be undone.'))return;
    try{await api(`/api/trash/${id}`,{method:'DELETE'});state.selected.delete(id);await refresh();notify('Record permanently deleted.');}
    catch(e){notify(`Permanent delete failed: ${e.message}`)}
  }

  /* Exactly one delegated Trash event controller. No capture-phase interception. */
  document.addEventListener('change',e=>{
    if(!document.querySelector('.nav-item.active[data-page="trash"]'))return;
    const box=e.target?.closest?.('#trash-results [data-trash-select]');
    if(box){const id=Number(box.dataset.trashSelect);if(box.checked)state.selected.add(id);else state.selected.delete(id);syncSelectionUI();return;}
    if(e.target?.id==='trash-select-all'){
      const checked=e.target.checked;visibleIds().forEach(id=>checked?state.selected.add(id):state.selected.delete(id));syncSelectionUI();
    }
  });

  document.addEventListener('click',e=>{
    if(!document.querySelector('.nav-item.active[data-page="trash"]'))return;
    const b=e.target?.closest?.('button');if(!b)return;
    if(b.id==='trash-restore-selected'){void restore(selectedIds());return;}
    if(b.id==='trash-permanent-selected'){void permanentDelete(selectedIds());return;}
    if(b.id==='trash-permanent-all'){void permanentDelete([],true);return;}
    if(b.id==='trash-restore-all'){void restore([],true);return;}
    if(b.matches('[data-trash-restore]')){void restoreOne(Number(b.dataset.trashRestore));return;}
    if(b.matches('[data-trash-permanent]')){void permanentOne(Number(b.dataset.trashPermanent));return;}
  });

  const previousRender=window.render;
  window.render=function(page='dashboard'){
    if(page==='trash'){void ensureLegacyMigration().then(renderPage);return;}
    return typeof previousRender==='function'?previousRender.apply(this,arguments):undefined;
  };
  window.renderTrashPage=renderPage;
  window.__PRAGATI_TRASH_REFRESH=refresh;
})();
