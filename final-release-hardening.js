/* Pragati Medical Store - final release hardening
 * Keeps the existing UI/CSS intact and makes destructive entity + Trash flows
 * database-first. No layout or responsive rules are changed here.
 */
(function(){
  'use strict';
  if(window.__PRAGATI_FINAL_RELEASE_HARDENING__) return;
  window.__PRAGATI_FINAL_RELEASE_HARDENING__=true;

  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,options={})=>{
    const headers={'Accept':'application/json','Content-Type':'application/json',...(options.headers||{})};
    const t=token(); if(t) headers.Authorization=`Bearer ${t}`;
    const res=await fetch(url,{cache:'no-store',...options,headers});
    const data=await res.json().catch(()=>({}));
    if(!res.ok) throw new Error(data.error||`Request failed (${res.status})`);
    return data;
  };
  const notify=m=>typeof window.notify==='function'&&window.notify(m);
  const confirmAction=m=>window.confirm(m);
  const getData=()=>typeof window.storeData==='function'?(window.storeData()||{}):{};
  const saveData=d=>typeof window.saveStore==='function'?window.saveStore(d):null;
  const esc=v=>typeof window.esc==='function'?window.esc(v):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function entityType(kind){
    const k=String(kind||'').toLowerCase();
    return k==='customers'?'CUSTOMER':k==='suppliers'?'SUPPLIER':'';
  }
  function entityKey(type){return type==='CUSTOMER'?'customers':'suppliers';}

  async function reloadEntities(kind,renderAfter=true){
    const type=entityType(kind); if(!type)return [];
    const out=await api(`/api/entities?type=${type==='CUSTOMER'?'customers':'suppliers'}`);
    const rows=Array.isArray(out.records)?out.records:[];
    const d=getData(); d[entityKey(type)]=rows; saveData(d);
    if(renderAfter && typeof window.render==='function') window.render(kind);
    return rows;
  }

  async function deleteEntityFinal(kind,id){
    const type=entityType(kind); if(!type)return notify('Unsupported delete action.');
    const d=getData(),key=entityKey(type),item=(d[key]||[]).find(x=>String(x.id)===String(id));
    if(!item)return notify('Record not found.');
    if(!confirmAction(`Move ${item.name||type} to Trash for 30 days?`))return;
    try{
      await api('/api/catalog/trash-delete',{method:'POST',body:JSON.stringify({type,ids:[Number(id)]})});
      await reloadEntities(kind,true);
      notify(`${item.name||type} moved to Trash for 30 days.`);
    }catch(e){notify(`Delete failed: ${e.message}`)}
  }

  async function deleteEntitiesFinal(kind,all=false){
    const type=entityType(kind); if(!type)return notify('Unsupported delete action.');
    const d=getData(),key=entityKey(type),rows=Array.isArray(d[key])?d[key]:[];
    const selected=[...document.querySelectorAll(`#content input[data-select]:checked, #content input[data-msms-key]:checked, #content input[data-msms-select]:checked`)]
      .map(x=>Number(x.dataset.msmsKey||x.value||x.dataset.id)).filter(Number.isSafeInteger);
    const ids=all?rows.map(x=>Number(x.id)).filter(Number.isSafeInteger):[...new Set(selected)];
    if(!ids.length)return notify(all?`No ${key} records to delete.`:`Select at least one ${type.toLowerCase()} record.`);
    if(!confirmAction(`Move ${all?'all '+ids.length:ids.length+' selected'} ${type.toLowerCase()} record${ids.length===1?'':'s'} to Trash for 30 days?`))return;
    try{
      await api('/api/catalog/trash-delete',{method:'POST',body:JSON.stringify({type,ids,all:false})});
      await reloadEntities(kind,true);
      notify(`${ids.length} ${type.toLowerCase()} record${ids.length===1?'':'s'} moved to Trash.`);
    }catch(e){notify(`Delete failed: ${e.message}`)}
  }

  /* Public functions used by existing buttons/modals. */
  window.deleteEntity=deleteEntityFinal;
  window.moveAllToTrash=kind=>deleteEntitiesFinal(kind,true);

  /* Entity bulk controls: capture phase prevents older localStorage handlers
     from firing first, while leaving the existing button styling untouched. */
  document.addEventListener('click',e=>{
    const b=e.target?.closest?.('button'); if(!b)return;
    const page=document.querySelector('.nav-item.active')?.dataset?.page||'';
    if(page!=='customers'&&page!=='suppliers')return;
    const text=(b.textContent||'').trim().toLowerCase();
    const isDeleteSelected=b.matches('[data-msms-delete-selected],.bulk-delete')||text==='delete selected';
    const isDeleteAll=b.matches('[data-msms-delete-all],.bulk-delete-all')||/^delete all/.test(text);
    if(!isDeleteSelected&&!isDeleteAll)return;
    e.preventDefault(); e.stopImmediatePropagation();
    void deleteEntitiesFinal(page,isDeleteAll);
  },true);

  /* Keep customer/supplier cache aligned with the database after login,
     refresh and navigation. This prevents stale app_state from resurrecting
     deleted records on the next render. */
  let syncTimer=0;
  async function reconcile(kind,renderAfter=false){
    const type=entityType(kind); if(!type)return;
    try{await reloadEntities(kind,renderAfter)}catch(e){/* offline/local mode: keep existing cache */}
  }
  function scheduleReconcile(kind){
    clearTimeout(syncTimer); syncTimer=setTimeout(()=>void reconcile(kind,false),40);
  }

  const originalRender=window.render;
  if(typeof originalRender==='function'&&!window.__PRAGATI_FINAL_RENDER_WRAPPED){
    window.__PRAGATI_FINAL_RENDER_WRAPPED=true;
    window.render=function(page='dashboard'){
      const result=originalRender.apply(this,arguments);
      if(page==='customers'||page==='suppliers') scheduleReconcile(page);
      return result;
    };
  }

  const originalStart=window.startApp;
  if(typeof originalStart==='function'&&!window.__PRAGATI_FINAL_START_WRAPPED){
    window.__PRAGATI_FINAL_START_WRAPPED=true;
    window.startApp=function(){
      const result=originalStart.apply(this,arguments);
      setTimeout(()=>{void reconcile('customers',false);void reconcile('suppliers',false)},250);
      return result;
    };
  }

  /* Trash actions are owned by trash-authoritative-controller.js. */

})();
