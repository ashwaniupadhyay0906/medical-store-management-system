/* Final requested repair: instant search, database-backed delete-all, and reliable medicine editing. */
(function(){
  'use strict';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,options={})=>{
    const headers=new Headers(options.headers||{});headers.set('Accept','application/json');
    if(options.body!==undefined&&!headers.has('Content-Type'))headers.set('Content-Type','application/json');
    if(token())headers.set('Authorization',`Bearer ${token()}`);
    const r=await fetch(url,{...options,headers});const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||`Request failed (${r.status})`);return d;
  };
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const now=()=>Date.now(), expiry=()=>now()+30*86400000;
  const local=()=>typeof storeData==='function'?storeData():{medicines:[],sales:[],purchases:[],returns:[],expenses:[],trash:[]};
  const save=d=>typeof saveStore==='function'&&saveStore(d);
  const notifySafe=m=>typeof notify==='function'&&notify(m);
  function addTrash(d,type,record,title,deletedId){d.trash=Array.isArray(d.trash)?d.trash:[];d.trash.unshift({id:`trash-${now()}-${Math.random().toString(36).slice(2,8)}`,type,title:title||record?.name||record?.invoice||record?.orderNo||type,record,deletedAt:now(),expiresAt:expiry(),...(deletedId?{deletedId}: {})})}

  async function deleteAllTransactionsFinal(){
    const d=local();
    const sales=Array.isArray(d.sales)?[...d.sales]:[], purchases=Array.isArray(d.purchases)?[...d.purchases]:[], returns=Array.isArray(d.returns)?[...d.returns]:[], expenses=Array.isArray(d.expenses)?[...d.expenses]:[];
    let inventory=[];
    try{
      const inv=await api('/api/inventory/medicines?search=&category=&status=&page=1&limit=1000');
      inventory=Array.isArray(inv.records)?inv.records:[];
    }catch(e){inventory=Array.isArray(d.medicines)?[...d.medicines]:[]}
    const total=sales.length+purchases.length+returns.length+expenses.length+inventory.length;
    if(!total){notifySafe('No transaction or stock available to delete');return}
    if(!confirm(`Delete all ${sales.length+purchases.length+returns.length+expenses.length} transactions and ${inventory.length} stock record${inventory.length===1?'':'s'}? All deleted records will be moved to Trash for 30 days.`))return;
    try{
      const result=await api('/api/inventory/clear-all-transactions',{method:'POST',body:'{}'});
      const deleted=result.deletedRecords||[];
      const byType={};deleted.forEach(x=>{(byType[x.entityType]??=[]).push(x)});
      const take=(type,title)=>{const arr=byType[type]||[];return arr.shift()};
      sales.forEach(r=>{const x=take('INVOICE');addTrash(d,'Invoice',r,r.invoice,x?.deletedId)});
      purchases.forEach(r=>{const x=take('PURCHASE');addTrash(d,'Purchase order',r,r.orderNo,x?.deletedId)});
      returns.forEach(r=>{const x=take('RETURN');addTrash(d,'Return invoice',r,r.returnNo,x?.deletedId)});
      expenses.forEach(r=>{const x=take('EXPENSE');addTrash(d,'Expense',r,r.description||r.title,x?.deletedId)});
      const invDeleted=byType.MEDICINE||[];
      inventory.forEach(r=>{const x=invDeleted.find(v=>String(v.entityId)===String(r.id))||invDeleted.shift();addTrash(d,'Inventory medicine',{
        id:Number(r.id),name:r.name,qty:Number(r.stock||0),quantity:Number(r.stock||0),price:Number(r.saleRate||0),mrp:Number(r.mrp||0),purchaseRate:Number(r.purchaseRate||0),
        mfg:r.mfgDate||'',expiry:r.expiryDate||'',batch:r.batchNo||'',unit:r.unit||'Unit',packaging:r.packSize||'',packagingUnit:r.packUnit||'',category:r.category||'',genericName:r.genericName||'',brandName:r.brandName||''
      },r.name,x?.deletedId)});
      d.sales=[];d.purchases=[];d.returns=[];d.expenses=[];d.medicines=[];d.outstanding=0;save(d);
      if(typeof render==='function')render('dashboard');
      notifySafe(`All transactions and stock were deleted and moved to Trash`);
    }catch(e){notifySafe(`Delete all failed: ${e.message}`)}
  }

  // Replace every older Delete-all implementation with the DB-backed version.
  window.deleteAllTransactions=deleteAllTransactionsFinal;
  window.__originalDeleteAllTransactions=deleteAllTransactionsFinal;

  // The inventory screen is database-backed; always open its real editor from the Edit button.
  document.addEventListener('click',function(ev){
    const btn=ev.target?.closest?.('[data-edit-medicine]');
    if(!btn)return;
    ev.preventDefault();ev.stopImmediatePropagation();
    const id=Number(btn.dataset.editMedicine);
    if(!Number.isFinite(id))return;
    if(typeof window.editMedicine==='function')window.editMedicine(id);
    else notifySafe('Medicine editor is not available. Please reload the page.');
  },true);

  // Inventory search is wired to an immediate (0 ms) refresh in inventory-module.js.
})();
