/* Targeted fix ONLY for generated Sales Return / Purchase Return invoice numbers.
   Reads Business Settings prefixes, assigns the number before the generated
   return is rendered, and keeps separate sequences for sales/purchase returns.
   No return amounts, stock, dues, UI, layout or responsive behavior is changed. */
(function(){
  'use strict';

  const readData=()=>typeof storeData==='function'?storeData():{};
  const persist=d=>{if(typeof saveStore==='function')saveStore(d)};
  const text=v=>String(v??'').trim();
  const isSale=type=>text(type).toLowerCase()==='sale';

  function userSettings(){
    let saved={};
    try{saved=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')||{};}catch(e){}
    return {...saved,...(window.currentUser||{})};
  }

  function prefixFor(type){
    const u=userSettings();
    const value=isSale(type)?u.salesReturnPrefix:u.purchaseReturnPrefix;
    const fallback=isSale(type)?'SR':'PR';
    return text(value)||fallback;
  }

  function formatNumber(prefix,n){
    const p=text(prefix);
    return `${p}${/[\-\s]$/.test(p)?'':'-'}${String(Math.max(1,n)).padStart(6,'0')}`;
  }

  function sequenceFor(type,records,prefix){
    const p=text(prefix).replace(/[-\s]+$/,'').toLowerCase();
    return (Array.isArray(records)?records:[])
      .filter(r=>isSale(r?.type)===isSale(type))
      .filter(r=>{
        const no=text(r?.returnNo).replace(/[-\s]+$/,'').toLowerCase();
        return no.startsWith(p);
      })
      .reduce((max,r)=>{
        const m=text(r?.returnNo).match(/(\d+)\s*$/);
        return Math.max(max,m?Number(m[1]):0);
      },0)+1;
  }

  function assignInvoiceNo(entry,beforeReturns){
    if(!entry)return false;
    const prefix=prefixFor(entry.type);
    const next=sequenceFor(entry.type,beforeReturns,prefix);
    const number=formatNumber(prefix,next);
    if(text(entry.returnNo)===number)return false;
    const old=text(entry.returnNo);
    entry.returnNo=number;
    if(entry.invoiceNo!==undefined)entry.invoiceNo=number;
    const d=readData();
    (d.stockMovements||[]).forEach(m=>{
      if(old&&text(m.reference)===old)m.reference=number;
    });
    if(window.latestGeneratedReturn)window.latestGeneratedReturn=entry;
    return true;
  }

  const baseGenerate=window.generateMultiReturn;
  if(typeof baseGenerate==='function'&&!window.__returnInvoicePrefixFinalSafe){
    window.__returnInvoicePrefixFinalSafe=true;
    window.generateMultiReturn=async function(){
      const before=readData();
      const beforeReturns=Array.isArray(before.returns)?before.returns.slice():[];
      const beforeIds=new Set(beforeReturns.map(r=>String(r?.id||`${r?.returnNo||''}|${r?.reference||''}|${r?.date||''}|${r?.time||''}`)));

      const result=await baseGenerate.apply(this,arguments);
      const after=readData();
      const fresh=(after.returns||[]).find(r=>!beforeIds.has(String(r?.id||`${r?.returnNo||''}|${r?.reference||''}|${r?.date||''}|${r?.time||''}`)));
      const entry=fresh||window.latestGeneratedReturn||null;

      if(entry){
        const changed=assignInvoiceNo(entry,beforeReturns);
        if(changed){
          persist(after);
          window.latestGeneratedReturn=entry;
        }
      }
      return result;
    };
  }

  const baseOutput=window.returnOutput;
  if(typeof baseOutput==='function'&&!window.__returnInvoicePrefixOutputFinalSafe){
    window.__returnInvoicePrefixOutputFinalSafe=true;
    window.returnOutput=function(mode){
      const d=readData();
      const entry=window.latestGeneratedReturn;
      if(entry){
        const type=entry.type;
        const prefix=prefixFor(type);
        const current=text(entry.returnNo);
        const valid=new RegExp('^'+prefix.replace(/[.*+?^${}()|[\\]\\]/g,'\\$&')+'(?:[-\\s])?\\d{6}$','i').test(current);
        if(!valid){
          const next=sequenceFor(type,(d.returns||[]).filter(r=>r!==entry),prefix);
          entry.returnNo=formatNumber(prefix,next);
          if(entry.invoiceNo!==undefined)entry.invoiceNo=entry.returnNo;
          persist(d);
        }
      }
      return baseOutput.apply(this,arguments);
    };
  }

  window.__returnInvoicePrefixFinalSafeApi={prefixFor,sequenceFor};
})();
