/* Authoritative business actions: one client-side entry point for destructive actions. */
(function(){
  'use strict';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,options={})=>{
    const headers={'Accept':'application/json','Content-Type':'application/json',...(options.headers||{})};
    const t=token();if(t)headers.Authorization=`Bearer ${t}`;
    const r=await fetch(url,{cache:'no-store',...options,headers});
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||`Request failed (${r.status})`);
    return d;
  };
  const data=()=>typeof window.storeData==='function'?(window.storeData()||{}):{};
  const save=d=>typeof window.saveStore==='function'&&window.saveStore(d);
  const notify=m=>typeof window.notify==='function'&&window.notify(m);
  const close=()=>document.getElementById('account-modal')?.classList.add('hidden');
  const refresh=page=>{try{window.render?.(page)}catch{}try{window.renderInventory?.(page==='medicines'?'medicines':undefined)}catch{}try{window.refreshDurableDashboard?.(true)}catch{}try{window.refreshSingleSourceDashboard?.(true)}catch{}};
  const post=(url,body)=>api(url,{method:'POST',body:JSON.stringify(body||{})});
  const ids=rows=>(rows||[]).map(r=>Number(r?.id)).filter(Number.isSafeInteger);

  async function deleteMedicineById(id){
    const d=data(),item=(d.medicines||[]).find(x=>String(x.id)===String(id));
    if(!item)return notify('Medicine not found.');
    if(!confirm(`Move ${item.name||'Medicine'} to Trash?`))return;
    try{await api(`/api/inventory/medicines/${Number(id)}`,{method:'DELETE'});d.medicines=(d.medicines||[]).filter(x=>String(x.id)!==String(id));save(d);close();refresh('medicines');notify(`${item.name||'Medicine'} moved to Trash for 30 days`)}catch(e){notify(`Delete failed: ${e.message}`)}
  }

  async function deleteEntity(kind,id){
    const type=String(kind||'').toLowerCase()==='customers'?'CUSTOMER':String(kind||'').toLowerCase()==='suppliers'?'SUPPLIER':'';
    if(!type)return notify('Unsupported delete action.');
    const d=data(),key=type==='CUSTOMER'?'customers':'suppliers',item=(d[key]||[]).find(x=>String(x.id)===String(id));
    if(!item)return notify('Record not found.');
    if(!confirm(`Move ${item.name||type} to Trash?`))return;
    try{await post('/api/catalog/trash-delete',{type,ids:[Number(id)]});d[key]=(d[key]||[]).filter(x=>String(x.id)!==String(id));save(d);close();refresh(key);notify(`${item.name||type} moved to Trash for 30 days`)}catch(e){notify(`Delete failed: ${e.message}`)}
  }

  async function moveAllToTrash(kind,label){
    const key=String(kind||'').toLowerCase();
    const type=key==='medicines'?'MEDICINE':key==='customers'?'CUSTOMER':key==='suppliers'?'SUPPLIER':'';
    if(type==='MEDICINE')return deleteAllMedicines();
    if(!type)return notify('Unsupported delete action.');
    const d=data(),rows=Array.isArray(d[key])?d[key]:[];
    if(!rows.length)return notify(`No ${String(label||kind).toLowerCase()} records to delete.`);
    if(!confirm(`Move all ${rows.length} ${String(label||kind).toLowerCase()} records to Trash?`))return;
    try{await post('/api/catalog/trash-delete',{type,ids:ids(rows),all:false});d[key]=[];save(d);close();refresh(key);notify(`All ${String(label||kind).toLowerCase()} records moved to Trash`)}catch(e){notify(`Delete failed: ${e.message}`)}
  }

  async function deleteAllMedicines(){
    const d=data(),rows=Array.isArray(d.medicines)?d.medicines:[];
    if(!rows.length)return notify('No medicines available to delete.');
    if(!confirm(`Move all ${rows.length} medicines to Trash?`))return;
    try{await post('/api/inventory/medicines/delete-all',{});d.medicines=[];save(d);close();refresh('medicines');notify('All medicines moved to Trash for 30 days')}catch(e){notify(`Delete failed: ${e.message}`)}
  }

  async function deleteSelectedMedicines(){
    const boxes=[...document.querySelectorAll('#inventory-results input[type="checkbox"]:checked,[data-inventory-select]:checked')];
    const selected=boxes.map(x=>Number(x.dataset.inventorySelect||x.dataset.id||x.value)).filter(Number.isSafeInteger);
    if(!selected.length)return notify('Select at least one medicine.');
    if(!confirm(`Move ${selected.length} selected medicine${selected.length===1?'':'s'} to Trash?`))return;
    try{await post('/api/inventory/medicines/delete-selected',{ids:selected});const d=data();d.medicines=(d.medicines||[]).filter(x=>!selected.includes(Number(x.id)));save(d);refresh('medicines');notify(`${selected.length} medicine${selected.length===1?'':'s'} moved to Trash`)}catch(e){notify(`Delete failed: ${e.message}`)}
  }

  async function moveSavedRecordToTrash(type,index){
    const d=data(),t=String(type||'').toLowerCase();let collection='',entityType='';
    if(t.includes('invoice')&&!t.includes('return')){collection='sales';entityType='INVOICE'}
    else if(t.includes('purchase')){collection='purchases';entityType='PURCHASE'}
    else if(t.includes('return')){collection='returns';entityType='RETURN'}
    else return notify('Unsupported delete action.');
    const source=Array.isArray(d[collection])?d[collection]:[];const rows=entityType==='RETURN'?source.filter(r=>String(r.type||'').toLowerCase().startsWith(t.includes('sales')?'sale':'purchase')):source;const row=rows[Number(index)];
    if(!row)return notify('Record not found.');
    if(!confirm(`Move ${type} to Trash?`))return;
    try{
      if(entityType==='RETURN')await post('/api/returns/trash-delete',{ids:[Number(row.id)].filter(Number.isSafeInteger),returnNos:row.returnNo?[row.returnNo]:[]});
      else await post('/api/transactions/trash-delete',{type:entityType,ids:[Number(row.id)].filter(Number.isSafeInteger)});
      const key=entityType==='INVOICE'?String(row.invoice||row.id):entityType==='PURCHASE'?String(row.orderNo||row.id):String(row.returnNo||row.id);
      d[collection]=source.filter(x=>String(entityType==='INVOICE'?x.invoice||x.id:entityType==='PURCHASE'?x.orderNo||x.id:x.returnNo||x.id)!==key);save(d);close();refresh(entityType==='RETURN'?'returns':entityType==='INVOICE'?'sales':'purchases');notify(`${type} moved to Trash`)
    }catch(e){notify(`Delete failed: ${e.message}`)}
  }

  async function deleteAllTransactions(){
    const d=data(),sales=Array.isArray(d.sales)?d.sales:[],purchases=Array.isArray(d.purchases)?d.purchases:[],returns=Array.isArray(d.returns)?d.returns:[],expenses=Array.isArray(d.expenses)?d.expenses:[];
    const total=sales.length+purchases.length+returns.length+expenses.length;if(!total)return notify('No transaction available to delete.');
    if(!confirm(`Move all ${total} transaction records to Trash for 30 days?`))return;
    try{
      if(sales.length)await post('/api/transactions/trash-delete',{type:'INVOICE',ids:ids(sales)});
      if(purchases.length)await post('/api/transactions/trash-delete',{type:'PURCHASE',ids:ids(purchases)});
      if(returns.length)await post('/api/returns/trash-delete',{ids:ids(returns)});
      const ex=expenses.filter(x=>String(x.entryType||x.type||'EXPENSE').toUpperCase()==='EXPENSE');
      const inc=expenses.filter(x=>String(x.entryType||x.type||'').toUpperCase()==='INCOME');
      if(ex.length)await post('/api/catalog/trash-delete',{type:'EXPENSE',ids:ids(ex)});
      if(inc.length)await post('/api/catalog/trash-delete',{type:'INCOME',ids:ids(inc)});
      d.sales=[];d.purchases=[];d.returns=[];d.expenses=[];save(d);refresh('dashboard');notify(`All ${total} transaction records moved to Trash`)
    }catch(e){notify(`Delete all failed: ${e.message}`)}
  }

  async function deleteReturnsFromRoot(button){
    const root=button?.closest?.('.modal-body')||document;const boxes=[...root.querySelectorAll('[data-final-return-select]:checked,[data-return-index]:checked,[data-target-return]:checked')];
    const selected=boxes.map(x=>Number(x.dataset.finalReturnSelect||x.dataset.returnIndex||x.dataset.targetReturn)).filter(Number.isSafeInteger);
    const title=(document.querySelector('#account-modal .modal-title')?.textContent||root.textContent||'').toLowerCase();const type=title.includes('purchase return')?'purchase':'sale';const rows=(data().returns||[]).filter(r=>String(r.type||'').toLowerCase().startsWith(type));
    const chosen=selected.length?rows.filter(r=>selected.includes(Number(r.id))):rows;if(!chosen.length)return notify('No return records selected.');
    const all=button?.id?.includes('all');if(!confirm(`${all?'Move all':'Move '+chosen.length+' selected'} ${type} return record${chosen.length===1?'':'s'} to Trash?`))return;
    try{await post('/api/returns/trash-delete',{ids:ids(chosen),returnNos:chosen.map(r=>r.returnNo).filter(Boolean)});const deleted=new Set(chosen.map(r=>String(r.id)));const d=data();d.returns=(d.returns||[]).filter(r=>!deleted.has(String(r.id)));save(d);refresh('returns');notify(`${chosen.length} return record${chosen.length===1?'':'s'} moved to Trash`)}catch(e){notify(`Delete failed: ${e.message}`)}
  }

  window.deleteMedicineById=deleteMedicineById;
  window.deleteMedicine=deleteMedicineById;
  window.deleteEntity=deleteEntity;
  window.moveAllToTrash=moveAllToTrash;
  window.deleteAllMedicines=deleteAllMedicines;
  window.moveSavedRecordToTrash=moveSavedRecordToTrash;
  window.deleteAllTransactions=deleteAllTransactions;
  window.deleteReturnsFromRoot=deleteReturnsFromRoot;

  function intercept(e){
    const el=e.target?.closest?.('button,[role="button"]');if(!el)return;const id=el.id||'';const text=(el.textContent||'').trim().toLowerCase();
    if(id==='inventory-delete-selected'){e.preventDefault();e.stopImmediatePropagation();deleteSelectedMedicines();return}
    if(id==='inventory-delete-all'||id==='delete-all-medicines'){e.preventDefault();e.stopImmediatePropagation();deleteAllMedicines();return}
    if(id==='delete-all-entities'){e.preventDefault();e.stopImmediatePropagation();const kind=document.querySelector('#delete-entity-search')?.closest('.modal-body')?.textContent?.toLowerCase().includes('supplier')?'suppliers':'customers';moveAllToTrash(kind,kind==='suppliers'?'Supplier':'Customer');return}
    if(id==='target-return-delete'||id==='target-return-delete-all'||id==='msms-returns-delete'||id==='msms-returns-delete-all'){e.preventDefault();e.stopImmediatePropagation();deleteReturnsFromRoot(el);return}
    if(id==='trash-history-delete-selected'||id==='trash-history-delete-all'){
      e.preventDefault();e.stopImmediatePropagation();
      const sale=document.querySelector('#trash-history-results')?.textContent?.toLowerCase().includes('invoice');const kind=sale?'sales':'purchases';const arr=Array.isArray(data()[kind])?data()[kind]:[];const selected=[...document.querySelectorAll('#trash-history-results input[data-trash-history-select]:checked')].map(x=>Number(x.dataset.trashHistorySelect)).filter(Number.isSafeInteger);const chosen=selected.length?arr.filter(r=>selected.includes(Number(r.id))):arr;
      if(!chosen.length)return notify('No records available.');if(!confirm(`${id.endsWith('all')?'Move all':'Move '+chosen.length+' selected'} records to Trash?`))return;
      (async()=>{try{await post('/api/transactions/trash-delete',{type:sale?'INVOICE':'PURCHASE',ids:ids(chosen)});const d=data(),set=new Set(chosen.map(r=>String(r.id)));d[kind]=(d[kind]||[]).filter(r=>!set.has(String(r.id)));save(d);refresh(kind);notify(`${chosen.length} record${chosen.length===1?'':'s'} moved to Trash`)}catch(x){notify(`Delete failed: ${x.message}`)}})();return;
    }
    if(text==='delete' && (el.closest('#inventory-results')||el.closest('#delete-medicine-list'))){e.preventDefault();e.stopImmediatePropagation();const id=el.getAttribute('data-id')||el.closest('tr')?.querySelector('[data-id]')?.dataset.id; if(id)deleteMedicineById(id);return}
  }
  document.addEventListener('click',intercept,true);
})();
