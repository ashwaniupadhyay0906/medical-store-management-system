/* Authoritative Sales/Purchase Return history + Trash controller.
 * Uses durable DB return IDs and /api/returns/trash-delete only.
 * Existing modal/table classes are intentionally reused; no layout/responsive rules are changed.
 */
(function(){
  'use strict';
  if(window.__msmsAuthoritativeReturnTrashController)return;
  window.__msmsAuthoritativeReturnTrashController=true;

  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const auth=()=>{const t=token();return t?{Authorization:`Bearer ${t}`}:{} };
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${Number(v||0).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
  const notifySafe=m=>{if(typeof window.notify==='function')window.notify(m)};
  let currentRows=[];

  async function api(url,options={}){
    const headers=new Headers(options.headers||{});headers.set('Accept','application/json');
    if(options.body!==undefined&&!headers.has('Content-Type'))headers.set('Content-Type','application/json');
    Object.entries(auth()).forEach(([k,v])=>headers.set(k,v));
    const r=await fetch(url,{...options,headers,cache:'no-store'});
    const out=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(out.error||`Request failed (${r.status})`);
    return out;
  }

  function matches(row,type,q){
    if(String(row.type||'').toLowerCase()!==type)return false;
    const text=`${row.returnNo||''} ${row.reference||''} ${type==='sale'?'':row.supplier||''} ${row.customer||''} ${(row.items||[]).map(x=>x.name||'').join(' ')} ${row.date||''}`.toLowerCase();
    return !q||text.includes(q);
  }

  function normalizedRows(payload,type){
    const records=Array.isArray(payload?.records)?payload.records:[];
    return records.filter(r=>String(r.type||'').toLowerCase()===type).map(r=>({
      ...r,
      id:Number(r.id||0),
      returnNo:r.returnNo||'—',
      reference:r.reference||'—',
      date:r.date||'—',
      amount:Number(r.amount||0),
      items:Array.isArray(r.items)?r.items:[]
    })).filter(r=>r.id>0);
  }

  async function fetchReturns(type){
    const out=await api('/api/returns/durable');
    return normalizedRows(out,type);
  }

  function rowParty(row,type){
    if(type==='sale')return row.customer||row.party||'—';
    return row.supplier||row.party||'—';
  }

  function draw(root,type,input,rows){
    const q=String(input?.value||'').trim().toLowerCase();
    const visible=rows.filter(r=>matches(r,type,q));
    currentRows=visible;
    root.innerHTML=visible.length?`<table class="table selectable-table"><thead><tr><th></th><th>RETURN NO.</th><th>REFERENCE</th><th>${type==='sale'?'PARTY':'SUPPLIER'}</th><th>MEDICINE</th><th>QTY</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${visible.map((r,i)=>{
      const item=r.items[0]||{};
      return `<tr><td><input type="checkbox" data-return-id="${r.id}" data-return-index="${i}"></td><td><strong>${esc(r.returnNo)}</strong></td><td>${esc(r.reference)}</td><td>${esc(rowParty(r,type))}</td><td>${esc(item.name||'—')}</td><td>${Number(item.qty??item.quantity??0)}</td><td><strong>${money(r.amount)}</strong></td><td><button type="button" class="more" data-return-view="${r.id}">View</button> <button type="button" class="more" data-return-edit="${r.id}">Edit</button> <button type="button" class="more" data-return-print="${r.id}">Print</button></td></tr>`;
    }).join('')}</tbody></table>`:'<div class="empty">No return records found.</div>';

    const boxes=()=>[...root.querySelectorAll('input[data-return-id]')];
    const all=document.getElementById('authoritative-return-all');
    const count=document.getElementById('authoritative-return-count');
    const del=document.getElementById('authoritative-return-delete');
    const sync=()=>{const selected=boxes().filter(x=>x.checked);if(count)count.textContent=`${selected.length} selected`;if(del)del.disabled=!selected.length;if(all){all.checked=boxes().length>0&&selected.length===boxes().length;all.indeterminate=selected.length>0&&selected.length<boxes().length}};
    boxes().forEach(b=>b.addEventListener('change',sync));
    if(all)all.onchange=()=>{boxes().forEach(b=>b.checked=all.checked);sync()};
    if(del)del.onclick=async()=>{const ids=boxes().filter(x=>x.checked).map(x=>Number(x.dataset.returnId)).filter(Number.isSafeInteger);await deleteReturns(ids,type,async()=>{rows=await fetchReturns(type);draw(root,type,input,rows)})};
    root.querySelectorAll('[data-return-view]').forEach(b=>b.onclick=()=>openReturnPreview(Number(b.dataset.returnView),type));
    root.querySelectorAll('[data-return-edit]').forEach(b=>b.onclick=()=>openReturnEdit(Number(b.dataset.returnEdit),type));
    root.querySelectorAll('[data-return-print]').forEach(b=>b.onclick=()=>openReturnPreview(Number(b.dataset.returnPrint),type,'print'));
    sync();
  }

  async function deleteReturns(ids,type,after){
    if(!ids.length){notifySafe('Select at least one return record.');return}
    if(!confirm(`Move ${ids.length} selected ${type==='sale'?'sales':'purchase'} return record${ids.length===1?'':'s'} to Trash?`))return;
    try{
      const out=await api('/api/returns/trash-delete',{method:'POST',body:JSON.stringify({ids})});
      const count=Number(out.count||0);
      if(count!==ids.length)throw new Error(`Only ${count} of ${ids.length} return record${ids.length===1?'':'s'} was moved to Trash.`);
      await after?.();
      notifySafe(`${count} ${type==='sale'?'sales':'purchase'} return record${count===1?'':'s'} moved to Trash successfully.`);
    }catch(e){notifySafe(`Return could not be moved to Trash: ${e.message}`)}
  }

  async function deleteAll(type,input,root){
    const rows=await fetchReturns(type),q=String(input?.value||'').trim().toLowerCase(),visible=rows.filter(r=>matches(r,type,q));
    if(!visible.length){notifySafe('No return records to delete.');return}
    if(!confirm(`Move all ${visible.length} visible ${type==='sale'?'sales':'purchase'} return record${visible.length===1?'':'s'} to Trash?`))return;
    try{
      const out=await api('/api/returns/trash-delete',{method:'POST',body:JSON.stringify({ids:visible.map(r=>r.id)})});
      const count=Number(out.count||0);if(count!==visible.length)throw new Error(`Only ${count} of ${visible.length} records was moved to Trash.`);
      rows.splice(0,rows.length,...await fetchReturns(type));draw(root,type,input,rows);notifySafe(`${count} ${type==='sale'?'sales':'purchase'} return record${count===1?'':'s'} moved to Trash successfully.`);
    }catch(e){notifySafe(`Return deletion failed: ${e.message}`)}
  }

  function openReturnPreview(id,type,mode='preview'){
    const row=currentRows.find(x=>Number(x.id)===Number(id));if(!row){notifySafe('Return record not found.');return}
    const item=row.items[0]||{};
    const markup=`<div class="account-section"><h3>${esc(row.returnNo)}</h3><div class="form-grid"><label>Reference<input value="${esc(row.reference)}" disabled></label><label>${type==='sale'?'Customer':'Supplier'}<input value="${esc(rowParty(row,type))}" disabled></label><label>Medicine<input value="${esc(item.name||'—')}" disabled></label><label>Quantity<input value="${Number(item.qty??item.quantity??0)}" disabled></label><label>Amount<input value="${esc(money(row.amount))}" disabled></label><label>Date<input value="${esc(row.date)}" disabled></label></div><p style="margin-top:12px">${esc(row.reason||'No return reason recorded.')}</p></div>`;
    modal(`${type==='sale'?'Sales':'Purchase'} return`,mode==='print'?'Print preview':'Saved return details',markup,'Close');
    if(mode==='print'){setTimeout(()=>window.print?.(),80)}
  }

  function openReturnEdit(id,type){
    const row=currentRows.find(x=>Number(x.id)===Number(id));if(!row){notifySafe('Return record not found.');return}
    const local=typeof window.storeData==='function'?(window.storeData().returns||[]):[];
    const idx=local.findIndex(x=>Number(x.id)===Number(id)||String(x.returnNo||'')===String(row.returnNo||''));
    if(idx>=0&&typeof window.editSavedReturn==='function'){window.editSavedReturn(type,idx);return}
    notifySafe('This saved return can be viewed or printed; an editable local copy is not available.');
  }

  async function openReturnsModal(type){
    const label=type==='sale'?'Sales returns':'Purchase returns';
    modal(label,'Search, view, edit, print and manage saved return records.',`<div class="account-section"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><input id="authoritative-return-search" class="search" type="search" autocomplete="off" placeholder="Search return number, reference, party or medicine" style="flex:1;min-width:220px"><label style="display:flex;align-items:center;gap:7px;font-weight:700"><input type="checkbox" id="authoritative-return-all"> Select all</label><span id="authoritative-return-count">0 selected</span><button type="button" class="danger" id="authoritative-return-delete" disabled>Delete selected</button><button type="button" class="danger" id="authoritative-return-delete-all">Delete all</button></div><div id="authoritative-return-results" class="full-table" style="margin-top:12px;max-height:430px;overflow:auto"></div></div>`,'');
    const input=document.getElementById('authoritative-return-search'),root=document.getElementById('authoritative-return-results');
    let rows=[];
    try{rows=await fetchReturns(type);draw(root,type,input,rows);input.oninput=()=>draw(root,type,input,rows);document.getElementById('authoritative-return-delete-all').onclick=()=>deleteAll(type,input,root);setTimeout(()=>input.focus(),0)}catch(e){root.innerHTML=`<div class="empty">${esc(e.message)}</div>`}
  }

  window.viewReturns=openReturnsModal;
  window.viewMultiReturns=openReturnsModal;
  window.openAuthoritativeReturnHistory=openReturnsModal;
})();
