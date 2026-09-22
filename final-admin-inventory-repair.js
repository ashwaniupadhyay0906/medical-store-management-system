(function(){
  'use strict';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const headers=()=>({Authorization:`Bearer ${token()}`});
  async function refreshInventoryBadge(){
    const badge=document.querySelector('.nav-item[data-page="inventory"] .alert-dot');
    if(!badge)return;
    try{
      const r=await fetch('/api/inventory/summary',{headers:headers()});
      const j=await r.json();
      if(r.ok&&j.summary){const n=Number(j.summary.totalMedicines||0);badge.textContent=String(n);badge.title=`${n} medicine record${n===1?'':'s'} in inventory`;return;}
    }catch{}
    badge.textContent='0';
  }
  window.refreshInventoryBadge=refreshInventoryBadge;
  // Make the Inventory navigation badge authoritative: it is the live medicine-record count,
  // not a hard-coded value and not the low-stock alert count.
  const oldRender=window.renderInventory;
  if(typeof oldRender==='function'&&!window.__inventoryBadgeAuthoritative){
    window.__inventoryBadgeAuthoritative=true;
    window.renderInventory=async function(){const result=await oldRender.apply(this,arguments);setTimeout(refreshInventoryBadge,60);return result};
  }
  setTimeout(refreshInventoryBadge,250);
})();
