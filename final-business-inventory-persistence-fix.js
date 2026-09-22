/* MSMS final business-settings persistence + inventory bulk-delete repair.
   Loaded last. Preserves existing layout and existing features. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const accountKey='pragatiMedicalAccount';
  const businessKeys=['invoicePrefix','salesReturnPrefix','purchaseReturnPrefix','upiId','customerIdPrefix','customerIdStartNumber','customerIdNextNumber','lowStock','expiryDays','notifyLowStock','notifyExpiry'];
  const readAccount=()=>{try{return JSON.parse(localStorage.getItem(accountKey)||'{}')}catch{return {}}};
  const writeAccount=a=>{try{localStorage.setItem(accountKey,JSON.stringify(a))}catch{}};
  const businessKey=email=>`msmsBusinessSettings:${String(email||'owner').toLowerCase()}`;
  const readBusiness=email=>{try{return JSON.parse(localStorage.getItem(businessKey(email))||'{}')}catch{return {}}};
  const writeBusiness=(email,patch)=>{try{const old=readBusiness(email);localStorage.setItem(businessKey(email),JSON.stringify({...old,...patch}))}catch{}};
  const currentEmail=()=>String((typeof currentUser!=='undefined'&&currentUser?.email)||readAccount().email||'owner').toLowerCase();

  /* Keep business settings in a dedicated durable local record as well as the account. */
  const originalSaveUser=window.saveUser;
  if(typeof originalSaveUser==='function' && !window.__msmsBusinessSaveWrapped){
    window.__msmsBusinessSaveWrapped=true;
    window.saveUser=function(patch){
      const b={}; businessKeys.forEach(k=>{if(Object.prototype.hasOwnProperty.call(patch||{},k))b[k]=patch[k]});
      const result=originalSaveUser.apply(this,arguments);
      if(Object.keys(b).length)writeBusiness(currentEmail(),b);
      return result;
    };
  }

  function restoreBusinessSettings(){
    const a=readAccount(), saved=readBusiness(a.email||window.currentUser?.email||'owner');
    const patch={};
    businessKeys.forEach(k=>{
      if(Object.prototype.hasOwnProperty.call(saved,k))patch[k]=saved[k];
      else if(Object.prototype.hasOwnProperty.call(a,k))patch[k]=a[k];
    });
    if(!Object.keys(patch).length)return;
    if(typeof currentUser!=='undefined') currentUser=Object.assign({},currentUser,patch);
    const merged=Object.assign({},a,patch);
    writeAccount(merged);
    if(typeof updateUserUI==='function')updateUserUI();
  }

  /* Patch startApp after database-sync so a stale cloud/account snapshot cannot erase saved settings. */
  const oldStart=window.startApp;
  if(typeof oldStart==='function' && !window.__msmsBusinessStartWrapped){
    window.__msmsBusinessStartWrapped=true;
    window.startApp=function(name){
      const result=oldStart.apply(this,arguments);
      restoreBusinessSettings();
      setTimeout(restoreBusinessSettings,100);
      setTimeout(restoreBusinessSettings,700);
      return result;
    };
  }

  /* Inventory bulk controls: resolve records by stable key OR original row index.
     This intentionally targets only Inventory, leaving the existing UI unchanged. */
  function inventoryHost(button){return button?.closest?.('.bulk-host[data-bulk="inventory"]');}
  function inventoryBoxes(host){
    const panel=host?.closest('.panel');
    return panel?[...panel.querySelectorAll('table.selectable-table tbody input[data-select]')]:[];
  }
  function inventoryRecord(box,arr){
    const key=String(box?.dataset?.msmsKey||box?.value||'');
    let r=arr.find(x=>{
      const k=String(x?.id??x?.invoice??x?.orderNo??x?.returnNo??((x?.name||'')+'::'+(x?.batch||'')));
      return k===key;
    });
    if(!r && box?.dataset?.msmsIndex!==undefined){
      const i=Number(box.dataset.msmsIndex); if(Number.isInteger(i)&&i>=0)r=arr[i];
    }
    if(!r){
      const row=box?.closest('tr'), cells=row?.querySelectorAll('td');
      const name=String(cells?.[1]?.textContent||'').trim();
      const batch=String(cells?.[3]?.textContent||'').trim();
      r=arr.find(x=>String(x?.name||'').trim()===name && String(x?.batch||'').trim()===batch);
    }
    return r;
  }
  function ensureTrash(d){if(!Array.isArray(d.trash))d.trash=[];return d.trash;}
  function moveInventory(records){
    if(!records.length){notify('No records selected');return false;}
    const d=typeof storeData==='function'?storeData():{};
    const arr=Array.isArray(d.medicines)?d.medicines:[];
    const chosen=new Set(records);
    const now=Date.now(); const trash=ensureTrash(d);
    records.forEach((r,i)=>trash.unshift({id:`trash-${now}-${i}-${Math.random().toString(36).slice(2,9)}`,type:'Inventory',title:r.name||r.batch||'Inventory',record:r,deletedAt:now,expiresAt:now+30*86400000}));
    d.medicines=arr.filter(r=>!chosen.has(r));
    saveStore(d);
    if(typeof render==='function')render('inventory');
    notify(`${records.length} inventory record(s) moved to Trash`);
    return true;
  }
  document.addEventListener('click',function(e){
    const button=e.target.closest?.('#content .bulk-delete, #content .bulk-delete-all');
    const host=inventoryHost(button);
    if(!button||!host)return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    const d=typeof storeData==='function'?storeData():{};
    const arr=Array.isArray(d.medicines)?d.medicines:[];
    if(button.classList.contains('bulk-delete-all')){
      if(!arr.length){notify('No inventory records available');return;}
      if(!confirm(`Move all ${arr.length} inventory records to Trash?`))return;
      moveInventory(arr.slice());
      return;
    }
    const selected=inventoryBoxes(host).filter(b=>b.checked).map(b=>inventoryRecord(b,arr)).filter(Boolean);
    const unique=[];selected.forEach(r=>{if(!unique.includes(r))unique.push(r)});
    if(!unique.length){notify('No records selected');return;}
    if(!confirm(`Move ${unique.length} selected inventory record(s) to Trash?`))return;
    moveInventory(unique);
  },true);

  /* Make Select all reliably update the exact inventory checkboxes used by the delete handler. */
  document.addEventListener('change',function(e){
    const all=e.target.closest?.('#content .bulk-host[data-bulk="inventory"] [data-select-all]');
    if(!all)return;
    const boxes=inventoryBoxes(all.closest('.bulk-host')); boxes.forEach(b=>b.checked=all.checked);
    const host=all.closest('.bulk-host'),count=host?.querySelector('.bulk-count'),del=host?.querySelector('.bulk-delete');
    if(count)count.textContent=`${boxes.filter(b=>b.checked).length} selected`;
    if(del)del.disabled=!boxes.some(b=>b.checked);
  },true);

  /* Business settings modal: keep the existing design, but persist every visible field before closing. */
  function persistVisibleBusinessSettings(){
    const fields={
      invoicePrefix:$('#set-sale-prefix')?.value?.trim(),
      salesReturnPrefix:$('#set-sales-return-prefix')?.value?.trim(),
      purchaseReturnPrefix:$('#set-purchase-return-prefix')?.value?.trim(),
      upiId:$('#set-upi-id')?.value?.trim(),
      customerIdPrefix:$('#set-customer-id-prefix')?.value?.trim()?.toUpperCase(),
      customerIdStartNumber:Number($('#set-customer-id-start')?.value||1),
      lowStock:Number($('#set-low-stock')?.value||10),
      expiryDays:Number($('#set-expiry-days')?.value||60),
      notifyLowStock:!!$('#set-notify-low')?.checked,
      notifyExpiry:!!$('#set-notify-expiry')?.checked
    };
    Object.keys(fields).forEach(k=>{if(fields[k]===undefined)delete fields[k]});
    if(!Object.keys(fields).length)return;
    writeBusiness(currentEmail(),fields);
    const a=readAccount(); writeAccount({...a,...fields});
    if(typeof currentUser!=='undefined')Object.assign(currentUser,fields);
  }
  document.addEventListener('click',function(e){
    const save=e.target.closest?.('#modal-save');
    if(!save)return;
    if($('#set-sale-prefix')||$('#set-sales-return-prefix')||$('#set-purchase-return-prefix')||$('#set-upi-id')){
      /* Run after the existing save handler so we capture the final values. */
      setTimeout(persistVisibleBusinessSettings,20);
    }
  },false);
})();
