/* Targeted final fix: Sales/Purchase Return invoice numbers only.
   Uses Business Settings prefixes and independent sequential numbering.
   Does not modify return amounts, stock, dues, UI, layout or responsive behavior. */
(function(){
  'use strict';
  const data=()=>typeof storeData==='function'?storeData():{};
  const save=d=>{if(typeof saveStore==='function')saveStore(d)};
  const cleanPrefix=(value,fallback)=>{
    const p=String(value??'').trim();
    return p||fallback;
  };
  const numberPart=value=>{
    const m=String(value??'').match(/(\d+)\s*$/);
    return m?Number(m[1]):0;
  };
  const pad=n=>String(Math.max(1,n)).padStart(6,'0');
  const isSaleType=type=>String(type??'').trim().toLowerCase()==='sale';
  function configuredPrefix(type){
    const u=window.currentUser||{};
    return cleanPrefix(isSaleType(type)?u.salesReturnPrefix:u.purchaseReturnPrefix,isSaleType(type)?'SR':'PR');
  }
  function nextReturnNo(type,records){
    const sale=isSaleType(type),prefix=configuredPrefix(type);
    const list=(Array.isArray(records)?records:[]).filter(r=>isSaleType(r?.type)===sale);
    const next=list.reduce((max,r)=>Math.max(max,numberPart(r?.returnNo)),0)+1;
    return `${prefix}${/[\-\s]$/.test(prefix)?'':'-'}${pad(next)}`;
  }
  function normalizeGeneratedReturn(entry,d){
    if(!entry)return false;
    const desired=nextReturnNo(entry.type,d.returns||[]);
    if(String(entry.returnNo||'')===desired)return false;
    const old=String(entry.returnNo||'');
    entry.returnNo=desired;
    (d.stockMovements||[]).forEach(m=>{
      if(String(m.reference||'')===old)m.reference=desired;
    });
    if(window.latestGeneratedReturn)window.latestGeneratedReturn=entry;
    return true;
  }
  const originalGenerate=window.generateMultiReturn;
  if(typeof originalGenerate==='function'&&!window.__returnInvoicePrefixOnlyFinal){
    window.__returnInvoicePrefixOnlyFinal=true;
    window.generateMultiReturn=async function(){
      const before=data();
      const beforeIds=new Set((before.returns||[]).map(r=>String(r?.id||`${r?.returnNo||''}|${r?.reference||''}|${r?.date||''}|${r?.time||''}`)));
      const result=await originalGenerate.apply(this,arguments);
      const d=data();
      let entry=window.latestGeneratedReturn||null;
      const fresh=(d.returns||[]).find(r=>!beforeIds.has(String(r?.id||`${r?.returnNo||''}|${r?.reference||''}|${r?.date||''}|${r?.time||''}`)));
      if(fresh)entry=fresh;
      if(entry&&normalizeGeneratedReturn(entry,d))save(d);
      return result;
    };
  }
  /* Keep the generated return document number synchronized with Business Settings
     if the document is opened/printed immediately after generation. */
  const originalReturnOutput=window.returnOutput;
  if(typeof originalReturnOutput==='function'&&!window.__returnInvoicePrefixOutputFinal){
    window.__returnInvoicePrefixOutputFinal=true;
    window.returnOutput=function(mode){
      const d=data(),entry=window.latestGeneratedReturn;
      if(entry){
        if(normalizeGeneratedReturn(entry,d))save(d);
      }
      return originalReturnOutput.apply(this,arguments);
    };
  }
  window.__returnInvoicePrefixOnly={nextReturnNo};
})();
