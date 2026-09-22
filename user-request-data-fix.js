/* MSMS requested data workflow fixes. Preserves existing layout and functionality. */
(function(){
  'use strict';
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=v=>Math.max(0,Number(v)||0);
  const moneySafe=v=>typeof money==='function'?money(num(v)):`₹${num(v).toLocaleString('en-IN',{maximumFractionDigits:2})}`;

  /* ---------- Billing: customer identity + complete contact details ---------- */
  function injectBillingFields(){
    const name=$('#bill-customer'), mobile=$('#bill-mobile');
    if(!name||!mobile)return;
    if(!$('#bill-email')){
      const anchor=mobile.parentElement;
      anchor?.insertAdjacentHTML('afterend',`
        <label>Customer email<input id="bill-email" type="email" placeholder="Email address" value="${esc(window.saleDetails?.email||'')}"></label>
        <label>Customer address<input id="bill-address" placeholder="Full address" value="${esc(window.saleDetails?.address||'')}"></label>
        <label>City<input id="bill-city" placeholder="City" value="${esc(window.saleDetails?.city||'')}"></label>
        <label>State<input id="bill-state" placeholder="State" value="${esc(window.saleDetails?.state||'')}"></label>
        <label>PIN Code<input id="bill-pin" inputmode="numeric" placeholder="PIN Code" value="${esc(window.saleDetails?.pin||'')}"></label>
        <label>Customer Type<select id="bill-customer-type"><option value="Retail">Retail</option><option value="Wholesale">Wholesale</option><option value="Credit Customer">Credit Customer</option></select></label>`);
      if($('#bill-customer-type'))$('#bill-customer-type').value=window.saleDetails?.customerType||'Retail';
    }
    if(!$('#bill-customer-id')){
      mobile.parentElement?.insertAdjacentHTML('afterend',`<label>Customer ID<input id="bill-customer-id" value="${esc(window.saleDetails?.customerId||'')}" placeholder="Auto-generated" readonly></label>`);
    }
    const fill=()=>{
      const c=(storeData().customers||[]).find(x=>String(x.name||'').trim().toLowerCase()===String(name.value||'').trim().toLowerCase());
      if(!c)return;
      [['mobile',c.mobile],['email',c.email],['address',c.address],['city',c.city],['state',c.state],['pin',c.pin],['customerId',c.customerId||c.id],['customerType',c.customerType||'Retail']].forEach(([k,v])=>{const el=$('#bill-'+(k==='customerId'?'customer-id':k.replace(/[A-Z]/g,m=>'-'+m.toLowerCase())));if(el)el.value=v||''});
      if($('#bill-customer-type'))$('#bill-customer-type').value=c.customerType||'Retail';
      if(typeof saveSaleDetails==='function')saveSaleDetails();
    };
    name.addEventListener('change',fill);name.addEventListener('input',()=>{if(name.value.length<2)return});
    ['bill-email','bill-address','bill-city','bill-state','bill-pin','bill-customer-type'].forEach(id=>$('#'+id)?.addEventListener('input',()=>saveCustomerFields()));
    $('#bill-customer-type')?.addEventListener('change',saveCustomerFields);
    fill();
  }
  function saveCustomerFields(){
    if(typeof saleDetails==='undefined')return;
    saleDetails.email=$('#bill-email')?.value||saleDetails.email||'';
    saleDetails.address=$('#bill-address')?.value||saleDetails.address||'';
    saleDetails.city=$('#bill-city')?.value||saleDetails.city||'';
    saleDetails.state=$('#bill-state')?.value||saleDetails.state||'';
    saleDetails.pin=$('#bill-pin')?.value||saleDetails.pin||'';
    saleDetails.customerId=$('#bill-customer-id')?.value||saleDetails.customerId||'';
    saleDetails.customerType=$('#bill-customer-type')?.value||saleDetails.customerType||'Retail';
    if(!saleDetails.customerId && saleDetails.customer && !/walk-in customer/i.test(String(saleDetails.customer))){
      saleDetails.customerId=(typeof generateConfiguredCustomerId==='function'?generateConfiguredCustomerId():`CUS-${String(Date.now()).slice(-6)}`);
      if($('#bill-customer-id'))$('#bill-customer-id').value=saleDetails.customerId;
    }
  }
  const oldSaveSale=window.saveSaleDetails;
  window.saveSaleDetails=function(){const r=typeof oldSaveSale==='function'?oldSaveSale():undefined;saveCustomerFields();return r};
  const oldGenerateSale=window.generateLiveBill;
  window.generateLiveBill=function(){
    saveCustomerFields();
    const details={...(window.saleDetails||{})},name=String(details.customer||'').trim();
    if(name&&!/walk-in customer/i.test(name)){
      const data=storeData();data.customers=data.customers||[];
      let c=data.customers.find(x=>String(x.name||'').trim().toLowerCase()===name.toLowerCase() && (!details.mobile||String(x.mobile||'')===String(details.mobile)));
      if(!c)c={id:Date.now()+Math.floor(Math.random()*10000),name};
      c.customerId=c.customerId||(typeof generateConfiguredCustomerId==='function'?generateConfiguredCustomerId():`CUS-${String(c.id).slice(-6)}`);
      Object.assign(c,{name,mobile:details.mobile||'',email:details.email||'',address:details.address||'',city:details.city||'',state:details.state||'',pin:details.pin||'',customerType:details.customerType||'Retail'});
      if(!data.customers.includes(c))data.customers.unshift(c);
      saveStore(data);
      details.customerId=c.customerId;
      if($('#bill-customer-id'))$('#bill-customer-id').value=c.customerId;
      saleDetails.customerId=c.customerId;
    }
    if(typeof oldGenerateSale==='function')oldGenerateSale();
    const data=storeData(),sale=data.sales?.[0];
    if(sale&&name&&!/walk-in customer/i.test(name)){
      sale.customerDetails={name,mobile:details.mobile||'',email:details.email||'',address:details.address||'',city:details.city||'',state:details.state||'',pin:details.pin||'',customerId:details.customerId||'',customerType:details.customerType||'Retail'};
      sale.customerId=details.customerId||sale.customerId||'';
      sale.customerType=details.customerType||sale.customerType||'Retail';
      saveStore(data);
    }
  };

  /* ---------- Purchases: supplier details + aggregate purchase balance ---------- */
  function injectPurchaseFields(){
    const supplier=$('#purchase-supplier'),mobile=$('#purchase-mobile');
    if(!supplier||!mobile)return;
    if(!$('#purchase-email'))mobile.parentElement?.insertAdjacentHTML('afterend',`
      <label>Supplier email<input id="purchase-email" type="email" placeholder="Email address" value="${esc(window.purchaseInfo?.email||'')}"></label>
      <label>Supplier address<input id="purchase-address" placeholder="Full address" value="${esc(window.purchaseInfo?.address||'')}"></label>
      <label>City<input id="purchase-city" placeholder="City" value="${esc(window.purchaseInfo?.city||'')}"></label>
      <label>State<input id="purchase-state" placeholder="State" value="${esc(window.purchaseInfo?.state||'')}"></label>
      <label>PIN Code<input id="purchase-pin" inputmode="numeric" placeholder="PIN Code" value="${esc(window.purchaseInfo?.pin||'')}"></label>`);
    const fill=()=>{
      const s=(storeData().suppliers||[]).find(x=>String(x.name||'').trim().toLowerCase()===String(supplier.value||'').trim().toLowerCase());
      if(!s)return;
      ['mobile','email','address','city','state','pin'].forEach(k=>{const el=$('#purchase-'+k);if(el)el.value=s[k]||''});
      if(typeof savePurchaseInfo==='function')savePurchaseInfo();
    };
    supplier.addEventListener('change',fill);
    ['purchase-email','purchase-address','purchase-city','purchase-state','purchase-pin'].forEach(id=>$('#'+id)?.addEventListener('input',()=>savePurchaseSupplierFields()));
    fill();
  }
  function savePurchaseSupplierFields(){
    if(typeof purchaseInfo==='undefined')return;
    purchaseInfo.email=$('#purchase-email')?.value||purchaseInfo.email||'';
    purchaseInfo.address=$('#purchase-address')?.value||purchaseInfo.address||'';
    purchaseInfo.city=$('#purchase-city')?.value||purchaseInfo.city||'';
    purchaseInfo.state=$('#purchase-state')?.value||purchaseInfo.state||'';
    purchaseInfo.pin=$('#purchase-pin')?.value||purchaseInfo.pin||'';
  }
  const oldSavePurchase=window.savePurchaseInfo;
  window.savePurchaseInfo=function(){const r=typeof oldSavePurchase==='function'?oldSavePurchase():undefined;savePurchaseSupplierFields();return r};
  const oldGeneratePurchase=window.generatePurchaseOrder;
  window.generatePurchaseOrder=function(){
    savePurchaseSupplierFields();
    const info={...(window.purchaseInfo||{})};
    if(info.supplier){
      const data=storeData();data.suppliers=data.suppliers||[];
      let s=data.suppliers.find(x=>String(x.name||'').trim().toLowerCase()===String(info.supplier).trim().toLowerCase() && (!info.mobile||String(x.mobile||'')===String(info.mobile)));
      if(!s)s={id:Date.now()+Math.floor(Math.random()*10000),name:info.supplier};
      s.supplierId=s.supplierId||`SUP-${String(s.id).slice(-6)}`;
      Object.assign(s,{name:info.supplier,mobile:info.mobile||'',email:info.email||'',address:info.address||'',city:info.city||'',state:info.state||'',pin:info.pin||''});
      if(!data.suppliers.includes(s))data.suppliers.unshift(s);saveStore(data);
    }
    if(typeof oldGeneratePurchase==='function')oldGeneratePurchase();
    const data=storeData(),order=data.purchases?.[0];
    if(order&&info.supplier){
      order.supplierDetails={name:info.supplier,mobile:info.mobile||'',email:info.email||'',address:info.address||'',city:info.city||'',state:info.state||'',pin:info.pin||'',supplierId:(data.suppliers||[]).find(s=>String(s.name).toLowerCase()===String(info.supplier).toLowerCase())?.supplierId||''};
      order.supplierId=order.supplierDetails.supplierId;
      data.purchaseOutstanding=(data.purchases||[]).reduce((sum,p)=>sum+num(p.balance),0);
      saveStore(data);
    }
  };

  function updatePurchaseBalanceTotal(){
    const data=storeData(),current=typeof purchaseTotal==='function'?purchaseTotal():0;
    const paid=typeof paidForPurchase==='function'?paidForPurchase(current):(window.purchaseInfo?.payment==='Credit'?0:current);
    const currentBalance=Math.max(0,current-paid);
    const previous=(data.purchases||[]).reduce((sum,p)=>sum+num(p.balance),0);
    const totalDue=previous+currentBalance;
    document.querySelectorAll('.sale-summary-panel .summary-line').forEach(line=>{
      if(line.firstElementChild?.textContent?.trim()==='Total purchase balance')line.lastElementChild.textContent=moneySafe(totalDue);
    });
  }
  const oldPurchasePage=window.purchasePage;
  window.purchasePage=function(){
    const html=typeof oldPurchasePage==='function'?oldPurchasePage():'';
    return html.replace(/<div class="summary-line total"><span>Purchase balance<\/span><span>[^<]*<\/span><\/div>/,m=>m+`<div class="summary-line total"><span>Total purchase balance</span><span>${moneySafe((storeData().purchases||[]).reduce((s,p)=>s+num(p.balance),0))}</span></div>`);
  };

  /* ---------- Logout: revoke cloud session, clear both token stores, then return home ---------- */
  function bindReliableLogout(){
    const button=$('#logout');if(!button||button.dataset.msmsReliableLogout==='1')return;
    button.dataset.msmsReliableLogout='1';
    button.onclick=async e=>{
      e.preventDefault();e.stopImmediatePropagation();
      try{if(typeof cleanupPendingDocuments==='function')await cleanupPendingDocuments()}catch{}
      try{await fetch('/api/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})}catch{}
      localStorage.removeItem('pragatiAuthToken');sessionStorage.removeItem('pragatiCloudSession');localStorage.removeItem('pragatiCloudSession');
      $('#profile-menu')?.classList.add('hidden');$('#app')?.classList.add('hidden');$('#public-home')?.classList.remove('hidden');
      if($('#login-password'))$('#login-password').value='';
      try{notify('You have been logged out')}catch{}
    };
  }

  function refreshAfterRender(){
    setTimeout(()=>{
      injectBillingFields();injectPurchaseFields();updatePurchaseBalanceTotal();bindReliableLogout();
      /* Keep customer/supplier directory records fully populated when old records exist. */
      const d=storeData();
      (d.customers||[]).forEach(c=>{c.customerId=c.customerId||(typeof generateConfiguredCustomerId==='function'?generateConfiguredCustomerId():`CUS-${String(c.id||Date.now()).slice(-6)}`);c.customerType=c.customerType||'Retail'});
      (d.suppliers||[]).forEach(s=>{s.supplierId=s.supplierId||`SUP-${String(s.id||Date.now()).slice(-6)}`});
      saveStore(d);
    },0);
  }
  const originalRender=window.render;
  if(typeof originalRender==='function')window.render=function(page){const result=originalRender.apply(this,arguments);refreshAfterRender();return result};
  refreshAfterRender();
})();
