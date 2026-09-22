/* Targeted fix: connect Sales/Purchase Returns to their respective dues.
   Scope is limited to due amounts. Existing UI/layout/workflows remain unchanged. */
(function(){
  const num=v=>Math.max(0,Number(v)||0);
  const typeOf=v=>{
    const t=String(v||'').trim().toLowerCase();
    return t.includes('sale') ? 'sale' : t.includes('purchase') ? 'purchase' : t==='sale' ? 'sale' : 'purchase';
  };
  const same=(a,b)=>String(a??'').trim().toLowerCase()===String(b??'').trim().toLowerCase();
  const records=()=>typeof storeData==='function'?storeData():{sales:[],purchases:[],returns:[]};

  function returnsFor(d,type,reference){
    return (d.returns||[]).filter(r=>typeOf(r.type)===type&&same(r.reference,reference));
  }

  /* Original credit balance before returns. Never use an already reduced balance
     as the permanent base; that would compound the reduction on every refresh. */
  function dueBase(type,record,allReturns){
    if(record && Number.isFinite(Number(record._dueBase))) return num(record._dueBase);

    const total=num(type==='sale' ? record?.amount : record?.total);
    const paid=record?.amountPaid===undefined ? null : num(record.amountPaid);

    if(String(record?.payment||'').toLowerCase()==='credit') return total;
    if(paid!==null) return Math.max(0,total-paid);

    /* Legacy records may only have balance. If returns already exist, restore
       the pre-return balance before subtracting them again. */
    const returned=allReturns.reduce((s,r)=>s+num(r.amount),0);
    return Math.max(0,num(record?.balance)+returned);
  }

  function syncRecordDue(type,reference,d){
    const record=type==='sale'
      ? (d.sales||[]).find(r=>same(r.invoice,reference))
      : (d.purchases||[]).find(r=>same(r.orderNo,reference));
    if(!record)return false;

    const rs=returnsFor(d,type,reference);
    const base=dueBase(type,record,rs);
    const returned=rs.reduce((s,r)=>s+num(r.amount),0);
    const due=Math.max(0,base-Math.min(returned,base));

    record._dueBase=base;
    record.balance=due;
    record.dueAmount=due;
    record.returnedAmount=returned;

    if(type==='sale'){
      if(due===0 && record.payment==='Credit') record.paymentStatus='Settled / returned';
      else if(record.payment==='Credit' || num(record.amountPaid)>0) record.paymentStatus=due>0?'Partially paid':'Paid';
    }else{
      if(due===0 && record.payment==='Credit') record.paymentStatus='Paid / returned';
      else if(record.payment==='Credit' || num(record.amountPaid)>0) record.paymentStatus=due>0?'Partially paid':'Paid';
    }
    return true;
  }

  function syncAllDueRecords(d){
    let changed=false;
    (d.sales||[]).forEach(s=>{
      const rs=returnsFor(d,'sale',s.invoice);
      if(rs.length && syncRecordDue('sale',s.invoice,d)) changed=true;
    });
    (d.purchases||[]).forEach(p=>{
      const rs=returnsFor(d,'purchase',p.orderNo);
      if(rs.length && syncRecordDue('purchase',p.orderNo,d)) changed=true;
    });
    d.outstanding=(d.sales||[]).reduce((sum,sale)=>sum+num(sale.balance),0);
    return changed;
  }

  const previousGenerate=window.generateMultiReturn;
  if(typeof previousGenerate==='function'){
    window.generateMultiReturn=async function(){
      const before=records();
      const beforeIds=new Set((before.returns||[]).map(r=>String(r.id||`${r.returnNo}|${r.reference}|${r.date}|${r.time}`)));
      const result=await previousGenerate.apply(this,arguments);
      const after=records();
      const fresh=(after.returns||[]).filter(r=>!beforeIds.has(String(r.id||`${r.returnNo}|${r.reference}|${r.date}|${r.time}`)));
      if(fresh.length){
        fresh.forEach(entry=>syncRecordDue(typeOf(entry.type),entry.reference,after));
        if(typeof saveStore==='function')saveStore(after);
      }else if(syncAllDueRecords(after)&&typeof saveStore==='function')saveStore(after);
      return result;
    };
  }

  /* Repair all existing saved returns once. This is important for records
     created before the due-link fix and for legacy "Sale return" labels. */
  try{
    const d=records();
    if(syncAllDueRecords(d)&&typeof saveStore==='function')saveStore(d);
  }catch(e){console.warn('Return-due sync skipped:',e)}
})();
