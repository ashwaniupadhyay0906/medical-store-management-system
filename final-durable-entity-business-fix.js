/* MSMS final durable repair: business settings, complete customer/supplier data,
   supplier IDs, security questions and active-session controls. Loaded last. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v??''):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,opt={})=>{
    const h=new Headers(opt.headers||{});h.set('Accept','application/json');if(opt.body)h.set('Content-Type','application/json');if(token())h.set('Authorization',`Bearer ${token()}`);
    const r=await fetch(url,{...opt,headers:h});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||`Request failed (${r.status})`);return j;
  };
  const data=()=>typeof storeData==='function'?storeData():{};
  const save=()=>typeof saveStore==='function'&&saveStore(data());
  const val=id=>String($(id)?.value??'').trim();
  const norm=v=>String(v??'').trim().toLowerCase();
  const notifySafe=m=>typeof notify==='function'&&notify(m);

  /* ---------------- Business Settings durable backend ---------------- */
  const businessFields=['invoicePrefix','salesReturnPrefix','purchaseReturnPrefix','upiId','customerIdPrefix','customerIdStartNumber','customerIdNextNumber','supplierIdPrefix','supplierIdStartNumber','supplierIdNextNumber','lowStock','expiryDays','notifyLowStock','notifyExpiry'];
  async function loadBusiness(){
    if(!token())return;
    try{
      const r=await api('/api/business-settings'); const s=r.settings||{}; if(!r.configured)return;
      const patch={};businessFields.forEach(k=>{if(s[k]!==undefined)patch[k]=s[k]});
      if(Object.keys(patch).length){
        try{Object.assign(currentUser,patch)}catch{}
        const a=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');
        localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...a,...patch}));
        const email=String(currentUser?.email||a.email||'owner').toLowerCase();
        const bk=`msmsBusinessSettings:${email}`,old=JSON.parse(localStorage.getItem(bk)||'{}');
        localStorage.setItem(bk,JSON.stringify({...old,...patch}));
        if(typeof updateUserUI==='function')updateUserUI();
      }
    }catch(e){console.warn('Business settings load:',e.message)}
  }
  function captureBusiness(){
    const p={};
    const map={invoicePrefix:'#set-sale-prefix',salesReturnPrefix:'#set-sales-return-prefix',purchaseReturnPrefix:'#set-purchase-return-prefix',upiId:'#set-upi-id',customerIdPrefix:'#set-customer-id-prefix',customerIdStartNumber:'#set-customer-id-start',supplierIdPrefix:'#set-supplier-id-prefix',supplierIdStartNumber:'#set-supplier-id-start',lowStock:'#set-low-stock',expiryDays:'#set-expiry-days'};
    Object.entries(map).forEach(([k,s])=>{const e=$(s);if(e)p[k]=e.type==='number'?Number(e.value||0):String(e.value||'').trim()});
    const l=$('#set-notify-low'),x=$('#set-notify-expiry');if(l)p.notifyLowStock=l.checked;if(x)p.notifyExpiry=x.checked;
    return p;
  }
  document.addEventListener('click',e=>{
    if(!e.target.closest?.('#modal-save'))return;
    const p=captureBusiness();if(!Object.keys(p).length)return;
    /* Never allow the save button to lose a sequence counter. */
    try{
      const a=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');
      if(a.customerIdNextNumber!==undefined)p.customerIdNextNumber=a.customerIdNextNumber;
      if(a.supplierIdNextNumber!==undefined)p.supplierIdNextNumber=a.supplierIdNextNumber;
      api('/api/business-settings',{method:'PUT',body:JSON.stringify(p)}).then(r=>{
        const s=r.settings||{};try{Object.assign(currentUser,s)}catch{}
        const aa=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');
        localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...aa,...s}));
        notifySafe('Business Settings saved');
      }).catch(err=>notifySafe(`Business Settings database save failed: ${err.message}`));
    }catch(err){console.warn(err)}
  },true);

  /* Add/repair Supplier ID Settings without changing the existing modal design. */
  function ensureSupplierSettingsBlock(){
    const modalRoot=$('#account-modal'), saveBtn=$('#modal-save');if(!modalRoot||modalRoot.classList.contains('hidden')||!saveBtn)return;
    if($('#supplier-id-settings'))return;
    const customer=$('#customer-id-settings');
    const u=window.currentUser||{},a=(()=>{try{return JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')}catch{return {}}})();
    const p=String(u.supplierIdPrefix??a.supplierIdPrefix??'SUP').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)||'SUP';
    const n=Math.max(1,Math.min(999999,Number(u.supplierIdStartNumber??a.supplierIdStartNumber??1)||1));
    const block=document.createElement('div');block.className='account-section';block.id='supplier-id-settings';
    block.innerHTML=`<h3>Supplier ID Settings</h3><p style="margin:0 0 12px;color:#688491">New supplier IDs use a 2–5 character prefix followed by a 6-digit sequential number. Existing supplier IDs never change.</p><div class="form-grid"><label>Supplier ID Prefix<input id="set-supplier-id-prefix" maxlength="5" minlength="2" value="${esc(p)}" autocomplete="off"></label><label>Starting number<input id="set-supplier-id-start" type="number" min="1" max="999999" value="${n}"></label></div><div class="option-row" style="margin-top:12px"><span><strong>Live Preview</strong><small>Example of the next supplier ID.</small></span><strong id="supplier-id-preview" style="font-size:18px;letter-spacing:.5px">${esc(p+String(n).padStart(6,'0'))}</strong></div>`;
    if(customer?.parentElement)customer.parentElement.insertBefore(block,customer.nextSibling);else saveBtn.parentElement?.insertBefore(block,saveBtn);
    const update=()=>{const pp=String($('#set-supplier-id-prefix')?.value||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)||'SUP';const nn=Math.max(1,Math.min(999999,Number($('#set-supplier-id-start')?.value)||1));if($('#supplier-id-preview'))$('#supplier-id-preview').textContent=pp+String(nn).padStart(6,'0')};
    $('#set-supplier-id-prefix')?.addEventListener('input',update);$('#set-supplier-id-start')?.addEventListener('input',update);update();
  }
  const oldOpen=window.openBusinessSettings;
  if(typeof oldOpen==='function'&&!window.__msmsDurableBusinessOpen){
    window.__msmsDurableBusinessOpen=true;
    window.openBusinessSettings=function(){const r=oldOpen.apply(this,arguments);[20,100,250].forEach(ms=>setTimeout(ensureSupplierSettingsBlock,ms));return r};
  }
  [500,1200].forEach(ms=>setTimeout(loadBusiness,ms));

  /* ---------------- Complete customer details after a bill ---------------- */
  const captureCustomer=()=>({
    name:val('#bill-customer'),mobile:val('#bill-mobile'),email:val('#bill-email'),
    address:val('#bill-address'),city:val('#bill-city'),state:val('#bill-state'),pin:val('#bill-pin'),
    customerType:val('#bill-customer-type')||'Retail'
  });
  const completeCustomerRecord=details=>{
    if(!details.name||/walk-in customer/i.test(details.name))return null;
    const d=data();d.customers=Array.isArray(d.customers)?d.customers:[];
    let c=d.customers.find(x=>norm(x.name)===norm(details.name)&&(!details.mobile||String(x.mobile||'')===details.mobile));
    if(!c){c={id:Date.now()+Math.floor(Math.random()*100000)};d.customers.unshift(c)}
    Object.assign(c,details);
    if(!c.customerId){
      try{c.customerId=typeof generateConfiguredCustomerId==='function'?generateConfiguredCustomerId():`CUS-${String(c.id).slice(-6)}`}catch{c.customerId=`CUS-${String(c.id).slice(-6)}`}
    }
    save();
    return c;
  };
  const oldBill=window.generateLiveBill;
  if(typeof oldBill==='function'&&!window.__msmsDurableBill){
    window.__msmsDurableBill=true;
    window.generateLiveBill=function(){
      const details=captureCustomer();
      const result=oldBill.apply(this,arguments);
      try{
        const c=completeCustomerRecord(details);
        if(c){
          const d=data(),sale=d.sales?.[0];
          if(sale){
            sale.customerId=c.customerId;
            sale.customerDetails={...details,customerId:c.customerId};
            sale.customer=c.name;sale.mobile=c.mobile||'';
            save();
          }
          api('/api/entities',{method:'PUT',body:JSON.stringify({type:'customers',records:[c]})}).catch(err=>console.warn('Customer backend save:',err.message));
        }
      }catch(err){console.warn('Customer complete save:',err)}
      return result;
    };
  }

  /* ---------------- Complete supplier details after a purchase ---------------- */
  const captureSupplier=()=>({
    name:val('#purchase-supplier'),mobile:val('#purchase-mobile'),email:val('#purchase-email'),
    address:val('#purchase-address'),city:val('#purchase-city'),state:val('#purchase-state'),pin:val('#purchase-pin')
  });
  const completeSupplierRecord=details=>{
    if(!details.name)return null;
    const d=data();d.suppliers=Array.isArray(d.suppliers)?d.suppliers:[];
    let s=d.suppliers.find(x=>norm(x.name)===norm(details.name)&&(!details.mobile||String(x.mobile||'')===details.mobile));
    if(!s){s={id:Date.now()+Math.floor(Math.random()*100000)};d.suppliers.unshift(s)}
    Object.assign(s,details);
    if(!s.supplierId){
      try{ s.supplierId=typeof generateConfiguredSupplierId==='function'?generateConfiguredSupplierId():`SUP-${String(s.id).slice(-6)}` }catch{s.supplierId=`SUP-${String(s.id).slice(-6)}`}
    }
    save();return s;
  };
  const oldPurchase=window.generatePurchaseOrder;
  if(typeof oldPurchase==='function'&&!window.__msmsDurablePurchase){
    window.__msmsDurablePurchase=true;
    window.generatePurchaseOrder=function(){
      const details=captureSupplier();
      const result=oldPurchase.apply(this,arguments);
      try{
        const s=completeSupplierRecord(details);
        if(s){
          const d=data(),po=d.purchases?.[0];
          if(po){po.supplierId=s.supplierId;po.supplierDetails={...details,supplierId:s.supplierId};po.supplier=s.name;save()}
          api('/api/entities',{method:'PUT',body:JSON.stringify({type:'suppliers',records:[s]})}).catch(err=>console.warn('Supplier backend save:',err.message));
        }
      }catch(err){console.warn('Supplier complete save:',err)}
      return result;
    };
  }

  /* ---------------- Customer/Supplier tables: normalize pin and all details ---------------- */
  function refreshEntities(page){
    if(page!=='customers'&&page!=='suppliers')return;
    const table=$('#content .selectable-table');if(!table||typeof storeData!=='function')return;
    const d=data(),arr=Array.isArray(d[page])?d[page]:[],q=val('#'+page+'-search').toLowerCase(),customer=page==='customers';
    const items=arr.filter(x=>`${x.customerId||''} ${x.supplierId||''} ${x.name||''} ${x.mobile||''} ${x.email||''} ${x.address||''} ${x.city||''} ${x.state||''} ${x.pin||x.pin_code||''}`.toLowerCase().includes(q));
    const heads=customer?['','CUSTOMER ID','CUSTOMER NAME','CUSTOMER TYPE','MOBILE','EMAIL','ADDRESS','CITY','STATE','PIN CODE','ACTION']:['','SUPPLIER ID','SUPPLIER NAME','MOBILE','EMAIL','ADDRESS','CITY','STATE','PIN CODE','ACTION'];
    table.querySelector('thead').innerHTML='<tr>'+heads.map(h=>`<th>${h}</th>`).join('')+'</tr>';
    table.querySelector('tbody').innerHTML=items.map(x=>{
      const id=x.id??'';const cells=customer?[x.customerId||'—',x.name||'—',x.customerType||'Retail',x.mobile||'—',x.email||'—',x.address||'—',x.city||'—',x.state||'—',x.pin||x.pin_code||'—']:[x.supplierId||'—',x.name||'—',x.mobile||'—',x.email||'—',x.address||'—',x.city||'—',x.state||'—',x.pin||x.pin_code||'—'];
      return `<tr><td><input type="checkbox" data-select data-msms-key="${esc(id)}" data-msms-index="${arr.indexOf(x)}" value="${esc(id)}"></td>${cells.map(v=>`<td>${esc(v)}</td>`).join('')}<td><button type="button" class="more" onclick="openEntityDetails('${page}','${esc(id)}')">View</button> <button type="button" class="more" onclick="editEntityRecord('${page}','${esc(id)}')">Edit</button></td></tr>`;
    }).join('')||`<tr><td colspan="${heads.length}" class="empty">No ${customer?'customer':'supplier'} record found.</td></tr>`;
  }

  /* Merge backend entities after login without erasing local fields. */
  async function loadEntities(){
    if(!token()||typeof storeData!=='function')return;
    try{
      const [c,s]=await Promise.all([api('/api/entities?type=customers'),api('/api/entities?type=suppliers')]);
      const d=data();d.customers=Array.isArray(d.customers)?d.customers:[];d.suppliers=Array.isArray(d.suppliers)?d.suppliers:[];
      const merge=(key,rows,idKey)=>{
        const arr=d[key];for(const incoming of rows||[]){
          let old=arr.find(x=>String(x[idKey]||'')===String(incoming[idKey]||'')&&incoming[idKey]);
          if(!old)old=arr.find(x=>norm(x.name)===norm(incoming.name)&&(!incoming.mobile||String(x.mobile||'')===String(incoming.mobile)));
          if(!old){arr.push({...incoming});continue}
          Object.entries(incoming).forEach(([k,v])=>{if(v!==undefined&&v!==null&&String(v)!=='')old[k]=v});
        }
      };
      merge('customers',c.records,'customerId');merge('suppliers',s.records,'supplierId');save();
      setTimeout(()=>refreshEntities(typeof currentPageName==='function'?currentPageName():''),0);
    }catch(e){console.warn('Entity backend load:',e.message)}
  }

  /* ---------------- Security questions: exact same list for Q1/Q2 ---------------- */
  const QUESTIONS=['What is your first school name?','What is your mother name?','What is your favourite/special person name?'];
  window.MSMS_CREATE_ACCOUNT_SECURITY_QUESTIONS=QUESTIONS.slice();

  /* ---------------- Active Sessions: backend-backed logout/remove ---------------- */
  function renderSessions(){
    modal('Active Sessions','All devices currently signed in to this account and recent signed-out history.',`<div id="msms-final-sessions"><div class="empty">Loading sessions…</div></div>`,'');
    const root=$('#msms-final-sessions');if(!root)return;
    api('/api/auth/sessions').then(r=>{
      const sessions=r.sessions||[];
      root.innerHTML=sessions.length?sessions.map(s=>{
        const active=!!s.active, current=!!s.current;
        const t=active?`Logged in: ${esc(s.startedAt||'—')} · Last active: ${esc(s.lastSeen||'—')}`:`Logged in: ${esc(s.startedAt||'—')} · Logged out: ${esc(s.endedAt||'—')}`;
        return `<article style="border:1px solid #d7e8e5;border-radius:14px;padding:14px;margin:10px 0;background:#fff"><div style="display:flex;justify-content:space-between;gap:10px"><div><strong>${esc(s.device||'Unknown device')}${current?' · This device':''}</strong><small style="display:block">${esc(s.browser||'Unknown browser')} · ${esc(s.os||'Unknown OS')}</small></div><span class="status ${active?'okay':'warning'}">${active?'Active now':'Logged out'}</span></div><small style="display:block;margin-top:8px">📍 India · IP ${esc(s.ip||'Unknown')}</small><small style="display:block;margin-top:5px">🕒 ${t}</small>${active?`<button type="button" class="more" data-msms-session-logout="${esc(s.id)}" style="margin-top:10px">${current?'Log out current session':'Log out this device'}</button>`:`<button type="button" class="more" data-msms-session-remove="${esc(s.id)}" style="margin-top:10px;color:#b42318">Remove</button>`}</article>`;
      }).join(''):'<div class="empty">No active or previous sessions found.</div>';
      root.querySelectorAll('[data-msms-session-logout]').forEach(b=>b.onclick=async()=>{
        b.disabled=true;try{const r=await api('/api/auth/sessions/logout',{method:'POST',body:JSON.stringify({sessionId:Number(b.dataset.msmsSessionLogout)})});if(r.current){localStorage.removeItem('pragatiAuthToken');localStorage.removeItem('pragatiMedicalAccount');location.reload();return}notifySafe('Device logged out');renderSessions()}catch(e){b.disabled=false;notifySafe(e.message)}
      });
      root.querySelectorAll('[data-msms-session-remove]').forEach(b=>b.onclick=async()=>{
        b.disabled=true;try{await api(`/api/auth/session-history/${encodeURIComponent(b.dataset.msmsSessionRemove)}`,{method:'DELETE'});notifySafe('Logged-out session removed');renderSessions()}catch(e){b.disabled=false;notifySafe(e.message)}
      });
    }).catch(e=>root.innerHTML=`<div class="empty">${esc(e.message)}</div>`);
  }
  window.activeSessions=renderSessions;

  /* ---------------- Re-run on render/start ---------------- */
  const oldRender=window.render;
  if(typeof oldRender==='function'&&!window.__msmsDurableRender){
    window.__msmsDurableRender=true;
    window.render=function(page){const r=oldRender.apply(this,arguments);setTimeout(()=>{refreshEntities(page);if(page==='purchases'&&typeof window.repairPurchaseSupplierId==='function')window.repairPurchaseSupplierId()},20);return r};
  }
  const oldStart=window.startApp;
  if(typeof oldStart==='function'&&!window.__msmsDurableStart){
    window.__msmsDurableStart=true;
    window.startApp=function(){const r=oldStart.apply(this,arguments);setTimeout(loadBusiness,250);setTimeout(loadEntities,500);setTimeout(loadEntities,1500);return r};
  }
  setTimeout(loadBusiness,1000);setTimeout(loadEntities,1400);
})();