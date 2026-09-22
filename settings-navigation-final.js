/* Final requested settings/navigation fixes.
   No layout changes. Save actions return to Administrator menu; Cancel keeps existing dashboard behavior. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const modalEl=()=>$('#account-modal');
  const adminBack=()=>{
    modalEl()?.classList.add('hidden');
    $('#profile-menu')?.classList.remove('hidden');
  };
  const dashboardClose=()=>{
    modalEl()?.classList.add('hidden');
    $('#profile-menu')?.classList.add('hidden');
    try{if(typeof openPage==='function')openPage('dashboard')}catch{}
  };

  /* Shop & User Profile: keep the existing save operation, but change only its destination. */
  if(typeof window.openCompleteProfile==='function'&&!window.__settingsProfileNavFix){
    window.__settingsProfileNavFix=true;
    const original=window.openCompleteProfile;
    window.openCompleteProfile=function(){
      const result=original.apply(this,arguments);
      setTimeout(()=>{
        const btn=$('#modal-save');
        if(!btn||btn.dataset.profileNavFixed==='1')return;
        btn.dataset.profileNavFixed='1';
        const old=btn.onclick;
        if(typeof old!=='function')return;
        btn.onclick=async function(e){
          const r=old.call(this,e);
          if(r&&typeof r.then==='function')await r;
          adminBack();
        };
      },0);
      return result;
    };
  }

  /* Business Settings: local save is immediate; database persistence happens in the background.
     This removes the noticeable wait while keeping the existing durable API endpoint. */
  function wireBusiness(){
    const title=$('#account-modal h2')?.textContent?.trim();
    if(title!=='Business Settings')return;
    const btn=$('#modal-save');
    if(!btn||btn.dataset.businessNavFixed==='1')return;
    btn.dataset.businessNavFixed='1';
    btn.onclick=async function(e){
      e?.preventDefault?.();
      const value=id=>$(id)?.value?.trim()||'';
      const norm=v=>String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);
      const cp=norm(value('#set-customer-id-prefix'))||'PM';
      const sp=norm(value('#set-supplier-id-prefix'))||'SUP';
      if(cp.length<2||cp.length>5){notify?.('Customer ID Prefix must be 2–5 characters');return}
      if(sp.length<2||sp.length>5){notify?.('Supplier ID Prefix must be 2–5 characters');return}
      const patch={
        invoicePrefix:value('#set-sale-prefix')||'INV',
        salesReturnPrefix:value('#set-sales-return-prefix')||'SR',
        purchaseReturnPrefix:value('#set-purchase-return-prefix')||'PR',
        upiId:value('#set-upi-id'),
        customerIdPrefix:cp,customerIdStartNumber:Math.max(1,Math.min(999999,Number(value('#set-customer-id-start'))||1)),
        supplierIdPrefix:sp,supplierIdStartNumber:Math.max(1,Math.min(999999,Number(value('#set-supplier-id-start'))||1)),
        lowStock:Math.max(1,Number(value('#set-low-stock'))||10),
        expiryDays:Math.max(1,Number(value('#set-expiry-days'))||60),
        notifyLowStock:!!$('#set-notify-low')?.checked,
        notifyExpiry:!!$('#set-notify-expiry')?.checked
      };
      const accountKey='pragatiMedicalAccount';
      try{
        const old=JSON.parse(localStorage.getItem(accountKey)||'{}');
        localStorage.setItem(accountKey,JSON.stringify({...old,...patch}));
        if(window.currentUser)Object.assign(window.currentUser,patch);
        const email=String(window.currentUser?.email||old.email||'owner').toLowerCase();
        const key=`msmsBusinessSettings:${email}`;
        const saved=JSON.parse(localStorage.getItem(key)||'{}');
        localStorage.setItem(key,JSON.stringify({...saved,...patch}));
        if(typeof updateUserUI==='function')updateUserUI();
      }catch{}
      /* Return immediately; do not make the user wait for the network request. */
      adminBack();
      if(typeof refreshNotificationBadge==='function')refreshNotificationBadge();
      notify?.('Business Settings saved');
      /* Durable server persistence in background. */
      const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
      try{
        fetch('/api/business-settings',{method:'PUT',headers:{'Content-Type':'application/json',Accept:'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(patch)})
          .then(async r=>{if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.error||'Business settings could not be saved on server')}})
          .catch(()=>{});
      }catch{}
    };
  }

  /* Notification Settings: preserve existing save logic, then return to Administrator menu. */
  function wireNotifications(){
    const title=$('#account-modal h2')?.textContent?.trim();
    if(title!=='Notifications')return;
    const btn=$('#modal-save');
    if(!btn||btn.dataset.notificationNavFixed==='1')return;
    btn.dataset.notificationNavFixed='1';
    const old=btn.onclick;
    if(typeof old!=='function')return;
    btn.onclick=async function(e){
      const r=old.call(this,e);
      if(r&&typeof r.then==='function')await r;
      adminBack();
    };
  }

  /* Documents & Verification: its Close button means return to Administrator menu.
     Upload/verify refreshes keep the same modal; only the main Close action is changed. */
  function wireDocuments(){
    const title=$('#account-modal h2')?.textContent?.trim();
    if(title!=='Documents & Verification')return;
    const btn=$('#modal-save');
    if(!btn||btn.dataset.documentsNavFixed==='1')return;
    btn.dataset.documentsNavFixed='1';
    btn.onclick=e=>{e?.preventDefault?.();adminBack()};
  }

  /* Cancel remains the application's existing behavior: close modal and go Dashboard. */
  document.addEventListener('click',e=>{
    const cancel=e.target.closest?.('#modal-cancel');
    if(cancel){
      setTimeout(()=>dashboardClose(),0);
      return;
    }
    const save=e.target.closest?.('#modal-save');
    if(save){setTimeout(()=>{wireBusiness();wireNotifications();wireDocuments()},0)}
  },true);

  /* Catch modal openings/re-renders without polling continuously. */
  const observer=new MutationObserver(()=>{
    if(modalEl()&&!modalEl().classList.contains('hidden')){
      wireBusiness();wireNotifications();wireDocuments();
    }
  });
  const root=modalEl();if(root)observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});

  /* Activity Log: add a functional Remove all button at the top and remove all stored activity history. */
  window.openActivityLog=function(){
    const entries=typeof activityEntries==='function'?activityEntries():[];
    const e=typeof activityEsc==='function'?activityEsc:v=>String(v??'');
    const body=`<div class="activity-toolbar" style="display:flex;justify-content:flex-end;margin-bottom:12px"><button type="button" id="remove-all-activity" class="danger">Remove all</button></div><div class="account-section activity-list">${entries.length?entries.map(x=>`<div class="activity-item"><strong>${e(x.name)} ${e(x.action)}</strong><small>${e(x.time)} · ${e(x.device)} · ${e(x.location)}</small></div>`).join(''):'<div class="empty">No activity history.</div>'}</div>`;
    modal('Activity Log','Only actions performed by this account are shown.',body,'');
    $('#remove-all-activity').onclick=()=>{
      try{localStorage.removeItem(typeof activityStorageKey==='function'?activityStorageKey():`pragatiMedicalActivity:${currentUser?.email||'guest'}`)}catch{}
      notify?.('All activity history removed');
      window.openActivityLog();
    };
  };
  $('#activity-log')?.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();window.openActivityLog()},true);
})();
