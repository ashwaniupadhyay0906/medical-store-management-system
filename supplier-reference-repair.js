/* Pragati Medical Store — legacy purchase supplier reference repair.
 *
 * The database is authoritative. This bridge exists only to recover historical
 * purchases whose supplier_id contains an old numeric/public identifier while
 * the current supplier master contains the correct supplier name. It sends the
 * already-saved browser purchase snapshot (order number + supplier name/mobile)
 * to the server; the server resolves the supplier by master data and rewrites
 * purchases.supplier_id to suppliers.id. No amount is calculated in the browser.
 */
(function(){
  'use strict';
  let running=null;
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  function localPurchases(){
    try{
      if(typeof storeData==='function'){
        const d=storeData();
        return Array.isArray(d?.purchases)?d.purchases:[];
      }
      const raw=localStorage.getItem('pragatiMedicalStore');
      const d=raw?JSON.parse(raw):{};
      return Array.isArray(d?.purchases)?d.purchases:[];
    }catch{return []}
  }
  async function repair(){
    if(running)return running;
    const t=token();
    if(!t||location.protocol==='file:')return {repaired:0};
    const source=localPurchases().map(p=>({
      orderNo:String(p.orderNo||p.order_no||'').trim(),
      supplier:String(p.supplier||p.supplierName||'').trim(),
      mobile:String(p.mobile||p.supplierMobile||'').trim(),
      supplierId:String(p.supplierId||'').trim()
    })).filter(p=>p.orderNo&&(p.supplier||p.supplierId));
    if(!source.length)return {repaired:0};
    running=(async()=>{
      try{
        const r=await fetch('/api/supplier-reference-repair',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+t},body:JSON.stringify({purchases:source}),cache:'no-store'});
        const out=await r.json().catch(()=>({}));
        if(!r.ok)throw new Error(out.error||`Repair failed (${r.status})`);
        if(Number(out.repaired||0)>0)console.info('Supplier reference repair:',out);
        return out;
      }catch(e){console.warn('Supplier reference repair:',e.message);return {repaired:0,error:e.message}}
      finally{running=null}
    })();
    return running;
  }
  window.repairSupplierReferences=repair;
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(repair,80),{once:true});
  else setTimeout(repair,80);
})();
