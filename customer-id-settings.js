/* Customer ID Settings - Business Settings only; preserves existing IDs. */
(function(){
  'use strict';
  const PREFIX_DEFAULT='PM';
  const START_DEFAULT=1;
  const getUser=()=>window.currentUser||{};
  const readAccount=()=>{try{return JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')}catch{return {}}};
  const saveCfg=(patch)=>{
    try{if(typeof saveUser==='function')saveUser(patch);else{const account=readAccount();localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...account,...patch}));}}catch{}
    if(window.currentUser)Object.assign(window.currentUser,patch);
    try{localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...readAccount(),...patch,...(window.currentUser||{})}));}catch{}
    if(typeof updateUserUI==='function')updateUserUI();
  };
  const normalizePrefix=v=>String(v??'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);
  const normalizeStart=v=>Math.max(1,Math.min(999999,parseInt(v,10)||START_DEFAULT));
  const config=()=>{
    const u=getUser(), a=readAccount();
    return {prefix:normalizePrefix(u.customerIdPrefix??a.customerIdPrefix??PREFIX_DEFAULT)||PREFIX_DEFAULT,
      start:normalizeStart(u.customerIdStartNumber??a.customerIdStartNumber??START_DEFAULT),
      next:normalizeStart(u.customerIdNextNumber??a.customerIdNextNumber??(u.customerIdStartNumber??a.customerIdStartNumber??START_DEFAULT))};
  };
  const allRecords=()=>{
    let d={}; try{d=typeof storeData==='function'?storeData():JSON.parse(localStorage.getItem(typeof storeKey==='function'?storeKey():'pragatiMedicalStore')||'{}')}catch{}
    const active=Array.isArray(d.customers)?d.customers:[];
    const trash=Array.isArray(d.trash)?d.trash:[];
    return active.concat(trash.filter(t=>String(t.type||'').toLowerCase()==='customer').map(t=>t.record||{}));
  };
  const usedNumbers=(prefix)=>{
    const re=new RegExp('^'+String(prefix).replace(/[.*+?^${}()|[\\]\\]/g,'\\$&')+'(\\d{6})$');
    const nums=new Set();
    allRecords().forEach(c=>{const id=String(c.customerId||'');const m=id.match(re);if(m)nums.add(Number(m[1]));});
    return nums;
  };
  function generateCustomerId(){
    const cfg=config(); const used=usedNumbers(cfg.prefix);
    let n=Math.max(cfg.start,cfg.next);
    while(used.has(n) && n<999999)n++;
    if(n>999999)throw new Error('Customer ID sequence limit reached for this prefix.');
    const id=cfg.prefix+String(n).padStart(6,'0');
    saveCfg({customerIdNextNumber:n+1});
    return id;
  }
  function ensureCustomerIdFor(name,current){
    const n=String(name||'').trim();
    if(!n || /walk-in customer/i.test(n))return '';
    const d=typeof storeData==='function'?storeData():{customers:[]};
    const existing=(d.customers||[]).find(c=>String(c.name||'').trim().toLowerCase()===n.toLowerCase());
    if(existing && existing.customerId)return existing.customerId;
    if(current && String(current).trim())return String(current).trim();
    return generateCustomerId();
  }
  window.generateConfiguredCustomerId=generateCustomerId;
  window.ensureConfiguredCustomerId=ensureCustomerIdFor;

  function preview(prefix,start){return normalizePrefix(prefix)||PREFIX_DEFAULT+String(normalizeStart(start)).padStart(6,'0');}
  function openSettings(){
    const preferences=typeof notificationPreferences==='function'?notificationPreferences():{};
    const u=getUser(), a=readAccount();
    const prefix=normalizePrefix(u.customerIdPrefix??a.customerIdPrefix??PREFIX_DEFAULT)||PREFIX_DEFAULT;
    const start=normalizeStart(u.customerIdStartNumber??a.customerIdStartNumber??START_DEFAULT);
    const currentPreview=prefix+String(start).padStart(6,'0');
    modal('Business Settings','Configure billing, customer IDs, return prefixes, stock alerts and payment defaults.',`
      <div class="account-section">
        <h3>Invoice & return prefixes</h3>
        <div class="form-grid">
          <label>Sale invoice / bill prefix<input id="set-sale-prefix" value="${escapeHtml(u.invoicePrefix||'INV')}"></label>
          <label>Sales return invoice / bill prefix<input id="set-sales-return-prefix" value="${escapeHtml(u.salesReturnPrefix||'SR')}"></label>
          <label>Purchase return invoice / bill prefix<input id="set-purchase-return-prefix" value="${escapeHtml(u.purchaseReturnPrefix||'PR')}"></label>
          <label>UPI ID<input id="set-upi-id" value="${escapeHtml(u.upiId||'')}" placeholder="example@upi"></label>
        </div>
      </div>
      <div class="account-section" id="customer-id-settings">
        <h3>Customer ID Settings</h3>
        <p style="margin:0 0 12px;color:#688491">New customer IDs use a 2–5 character prefix followed by a 6-digit sequential number. Existing customer IDs never change.</p>
        <div class="form-grid">
          <label>Customer ID Prefix<input id="set-customer-id-prefix" maxlength="5" minlength="2" pattern="[A-Za-z0-9]{2,5}" value="${escapeHtml(prefix)}" placeholder="PM" autocomplete="off"></label>
          <label>Starting number<input id="set-customer-id-start" type="number" min="1" max="999999" step="1" value="${start}"></label>
        </div>
        <div class="option-row" style="margin-top:12px"><span><strong>Live Preview</strong><small>Example of the next sequence for the selected configuration.</small></span><strong id="customer-id-preview" style="font-size:18px;letter-spacing:.5px">${escapeHtml(currentPreview)}</strong></div>
      </div>
      <div class="account-section">
        <h3>Stock alert controls</h3>
        <div class="form-grid">
          <label>Low stock alert limit<input id="set-low-stock" type="number" min="0" value="${Number(u.lowStock||10)}"></label>
          <label>Expiry alert days<input id="set-expiry-days" type="number" min="1" value="${Number(u.expiryDays||60)}"></label>
          <label class="check"><input id="set-notify-low" type="checkbox" ${preferences.lowStock?'checked':''}> Low stock notification</label>
          <label class="check"><input id="set-notify-expiry" type="checkbox" ${preferences.expiry?'checked':''}> Expiry notification</label>
        </div>
      </div>`, 'Save business settings');
    const p=$('#set-customer-id-prefix'),s=$('#set-customer-id-start'),prev=$('#customer-id-preview');
    const updatePreview=()=>{const pp=normalizePrefix(p.value);const ss=normalizeStart(s.value);prev.textContent=(pp||'PM')+String(ss).padStart(6,'0');p.setCustomValidity(pp.length>=2&&pp.length<=5?'':'Use 2–5 letters or numbers');};
    p.oninput=updatePreview;s.oninput=updatePreview;updatePreview();
    $('#modal-save').onclick=()=>{
      const pp=normalizePrefix(p.value), ss=normalizeStart(s.value);
      if(pp.length<2||pp.length>5){notify('Customer ID Prefix must be 2–5 characters');p.focus();return;}
      saveCfg({invoicePrefix:$('#set-sale-prefix').value.trim()||'INV',salesReturnPrefix:$('#set-sales-return-prefix').value.trim()||'SR',purchaseReturnPrefix:$('#set-purchase-return-prefix').value.trim()||'PR',upiId:$('#set-upi-id').value.trim(),customerIdPrefix:pp,customerIdStartNumber:ss,customerIdNextNumber:ss,lowStock:Number($('#set-low-stock').value||10),expiryDays:Number($('#set-expiry-days').value||60),notifyLowStock:$('#set-notify-low').checked,notifyExpiry:$('#set-notify-expiry').checked});
      $('#account-modal').classList.add('hidden');
      if(typeof refreshNotificationBadge==='function')refreshNotificationBadge();
      if(typeof render==='function')render(typeof currentPageName==='function'?currentPageName():'dashboard');
      notify('Business Settings saved');
    };
  }
  window.openBusinessSettings=openSettings;
  if(typeof $==='function'){
    const btn=$('#manage-account'); if(btn)btn.onclick=openSettings;
  }

  /* Generate the configured ID at the point a new billing customer is created. */
  const oldGenerate=window.generateLiveBill;
  if(typeof oldGenerate==='function'){
    window.generateLiveBill=function(){
      try{
        if(typeof saleDetails!=='undefined'){
          const name=String(saleDetails.customer||'').trim();
          if(name&&!/walk-in customer/i.test(name)&&!saleDetails.customerId)saleDetails.customerId=ensureCustomerIdFor(name,'');
          const el=document.querySelector('#bill-customer-id');if(el&&saleDetails.customerId)el.value=saleDetails.customerId;
        }
      }catch(e){}
      return oldGenerate.apply(this,arguments);
    };
  }

  /* Keep IDs immutable and ensure any new customer created from the directory gets one. */
  const oldOpenEntity=window.openEntityForm;
  if(typeof oldOpenEntity==='function'){
    window.openEntityForm=function(kind){
      oldOpenEntity.apply(this,arguments);
      if(kind!=='customers')return;
      setTimeout(()=>{
        const save=$('#modal-save'); if(!save||save.dataset.customerIdWrapped==='1')return;
        save.dataset.customerIdWrapped='1';
        save.addEventListener('click',()=>{
          setTimeout(()=>{
            try{
              const d=storeData(); const c=(d.customers||[])[0];
              if(c&&!c.customerId){c.customerId=generateCustomerId();saveStore(d);if(typeof render==='function')render('customers');}
            }catch(e){}
          },0);
        },true);
      },0);
    };
  }
})();
