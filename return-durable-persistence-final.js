/* Targeted return durability fix only.
 * Makes generated Sales/Purchase Returns durable in MySQL before reporting success,
 * keeps Business Settings prefixes authoritative, and restores saved return records
 * after a new server/process starts. No UI/layout/responsive changes. */
(function(){
  'use strict';
  const data=()=>typeof window.storeData==='function'?(window.storeData()||{}):{};
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const auth=()=>{const t=token();return t?{Authorization:`Bearer ${t}`}:{}};
  const save=d=>{if(typeof window.saveStore==='function')window.saveStore(d)};
  const pad=n=>String(Math.max(1,Number(n)||1)).padStart(6,'0');
  /* A return invoice number is the business identity of a return. Older
     restore logic merged records by database id, so the same return number
     could appear multiple times when a local copy and its durable copy had
     different ids. Keep exactly one record per type + return number. */
  const dedupeReturns=records=>{
    const out=[],seen=new Set();
    for(const r of Array.isArray(records)?records:[]){
      const type=String(r?.type||'').toLowerCase();
      const no=String(r?.returnNo||'').trim().toUpperCase();
      const key=no?`${type}|${no}`:`${type}|id:${String(r?.id??'')}`;
      if(seen.has(key))continue;
      seen.add(key);out.push(r);
    }
    return out;
  };
  const prefixFor=type=>{const u=window.currentUser||{};const p=String(String(type).toLowerCase()==='sale'?u.salesReturnPrefix:u.purchaseReturnPrefix||'').trim().replace(/[^A-Za-z0-9]/g,'');return p||(String(type).toLowerCase()==='sale'?'SR':'PR')};
  const makeFallbackNo=(type,records)=>{const p=prefixFor(type);const nums=(records||[]).filter(r=>String(r.type||'').toLowerCase()===String(type).toLowerCase()).map(r=>Number((String(r.returnNo||'').match(/(\d+)\s*$/)||[])[1]||0));return `${p}-${pad(Math.max(0,...nums)+1)}`};
  async function persistEntry(entry,record,stockAlreadyApplied=false){
    if(!entry||!token())return true;
    const headers={'Content-Type':'application/json',...auth()};
    const body={type:String(entry.type||'sale').toUpperCase(),returnNo:entry.returnNo,reference:entry.reference,referenceId:Number(entry.referenceId||record?.id||0),stockAlreadyApplied:Boolean(stockAlreadyApplied),reason:entry.reason||'',amount:Number(entry.amount||0),revisedAmount:Number(entry.revisedAmount||0),date:entry.date,items:(entry.items||[]).map(x=>({medicineId:Number(x.medicineId||x.id||0),batchId:Number(x.batchId||0),batch:x.batch||'',name:x.name||'',quantity:Number(x.qty||0),rate:Number(x.price||x.purchaseRate||0),amount:Number(x.amount||0),unit:x.unit||'Unit'}))};
    const r=await fetch('/api/returns/durable',{method:'POST',headers,body:JSON.stringify(body)});const out=await r.json().catch(()=>({}));if(!r.ok)throw new Error(out.error||'Return could not be saved permanently.');
    if(out.returnNo&&out.returnNo!==entry.returnNo){entry.returnNo=out.returnNo;(entry.stockMovements||[]).forEach(m=>{m.reference=out.returnNo})}
    if(out.returnId)entry.id=out.returnId;
    return true;
  }
  async function syncWholeState(){if(!token())return;const d=data();const r=await fetch('/api/store-state',{method:'PUT',headers:{'Content-Type':'application/json',...auth()},body:JSON.stringify({key:(typeof window.storeKey==='function'?window.storeKey():`pragatiStoreData:${String(window.currentUser?.email||'owner')}`),state:d})});if(!r.ok){const out=await r.json().catch(()=>({}));throw new Error(out.error||'Return state could not be saved permanently.')}}
  const original=window.generateMultiReturn;
  if(typeof original==='function'&&!window.__returnDurabilityFinal){
    window.__returnDurabilityFinal=true;
    window.generateMultiReturn=async function(){
      const beforeIds=new Set((data().returns||[]).map(r=>String(r.id||`${r.returnNo}|${r.reference}|${r.date}|${r.time}`)));
      const result=await original.apply(this,arguments);
      const d=data();let entry=window.latestGeneratedReturn||null;
      const fresh=(d.returns||[]).find(r=>!beforeIds.has(String(r.id||`${r.returnNo}|${r.reference}|${r.date}|${r.time}`)));
      if(fresh)entry=fresh;
      if(!entry)return result;
      /* Prefix is read from the same Business Settings values already loaded in currentUser. */
      const current=String(entry.returnNo||'');
      const expectedPrefix=prefixFor(entry.type);
      if(!current.toUpperCase().startsWith(expectedPrefix.toUpperCase())){entry.returnNo=makeFallbackNo(entry.type,d.returns||[])}
      try{
        const record=String(entry.type).toLowerCase()==='sale'?(d.sales||[]).find(x=>String(x.invoice)===String(entry.reference)):(d.purchases||[]).find(x=>String(x.orderNo)===String(entry.reference));
        await persistEntry(entry,record,false);
        save(d);
        await syncWholeState();
      }catch(e){
        /* Do not leave a return that only exists in the browser cache. Roll back the just-created local entry. */
        const isSale=String(entry.type||'').toLowerCase()==='sale';
        (entry.items||[]).forEach(line=>{const stock=(d.medicines||[]).find(x=>String(x.id)===String(line.id||line.medicineId)&&String(x.batch||'').toLowerCase()===String(line.batch||'').toLowerCase())||(d.medicines||[]).find(x=>String(x.name||'').toLowerCase()===String(line.name||'').toLowerCase()&&String(x.batch||'').toLowerCase()===String(line.batch||'').toLowerCase());if(stock)stock.qty=Math.max(0,Number(stock.qty||0)+(isSale?-Number(line.qty||0):Number(line.qty||0)))});
        const idx=(d.returns||[]).indexOf(entry);if(idx>=0)d.returns.splice(idx,1);save(d);window.latestGeneratedReturn=null;notify(e.message||'Return could not be saved permanently.');return;
      }
      window.latestGeneratedReturn=entry;render('returns');notify(`${String(entry.type).toLowerCase()==='sale'?'Sales':'Purchase'} return invoice ${entry.returnNo} saved permanently`);
      return result;
    };
  }
  async function restoreDurableReturns(){
    if(!token()||window.__returnDurabilityRestored)return;
    window.__returnDurabilityRestored=true;
    try{
      const r=await fetch('/api/returns/durable',{headers:auth()});const out=await r.json();if(!r.ok||!Array.isArray(out.records))return;
      const d=data(),local=Array.isArray(d.returns)?d.returns:[],dbKeys=new Set(out.records.map(x=>String(x.id||x.returnNo||'').toLowerCase()).filter(Boolean));
      /* Migrate older browser-only returns into MySQL without touching stock again. */
      for(const entry of local){
        const key=String(entry.id||entry.returnNo||'').toLowerCase();
        if(!key||dbKeys.has(key))continue;
        try{
          const record=String(entry.type||'').toLowerCase()==='sale'?(d.sales||[]).find(x=>String(x.invoice)===String(entry.reference)):(d.purchases||[]).find(x=>String(x.orderNo)===String(entry.reference));
          await persistEntry(entry,record,true);
        }catch(e){console.warn('Return migration:',e.message)}
      }
      const fresh=await fetch('/api/returns/durable',{headers:auth()});const freshOut=await fresh.json();
      const merged=Array.isArray(freshOut.records)?freshOut.records:out.records;
      const map=new Map(local.map(x=>[String(x.id||x.returnNo||`${x.type}|${x.reference}|${x.date}`).toLowerCase(),x]));
      for(const row of merged){const key=String(row.id||row.returnNo||'').toLowerCase();if(!key)continue;if(!map.has(key))local.push(row)}
      d.returns=dedupeReturns(local);save(d);
      await syncWholeState();
    }catch(e){console.warn('Durable return restore:',e.message)}
  }
  const oldStart=window.startApp;
  if(typeof oldStart==='function'&&!window.__returnDurabilityStartWrapped){window.__returnDurabilityStartWrapped=true;window.startApp=function(){const r=oldStart.apply(this,arguments);setTimeout(restoreDurableReturns,350);return r}}
})();
