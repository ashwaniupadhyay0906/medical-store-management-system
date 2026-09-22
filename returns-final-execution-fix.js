/* Final targeted return execution fix.
   Scope: Generate return invoice only. It replaces the stacked return wrappers
   with one deterministic handler, while preserving the existing return UI.
   Uses the durable backend as the source of truth and resolves medicine/batch
   by exact batch number + medicine name when legacy ids are wrong/missing.
*/
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const text=v=>String(v??'').trim();
  const num=v=>Number.isFinite(Number(v))?Number(v):0;
  const data=()=>typeof storeData==='function'?(storeData()||{}):{};
  const save=d=>{if(typeof saveStore==='function')saveStore(d)};
  const notifySafe=m=>{if(typeof notify==='function')notify(m)};
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v??''):String(v??'');
  const moneySafe=v=>typeof money==='function'?money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN')}`;
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';

  function source(){
    const type=text($('#return-type')?.value||'sale').toLowerCase()==='purchase'?'purchase':'sale';
    const reference=text($('#return-reference')?.value);
    const d=data();
    const records=type==='sale'?(d.sales||[]):(d.purchases||[]);
    const field=type==='sale'?'invoice':'orderNo';
    const record=records.find(r=>text(r?.[field])===reference)||null;
    return {type,reference,record};
  }
  function sameLine(a,b){
    const batchA=text(a?.batch||a?.batchNo).toLowerCase(),batchB=text(b?.batch||b?.batchNo).toLowerCase();
    const nameA=text(a?.name||a?.medicineName).toLowerCase(),nameB=text(b?.name||b?.medicineName).toLowerCase();
    if(batchA&&batchB)return batchA===batchB&&nameA===nameB;
    return nameA===nameB;
  }
  function previousReturns(type,reference){
    const want=type==='sale'?'sale':'purchase';
    return (data().returns||[]).filter(r=>String(r?.type||'').toLowerCase().startsWith(want)&&text(r?.reference)===reference);
  }
  function returnedQty(type,reference,item){
    return previousReturns(type,reference).reduce((sum,r)=>sum+(Array.isArray(r.items)?r.items:[]).filter(x=>sameLine(x,item)).reduce((s,x)=>s+num(x.qty||x.quantity),0),0);
  }
  function rate(item){return num(item?.price??item?.sellingRate??item?.purchaseRate??item?.rate)}
  function amountOf(record){return num(record?.originalAmount??record?.amount??record?.total)}
  function selected(){
    const s=source();
    if(!s.record)return {...s,items:[],amount:0};
    const items=[];
    (s.record.items||[]).forEach((item,index)=>{
      const checked=$(`.return-line-check[data-index="${index}"]`)?.checked;
      const qty=num($(`.return-line-qty[data-index="${index}"]`)?.value);
      const available=Math.max(0,num(item.qty??item.quantity)-returnedQty(s.type,s.reference,item));
      if(!checked||!Number.isInteger(qty)||qty<1||qty>available)return;
      items.push({...item,qty,batch:text(item.batch||item.batchNo),batchId:num(item.batchId),medicineId:num(item.medicineId||item.id),name:text(item.name||item.medicineName),price:rate(item),amount:qty*rate(item)});
    });
    return {...s,items,amount:items.reduce((sum,x)=>sum+x.amount,0)};
  }
  function nextReturnNo(type,d){
    const prefix=type==='sale'?text(window.currentUser?.salesReturnPrefix||'SR'):text(window.currentUser?.purchaseReturnPrefix||'PR');
    const clean=prefix.replace(/[^A-Za-z0-9]/g,'')||(type==='sale'?'SR':'PR');
    let max=0;(d.returns||[]).filter(r=>String(r?.type||'').toLowerCase().startsWith(type)).forEach(r=>{const m=text(r?.returnNo).match(/(\d+)\s*$/);if(m&&text(r.returnNo).toUpperCase().startsWith(clean.toUpperCase()))max=Math.max(max,Number(m[1])||0)});
    return `${clean}-${String(max+1).padStart(6,'0')}`;
  }
  function applyLocalMirror(d,s,entry){
    const isSale=s.type==='sale';
    for(const line of s.items){
      const batch=text(line.batch).toLowerCase();
      let stock=(d.medicines||[]).find(m=>num(m.id)===num(line.medicineId)&&text(m.batch).toLowerCase()===batch);
      if(!stock)stock=(d.medicines||[]).find(m=>text(m.name).toLowerCase()===text(line.name).toLowerCase()&&text(m.batch).toLowerCase()===batch);
      if(stock)stock.qty=Math.max(0,num(stock.qty)+(isSale?line.qty:-line.qty));
    }
    d.returns=Array.isArray(d.returns)?d.returns:[];
    d.returns.unshift(entry);
    if(isSale){
      const sale=(d.sales||[]).find(x=>text(x.invoice)===s.reference);
      if(sale){const oldBalance=sale.balance===undefined?(String(sale.payment||'').toLowerCase()==='credit'?amountOf(sale):Math.max(0,num(sale.amountPaid)>0?amountOf(sale)-num(sale.amountPaid):0)):num(sale.balance);sale.originalAmount=amountOf(sale);sale.returnedAmount=num(sale.returnedAmount)+entry.amount;sale.balance=Math.max(0,oldBalance-entry.amount);sale.dueAmount=sale.balance;}
    }else{
      const po=(d.purchases||[]).find(x=>text(x.orderNo)===s.reference);
      if(po){po.originalAmount=amountOf(po);po.returnedAmount=num(po.returnedAmount)+entry.amount;po.total=Math.max(0,amountOf(po)-po.returnedAmount);po.balance=Math.max(0,num(po.balance)-entry.amount);}
    }
    d.outstanding=(d.sales||[]).reduce((sum,x)=>sum+Math.max(0,num(x.balance)),0)+(d.purchases||[]).reduce((sum,x)=>sum+Math.max(0,num(x.balance)),0);
  }
  async function executeReturnCore(){
    const s=selected();
    if(!s.record){notifySafe('Select a saved invoice or purchase order');return false}
    if(!s.items.length){notifySafe('Select medicines and valid return quantities');return false}
    const d=data(),original=amountOf(s.record),previous=previousReturns(s.type,s.reference).reduce((sum,r)=>sum+num(r.amount),0),remaining=Math.max(0,original-previous);
    if(s.amount>remaining+0.005){notifySafe(`Return amount cannot exceed the remaining amount of ${moneySafe(remaining)}`);return false}
    const returnNo=nextReturnNo(s.type,d),reason=text($('#return-reason')?.value);
    const headers={'Content-Type':'application/json'};const t=token();if(t)headers.Authorization=`Bearer ${t}`;
    const payload={type:s.type==='sale'?'SALE':'PURCHASE',returnNo,reference:s.reference,referenceId:num(s.record.id),stockAlreadyApplied:false,reason,amount:s.amount,revisedAmount:Math.max(0,remaining-s.amount),date:new Date().toISOString().slice(0,10),items:s.items.map(x=>({medicineId:num(x.medicineId),batchId:num(x.batchId),batch:text(x.batch),name:text(x.name),quantity:num(x.qty),rate:rate(x),amount:num(x.amount),unit:text(x.unit||x.saleUnit||'Unit') }))};
    let response,out={};
    try{response=await fetch('/api/returns/durable',{method:'POST',headers,body:JSON.stringify(payload)});out=await response.json().catch(()=>({}))}catch(e){notifySafe('Unable to connect to the return service.');return false}
    if(!response.ok){notifySafe(out.error||'Return could not be generated.');return false}
    const finalNo=text(out.returnNo)||returnNo;
    const entry={id:num(out.returnId)||`return-${Date.now()}`,returnNo:finalNo,type:s.type,reference:s.reference,date:new Date().toLocaleDateString('en-GB'),time:new Date().toLocaleTimeString(),reason,items:s.items.map(x=>({...x,amount:num(x.amount)})),amount:s.amount,originalAmount:original,previousReturnedAmount:previous,totalReturnedAmount:previous+s.amount,revisedAmount:Math.max(0,remaining-s.amount),customer:s.type==='sale'?text(s.record.customer):'',supplier:s.type==='purchase'?text(s.record.supplier):''};
    applyLocalMirror(d,s,entry);save(d);window.latestGeneratedReturn=entry;
    if(typeof render==='function')render('returns');
    notifySafe(`${s.type==='sale'?'Sales':'Purchase'} return invoice ${finalNo} generated`);
    return true;
  }
  let returnExecutionInFlight=null;
  async function executeReturn(){
    if(returnExecutionInFlight){
      notifySafe('Return invoice is already being generated.');
      return returnExecutionInFlight;
    }
    returnExecutionInFlight=(async()=>{
      try{return await executeReturnCore();}
      finally{returnExecutionInFlight=null;}
    })();
    return returnExecutionInFlight;
  }
  window.generateMultiReturn=executeReturn;
  window.__finalReturnExecutionFix=true;
  /* Re-bind the current page button after every returns render so no older
     wrapper can silently replace the click target. */
  function bind(){
    const buttons=[...document.querySelectorAll('button')].filter(b=>text(b.textContent).toLowerCase().includes('generate return invoice'));
    buttons.forEach(b=>{b.onclick=null;b.addEventListener('click',function(ev){ev.preventDefault();ev.stopImmediatePropagation();executeReturn()},{capture:true});});
  }
  const baseRender=window.render;
  if(typeof baseRender==='function'&&!window.__finalReturnExecutionRenderFix){
    window.__finalReturnExecutionRenderFix=true;
    window.render=function(page='dashboard'){const r=baseRender.apply(this,arguments);if(page==='returns')setTimeout(bind,0);return r};
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind);else setTimeout(bind,0);
})();
