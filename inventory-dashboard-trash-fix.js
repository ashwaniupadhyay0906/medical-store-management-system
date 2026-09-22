/* Final scoped fix: dashboard transaction cleanup + DB-backed inventory Trash restore. */
(function(){
  'use strict';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const request=async(url,options={})=>{
    const headers=new Headers(options.headers||{});headers.set('Accept','application/json');
    if(options.body!==undefined&&!headers.has('Content-Type'))headers.set('Content-Type','application/json');
    if(token())headers.set('Authorization',`Bearer ${token()}`);
    const response=await fetch(url,{...options,headers});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||`Request failed (${response.status})`);
    return data;
  };
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const addTrash=(data,type,record,title,meta={})=>{
    data.trash=Array.isArray(data.trash)?data.trash:[];
    const now=Date.now();
    data.trash.unshift({id:`trash-${now}-${Math.random().toString(36).slice(2,9)}`,type,title:title||type,record,deletedAt:now,expiresAt:now+30*86400000,...meta});
  };
  const inventoryLocalRecord=entry=>{
    const m=entry?.snapshot?.medicine||entry?.record?.medicine||entry?.record||{};
    const batches=Array.isArray(entry?.snapshot?.batches)?entry.snapshot.batches:[];
    const qty=batches.reduce((sum,b)=>sum+Number(b.quantity||0),0);
    const first=batches[0]||{};
    return {id:Number(m.id)||Date.now(),name:m.name||entry.title||'Medicine',qty,quantity:qty,price:Number(m.sellingRate||0),mrp:Number(m.mrp||0),purchaseRate:Number(m.purchaseRate||0),mfg:first.mfgDate||'',expiry:first.expiryDate||'',batch:first.batchNo||'',unit:m.unit||'Tablet',packaging:m.packagingSize||'',packagingUnit:m.packagingUnit||'',category:m.category||'',__inventoryDeletedId:entry.deletedId||entry.record?.__inventoryDeletedId||null};
  };
  async function deleteAllTransactions(){
    const data=typeof storeData==='function'?storeData():{sales:[],purchases:[],returns:[],expenses:[],medicines:[],trash:[]};
    const sales=Array.isArray(data.sales)?data.sales:[],purchases=Array.isArray(data.purchases)?data.purchases:[],returns=Array.isArray(data.returns)?data.returns:[],expenses=Array.isArray(data.expenses)?data.expenses:[];
    const transactionCount=sales.length+purchases.length+returns.length+expenses.length;
    let summary={inventoryValue:0,totalMedicines:0,inStock:0};
    try{summary=(await request('/api/inventory/summary')).summary||summary}catch(e){if(!transactionCount){notify(`Unable to check inventory: ${e.message}`);return}}
    const stockCount=Number(summary.totalMedicines||0),stockValue=Number(summary.inventoryValue||0);
    if(!transactionCount&&!stockCount&&!stockValue){notify('No transaction or stock available to delete');return}
    const ok=window.confirm(`Move ${transactionCount} transaction record${transactionCount===1?'':'s'}${stockCount?` and ${stockCount} stocked medicine${stockCount===1?'':'s'}`:''} to Trash for 30 days?`);
    if(!ok)return;
    let cleared;
    try{cleared=await request('/api/inventory/clear-stock',{method:'POST',body:'{}'})}catch(e){notify(`Nothing was deleted: ${e.message}`);return}
    const now=Date.now();data.trash=Array.isArray(data.trash)?data.trash:[];
    [...sales.map(item=>['Invoice',item,item.invoice]),...purchases.map(item=>['Purchase order',item,item.orderNo]),...returns.map(item=>['Return invoice',item,item.returnNo]),...expenses.map(item=>['Expense',item,item.description])].forEach(([type,record,title],index)=>addTrash(data,type,record,title,{id:`trash-${now}-transaction-${index}`}));
    (cleared.deletedRecords||[]).forEach((entry,index)=>{
      const record=inventoryLocalRecord(entry);record.__inventoryDeletedId=entry.deletedId;
      addTrash(data,'Inventory medicine',record,entry.title||record.name,{id:`trash-${now}-inventory-${index}`,deletedId:entry.deletedId});
    });
    data.sales=[];data.purchases=[];data.returns=[];data.expenses=[];data.medicines=[];data.outstanding=0;
    if(typeof saveStore==='function')saveStore(data);
    render('dashboard');
    notify(`Deleted ${transactionCount} transaction${transactionCount===1?'':'s'} and ${cleared.deletedRecords?.length||0} stocked medicine${(cleared.deletedRecords?.length||0)===1?'':'s'}; moved to Trash`);
  }
  async function restoreTrash(id){
    const data=typeof trashData==='function'?trashData():storeData();
    const entry=(data.trash||[]).find(item=>String(item.id)===String(id));
    if(!entry)return;
    if(entry.type!=='Inventory medicine'){return window.__originalRestoreTrash?window.__originalRestoreTrash(id):undefined}
    const deletedId=Number(entry.deletedId||entry.record?.__inventoryDeletedId||0);
    if(!deletedId){notify('Inventory restore information is missing');return}
    try{
      await request('/api/inventory/restore-stock',{method:'POST',body:JSON.stringify({deletedId})});
      data.medicines=Array.isArray(data.medicines)?data.medicines:[];
      const restored=inventoryLocalRecord(entry);delete restored.__inventoryDeletedId;
      data.medicines.unshift(restored);
      data.trash=data.trash.filter(item=>String(item.id)!==String(id));
      saveStore(data);render('trash');notify(`${entry.title||'Medicine'} restored successfully`);
    }catch(e){notify(`Restore failed: ${e.message}`)}
  }
  async function permanentDeleteTrash(id){
    const data=typeof trashData==='function'?trashData():storeData();
    const entry=(data.trash||[]).find(item=>String(item.id)===String(id));
    if(!entry||!window.confirm(`Permanently delete ${entry.title||'this record'}? This cannot be undone.`))return;
    if(entry.type==='Inventory medicine'&&entry.deletedId){
      try{await request('/api/inventory/purge-trash',{method:'POST',body:JSON.stringify({deletedId:Number(entry.deletedId)})})}catch(e){notify(`Permanent delete failed: ${e.message}`);return}
    }
    data.trash=data.trash.filter(item=>String(item.id)!==String(id));saveStore(data);render('trash');notify('Record permanently deleted');
  }
  window.__originalRestoreTrash=window.restoreTrash;
  window.__originalDeleteAllTransactions=window.deleteAllTransactions;
  window.__originalPermanentDeleteTrash=window.permanentDeleteTrash;
  window.deleteAllTransactions=deleteAllTransactions;
  window.restoreTrash=restoreTrash;
  window.permanentDeleteTrash=permanentDeleteTrash;
  /* Keep the five inventory tabs visually synchronized after every navigation. */
  const syncInventoryTab=()=>{
    const box=document.getElementById('inventory-subnav');if(!box)return;
    const inventoryIsOpen=document.querySelector('.nav-item[data-page="inventory"]')?.classList.contains('active');
    const active=inventoryIsOpen?box.querySelector('[data-inventory-tab].active'):null;
    box.querySelectorAll('[data-inventory-tab]').forEach(btn=>{
      const selected=!!active&&btn===active;
      btn.classList.toggle('active',selected);
      btn.setAttribute('aria-current',selected?'page':'false');
    });
  };
  new MutationObserver(syncInventoryTab).observe(document.body,{subtree:true,childList:true});
})();
