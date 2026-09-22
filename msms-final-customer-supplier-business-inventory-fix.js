/* MSMS final repair for the requested customer/supplier, inventory and business-settings issues.
   Loaded last so it works with the existing final render/workflow patches without changing layout. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const readAccount=()=>{try{return JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')}catch{return {}}};
  const writeAccount=patch=>{try{const a=readAccount();localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...a,...patch}))}catch{}};
  const getUser=()=>{try{return currentUser}catch{return window.currentUser||{}}};
  const data=()=>typeof storeData==='function'?storeData():{};
  const save=()=>typeof saveStore==='function'&&saveStore(data());
  const notifySafe=m=>typeof notify==='function'&&notify(m);
  const norm=v=>String(v??'').trim().toLowerCase();
  const value=id=>$(id)?.value?.trim()||'';

  /* -------------------------------------------------------------
     1) BUSINESS SETTINGS: durable local + database-backed persistence
     ------------------------------------------------------------- */
  const businessKey=email=>`msmsBusinessSettings:${String(email||'owner').trim().toLowerCase()}`;
  const readBusiness=email=>{try{return JSON.parse(localStorage.getItem(businessKey(email))||'{}')}catch{return {}}};
  const writeBusiness=(email,patch)=>{try{const old=readBusiness(email);localStorage.setItem(businessKey(email),JSON.stringify({...old,...patch}))}catch{}};
  const businessFields=['invoicePrefix','salesReturnPrefix','purchaseReturnPrefix','upiId','customerIdPrefix','customerIdStartNumber','customerIdNextNumber','lowStock','expiryDays','notifyLowStock','notifyExpiry','supplierIdPrefix','supplierIdStartNumber','supplierIdNextNumber'];

  function currentBusiness(){
    const u=getUser(),a=readAccount(),saved=readBusiness(u.email||a.email||'owner');
    const source={...a,...u,...saved};
    const out={};
    businessFields.forEach(k=>{if(Object.prototype.hasOwnProperty.call(source,k))out[k]=source[k]});
    return out;
  }
  function persistBusiness(patch){
    const u=getUser(),a=readAccount(),email=u.email||a.email||'owner';
    const clean={};businessFields.forEach(k=>{if(Object.prototype.hasOwnProperty.call(patch,k))clean[k]=patch[k]});
    if(!Object.keys(clean).length)return;
    writeBusiness(email,clean);
    writeAccount(clean);
    try{if(typeof saveUser==='function')saveUser(clean)}catch{}
    try{Object.assign(currentUser,clean)}catch{}
  }
  function restoreBusiness(){
    const u=getUser(),a=readAccount(),email=u.email||a.email||'owner',saved=readBusiness(email);if(!Object.keys(saved).length)return;
    const patch={};businessFields.forEach(k=>{if(Object.prototype.hasOwnProperty.call(saved,k))patch[k]=saved[k]});
    writeAccount(patch);
    try{Object.assign(currentUser,patch)}catch{}
    try{if(typeof updateUserUI==='function')updateUserUI()}catch{}
  }

  const originalOpenBusiness=window.openBusinessSettings;
  if(typeof originalOpenBusiness==='function'&&!window.__msmsFinalBusinessOpenWrapped){
    window.__msmsFinalBusinessOpenWrapped=true;
    window.openBusinessSettings=function(){
      const result=originalOpenBusiness.apply(this,arguments);
      setTimeout(()=>{
        const saved=currentBusiness();
        const map={
          invoicePrefix:'#set-sale-prefix',salesReturnPrefix:'#set-sales-return-prefix',purchaseReturnPrefix:'#set-purchase-return-prefix',upiId:'#set-upi-id',
          customerIdPrefix:'#set-customer-id-prefix',customerIdStartNumber:'#set-customer-id-start',
          supplierIdPrefix:'#set-supplier-id-prefix',supplierIdStartNumber:'#set-supplier-id-start'
        };
        Object.entries(map).forEach(([k,sel])=>{const el=$(sel);if(el&&saved[k]!==undefined)el.value=saved[k]});
        const p=$('#set-customer-id-prefix'),s=$('#set-customer-id-start'),cp=$('#customer-id-preview');
        const sp=$('#set-supplier-id-prefix'),ss=$('#set-supplier-id-start'),spv=$('#supplier-id-preview');
        const preview=(p,n)=>`${String(p||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)||'PM'}${String(Math.max(1,Number(n)||1)).padStart(6,'0')}`;
        const update=()=>{if(cp)cp.textContent=preview(p?.value,s?.value);if(spv)spv.textContent=preview(sp?.value,ss?.value)};
        p?.addEventListener('input',update);s?.addEventListener('input',update);sp?.addEventListener('input',update);ss?.addEventListener('input',update);update();
        const btn=$('#modal-save');if(!btn||btn.dataset.msmsBusinessFinal==='1')return;
        btn.dataset.msmsBusinessFinal='1';
        btn.onclick=()=>{
          const cpref=String(value('#set-customer-id-prefix')||'PM').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);
          const spref=String(value('#set-supplier-id-prefix')||'SUP').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);
          if(cpref.length<2||cpref.length>5){notifySafe('Customer ID Prefix must be 2–5 characters');return}
          if(spref.length<2||spref.length>5){notifySafe('Supplier ID Prefix must be 2–5 characters');return}
          const patch={
            invoicePrefix:value('#set-sale-prefix')||'INV',salesReturnPrefix:value('#set-sales-return-prefix')||'SR',purchaseReturnPrefix:value('#set-purchase-return-prefix')||'PR',upiId:value('#set-upi-id'),
            customerIdPrefix:cpref,customerIdStartNumber:Math.max(1,Math.min(999999,Number(value('#set-customer-id-start'))||1)),
            supplierIdPrefix:spref,supplierIdStartNumber:Math.max(1,Math.min(999999,Number(value('#set-supplier-id-start'))||1)),
            lowStock:Number(value('#set-low-stock')||10),expiryDays:Number(value('#set-expiry-days')||60),
            notifyLowStock:!!$('#set-notify-low')?.checked,notifyExpiry:!!$('#set-notify-expiry')?.checked
          };
          /* Existing sequence counters remain untouched when an administrator only changes prefix/start settings. */
          const old=currentBusiness();
          if(old.customerIdPrefix===cpref&&Number(old.customerIdStartNumber)===patch.customerIdStartNumber)patch.customerIdNextNumber=old.customerIdNextNumber||patch.customerIdStartNumber;
          else if(old.customerIdPrefix!==cpref)patch.customerIdNextNumber=patch.customerIdStartNumber;
          if(old.supplierIdPrefix===spref&&Number(old.supplierIdStartNumber)===patch.supplierIdStartNumber)patch.supplierIdNextNumber=old.supplierIdNextNumber||patch.supplierIdStartNumber;
          else if(old.supplierIdPrefix!==spref)patch.supplierIdNextNumber=patch.supplierIdStartNumber;
          persistBusiness(patch);
          $('#account-modal')?.classList.add('hidden');
          try{if(typeof refreshNotificationBadge==='function')refreshNotificationBadge()}catch{}
          try{if(typeof render==='function')render(typeof currentPageName==='function'?currentPageName():'dashboard')}catch{}
          notifySafe('Business Settings saved and preserved');
        };
      },0);
      return result;
    };
  }

  /* Apply settings after every login/start, including after database-sync restores the profile. */
  const originalStart=window.startApp;
  if(typeof originalStart==='function'&&!window.__msmsFinalBusinessStartWrapped){
    window.__msmsFinalBusinessStartWrapped=true;
    window.startApp=function(){
      const result=originalStart.apply(this,arguments);
      [0,100,400,900,1800].forEach(ms=>setTimeout(restoreBusiness,ms));
      return result;
    };
  }
  [100,500,1200].forEach(ms=>setTimeout(restoreBusiness,ms));

  /* -------------------------------------------------------------
     2) INVENTORY: remove conflicting old handlers and use one stable handler
     ------------------------------------------------------------- */
  function repairInventoryControls(){
    const root=$('#content');if(!root||!root.querySelector('#inventory-search'))return;
    const host=root.querySelector('.bulk-host[data-bulk="inventory"]');if(!host)return;
    const panel=host.closest('.panel');if(!panel)return;
    let selectAll=host.querySelector('[data-select-all]'),count=host.querySelector('.bulk-count'),del=host.querySelector('.bulk-delete'),delAll=host.querySelector('.bulk-delete-all');
    /* Clone the three controls once. This removes old direct/delegated handlers that were causing the false 'No records selected' toast. */
    if(!host.dataset.msmsFinalButtonsCloned){
      host.dataset.msmsFinalButtonsCloned='1';
      if(selectAll){const n=selectAll.cloneNode(true);selectAll.replaceWith(n);selectAll=n}
      if(del){const n=del.cloneNode(true);del.replaceWith(n);del=n}
      if(delAll){const n=delAll.cloneNode(true);delAll.replaceWith(n);delAll=n}
    }
    /* Keep the existing visual danger styling, but use unique classes so legacy delegated handlers cannot run. */
    del?.classList.remove('bulk-delete');del?.classList.add('msms-final-inventory-button');
    delAll?.classList.remove('bulk-delete-all');delAll?.classList.add('msms-final-inventory-button');
    const boxes=()=>[...panel.querySelectorAll('table.selectable-table tbody input[data-select]')];
    const sync=()=>{const bs=boxes(),n=bs.filter(b=>b.checked).length;if(selectAll){selectAll.checked=bs.length>0&&n===bs.length;selectAll.indeterminate=n>0&&n<bs.length}if(count)count.textContent=`${n} selected`;if(del)del.disabled=!n};
    if(!host.dataset.msmsFinalInventoryBound){
      host.dataset.msmsFinalInventoryBound='1';
      selectAll?.addEventListener('change',()=>{boxes().forEach(b=>b.checked=!!selectAll.checked);sync()});
      boxes().forEach(b=>b.addEventListener('change',sync));
      del?.addEventListener('click',()=>{
        const d=data(),arr=Array.isArray(d.medicines)?d.medicines:[],selected=boxes().filter(b=>b.checked);
        const records=selected.map(b=>{
          const id=String(b.dataset.msmsKey||b.value||'');let r=arr.find(x=>String(x.id??x.invoice??x.orderNo??'')===id);
          if(!r){const idx=Number(b.dataset.msmsIndex);if(Number.isInteger(idx)&&idx>=0)r=arr[idx]}
          if(!r){const cells=b.closest('tr')?.querySelectorAll('td');const n=String(cells?.[1]?.textContent||'').trim(),batch=String(cells?.[3]?.textContent||'').trim();r=arr.find(x=>norm(x.name)===norm(n)&&String(x.batch||'').trim()===batch)}
          return r;
        }).filter(Boolean).filter((r,i,a)=>a.indexOf(r)===i);
        if(!records.length){notifySafe('No records selected');sync();return}
        if(!confirm(`Move ${records.length} selected inventory record(s) to Trash?`))return;
        d.trash=Array.isArray(d.trash)?d.trash:[];const now=Date.now();
        records.forEach((r,i)=>d.trash.unshift({id:`trash-${now}-${i}-${Math.random().toString(36).slice(2,8)}`,type:'Inventory',title:r.name||r.batch||'Inventory',record:r,deletedAt:now,expiresAt:now+30*86400000}));
        const set=new Set(records);d.medicines=arr.filter(r=>!set.has(r));saveStore(d);notifySafe(`${records.length} inventory record(s) moved to Trash`);if(typeof render==='function')render('inventory');
      });
      delAll?.addEventListener('click',()=>{
        const d=data(),arr=Array.isArray(d.medicines)?d.medicines:[];if(!arr.length){notifySafe('No inventory records available');return}
        if(!confirm(`Move all ${arr.length} inventory records to Trash?`))return;
        d.trash=Array.isArray(d.trash)?d.trash:[];const now=Date.now();arr.forEach((r,i)=>d.trash.unshift({id:`trash-${now}-${i}-${Math.random().toString(36).slice(2,8)}`,type:'Inventory',title:r.name||r.batch||'Inventory',record:r,deletedAt:now,expiresAt:now+30*86400000}));d.medicines=[];saveStore(d);notifySafe('All inventory records moved to Trash');if(typeof render==='function')render('inventory');
      });
    }
    sync();
  }
  const previousRender=window.render;
  if(typeof previousRender==='function'&&!window.__msmsFinalRenderWrapped){
    window.__msmsFinalRenderWrapped=true;
    window.render=function(page){const result=previousRender.apply(this,arguments);if(page==='inventory')setTimeout(repairInventoryControls,0);return result};
  }
  setTimeout(repairInventoryControls,0);

  /* -------------------------------------------------------------
     3) CUSTOMER + SUPPLIER: persist every entered field + generated IDs
     ------------------------------------------------------------- */
  function ensureCustomerId(customer){
    const d=data();d.customers=Array.isArray(d.customers)?d.customers:[];
    let c=d.customers.find(x=>norm(x.name)===norm(customer.name)&&(!customer.mobile||String(x.mobile||'')===String(customer.mobile)));
    if(!c){c={id:Date.now()+Math.floor(Math.random()*100000),name:customer.name};d.customers.unshift(c)}
    Object.assign(c,customer);
    if(!c.customerId){try{c.customerId=typeof generateConfiguredCustomerId==='function'?generateConfiguredCustomerId():`CUS-${Date.now().toString().slice(-6)}`}catch{c.customerId=`CUS-${Date.now().toString().slice(-6)}`}}
    saveStore(d);return c;
  }
  function ensureSupplierId(supplier){
    const d=data();d.suppliers=Array.isArray(d.suppliers)?d.suppliers:[];
    let s=d.suppliers.find(x=>norm(x.name)===norm(supplier.name)&&(!supplier.mobile||String(x.mobile||'')===String(supplier.mobile)));
    if(!s){s={id:Date.now()+Math.floor(Math.random()*100000),name:supplier.name};d.suppliers.unshift(s)}
    Object.assign(s,supplier);
    if(!s.supplierId){try{s.supplierId=typeof generateConfiguredSupplierId==='function'?generateConfiguredSupplierId():`SUP-${Date.now().toString().slice(-6)}`}catch{s.supplierId=`SUP-${Date.now().toString().slice(-6)}`}}
    saveStore(d);return s;
  }

  const previousBill=window.generateLiveBill;
  if(typeof previousBill==='function'&&!window.__msmsFinalBillWrapped){
    window.__msmsFinalBillWrapped=true;
    window.generateLiveBill=function(){
      try{
        if(typeof saleDetails!=='undefined'){
          saleDetails.customer=value('#bill-customer')||saleDetails.customer||'';saleDetails.mobile=value('#bill-mobile')||saleDetails.mobile||'';saleDetails.email=value('#bill-email')||saleDetails.email||'';saleDetails.address=value('#bill-address')||saleDetails.address||'';saleDetails.city=value('#bill-city')||saleDetails.city||'';saleDetails.state=value('#bill-state')||saleDetails.state||'';saleDetails.pin=value('#bill-pin')||saleDetails.pin||'';saleDetails.customerType=value('#bill-customer-type')||saleDetails.customerType||'Retail';
        }
      }catch{}
      const details=typeof saleDetails!=='undefined'?{...saleDetails}:{};const result=previousBill.apply(this,arguments);
      try{
        if(details.customer&&!/walk-in customer/i.test(details.customer)){
          const c=ensureCustomerId({name:details.customer,mobile:details.mobile||'',email:details.email||'',address:details.address||'',city:details.city||'',state:details.state||'',pin:details.pin||'',customerType:details.customerType||'Retail'});
          const d=data();if(d.sales?.[0]){d.sales[0].customerId=c.customerId;d.sales[0].customerDetails={...details,name:details.customer,customerId:c.customerId,customerType:details.customerType||'Retail'};saveStore(d)}
        }
      }catch(e){console.warn('Customer detail persistence:',e)}
      return result;
    };
  }

  const previousPurchase=window.generatePurchaseOrder;
  if(typeof previousPurchase==='function'&&!window.__msmsFinalPurchaseWrapped){
    window.__msmsFinalPurchaseWrapped=true;
    window.generatePurchaseOrder=function(){
      try{
        if(typeof purchaseInfo!=='undefined'){
          purchaseInfo.supplier=value('#purchase-supplier')||purchaseInfo.supplier||'';purchaseInfo.mobile=value('#purchase-mobile')||purchaseInfo.mobile||'';purchaseInfo.email=value('#purchase-email')||purchaseInfo.email||'';purchaseInfo.address=value('#purchase-address')||purchaseInfo.address||'';purchaseInfo.city=value('#purchase-city')||purchaseInfo.city||'';purchaseInfo.state=value('#purchase-state')||purchaseInfo.state||'';purchaseInfo.pin=value('#purchase-pin')||purchaseInfo.pin||'';purchaseInfo.supplierId=value('#purchase-supplier-id')||purchaseInfo.supplierId||'';
        }
      }catch{}
      const info=typeof purchaseInfo!=='undefined'?{...purchaseInfo}:{};
      let supplierRecord=null;try{if(info.supplier)supplierRecord=ensureSupplierId({name:info.supplier,mobile:info.mobile||'',email:info.email||'',address:info.address||'',city:info.city||'',state:info.state||'',pin:info.pin||''})}catch(e){console.warn('Supplier detail persistence:',e)}
      if(supplierRecord)info.supplierId=supplierRecord.supplierId;
      try{if(typeof purchaseInfo!=='undefined')purchaseInfo.supplierId=info.supplierId||purchaseInfo.supplierId||''}catch{}
      const result=previousPurchase.apply(this,arguments);
      try{
        const d=data();if(d.purchases?.[0]){d.purchases[0].supplierId=info.supplierId||'';d.purchases[0].supplierDetails={name:info.supplier,mobile:info.mobile||'',email:info.email||'',address:info.address||'',city:info.city||'',state:info.state||'',pin:info.pin||'',supplierId:info.supplierId||''};saveStore(d)}
      }catch(e){console.warn('Supplier detail persistence:',e)}
      return result;
    };
  }

  /* Inject Supplier ID into the existing purchase form without changing its layout. */
  function repairPurchaseSupplierId(){
    const name=$('#purchase-supplier');if(!name)return;
    if(!$('#purchase-supplier-id'))name.parentElement?.insertAdjacentHTML('afterend',`<label>Supplier ID<input id="purchase-supplier-id" value="" placeholder="Auto-generated" readonly></label>`);
    const idEl=$('#purchase-supplier-id');if(!idEl)return;
    const d=data(),suppliers=Array.isArray(d.suppliers)?d.suppliers:[];
    const existing=suppliers.find(s=>norm(s.name)===norm(name.value));
    if(existing?.supplierId)idEl.value=existing.supplierId;
    else if(name.value.trim()){
      const u=getUser(),a=readAccount(),p=String(u.supplierIdPrefix||a.supplierIdPrefix||'SUP').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)||'SUP';
      const n=Math.max(1,Number(u.supplierIdNextNumber||a.supplierIdNextNumber||u.supplierIdStartNumber||a.supplierIdStartNumber||1));
      idEl.value=`${p}${String(n).padStart(6,'0')}`;
    }else idEl.value='';
    if(!name.dataset.msmsSupplierIdBound){
      name.dataset.msmsSupplierIdBound='1';
      const update=()=>{const s=(data().suppliers||[]).find(x=>norm(x.name)===norm(name.value));if(s?.supplierId)idEl.value=s.supplierId;else if(name.value.trim()){const u=getUser(),a=readAccount(),p=String(u.supplierIdPrefix||a.supplierIdPrefix||'SUP').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)||'SUP',n=Math.max(1,Number(u.supplierIdNextNumber||a.supplierIdNextNumber||u.supplierIdStartNumber||a.supplierIdStartNumber||1));idEl.value=`${p}${String(n).padStart(6,'0')}`}else idEl.value=''};
      name.addEventListener('input',update);name.addEventListener('change',update);
    }
  }
  const oldPurchaseRender=window.render;
  if(typeof oldPurchaseRender==='function'&&!window.__msmsPurchaseRenderWrapped){
    window.__msmsPurchaseRenderWrapped=true;
    window.render=function(page){const result=oldPurchaseRender.apply(this,arguments);if(page==='purchases')setTimeout(repairPurchaseSupplierId,0);return result};
  }
  setTimeout(repairPurchaseSupplierId,0);

  /* -------------------------------------------------------------
     4) Backfill already-saved sales/purchases so old records gain missing fields
     ------------------------------------------------------------- */
  function backfillEntities(){
    try{
      const d=data();let changed=false;d.customers=Array.isArray(d.customers)?d.customers:[];d.suppliers=Array.isArray(d.suppliers)?d.suppliers:[];
      const put=(o,k,v)=>{if(v!==undefined&&v!==null&&String(v).trim()!==''&&String(o[k]??'')!==String(v)){o[k]=v;changed=true}};
      (d.sales||[]).forEach(s=>{const cd=s.customerDetails||{},name=cd.name||s.customer||'';if(!name||/walk-in customer/i.test(name))return;let c=d.customers.find(x=>(cd.customerId&&String(x.customerId)===String(cd.customerId))||norm(x.name)===norm(name));if(!c){c={id:Date.now()+Math.floor(Math.random()*100000),name};d.customers.unshift(c);changed=true}put(c,'name',name);put(c,'customerId',cd.customerId||s.customerId);put(c,'customerType',cd.customerType||s.customerType||'Retail');['mobile','email','address','city','state','pin'].forEach(k=>put(c,k,cd[k]||s[k]));if(!c.customerId){try{c.customerId=typeof generateConfiguredCustomerId==='function'?generateConfiguredCustomerId():`CUS-${Date.now().toString().slice(-6)}`;changed=true}catch{}}});
      (d.purchases||[]).forEach(o=>{const sd=o.supplierDetails||{},name=sd.name||o.supplier||'';if(!name)return;let s=d.suppliers.find(x=>(sd.supplierId&&String(x.supplierId)===String(sd.supplierId))||norm(x.name)===norm(name));if(!s){s={id:Date.now()+Math.floor(Math.random()*100000),name};d.suppliers.unshift(s);changed=true}put(s,'name',name);put(s,'supplierId',sd.supplierId||o.supplierId);['mobile','email','address','city','state','pin'].forEach(k=>put(s,k,sd[k]||o[k]));if(!s.supplierId){try{s.supplierId=typeof generateConfiguredSupplierId==='function'?generateConfiguredSupplierId():`SUP-${Date.now().toString().slice(-6)}`;changed=true}catch{}}});
      if(changed)saveStore(d);
    }catch(e){console.warn('Entity backfill:',e)}
  }
  setTimeout(backfillEntities,200);
  setTimeout(backfillEntities,1200);

  /* Ensure the latest rendered Customers/Suppliers tables show every saved field. */
  function refreshEntityTable(page){
    if(page!=='customers'&&page!=='suppliers')return;
    const root=$('#content'),table=root?.querySelector('.selectable-table');if(!table)return;
    const d=data(),arr=Array.isArray(d[page])?d[page]:[],q=value('#'+page+'-search').toLowerCase();
    const items=arr.filter(x=>`${x.name||''} ${x.customerId||''} ${x.supplierId||''} ${x.mobile||''} ${x.email||''} ${x.address||''} ${x.city||''} ${x.state||''} ${x.pin||''}`.toLowerCase().includes(q));
    const customer=page==='customers';
    const heads=customer?['','CUSTOMER ID','CUSTOMER NAME','CUSTOMER TYPE','MOBILE','EMAIL','ADDRESS','CITY','STATE','PIN CODE','ACTION']:['','SUPPLIER ID','SUPPLIER NAME','MOBILE','EMAIL','ADDRESS','CITY','STATE','PIN CODE','ACTION'];
    table.querySelector('thead').innerHTML='<tr>'+heads.map(h=>`<th>${h}</th>`).join('')+'</tr>';
    table.querySelector('tbody').innerHTML=items.map(x=>{const id=x.id??'';const cells=customer?[x.customerId||'—',x.name||'—',x.customerType||'Retail',x.mobile||'—',x.email||'—',x.address||'—',x.city||'—',x.state||'—',x.pin||'—']:[x.supplierId||'—',x.name||'—',x.mobile||'—',x.email||'—',x.address||'—',x.city||'—',x.state||'—',x.pin||'—'];return `<tr><td><input type="checkbox" data-select data-msms-key="${esc(id)}" data-msms-index="${arr.indexOf(x)}" value="${esc(id)}"></td>${cells.map((v,i)=>`<td>${i===1?`<strong>${esc(v)}</strong>`:esc(v)}</td>`).join('')}<td><div class="history-actions"><button type="button" class="more" onclick="openEntityDetails('${page}','${esc(id)}')">View</button><button type="button" class="more" onclick="editEntityRecord('${page}','${esc(id)}')">Edit</button></div></td></tr>`}).join('')||`<tr><td colspan="${heads.length}" class="empty">No ${customer?'customer':'supplier'} record found.</td></tr>`;
  }
  const renderForEntities=window.render;
  if(typeof renderForEntities==='function'&&!window.__msmsEntityRenderWrapped){
    window.__msmsEntityRenderWrapped=true;
    window.render=function(page){const result=renderForEntities.apply(this,arguments);if(page==='customers'||page==='suppliers')setTimeout(()=>refreshEntityTable(page),0);return result};
  }
  setTimeout(()=>refreshEntityTable('customers'),300);setTimeout(()=>refreshEntityTable('suppliers'),300);
})();
