/* Single authoritative Business Settings alert source.
 * Low-stock and expiry thresholds are read from /api/business-settings and
 * inventory status is read from the database-backed inventory endpoint.
 * The existing notification UI is reused; this file changes only its data source.
 */
(function(){
  'use strict';
  if(window.__msmsAuthoritativeBusinessAlerts)return;
  window.__msmsAuthoritativeBusinessAlerts=true;
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const auth=()=>{const t=token();return t?{Authorization:`Bearer ${t}`}:{} };
  const n=v=>Number.isFinite(Number(v))?Number(v):0;
  let settings={lowStock:Number(window.currentUser?.lowStock||10)||10,expiryDays:Number(window.currentUser?.expiryDays||60)||60,notifyLowStock:true,notifyExpiry:true};
  let inventory=[];
  let lastRefresh=0;

  async function refreshBusinessAlerts(){
    /* This module is loaded globally, including on public/auth shells.
       Never fire protected inventory requests without a real auth token. */
    if(!token()){
      inventory=[];
      window.__msmsBusinessAlertSnapshot={settings:{...settings},inventory:[]};
      return window.__msmsBusinessAlertSnapshot;
    }
    try{
      const settingsResponse=await fetch('/api/business-settings',{headers:{...auth(),Accept:'application/json'},cache:'no-store'});
      const settingsOut=await settingsResponse.json().catch(()=>({}));
      if(settingsResponse.ok&&settingsOut.settings){
        settings={...settings, ...settingsOut.settings, lowStock:Math.max(1,n(settingsOut.settings.lowStock)||10), expiryDays:Math.max(1,n(settingsOut.settings.expiryDays)||60)};
        if(typeof window.currentUser==='object')Object.assign(window.currentUser,{lowStock:settings.lowStock,expiryDays:settings.expiryDays,notifyLowStock:settings.notifyLowStock,notifyExpiry:settings.notifyExpiry});
      }
      const inventoryResponse=await fetch(`/api/inventory/medicines?page=1&limit=5000`,{headers:{...auth(),Accept:'application/json'},cache:'no-store'});
      const inventoryOut=await inventoryResponse.json().catch(()=>({}));
      if(inventoryResponse.ok&&Array.isArray(inventoryOut.records))inventory=inventoryOut.records;
      lastRefresh=Date.now();
      window.__msmsBusinessAlertSnapshot={settings:{...settings},inventory:inventory.slice()};
      try{if(typeof window.refreshNotificationBadge==='function')window.refreshNotificationBadge()}catch{}
      return window.__msmsBusinessAlertSnapshot;
    }catch(error){console.warn('Business alert source:',error.message);return window.__msmsBusinessAlertSnapshot||{settings:{...settings},inventory:inventory.slice()}}
  }

  function notificationAlertsAuthoritative(){
    const alerts=[];
    const low=Math.max(1,n(settings.lowStock)||10),days=Math.max(1,n(settings.expiryDays)||60);
    for(const item of inventory){
      const flags=item.flags||{};
      const stock=n(item.medicineStock??item.stock);
      if(settings.notifyLowStock&&flags.outOfStock)alerts.push({type:'Out of stock',message:`${item.name}: stock is 0`});
      else if(settings.notifyLowStock&&flags.lowStock)alerts.push({type:'Low stock',message:`${item.name}: ${stock} units left (limit: ${low})`});
      if(settings.notifyExpiry&&flags.expired)alerts.push({type:'Expiry alert',message:`${item.name}: batch ${item.batchNo||'—'} is expired`});
      else if(settings.notifyExpiry&&flags.nearExpiry)alerts.push({type:'Expiry alert',message:`${item.name}: batch ${item.batchNo||'—'} expires in ${Math.max(0,n(item.daysRemaining))} days (within ${days} days)`});
    }
    return alerts;
  }

  window.getBusinessAlertSettings=()=>({...settings});
  window.getInventoryAlerts=()=>({settings:{...settings},inventory:inventory.slice(),stockAlerts:inventory.filter(x=>x.flags?.outOfStock||x.flags?.lowStock),expiryAlerts:inventory.filter(x=>x.flags?.nearExpiry||x.flags?.expired)});
  window.refreshBusinessAlerts=refreshBusinessAlerts;
  window.notificationAlerts=notificationAlertsAuthoritative;

  const baseSaveUser=window.saveUser;
  if(typeof baseSaveUser==='function'){
    window.saveUser=function(patch){
      const result=baseSaveUser.apply(this,arguments);
      if(patch&&typeof patch==='object'){
        if(patch.lowStock!==undefined)settings.lowStock=Math.max(1,n(patch.lowStock)||10);
        if(patch.expiryDays!==undefined)settings.expiryDays=Math.max(1,n(patch.expiryDays)||60);
        if(patch.notifyLowStock!==undefined)settings.notifyLowStock=!!patch.notifyLowStock;
        if(patch.notifyExpiry!==undefined)settings.notifyExpiry=!!patch.notifyExpiry;
        window.__msmsBusinessAlertSnapshot={settings:{...settings},inventory:inventory.slice()};
        setTimeout(refreshBusinessAlerts,0);
      }
      return result;
    };
  }

  /* Refresh after navigation and periodically so dashboard, Inventory and the
     notification center converge on the same database-backed alert state. */
  const oldRender=window.render;
  if(typeof oldRender==='function'&&!window.__msmsBusinessAlertRenderWrapped){
    window.__msmsBusinessAlertRenderWrapped=true;
    window.render=function(page='dashboard'){
      const result=oldRender.apply(this,arguments);
      if(page==='dashboard'||page==='inventory'||page==='medicines'||page==='settings')setTimeout(refreshBusinessAlerts,0);
      return result;
    };
  }
  setTimeout(refreshBusinessAlerts,150);
  setInterval(()=>{if(!document.hidden)refreshBusinessAlerts()},30000);
})();
