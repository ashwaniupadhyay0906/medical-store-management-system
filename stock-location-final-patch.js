(function(){
  'use strict';
  async function updateInventoryBadge(){try{const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';const r=await fetch('/api/inventory/summary',{headers:{Authorization:`Bearer ${token}`}});const j=await r.json();const b=document.querySelector('.nav-item[data-page="inventory"] .alert-dot');if(b&&j.summary){const n=Number(j.summary.totalMedicines||0);b.textContent=String(n);b.title=`${n} medicine record${n===1?'':'s'} in inventory`;}}catch{}}
  const old=window.renderInventory;if(typeof old==='function'){window.renderInventory=async function(tab){const r=await old.apply(this,arguments);setTimeout(updateInventoryBadge,80);return r}}
  setTimeout(updateInventoryBadge,400);
})();