/* MSMS customer/supplier complete-data + supplier-ID fix.
 * Appended patch: preserves existing page shell and only fills missing entity data.
 */
(function(){
  'use strict';
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm=v=>String(v??'').trim().toLowerCase();
  const readAccount=()=>{try{return JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')}catch{return {}}};
  const saveAccountPatch=patch=>{
    try{if(typeof saveUser==='function')saveUser(patch);}catch{}
    try{const a=readAccount();localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...a,...patch}));}catch{}
    if(window.currentUser)Object.assign(window.currentUser,patch);
  };

  /* ---------- Supplier ID configuration ---------- */
  const supplierCfg=()=>{
    const u=window.currentUser||{},a=readAccount();
    const prefix=String(u.supplierIdPrefix??a.supplierIdPrefix??'SUP').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)||'SUP';
    const start=Math.max(1,Math.min(999999,parseInt(u.supplierIdStartNumber??a.supplierIdStartNumber??1,10)||1));
    const next=Math.max(1,Math.min(999999,parseInt(u.supplierIdNextNumber??a.supplierIdNextNumber??start,10)||start));
    return {prefix,start,next};
  };
  function generateConfiguredSupplierId(){
    const cfg=supplierCfg(),d=typeof storeData==='function'?storeData():{},used=new Set();
    const all=[...(Array.isArray(d.suppliers)?d.suppliers:[])];
    (Array.isArray(d.trash)?d.trash:[]).filter(x=>norm(x.type)==='supplier').forEach(x=>all.push(x.record||{}));
    const re=new RegExp('^'+cfg.prefix.replace(/[.*+?^${}()|[\\]\\]/g,'\\$&')+'(\\d{6})$');
    all.forEach(s=>{const m=String(s.supplierId||'').match(re);if(m)used.add(Number(m[1]));});
    let n=Math.max(cfg.start,cfg.next);while(used.has(n)&&n<999999)n++;
    if(n>999999)throw new Error('Supplier ID sequence limit reached for this prefix.');
    const id=cfg.prefix+String(n).padStart(6,'0');
    saveAccountPatch({supplierIdNextNumber:n+1});
    return id;
  }
  window.generateConfiguredSupplierId=generateConfiguredSupplierId;

  /* ---------- Backfill/merge complete details from saved sales and purchases ---------- */
  function syncEntityDetails(){
    if(typeof storeData!=='function'||typeof saveStore!=='function')return;
    const d=storeData();d.customers=Array.isArray(d.customers)?d.customers:[];d.suppliers=Array.isArray(d.suppliers)?d.suppliers:[];
    let changed=false;
    const put=(obj,key,val)=>{if(val!==undefined&&val!==null&&String(val).trim()!==''&&String(obj[key]??'')!==String(val)){obj[key]=val;changed=true;}};
    (d.sales||[]).forEach(s=>{
      const cd=s.customerDetails||{};const name=cd.name||s.customer||'';if(!name||norm(name)==='walk-in customer')return;
      let c=d.customers.find(x=>(cd.customerId&&String(x.customerId)===String(cd.customerId))||(norm(x.name)===norm(name)&&(!cd.mobile||String(x.mobile||'')===String(cd.mobile))));
      if(!c){c={id:Date.now()+Math.floor(Math.random()*100000),name};d.customers.unshift(c);changed=true;}
      put(c,'name',name);put(c,'customerId',cd.customerId||s.customerId);put(c,'customerType',cd.customerType||s.customerType||'Retail');put(c,'mobile',cd.mobile||s.mobile);put(c,'email',cd.email);put(c,'address',cd.address);put(c,'city',cd.city);put(c,'state',cd.state);put(c,'pin',cd.pin);
    });
    (d.purchases||[]).forEach(o=>{
      const sd=o.supplierDetails||{};const name=sd.name||o.supplier||'';if(!name)return;
      let s=d.suppliers.find(x=>(sd.supplierId&&String(x.supplierId)===String(sd.supplierId))||(norm(x.name)===norm(name)&&(!sd.mobile||String(x.mobile||'')===String(sd.mobile))));
      if(!s){s={id:Date.now()+Math.floor(Math.random()*100000),name};d.suppliers.unshift(s);changed=true;}
      put(s,'name',name);put(s,'supplierId',sd.supplierId||o.supplierId);put(s,'mobile',sd.mobile||o.mobile);put(s,'email',sd.email);put(s,'address',sd.address);put(s,'city',sd.city);put(s,'state',sd.state);put(s,'pin',sd.pin);
    });
    /* Ensure every supplier created previously has an ID, without changing an existing ID. */
    d.suppliers.forEach(s=>{if(!s.supplierId){try{s.supplierId=generateConfiguredSupplierId();changed=true;}catch{}}});
    if(changed)saveStore(d);
  }

  /* ---------- Make billing/purchase captures retain every field ---------- */
  const oldGenSale=window.generateLiveBill;
  if(typeof oldGenSale==='function'&&!window.__completeCustomerSaleWrapped){
    window.__completeCustomerSaleWrapped=true;
    window.generateLiveBill=function(){
      const ids=['email','address','city','state','pin','customer-type'];
      ids.forEach(k=>{const el=document.getElementById('bill-'+k);if(el&&typeof saleDetails!=='undefined')saleDetails[k==='customer-type'?'customerType':k]=el.value||saleDetails[k==='customer-type'?'customerType':k]||''});
      if(typeof saleDetails!=='undefined'){const m=document.getElementById('bill-mobile');if(m)saleDetails.mobile=m.value||saleDetails.mobile||'';const n=document.getElementById('bill-customer');if(n)saleDetails.customer=n.value||saleDetails.customer||'';}
      const result=oldGenSale.apply(this,arguments);setTimeout(syncEntityDetails,0);return result;
    };
  }
  const oldGenPurchase=window.generatePurchaseOrder;
  if(typeof oldGenPurchase==='function'&&!window.__completeSupplierPurchaseWrapped){
    window.__completeSupplierPurchaseWrapped=true;
    window.generatePurchaseOrder=function(){
      ['email','address','city','state','pin'].forEach(k=>{const el=document.getElementById('purchase-'+k);if(el&&typeof purchaseInfo!=='undefined')purchaseInfo[k]=el.value||purchaseInfo[k]||''});
      if(typeof purchaseInfo!=='undefined'){const n=document.getElementById('purchase-supplier');if(n)purchaseInfo.supplier=n.value||purchaseInfo.supplier||'';const m=document.getElementById('purchase-mobile');if(m)purchaseInfo.mobile=m.value||purchaseInfo.mobile||'';}
      /* Assign the configured Supplier ID before the original purchase workflow saves the order. */
      try{if(typeof purchaseInfo!=='undefined'&&purchaseInfo.supplier){const d=storeData();d.suppliers=Array.isArray(d.suppliers)?d.suppliers:[];let s=d.suppliers.find(x=>norm(x.name)===norm(purchaseInfo.supplier)&&(!purchaseInfo.mobile||String(x.mobile||'')===String(purchaseInfo.mobile)));if(!s){s={id:Date.now()+Math.floor(Math.random()*100000),name:purchaseInfo.supplier};d.suppliers.unshift(s);}if(!s.supplierId)s.supplierId=generateConfiguredSupplierId();Object.assign(s,{name:purchaseInfo.supplier,mobile:purchaseInfo.mobile||s.mobile||'',email:purchaseInfo.email||s.email||'',address:purchaseInfo.address||s.address||'',city:purchaseInfo.city||s.city||'',state:purchaseInfo.state||s.state||'',pin:purchaseInfo.pin||s.pin||''});saveStore(d);} }catch(e){}
      const result=oldGenPurchase.apply(this,arguments);setTimeout(syncEntityDetails,0);return result;
    };
  }

  /* ---------- Add Supplier ID field to Create Purchase Order ---------- */
  function showSupplierIdOnPurchase(){
    const name=document.getElementById('purchase-supplier');if(!name)return;
    if(!document.getElementById('purchase-supplier-id'))name.parentElement?.insertAdjacentHTML('afterend',`<label>Supplier ID<input id="purchase-supplier-id" value="" placeholder="Auto-generated" readonly></label>`);
    const idEl=document.getElementById('purchase-supplier-id');
    const find=()=>{const s=(storeData().suppliers||[]).find(x=>norm(x.name)===norm(name.value));if(s?.supplierId){idEl.value=s.supplierId;return s.supplierId}if(name.value.trim()){const id=generateConfiguredSupplierId();idEl.value=id;return id}idEl.value='';return ''};
    if(!idEl.dataset.bound){idEl.dataset.bound='1';name.addEventListener('change',find);name.addEventListener('input',()=>{const s=(storeData().suppliers||[]).find(x=>norm(x.name)===norm(name.value));idEl.value=s?.supplierId||''});}
    find();
  }

  /* ---------- Business Settings: Supplier ID prefix + starting number + preview ---------- */
  const oldSettings=window.openBusinessSettings;
  if(typeof oldSettings==='function'&&!window.__supplierSettingsWrapped){
    window.__supplierSettingsWrapped=true;
    window.openBusinessSettings=function(){
      oldSettings.apply(this,arguments);
      setTimeout(()=>{
        const modalBody=document.getElementById('account-modal-content');
        const save=document.getElementById('modal-save');
        if(!modalBody||!save||document.getElementById('supplier-id-settings'))return;
        const cfg=supplierCfg();
        const block=document.createElement('div');block.className='account-section';block.id='supplier-id-settings';block.innerHTML=`<h3>Supplier ID Settings</h3><p style="margin:0 0 12px;color:#688491">New supplier IDs use a 2–5 character prefix followed by a 6-digit sequential number. Existing supplier IDs never change.</p><div class="form-grid"><label>Supplier ID Prefix<input id="set-supplier-id-prefix" maxlength="5" minlength="2" value="${esc(cfg.prefix)}" placeholder="SUP" autocomplete="off"></label><label>Starting number<input id="set-supplier-id-start" type="number" min="1" max="999999" value="${cfg.start}"></label></div><div class="option-row" style="margin-top:12px"><span><strong>Live Preview</strong><small>Example of the next supplier ID.</small></span><strong id="supplier-id-preview" style="font-size:18px;letter-spacing:.5px">${esc(cfg.prefix+String(cfg.start).padStart(6,'0'))}</strong></div>`;
        const customer=document.getElementById('customer-id-settings');
        if(customer?.parentElement)customer.parentElement.insertBefore(block,customer.nextSibling);else save.parentElement?.insertBefore(block,save);
        const p=document.getElementById('set-supplier-id-prefix'),s=document.getElementById('set-supplier-id-start'),pr=document.getElementById('supplier-id-preview');
        const update=()=>{const pp=String(p.value||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);const ss=Math.max(1,Math.min(999999,parseInt(s.value,10)||1));pr.textContent=(pp||'SUP')+String(ss).padStart(6,'0');p.setCustomValidity(pp.length>=2&&pp.length<=5?'':'Use 2–5 letters or numbers');};p.oninput=update;s.oninput=update;update();
        save.addEventListener('click',function(){const pp=String(p.value||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5),ss=Math.max(1,Math.min(999999,parseInt(s.value,10)||1));if(pp.length>=2&&pp.length<=5)saveAccountPatch({supplierIdPrefix:pp,supplierIdStartNumber:ss,supplierIdNextNumber:ss});},true);
      },20);
    };
  }

  /* ---------- Entity table: always display complete saved details ---------- */
  function refreshEntity(page){
    if(page!=='customers'&&page!=='suppliers')return;
    syncEntityDetails();
    const table=document.querySelector('#content .selectable-table');if(!table)return;
    const d=storeData(),items=Array.isArray(d[page])?d[page]:[],q=norm(document.getElementById(page+'-search')?.value);const customer=page==='customers';
    const filtered=items.filter(x=>`${x.customerId||''} ${x.supplierId||''} ${x.name||''} ${x.mobile||''} ${x.email||''} ${x.address||''} ${x.city||''} ${x.state||''} ${x.pin||''}`.toLowerCase().includes(q));
    const heads=customer?['','CUSTOMER ID','CUSTOMER NAME','CUSTOMER TYPE','MOBILE','EMAIL','ADDRESS','CITY','STATE','PIN CODE','ACTION']:['','SUPPLIER ID','SUPPLIER NAME','MOBILE','EMAIL','ADDRESS','CITY','STATE','PIN CODE','ACTION'];
    table.querySelector('thead').innerHTML='<tr>'+heads.map(h=>`<th>${h}</th>`).join('')+'</tr>';
    table.querySelector('tbody').innerHTML=filtered.map(item=>{
      const id=customer?(item.customerId||'—'):(item.supplierId||'—');
      const values=customer?[id,item.name,item.customerType||'Retail',item.mobile,item.email,item.address,item.city,item.state,item.pin]:[id,item.name,item.mobile,item.email,item.address,item.city,item.state,item.pin];
      const key=String(item.id??((item.name||'')+'::'+(item.mobile||'')));
      return `<tr><td><input type="checkbox" data-select data-msms-key="${esc(key)}" data-msms-index="${items.indexOf(item)}" value="${esc(key)}"></td>${values.map(v=>`<td>${esc(v||'—')}</td>`).join('')}<td><button type="button" class="more" onclick="openEntityDetails('${page}','${esc(item.id)}')">View</button> <button type="button" class="more" onclick="editEntityRecord('${page}','${esc(item.id)}')">Edit</button></td></tr>`;
    }).join('')||`<tr><td colspan="${heads.length}"><div class="empty"><strong>No ${customer?'customer':'supplier'} record</strong></div></td></tr>`;
  }

  const oldRender=window.render;
  if(typeof oldRender==='function'&&!window.__completeEntityRenderWrapped){
    window.__completeEntityRenderWrapped=true;
    window.render=function(page){const r=oldRender.apply(this,arguments);setTimeout(()=>{showSupplierIdOnPurchase();refreshEntity(page);},35);return r;};
  }
  setTimeout(()=>{showSupplierIdOnPurchase();syncEntityDetails();},100);
})();
