/* v18 SAFE live entity IDs + purchase balance.
 * Deliberately avoids render wrappers, recursive observers, local-store writes,
 * and repeated background API calls. IDs are resolved from MySQL and balance
 * is updated directly in the visible summary.
 */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const norm=v=>String(v??'').trim().toLowerCase();
  const authToken=()=>typeof window.getAuthToken==='function' ? String(window.getAuthToken()||'') : (localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||localStorage.getItem('msmsToken')||localStorage.getItem('token')||'');
  async function request(url,options={}){
    const headers={'Accept':'application/json',...(options.body!==undefined?{'Content-Type':'application/json'}:{}),...(options.headers||{})};
    const t=authToken(); if(t) headers.Authorization='Bearer '+t;
    const r=await fetch(url,{...options,headers});
    const out=await r.json().catch(()=>({}));
    if(!r.ok) throw new Error(out.error||`Request failed (${r.status})`);
    return out;
  }

  const cache={customers:null,suppliers:null};
  const pending={customers:null,suppliers:null};
  const allocated={customers:new Map(),suppliers:new Map()};

  async function list(type){
    if(Array.isArray(cache[type])) return cache[type];
    if(pending[type]) return pending[type];
    pending[type]=request('/api/entities?type='+type).then(out=>{
      cache[type]=Array.isArray(out.records)?out.records:[];
      return cache[type];
    }).catch(err=>{console.warn('v18 '+type+' load:',err.message);cache[type]=[];return cache[type]}).finally(()=>{pending[type]=null});
    return pending[type];
  }

  function find(type,name,mobile){
    const rows=cache[type]||[]; const n=norm(name),m=String(mobile||'').trim(); if(!n)return null;
    return rows.find(x=>norm(x.name)===n && m && String(x.mobile||'').trim()===m)
      || rows.find(x=>norm(x.name)===n) || null;
  }

  async function resolveId(type,name,mobile){
    name=String(name||'').trim(); mobile=String(mobile||'').trim(); if(!name)return '';
    const rows=await list(type); const existing=find(type,name,mobile);
    const idKey=type==='customers'?'customerId':'supplierId';
    if(existing?.[idKey]) return String(existing[idKey]);
    const key=norm(name)+'|'+mobile;
    if(allocated[type].has(key)) return allocated[type].get(key);
    const out=await request('/api/entities/resolve-id',{method:'POST',body:JSON.stringify({type,name,mobile})});
    const id=String(out.id||'');
    if(id) allocated[type].set(key,id);
    return id;
  }

  async function updateCustomerId(){
    const name=$('#bill-customer'),mobile=$('#bill-mobile'),id=$('#bill-customer-id');
    if(!name||!id)return;
    const value=String(name.value||'').trim();
    if(!value || /^walk-in customer$/i.test(value)){id.value='';return;}
    try{
      const resolved=await resolveId('customers',value,mobile?.value||'');
      if(String(name.value||'').trim()===value && id) id.value=resolved;
      if(typeof saleDetails!=='undefined') saleDetails.customerId=resolved||saleDetails.customerId||'';
    }catch(e){console.warn('v18 customer ID:',e.message)}
  }

  async function updateSupplierId(){
    const name=$('#purchase-supplier'),mobile=$('#purchase-mobile'),id=$('#purchase-supplier-id');
    if(!name||!id)return;
    const value=String(name.value||'').trim();
    if(!value){id.value='';return;}
    try{
      const resolved=await resolveId('suppliers',value,mobile?.value||'');
      if(String(name.value||'').trim()===value && id) id.value=resolved;
      if(typeof purchaseInfo!=='undefined') purchaseInfo.supplierId=resolved||purchaseInfo.supplierId||'';
    }catch(e){console.warn('v18 supplier ID:',e.message)}
  }

  function bindIdFields(){
    const customer=$('#bill-customer'),supplier=$('#purchase-supplier');
    if(customer&&!customer.dataset.v18IdBound){
      customer.dataset.v18IdBound='1';
      let timer=0;
      const run=()=>{clearTimeout(timer);timer=setTimeout(updateCustomerId,350)};
      customer.addEventListener('input',run);customer.addEventListener('change',run);customer.addEventListener('blur',run);
      $('#bill-mobile')?.addEventListener('input',run);$('#bill-mobile')?.addEventListener('change',run);
      updateCustomerId();
    }
    if(supplier&&!supplier.dataset.v18IdBound){
      supplier.dataset.v18IdBound='1';
      let timer=0;
      const run=()=>{clearTimeout(timer);timer=setTimeout(updateSupplierId,350)};
      supplier.addEventListener('input',run);supplier.addEventListener('change',run);supplier.addEventListener('blur',run);
      $('#purchase-mobile')?.addEventListener('input',run);$('#purchase-mobile')?.addEventListener('change',run);
      updateSupplierId();
    }
  }

  function purchaseTotal(){
    try{if(typeof window.purchaseTotal==='function')return Math.max(0,Number(window.purchaseTotal())||0)}catch{}
    try{return Array.isArray(window.purchaseDraft)?window.purchaseDraft.reduce((s,x)=>s+Math.max(0,Number(x.qty||x.quantity||0))*Math.max(0,Number(x.purchaseRate||0)),0):0}catch{return 0}
  }
  function setSummary(label,value){
    const lines=[...document.querySelectorAll('.sale-summary-panel .summary-line')];
    const row=lines.find(x=>String(x.firstElementChild?.textContent||'').trim().toLowerCase()===label.toLowerCase());
    if(row?.lastElementChild) row.lastElementChild.textContent=typeof money==='function'?money(value):`₹${Number(value||0).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
  }
  function updateBalance(){
    const paidEl=$('#purchase-paid'); if(!paidEl)return;
    const total=purchaseTotal();
    let paid=Math.max(0,Number(paidEl.value)||0);
    if(paid>total){paid=total;paidEl.value=String(total)}
    const balance=Math.max(0,total-paid);
    setSummary('Purchase total',total);setSummary('Amount paid',paid);setSummary('Purchase balance',balance);
    document.querySelectorAll('[data-purchase-balance]').forEach(x=>x.textContent=typeof money==='function'?money(balance):`₹${balance.toLocaleString('en-IN')}`);
    if(typeof purchaseInfo!=='undefined') purchaseInfo.paid=paid;
  }
  function bindPurchaseBalance(){
    const paid=$('#purchase-paid'); if(!paid)return;
    if(!paid.dataset.v18BalanceBound){
      paid.dataset.v18BalanceBound='1';
      /* Replace the old render-on-input handler. Re-rendering on every keystroke
         was the main cause of the page appearing to freeze/lose focus. */
      paid.oninput=updateBalance;
      paid.onchange=updateBalance;
    }
    updateBalance();
  }

  /* IMPORTANT: never observe the whole document and then rewrite summary text
     from the observer. updateBalance() changes summary text nodes, which can
     trigger a document-wide childList observer again and create an infinite
     mutation -> updateBalance -> mutation loop (Chrome shows "Page Unresponsive").
     Use a narrow observer that reacts only to newly inserted ELEMENT nodes that
     can contain purchase/customer controls. Text-node changes are ignored. */
  let observerTimer=0;
  const observer=new MutationObserver(mutations=>{
    let relevant=false;
    for(const mutation of mutations){
      for(const node of mutation.addedNodes||[]){
        if(node.nodeType!==1)continue;
        const el=node;
        if(el.id==='purchase-supplier'||el.id==='purchase-paid'||el.id==='bill-customer'||
           el.querySelector?.('#purchase-supplier,#purchase-paid,#bill-customer')){
          relevant=true;break;
        }
      }
      if(relevant)break;
    }
    if(!relevant)return;
    clearTimeout(observerTimer);
    observerTimer=setTimeout(()=>{bindIdFields();bindPurchaseBalance()},50);
  });
  observer.observe(document.body,{childList:true,subtree:true});

  const oldBill=window.generateLiveBill;
  if(typeof oldBill==='function'&&!window.__v18BillWrapped){
    window.__v18BillWrapped=true;
    window.generateLiveBill=async function(){
      await updateCustomerId();
      if(typeof saleDetails!=='undefined'&&$('#bill-customer-id')) saleDetails.customerId=$('#bill-customer-id').value||saleDetails.customerId||'';
      return oldBill.apply(this,arguments);
    };
  }
  const oldPurchase=window.generatePurchaseOrder;
  if(typeof oldPurchase==='function'&&!window.__v18PurchaseWrapped){
    window.__v18PurchaseWrapped=true;
    window.generatePurchaseOrder=async function(){
      await updateSupplierId(); updateBalance();
      if(typeof purchaseInfo!=='undefined'){
        purchaseInfo.supplierId=$('#purchase-supplier-id')?.value||purchaseInfo.supplierId||'';
        purchaseInfo.paid=Math.max(0,Number($('#purchase-paid')?.value||0));
      }
      return oldPurchase.apply(this,arguments);
    };
  }

  function initial(){bindIdFields();bindPurchaseBalance()}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(initial,80),{once:true});
  else setTimeout(initial,80);
})();
