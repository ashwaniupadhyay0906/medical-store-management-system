/* Final targeted return-history / generation single-record fix.
   Scope ONLY: Sales/Purchase return duplicate prevention.
   - One user action can create at most one return invoice.
   - A return with the same business identity (type + return number) is shown once.
   - A duplicate response from the durable API is never inserted as a second local record.
   No layout, styling, dashboard, billing, purchase or unrelated workflow changes. */
(function(){
  'use strict';
  const data=()=>typeof window.storeData==='function'?(window.storeData()||{}):{};
  const save=d=>{if(typeof window.saveStore==='function')window.saveStore(d)};
  const clean=v=>String(v??'').trim();
  const keyOf=r=>{
    const type=clean(r?.type).toLowerCase();
    const no=clean(r?.returnNo).toUpperCase();
    return no?`${type}|${no}`:`${type}|id:${clean(r?.id)}`;
  };
  const dedupe=records=>{
    const out=[],seen=new Set();
    for(const r of Array.isArray(records)?records:[]){
      const k=keyOf(r);
      if(seen.has(k))continue;
      seen.add(k);out.push(r);
    }
    return out;
  };
  function cleanLocal(){
    const d=data(),before=Array.isArray(d.returns)?d.returns:[];
    const after=dedupe(before);
    if(after.length!==before.length){d.returns=after;save(d);}
  }
  cleanLocal();

  /* Prevent one click / one form submission from entering the stacked async
     return wrappers more than once. The lock is released only after the
     complete return chain finishes. */
  const originalGenerate=window.generateMultiReturn;
  if(typeof originalGenerate==='function'&&!window.__returnsSingleRecordGenerateFix){
    window.__returnsSingleRecordGenerateFix=true;
    let inFlight=null;
    window.generateMultiReturn=async function(){
      if(inFlight){
        if(typeof window.notify==='function')window.notify('Return invoice is already being generated.');
        return inFlight;
      }
      const beforeIds=new Set((data().returns||[]).map(r=>String(r?.id||`${r?.returnNo||''}|${r?.reference||''}|${r?.date||''}|${r?.time||''}`)));
      inFlight=(async()=>{
        try{
          const result=await originalGenerate.apply(this,arguments);
          const d=data();
          /* Keep only one local record for a durable return identity. */
          d.returns=dedupe(d.returns||[]);
          save(d);
          return result;
        }finally{
          inFlight=null;
        }
      })();
      return inFlight;
    };
  }

  /* Ensure the active history view never renders the same saved return invoice
     twice, while leaving distinct legitimate partial returns untouched. */
  function wrapView(name){
    const old=window[name];
    if(typeof old!=='function'||window[`__${name}SingleRecordViewFix`])return;
    window[`__${name}SingleRecordViewFix`]=true;
    window[name]=function(type){cleanLocal();return old.apply(this,arguments)};
  }
  wrapView('viewReturns');
  wrapView('viewMultiReturns');
  wrapView('viewSalesReturns');

  /* Durable restore can finish after this script loads; clean the local mirror
     after restore settles, without changing any other records. */
  setTimeout(cleanLocal,1200);
  setTimeout(cleanLocal,2500);
})();
