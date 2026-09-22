/* v17 live entity IDs + purchase balance.
 * Customer/Supplier IDs are previewed/allocated by the live MySQL allocator.
 * Existing records always keep their authoritative ID. Purchase balance is
 * recalculated whenever paid amount or purchase items change.
 */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const token=()=>typeof window.getAuthToken==='function'?window.getAuthToken():(localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||localStorage.getItem('msmsToken')||'');
  const apiCall=async(url,options={})=>{
    if(typeof window.api==='function')return window.api(url,options);
    const headers={'Accept':'application/json','Content-Type':'application/json',...(options.headers||{})};
    const t=token();if(t)headers.Authorization='Bearer '+t;
    const r=await fetch(url,{...options,headers}),d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||`Request failed (${r.status})`);return d;
  };
  const norm=v=>String(v??'').trim().toLowerCase();
  const moneySafe=v=>typeof window.money==='function'?window.money(Math.max(0,Number(v)||0)):`₹${Math.max(0,Number(v)||0).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
  let customers=[],suppliers=[],loadingCustomers=null,loadingSuppliers=null;
  const allocated={customers:new Map(),suppliers:new Map()};

  async function loadEntities(type){
    const key=type==='customers'?'customers':'suppliers';
    if(key==='customers'&&loadingCustomers)return loadingCustomers;
    if(key==='suppliers'&&loadingSuppliers)return loadingSuppliers;
    if(!token())return key==='customers'?customers:suppliers;
    const p=(async()=>{
      try{
        const out=await apiCall('/api/entities?type='+key);
        const rows=Array.isArray(out.records)?out.records:[];
        if(key==='customers')customers=rows;else suppliers=rows;
        try{if(typeof storeData==='function'&&typeof saveStore==='function'){const d=storeData();d[key]=rows.map(x=>({...x}));saveStore(d)}}catch{}
        return rows;
      }catch(e){console.warn('Live '+key+' load:',e.message);return key==='customers'?customers:suppliers;}
      finally{if(key==='customers')loadingCustomers=null;else loadingSuppliers=null;}
    })();
    if(key==='customers')loadingCustomers=p;else loadingSuppliers=p;
    return p;
  }

  function entityField(type){return type==='customers'?'#bill-customer-id':'#purchase-supplier-id'}
  function entityNameField(type){return type==='customers'?'#bill-customer':'#purchase-supplier'}
  function entityMobileField(type){return type==='customers'?'#bill-mobile':'#purchase-mobile'}
  function findEntity(type,name,mobile){
    const list=type==='customers'?customers:suppliers;
    const n=norm(name),m=String(mobile||'').trim();if(!n)return null;
    return list.find(x=>norm(x.name)===n&&(!m||String(x.mobile||'').trim()===m))||list.find(x=>norm(x.name)===n)||null;
  }

  async function allocate(type,name,mobile){
    const n=norm(name);if(!n)return '';
    const existing=findEntity(type,name,mobile);if(existing?.[type==='customers'?'customerId':'supplierId'])return existing[type==='customers'?'customerId':'supplierId'];
    const cacheKey=n+'|'+String(mobile||'').trim();
    if(allocated[type].has(cacheKey))return allocated[type].get(cacheKey);
    if(!token())return '';
    try{
      const out=await apiCall('/api/entities/next-id',{method:'POST',body:JSON.stringify({type})});
      const id=String(out.id||'');if(id){allocated[type].set(cacheKey,id);return id;}
    }catch(e){console.warn(type+' ID allocation:',e.message)}
    return '';
  }

  async function refreshCustomerId(){
    const name=$(entityNameField('customers'));if(!name)return;
    const mobile=$(entityMobileField('customers'));
    const id=$(entityField('customers'));if(!id)return;
    const n=String(name.value||'').trim();
    if(!n||/^walk-in customer$/i.test(n)){id.value='';return}
    await loadEntities('customers');
    const existing=findEntity('customers',n,mobile?.value||'');
    if(existing?.customerId){id.value=existing.customerId;return}
    id.value=await allocate('customers',n,mobile?.value||'');
    if(typeof saleDetails!=='undefined')saleDetails.customerId=id.value;
  }

  async function refreshSupplierId(){
    const name=$(entityNameField('suppliers'));if(!name)return;
    const mobile=$(entityMobileField('suppliers'));
    const id=$(entityField('suppliers'));if(!id)return;
    const n=String(name.value||'').trim();
    if(!n){id.value='';return}
    await loadEntities('suppliers');
    const existing=findEntity('suppliers',n,mobile?.value||'');
    if(existing?.supplierId){id.value=existing.supplierId;if(typeof purchaseInfo!=='undefined')purchaseInfo.supplierId=id.value;return}
    id.value=await allocate('suppliers',n,mobile?.value||'');
    if(typeof purchaseInfo!=='undefined')purchaseInfo.supplierId=id.value;
  }

  function bindField(type){
    const name=$(entityNameField(type));if(!name)return;
    const mobile=$(entityMobileField(type));
    const marker='__v17'+type+'IdBound';
    if(!name.dataset[marker]){
      name.dataset[marker]='1';
      let timer=0;
      const run=()=>{clearTimeout(timer);timer=setTimeout(()=>type==='customers'?refreshCustomerId():refreshSupplierId(),180)};
      name.addEventListener('input',run);name.addEventListener('change',run);name.addEventListener('blur',run);
      mobile?.addEventListener('input',run);mobile?.addEventListener('change',run);
    }
    if(type==='customers')refreshCustomerId();else refreshSupplierId();
  }

  /* Live purchase balance: total - amount paid, updated after every draft change. */
  function purchaseTotalNow(){
    try{if(typeof window.purchaseTotal==='function')return Math.max(0,Number(window.purchaseTotal())||0)}catch{}
    try{return (Array.isArray(window.purchaseDraft)?window.purchaseDraft:[]).reduce((s,x)=>s+Math.max(0,Number(x.qty||x.quantity||0))*Math.max(0,Number(x.purchaseRate||0)),0)}catch{return 0}
  }
  function updatePurchaseBalance(){
    const paidEl=$('#purchase-paid');
    const total=purchaseTotalNow();
    if(!paidEl)return;
    let paid=Math.max(0,Number(paidEl.value)||0);
    if(paid>total)paid=total;
    if(Number(paidEl.value||0)!==paid)paidEl.value=String(paid);
    if(typeof purchaseInfo!=='undefined')purchaseInfo.paid=paid;
    const lines=[...document.querySelectorAll('.sale-summary-panel .summary-line')];
    const line=t=>lines.find(x=>String(x.firstElementChild?.textContent||'').trim().toLowerCase()===t.toLowerCase());
    const totalLine=line('Purchase total'),paidLine=line('Amount paid'),balanceLine=line('Purchase balance');
    if(totalLine)totalLine.lastElementChild.textContent=moneySafe(total);
    if(paidLine)paidLine.lastElementChild.textContent=moneySafe(paid);
    if(balanceLine)balanceLine.lastElementChild.textContent=moneySafe(Math.max(0,total-paid));
    const balance=Math.max(0,total-paid);
    document.querySelectorAll('[data-purchase-balance]').forEach(el=>el.textContent=moneySafe(balance));
  }

  function bindPurchaseBalance(){
    const paid=$('#purchase-paid');if(paid&&!paid.dataset.v17Bound){paid.dataset.v17Bound='1';paid.addEventListener('input',updatePurchaseBalance);paid.addEventListener('change',updatePurchaseBalance);}
    updatePurchaseBalance();
  }

  const oldRender=window.render;
  if(typeof oldRender==='function'&&!window.__v17RenderWrapped){
    window.__v17RenderWrapped=true;
    window.render=function(page){
      const r=oldRender.apply(this,arguments);
      setTimeout(()=>{
        if(page==='billing'){loadEntities('customers').then(()=>bindField('customers'));}
        if(page==='purchases'){loadEntities('suppliers').then(()=>bindField('suppliers'));bindPurchaseBalance();}
      },80);
      return r;
    };
  }

  const observer=new MutationObserver(()=>{
    if($('#bill-customer'))bindField('customers');
    if($('#purchase-supplier'))bindField('suppliers');
    if($('#purchase-paid'))bindPurchaseBalance();
  });
  observer.observe(document.body,{childList:true,subtree:true});

  /* Persist the visible IDs and paid/balance values through the existing save flows. */
  const oldBill=window.generateLiveBill;
  if(typeof oldBill==='function'&&!window.__v17BillWrapped){
    window.__v17BillWrapped=true;
    window.generateLiveBill=async function(){
      await refreshCustomerId();
      if(typeof saleDetails!=='undefined'&&$('#bill-customer-id'))saleDetails.customerId=$('#bill-customer-id').value||saleDetails.customerId||'';
      return oldBill.apply(this,arguments);
    };
  }
  const oldPurchase=window.generatePurchaseOrder;
  if(typeof oldPurchase==='function'&&!window.__v17PurchaseWrapped){
    window.__v17PurchaseWrapped=true;
    window.generatePurchaseOrder=async function(){
      await refreshSupplierId();
      updatePurchaseBalance();
      if(typeof purchaseInfo!=='undefined'){
        purchaseInfo.supplierId=$('#purchase-supplier-id')?.value||purchaseInfo.supplierId||'';
        purchaseInfo.paid=Math.max(0,Number($('#purchase-paid')?.value||0));
      }
      return oldPurchase.apply(this,arguments);
    };
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(()=>{bindField('customers');bindField('suppliers');bindPurchaseBalance()},100),{once:true});
  else setTimeout(()=>{bindField('customers');bindField('suppliers');bindPurchaseBalance()},100);
})();
