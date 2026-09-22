/* User-requested final repair: Security save -> Dashboard + restore history search/bulk controls. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const moneySafe=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${Number(v||0).toLocaleString('en-IN')}`;
  const data=()=>typeof window.storeData==='function'?window.storeData():{};
  const save=d=>typeof window.saveStore==='function'?window.saveStore(d):null;
  const key=r=>String(r?.id??r?.invoice??r?.orderNo??r?.returnNo??'');
  const move=(collection,records,type)=>{
    if(!records.length)return;
    if(typeof window.moveToTrash==='function'){
      window.moveToTrash(collection,records,type);
      return;
    }
    const d=data(),arr=Array.isArray(d[collection])?d[collection]:[];
    d.trash=Array.isArray(d.trash)?d.trash:[];
    const ids=new Set(records.map(key));
    records.forEach(r=>d.trash.unshift({id:`trash-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,type,title:r.name||r.invoice||r.orderNo||r.returnNo||type,record:r,deletedAt:Date.now(),expiresAt:Date.now()+30*86400000}));
    d[collection]=arr.filter(r=>!ids.has(key(r)));save(d);
  };
  const closeDashboard=()=>{
    $('#account-modal')?.classList.add('hidden');
    if(typeof window.openPage==='function') window.openPage('dashboard');
  };

  const backToAdministratorMenu=()=>{
    $('#account-modal')?.classList.add('hidden');
    $('#profile-menu')?.classList.remove('hidden');
  };

  /* Security & Password: save settings, then return to Administrator menu.
     Cancel keeps its existing behavior and closes the modal to Dashboard. */
  function bindSecuritySave(){
    const btn=$('#modal-save');
    if(!btn || !$('#new-password')) return;
    btn.onclick=async function(){
      const current=$('#current-password')?.value||'';
      const next=$('#new-password')?.value||'';
      const confirmPass=$('#confirm-new-password')?.value||'';
      const twoFactorEnabled=!!$('#two-factor-toggle')?.checked;
      const twoFactorContact=$('#two-factor-contact')?.value.trim()||'';

      // Password change is optional. If any password field is used, validate all three fields.
      if(next || current || confirmPass){
        if(!current){(window.notifySafe||window.notify)('Enter current password');return;}
        if(next.length<8){(window.notifySafe||window.notify)('New password must be at least 8 characters');return;}
        if(next!==confirmPass){(window.notifySafe||window.notify)('Password mismatch. Please enter the same password again');return;}
        try{
          if(typeof window.api==='function') await window.api('/api/auth/change-password',{method:'POST',body:JSON.stringify({currentPassword:current,newPassword:next})});
          else if(typeof window.saveUser==='function') window.saveUser({password:next});
        }catch(err){(window.notifySafe||window.notify)(err?.message||'Unable to save security settings');return;}
      }

      // Persist login-security settings as well, without changing the existing UI/layout.
      try{
        const account=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');
        const securityUpdate={twoFactorEnabled,twoFactorContact};
        localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...account,...securityUpdate}));
        if(typeof window.saveUser==='function') window.saveUser(securityUpdate);
      }catch(err){
        (window.notifySafe||window.notify)(err?.message||'Unable to save security settings');
        return;
      }

      backToAdministratorMenu();
      (window.notifySafe||window.notify)('Security settings saved');
    };
  }
  if(typeof window.openSecurity==='function' && !window.__userSecuritySaveFinal){
    window.__userSecuritySaveFinal=true;
    const oldOpenSecurity=window.openSecurity;
    window.openSecurity=function(){
      const result=oldOpenSecurity.apply(this,arguments);
      setTimeout(bindSecuritySave,0);setTimeout(bindSecuritySave,50);setTimeout(bindSecuritySave,200);
      return result;
    };
  }
  document.addEventListener('click',e=>{
    if(e.target.closest?.('#security-password')) setTimeout(bindSecuritySave,50);
  },true);

  function historyModal(kind){
    const isSale=kind==='sales', arrKey=isSale?'sales':'purchases', title=isSale?'Invoice bills':'Purchase orders';
    const inputId=`user-${arrKey}-history-search`, resultsId=`user-${arrKey}-history-results`;
    modal(title,'Search, view, edit, print and manage saved records.',`<div class="history-toolbar"><input id="${inputId}" class="search" type="search" placeholder="Search ${isSale?'invoice, customer, date or payment':'order, supplier, date or payment'}"><div class="bulk-host" data-bulk="${arrKey}"><label><input type="checkbox" data-select-all> Select all</label><span class="bulk-count">0 selected</span><button type="button" class="danger bulk-delete" disabled>Delete selected</button><button type="button" class="danger bulk-delete-all">Delete all</button></div></div><div id="${resultsId}" class="full-table history-table-wrap" style="margin-top:12px;max-height:430px;overflow:auto"></div>`,'');
    const input=$(`#${inputId}`),root=$(`#${resultsId}`);
    const draw=()=>{
      const q=(input?.value||'').trim().toLowerCase();
      const source=Array.isArray(data()[arrKey])?data()[arrKey]:[];
      const items=source.filter(x=>`${isSale?x.invoice:x.orderNo||''} ${isSale?x.customer:x.supplier||''} ${x.date||''} ${x.payment||''}`.toLowerCase().includes(q));
      root.innerHTML=items.length?`<table class="table selectable-table"><thead><tr><th></th><th>${isSale?'INVOICE':'ORDER'}</th><th>${isSale?'CUSTOMER':'SUPPLIER'}</th><th>DATE</th><th>PAYMENT</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${items.map(x=>{const idx=source.indexOf(x);return `<tr><td><input type="checkbox" data-user-select value="${esc(key(x))}"></td><td><strong>${esc(isSale?x.invoice:x.orderNo)}</strong></td><td>${esc(isSale?x.customer:x.supplier)}</td><td>${esc(x.date||'—')}</td><td>${esc(x.payment||x.paymentMode||'—')}</td><td>${moneySafe(isSale?x.amount:x.total)}</td><td><div class="history-actions"><button type="button" class="more" onclick="openSaved${isSale?'Invoice':'Purchase'}(${idx},'preview')">View</button><button type="button" class="more" onclick="${isSale?'editSavedInvoice':'editSavedPurchase'}(${idx})">Edit</button><button type="button" class="more" onclick="openSaved${isSale?'Invoice':'Purchase'}(${idx},'print')">Print</button></div></td></tr>`}).join('')}</tbody></table>`:'<div class="empty">No record found.</div>';
      bindBulk(root,arrKey,source,isSale?'Invoice':'Purchase order',draw);
    };
    input.oninput=draw;draw();setTimeout(()=>input.focus(),0);
  }

  function bindBulk(root,collection,source,type,redraw){
    const boxes=[...root.querySelectorAll('input[data-user-select]')];
    const all=root.parentElement?.querySelector('[data-select-all]');
    const count=root.parentElement?.querySelector('.bulk-count');
    const del=root.parentElement?.querySelector('.bulk-delete');
    const delAll=root.parentElement?.querySelector('.bulk-delete-all');
    const sync=()=>{const n=boxes.filter(b=>b.checked).length;if(count)count.textContent=`${n} selected`;if(del)del.disabled=!n;if(all){all.checked=boxes.length>0&&n===boxes.length;all.indeterminate=n>0&&n<boxes.length}};
    boxes.forEach(b=>b.onchange=sync);
    if(all)all.onchange=()=>{boxes.forEach(b=>b.checked=all.checked);sync()};
    if(del)del.onclick=()=>{const ids=boxes.filter(b=>b.checked).map(b=>String(b.value));const chosen=source.filter(r=>ids.includes(key(r)));if(!chosen.length)return;if(!confirm(`Move ${chosen.length} selected record(s) to Trash?`))return;move(collection,chosen,type);redraw();(window.notifySafe||window.notify)(`${chosen.length} record(s) moved to Trash`)};
    if(delAll)delAll.onclick=()=>{if(!source.length){(window.notifySafe||window.notify)('No records to delete');return}if(!confirm(`Move all ${source.length} records to Trash?`))return;move(collection,source.slice(),type);redraw();(window.notifySafe||window.notify)('All records moved to Trash')};
    sync();
  }

  function returnsModal(type){
    const isSale=type==='sale', label=isSale?'Sales returns':'Purchase returns';
    modal(label,'Search, view, edit, print and manage return records.',`<div class="history-toolbar"><input id="user-return-history-search" class="search" type="search" placeholder="Search return number, reference, ${isSale?'customer':'supplier'}"><div class="bulk-host" data-bulk="returns"><label><input type="checkbox" data-select-all> Select all</label><span class="bulk-count">0 selected</span><button type="button" class="danger bulk-delete" disabled>Delete selected</button><button type="button" class="danger bulk-delete-all">Delete all</button></div></div><div id="user-return-history-results" class="full-table history-table-wrap" style="margin-top:12px;max-height:430px;overflow:auto"></div>`,'');
    const input=$('#user-return-history-search'),root=$('#user-return-history-results');
    const draw=()=>{
      const q=(input?.value||'').trim().toLowerCase();
      const source=(data().returns||[]).filter(x=>String(x.type||'').toLowerCase().startsWith(type));
      const items=source.filter(x=>`${x.returnNo||''} ${x.reference||''} ${x.customer||''} ${x.supplier||''} ${x.medicine||''} ${x.date||''}`.toLowerCase().includes(q));
      root.innerHTML=items.length?`<table class="table selectable-table"><thead><tr><th></th><th>RETURN NO.</th><th>REFERENCE</th><th>PARTY</th><th>DATE</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${items.map(x=>{const idx=source.indexOf(x);return `<tr><td><input type="checkbox" data-user-select value="${esc(key(x))}"></td><td><strong>${esc(x.returnNo||'—')}</strong></td><td>${esc(x.reference||'—')}</td><td>${esc(isSale?x.customer:x.supplier||'—')}</td><td>${esc(x.date||'—')}</td><td>${moneySafe(x.amount)}</td><td><div class="history-actions"><button type="button" class="more" onclick="openSavedReturn('${type}',${idx},'preview')">View</button><button type="button" class="more" onclick="editSavedReturn('${type}',${idx})">Edit</button><button type="button" class="more" onclick="openSavedReturn('${type}',${idx},'print')">Print</button></div></td></tr>`}).join('')}</tbody></table>`:'<div class="empty">No return record found.</div>';
      bindBulk(root,'returns',source,isSale?'Sales return':'Purchase return',draw);
    };
    input.oninput=draw;draw();setTimeout(()=>input.focus(),0);
  }

  window.invoiceHistory=()=>historyModal('sales');
  window.purchaseHistory=()=>historyModal('purchases');
  window.viewReturns=returnsModal;
  window.viewMultiReturns=returnsModal;
})();
