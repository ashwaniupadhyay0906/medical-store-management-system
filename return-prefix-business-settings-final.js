/* Targeted final fix: Sales/Purchase Return invoice prefixes must use the exact
   Business Settings values before a return is generated.
   Scope: return invoice numbering only. No UI/layout/responsive changes. */
(function(){
  'use strict';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const auth=()=>{const t=token();return t?{Authorization:`Bearer ${t}`}:{} };
  const account=()=>{try{return JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')}catch{return {}}};
  const email=()=>String(window.currentUser?.email||account().email||'owner').trim().toLowerCase();
  const localBusiness=()=>{try{return JSON.parse(localStorage.getItem(`msmsBusinessSettings:${email()}`)||'{}')}catch{return {}}};
  const clean=v=>String(v??'').trim();
  const isSale=t=>String(t??'').trim().toLowerCase()==='sale';
  const prefixFor=t=>{
    const local=localBusiness(),a=account(),u=window.currentUser||{};
    const key=isSale(t)?'salesReturnPrefix':'purchaseReturnPrefix';
    return clean(local[key]??a[key]??u[key])||(isSale(t)?'SR':'PR');
  };
  const applyLocalPrefixes=(s,p)=>{
    const patch={salesReturnPrefix:s,purchaseReturnPrefix:p};
    try{Object.assign(window.currentUser||{},patch)}catch{}
    try{
      const a=account();localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...a,...patch}));
      const b=localBusiness();localStorage.setItem(`msmsBusinessSettings:${email()}`,JSON.stringify({...b,...patch}));
    }catch{}
  };
  async function syncServerPrefixes(s,p){
    if(!token())return;
    const r=await fetch('/api/business-settings',{method:'PUT',headers:{'Content-Type':'application/json',Accept:'application/json',...auth()},body:JSON.stringify({salesReturnPrefix:s,purchaseReturnPrefix:p})});
    if(!r.ok){const out=await r.json().catch(()=>({}));throw new Error(out.error||'Return invoice prefix could not be synchronized.');}
    const out=await r.json().catch(()=>({}));
    const ss=clean(out.settings?.salesReturnPrefix)||s,pp=clean(out.settings?.purchaseReturnPrefix)||p;
    applyLocalPrefixes(ss,pp);
    return {sales:ss,purchase:pp};
  }
  const original=window.generateMultiReturn;
  if(typeof original==='function'&&!window.__returnPrefixBusinessSettingsFinal){
    window.__returnPrefixBusinessSettingsFinal=true;
    window.generateMultiReturn=async function(){
      const salePrefix=prefixFor('sale'),purchasePrefix=prefixFor('purchase');
      /* Push the exact currently configured prefixes to the same server endpoint
         used by return persistence, so the server cannot replace them with SR/PR. */
      try{await syncServerPrefixes(salePrefix,purchasePrefix)}catch(e){
        /* If the server is temporarily unavailable, keep the locally configured
           prefix and let the existing return flow handle its own persistence. */
        applyLocalPrefixes(salePrefix,purchasePrefix);
      }
      return original.apply(this,arguments);
    };
  }
  /* Keep the public helper consistent for any existing return form code. */
  window.__businessReturnPrefix=type=>prefixFor(type);
  if(typeof window.returnNumber==='function'&&!window.__returnNumberBusinessPrefixFinal){
    window.__returnNumberBusinessPrefixFinal=true;
    const old=window.returnNumber;
    window.returnNumber=function(type){
      const p=prefixFor(type),d=typeof storeData==='function'?storeData():{},rows=(d.returns||[]).filter(r=>isSale(r?.type)===isSale(type));
      let max=0;for(const r of rows){const m=clean(r?.returnNo).match(/(\d+)\s*$/);if(m&&clean(r?.returnNo).toLowerCase().startsWith(p.toLowerCase()))max=Math.max(max,Number(m[1])||0)}
      return `${p}${/[\-\s]$/.test(p)?'':'-'}${String(max+1).padStart(6,'0')}`;
    };
    void old;
  }
})();
