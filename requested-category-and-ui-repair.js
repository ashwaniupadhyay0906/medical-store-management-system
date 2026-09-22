/* Requested repair: synchronize Purchase > Add Medicine category with Inventory > Add Medicine
   and restore responsive field styling without changing business logic or stored data. */
(function(){
  'use strict';

  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function inventoryCategoryList(){
    const base=Array.isArray(window.completeMedicineCategories)&&window.completeMedicineCategories.length
      ? window.completeMedicineCategories
      : (Array.isArray(window.medicineCategories)?window.medicineCategories:[]);
    let saved=[];
    try{
      const d=typeof storeData==='function'?storeData():{};
      saved=(Array.isArray(d.medicines)?d.medicines:[]).map(m=>m&&m.category).filter(Boolean);
    }catch{}
    return [...new Set([...base,...saved].map(v=>String(v).trim()).filter(Boolean))];
  }

  function syncPurchaseCategory(){
    const select=document.getElementById('purchase-category');
    if(!select)return;
    const current=select.value;
    const categories=inventoryCategoryList();
    if(!categories.length)return;
    const signature=categories.join('\u0001');
    if(select.dataset.inventoryCategorySignature===signature)return;
    select.innerHTML='<option value="">Select category</option>'+categories.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
    select.value=categories.includes(current)?current:'';
    select.dataset.inventoryCategorySignature=signature;
  }

  function markInventoryEdit(){
    const name=document.getElementById('edit-name');
    const category=document.getElementById('edit-category');
    if(!name||!category)return;
    const card=document.querySelector('#account-modal .account-card');
    if(card)card.classList.add('inventory-edit-card');

    if(category.tagName==='SELECT'){
      category.classList.add('inventory-category-select');
      return;
    }

    const current=category.value||'';
    const select=document.createElement('select');
    select.id='edit-category';
    select.name='edit-category';
    select.setAttribute('aria-label','Category');
    select.innerHTML='<option value="">Select category</option>'+inventoryCategoryList().map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
    select.value=current;
    category.replaceWith(select);
  }

  function sync(){
    syncPurchaseCategory();
    markInventoryEdit();
  }

  const observer=new MutationObserver(sync);
  const start=()=>{
    const root=document.getElementById('app')||document.body;
    if(root)observer.observe(root,{childList:true,subtree:true});
    sync();
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
  else start();

  /* Re-run once after page/render hooks settle; no data or navigation behavior is changed. */
  setTimeout(sync,0);
  setTimeout(sync,120);
  setTimeout(sync,400);

  /* ---------- Final requested controls: exact category source + section refresh ---------- */
  function exactInventoryAddCategories(){
    const dialog=document.getElementById('inv-category');
    if(dialog&&dialog.options&&dialog.options.length){
      return [...dialog.options].map(o=>String(o.value||o.textContent||'').trim()).filter(Boolean);
    }
    try{
      if(typeof completeMedicineCategories!=='undefined'&&Array.isArray(completeMedicineCategories)&&completeMedicineCategories.length){
        return [...completeMedicineCategories].map(String).map(v=>v.trim()).filter(Boolean);
      }
    }catch{}
    try{
      if(typeof medicineCategories!=='undefined'&&Array.isArray(medicineCategories)&&medicineCategories.length){
        return [...medicineCategories].map(String).map(v=>v.trim()).filter(Boolean);
      }
    }catch{}
    if(Array.isArray(window.completeMedicineCategories)&&window.completeMedicineCategories.length){
      return [...window.completeMedicineCategories].map(String).map(v=>v.trim()).filter(Boolean);
    }
    if(Array.isArray(window.medicineCategories)&&window.medicineCategories.length){
      return [...window.medicineCategories].map(String).map(v=>v.trim()).filter(Boolean);
    }
    return [];
  }

  function syncPurchaseCategoryExact(){
    const select=document.getElementById('purchase-category');
    if(!select)return;
    const categories=[...new Set(exactInventoryAddCategories())];
    if(!categories.length)return;
    const current=String(select.value||'');
    const signature=categories.join('\u0001');
    if(select.dataset.inventoryAddCategorySignature!==signature){
      select.innerHTML='<option value="">Select category</option>'+categories.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
      select.dataset.inventoryAddCategorySignature=signature;
    }
    if(categories.includes(current))select.value=current;
  }

  function refreshSalesSection(){
    try{
      if(typeof saleDraft!=='undefined')saleDraft=[];
      if(typeof saleDetails!=='undefined')saleDetails={customer:'',mobile:'',payment:'Cash'};
      if(typeof latestGeneratedSale!=='undefined')latestGeneratedSale=null;
      if(typeof window.render==='function')window.render('billing');
      requestAnimationFrame(()=>{
        document.querySelectorAll('#bill-customer,#bill-mobile,#bill-email,#bill-address,#bill-city,#bill-state,#bill-pin').forEach(el=>{el.value='';});
        const id=document.getElementById('bill-customer-id');if(id)id.value='';
        const type=document.getElementById('bill-customer-type');if(type)type.value='Retail';
        const payment=document.getElementById('bill-payment');if(payment)payment.value='Cash';
        const qty=document.getElementById('bill-qty');if(qty)qty.value='1';
        const price=document.getElementById('bill-unit-price');if(price)price.value='';
        document.querySelectorAll('.sale-medicine-check').forEach(el=>el.checked=false);
        window.updateSaleEstimate?.();
      });
    }catch(e){console.warn('Sales refresh failed:',e)}
  }

  function refreshPurchaseSection(){
    try{
      if(typeof purchaseDraft!=='undefined')purchaseDraft=[];
      if(typeof purchaseInfo!=='undefined')purchaseInfo={supplier:'',mobile:'',invoice:'',date:new Date().toISOString().slice(0,10),payment:'Cash'};
      if(typeof latestPurchase!=='undefined')latestPurchase=null;
      if(typeof window.render==='function')window.render('purchases');
      requestAnimationFrame(()=>{
        document.querySelectorAll('#purchase-supplier,#purchase-mobile,#purchase-invoice,#purchase-email,#purchase-address,#purchase-city,#purchase-state,#purchase-pin,#purchase-medicine,#purchase-batch,#purchase-qty,#purchase-rate,#purchase-selling-rate,#purchase-mrp,#purchase-mfg,#purchase-expiry').forEach(el=>{el.value='';});
        const date=document.getElementById('purchase-date');if(date)date.value=new Date().toISOString().slice(0,10);
        const payment=document.getElementById('purchase-payment');if(payment)payment.value='Cash';
        const unit=document.getElementById('purchase-unit');if(unit)unit.selectedIndex=0;
        const category=document.getElementById('purchase-category');if(category)category.value='';
        const packaging=document.getElementById('purchase-packaging');if(packaging)packaging.value='';
        const packagingUnit=document.getElementById('purchase-packaging-unit');if(packagingUnit)packagingUnit.value='';
      });
    }catch(e){console.warn('Purchase refresh failed:',e)}
  }

  function refreshReturnsSection(){
    try{
      if(typeof latestGeneratedReturn!=='undefined')latestGeneratedReturn=null;
      if(typeof window.render==='function')window.render('returns');
      requestAnimationFrame(()=>{
        const type=document.getElementById('return-type');if(type)type.value='sale';
        const reference=document.getElementById('return-reference');if(reference)reference.value='';
        const reason=document.getElementById('return-reason');if(reason)reason.value='';
        document.querySelectorAll('.return-line-check').forEach(el=>el.checked=false);
        document.querySelectorAll('.return-line-qty').forEach(el=>el.value='1');
        const lines=document.getElementById('multi-return-lines');if(lines)lines.innerHTML='<div class="empty">Choose a reference to load its medicines.</div>';
        const summary=document.getElementById('return-summary');if(summary)summary.innerHTML='<div class="empty">Choose a reference to load its medicines.</div>';
      });
    }catch(e){console.warn('Returns refresh failed:',e)}
  }

  function addRefreshButton(parent, id, label, handler){
    if(!parent||document.getElementById(id))return;
    const b=document.createElement('button');
    b.type='button';
    b.id=id;
    b.className='secondary';
    b.textContent='↻ '+label;
    b.addEventListener('click',handler);
    parent.appendChild(b);
  }

  function addRequestedRefreshButtons(){
    /* Sales & Billing: refresh only clears the current unsaved sale form. */
    const billingActions=document.querySelector('.sale-summary-panel .bill-actions');
    if(document.getElementById('sales-section-refresh')===null && billingActions && document.getElementById('bill-customer')){
      addRefreshButton(billingActions,'sales-section-refresh','Refresh sales',refreshSalesSection);
    }

    /* Purchases: refresh only clears the current unsaved purchase form. */
    const purchaseActions=document.querySelector('.sale-summary-panel .bill-actions');
    if(document.getElementById('purchase-section-refresh')===null && purchaseActions && document.getElementById('purchase-supplier')){
      addRefreshButton(purchaseActions,'purchase-section-refresh','Refresh purchase',refreshPurchaseSection);
    }

    /* Returns: one refresh button controls both Sales Return and Purchase Return fields. */
    /* Do not put inline onclick JavaScript inside a CSS selector.
       querySelector treats characters such as parentheses/quotes in that
       attribute value as selector syntax and throws a SyntaxError. */
    const findReturnButton=(panel,kind)=>[...panel.querySelectorAll('button,a,[role="button"]')].find(el=>{
      const code=String(el.getAttribute('onclick')||'');
      return code.includes(`viewMultiReturns('${kind}')`)||code.includes(`viewMultiReturns(\"${kind}\")`);
    });
    const returnPanel=[...document.querySelectorAll('.sale-summary-panel')].find(el=>findReturnButton(el,'sale'));
    if(returnPanel && document.getElementById('returns-section-refresh')===null){
      const purchaseView=findReturnButton(returnPanel,'purchase');
      const anchor=purchaseView||findReturnButton(returnPanel,'sale');
      if(anchor){
        addRefreshButton(returnPanel,'returns-section-refresh','Refresh returns',refreshReturnsSection);
        const b=document.getElementById('returns-section-refresh');
        if(b){b.style.cssText=anchor.getAttribute('style')||'width:100%;margin-top:10px';anchor.insertAdjacentElement('afterend',b);}
      }
    }
  }

  function repairPurchaseSupplierIdExact(){
    const name=document.getElementById('purchase-supplier'),idEl=document.getElementById('purchase-supplier-id');
    if(!name||!idEl)return;
    const findExisting=()=>{
      try{
        const d=typeof storeData==='function'?storeData():{};
        return (Array.isArray(d.suppliers)?d.suppliers:[]).find(s=>String(s.name||'').trim().toLowerCase()===String(name.value||'').trim().toLowerCase());
      }catch{return null}
    };
    const configuredPreview=()=>{
      try{
        const u=window.currentUser||{};
        let a={};try{a=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')}catch{}
        const prefix=String(u.supplierIdPrefix??a.supplierIdPrefix??'SUP').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)||'SUP';
        const next=Math.max(1,Number(u.supplierIdNextNumber??a.supplierIdNextNumber??u.supplierIdStartNumber??a.supplierIdStartNumber??1)||1);
        return prefix+String(next).padStart(6,'0');
      }catch{return 'SUP000001'}
    };
    const update=()=>{
      const value=String(name.value||'').trim(),existing=findExisting();
      if(existing?.supplierId){idEl.value=existing.supplierId;return}
      idEl.value=value?configuredPreview():'';
    };
    update();
    if(name.dataset.finalSupplierIdBound!=='1'){
      name.dataset.finalSupplierIdBound='1';
      name.addEventListener('input',update);
      name.addEventListener('change',update);
      name.addEventListener('blur',update);
    }
  }

  function finalSync(){
    syncPurchaseCategoryExact();
    repairPurchaseSupplierIdExact();
    addRequestedRefreshButtons();
  }

  /* Keep these repairs scoped to the requested controls only. */
  const finalObserver=new MutationObserver(finalSync);
  const finalStart=()=>{
    const root=document.getElementById('app')||document.body;
    if(root)finalObserver.observe(root,{childList:true,subtree:true});
    finalSync();
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',finalStart,{once:true});
  else finalStart();
  [0,100,300,700].forEach(ms=>setTimeout(finalSync,ms));

})();

/* ---------- Dashboard stock value: use all live inventory batches ---------- */
(function(){
  'use strict';
  const authToken=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const moneyValue=v=>typeof money==='function'?money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN',{maximumFractionDigits:2})}`;

  async function refreshDashboardStockValue(){
    if(!document.getElementById('content'))return;
    const cards=[...document.querySelectorAll('.card')];
    const card=cards.find(el=>String(el.querySelector('.card-top span')?.textContent||'').trim().toLowerCase()==='stock value');
    if(!card)return;
    try{
      const response=await fetch('/api/inventory/summary',{headers:{Authorization:`Bearer ${authToken()}`}});
      const payload=await response.json();
      const summary=payload?.summary;
      if(!response.ok||!summary)return;
      const amount=card.querySelector('.amount');
      const trend=card.querySelector('.trend');
      if(amount)amount.textContent=moneyValue(summary.inventoryValue);
      if(trend)trend.textContent=`${Number(summary.inStock||0).toLocaleString('en-IN')} medicine batches`;
    }catch(e){
      /* Keep the existing local dashboard value if live inventory is unavailable. */
      console.warn('Dashboard inventory summary unavailable:',e);
    }
  }

  const baseRender=window.render;
  if(typeof baseRender==='function'&&!window.__msmsDashboardStockValueFixed){
    window.__msmsDashboardStockValueFixed=true;
    window.render=function(page='dashboard'){
      const result=baseRender.apply(this,arguments);
      if(page==='dashboard')setTimeout(refreshDashboardStockValue,0);
      return result;
    };
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(refreshDashboardStockValue,50),{once:true});
  else setTimeout(refreshDashboardStockValue,50);
})();
