/* Final targeted Returns correction.
   Scope: Returns page only. Keeps original sale/purchase records immutable,
   loads medicines strictly from the selected reference, and keeps stock
   updates transactional through the existing sale-return API. */
(function(){
  const moneySafe=v=>typeof money==='function'?money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN')}`;
  const num=v=>Number.isFinite(Number(v))?Number(v):0;
  const text=v=>String(v??'').trim();
  function selectedSource(){
    const type=$('#return-type')?.value||'sale';
    const reference=text($('#return-reference')?.value);
    const data=storeData();
    const records=type==='sale'?(data.sales||[]):(data.purchases||[]);
    const key=type==='sale'?'invoice':'orderNo';
    const record=records.find(r=>String(r?.[key]??'')===reference)||null;
    return {type,reference,record};
  }
  function lineKey(item){return `${text(item?.id)}|${text(item?.medicineId)}|${text(item?.batch).toLowerCase()}|${text(item?.name).toLowerCase()}`}
  function sameLine(a,b){
    const ai=text(a?.id||a?.medicineId),bi=text(b?.id||b?.medicineId),ab=text(a?.batch).toLowerCase(),bb=text(b?.batch).toLowerCase();
    if(ai&&bi)return ai===bi&&ab===bb;
    return text(a?.name).toLowerCase()===text(b?.name).toLowerCase()&&ab===bb;
  }
  function priorReturns(type,reference){
    return (storeData().returns||[]).filter(r=>r?.type===type&&text(r?.reference)===reference);
  }
  function returnedQty(type,reference,item){
    return priorReturns(type,reference).reduce((sum,r)=>sum+(r.items||[]).filter(x=>sameLine(x,item)).reduce((n,x)=>n+num(x.qty),0),0);
  }
  function previousAmount(type,reference){return priorReturns(type,reference).reduce((sum,r)=>sum+num(r.amount),0)}
  function isFullyReturned(type,reference,record,currentItems){
    const sourceItems=Array.isArray(record?.items)?record.items:[];
    if(!sourceItems.length)return false;
    return sourceItems.every(item=>{
      const prior=returnedQty(type,reference,item);
      const current=(currentItems||[]).filter(line=>sameLine(line,item)).reduce((sum,line)=>sum+num(line.qty),0);
      return prior+current>=num(item.qty);
    });
  }
  function revisedAmount(type,reference,record,selectedAmount,currentItems){
    const original=originalAmount(type,reference,record),previous=previousAmount(type,reference);
    if(isFullyReturned(type,reference,record,currentItems))return 0;
    return Math.max(0,original-previous-selectedAmount);
  }
  function originalAmount(type,reference,record){
    const saved=priorReturns(type,reference).map(r=>num(r.originalAmount)).find(v=>v>=0&&Number.isFinite(v));
    if(saved!==undefined)return saved;
    return num(record?.originalAmount??record?.amount??record?.total);
  }
  function rate(item){return num(item?.price??item?.sellingRate??item?.purchaseRate)}
  function referenceOptions(){
    const type=$('#return-type')?.value||'sale',data=storeData(),records=type==='sale'?(data.sales||[]):(data.purchases||[]),select=$('#return-reference');
    if(!select)return;
    const current=text(select.value),key=type==='sale'?'invoice':'orderNo';
    select.innerHTML=records.length?records.map(r=>{
      const ref=text(r?.[key]);
      const party=type==='sale'?text(r?.customer):text(r?.supplier);
      return `<option value="${escapeHtml(ref)}">${escapeHtml(ref)}${party?` · ${escapeHtml(party)}`:''}</option>`;
    }).join(''):'<option value="">No saved record</option>';
    if(current&&records.some(r=>text(r?.[key])===current))select.value=current;
  }
  function renderSelectedReference(){
    const root=$('#multi-return-lines');if(!root)return;
    const {type,reference,record}=selectedSource();
    const items=Array.isArray(record?.items)?record.items:[];
    if(!record||!reference){root.innerHTML='<div class="empty">Select an invoice or purchase order to see its medicine details.</div>';renderSummary();return;}
    const title=type==='sale'?'Sold medicines in this reference':'Purchased medicines in this reference';
    root.innerHTML=items.length?`<div class="return-lines-heading"><b>${title}</b><small>Select one or more medicines and enter return quantities.</small></div><div class="full-table"><table class="table"><thead><tr><th>RETURN</th><th>MEDICINE</th><th>BATCH</th><th>${type==='sale'?'SOLD':'BOUGHT'} QTY</th><th>RETURNED</th><th>AVAILABLE</th><th>RATE</th><th>RETURN QTY</th></tr></thead><tbody>${items.map((item,index)=>{
      const used=returnedQty(type,reference,item),available=Math.max(0,num(item.qty)-used),r=rate(item);
      return `<tr><td><input class="return-line-check" type="checkbox" data-index="${index}" ${available>0?'':'disabled'}></td><td><strong>${escapeHtml(item.name||'—')}</strong></td><td>${escapeHtml(item.batch||'—')}</td><td>${num(item.qty)}</td><td>${used}</td><td>${available}</td><td>${moneySafe(r)}</td><td><input class="return-line-qty" data-index="${index}" type="number" min="1" max="${available}" value="${available>0?1:0}" ${available>0?'':'disabled'}></td></tr>`;
    }).join('')}</tbody></table></div>`:'<div class="empty">This selected reference has no medicine items.</div>';
    root.querySelectorAll('.return-line-check,.return-line-qty').forEach(el=>{el.addEventListener('change',renderSummary);el.addEventListener('input',renderSummary)});
    renderSummary();
  }
  function selection(){
    const {type,reference,record}=selectedSource();if(!record)return {type,reference,record:null,items:[],amount:0};
    const items=(record.items||[]).flatMap((item,index)=>{
      const checked=$(`.return-line-check[data-index="${index}"]`)?.checked;
      const qty=num($(`.return-line-qty[data-index="${index}"]`)?.value),available=Math.max(0,num(item.qty)-returnedQty(type,reference,item));
      if(!checked||!Number.isInteger(qty)||qty<1||qty>available)return [];
      return [{...item,qty,amount:qty*rate(item),batch:item.batch||item.batchNo||'',batchId:Number(item.batchId||0)||0,medicineId:item.medicineId||item.id||null,id:item.id||item.medicineId||null}];
    });
    return {type,reference,record,items,amount:items.reduce((s,x)=>s+num(x.amount),0)};
  }
  function renderSummary(){
    const root=$('#return-summary');if(!root)return;const s=selection();
    if(!s.record){root.innerHTML='<div class="empty">Choose a reference to load its medicines.</div>';return}
    const original=originalAmount(s.type,s.reference,s.record),previous=previousAmount(s.type,s.reference),revised=revisedAmount(s.type,s.reference,s.record,s.amount,s.items);
    root.innerHTML=`<div class="summary-line"><span>Selected items</span><span>${s.items.length}</span></div><div class="summary-line"><span>Return amount</span><span>− ${moneySafe(s.amount)}</span></div><div class="summary-line"><span>Previous returns</span><span>− ${moneySafe(previous)}</span></div><div class="summary-line total"><span>Revised amount</span><span>${moneySafe(revised)}</span></div>`;
  }
  async function generateReturn(){
    const s=selection();if(!s.record){notify('Select a saved invoice or purchase order');return}if(!s.items.length){notify('Select medicines and valid return quantities');return}
    const data=storeData(),isSale=s.type==='sale';
    const original=originalAmount(s.type,s.reference,s.record),previous=previousAmount(s.type,s.reference),remaining=Math.max(0,original-previous);
    if(s.amount>remaining+0.005){notify(`Return amount cannot exceed the remaining amount of ${moneySafe(remaining)}`);return}
    const changes=[];
    for(const line of s.items){
      const stock=(data.medicines||[]).find(m=>String(m.id||'')===String(line.medicineId||line.id||'')&&text(m.batch).toLowerCase()===text(line.batch).toLowerCase()) || (data.medicines||[]).find(m=>text(m.name).toLowerCase()===text(line.name).toLowerCase()&&text(m.batch).toLowerCase()===text(line.batch).toLowerCase());
      if(!isSale&&(!stock||num(stock.qty)<num(line.qty))){notify(`Insufficient stock for ${line.name} (${line.batch||'no batch'})`);return}
      if(!isSale)changes.push({stock,delta:-num(line.qty)}); else if(stock)changes.push({stock,delta:num(line.qty)});
    }
    let returnNo=typeof returnNumber==='function'?returnNumber(s.type):`${isSale?'SR':'PR'}-${String((data.returns||[]).length+1).padStart(6,'0')}`;
    /* Persist the return and its stock effect atomically in MySQL. The durable
       endpoint resolves the exact batch by batchId first and batchNo as a safe
       fallback, so legacy invoices that have a batch number but no batchId still
       return correctly. The browser mirror is updated only after the DB commit. */
    try{
      const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
      const headers={'Content-Type':'application/json'};if(token)headers.Authorization=`Bearer ${token}`;
      const response=await fetch('/api/returns/durable',{method:'POST',headers,body:JSON.stringify({
        type:isSale?'SALE':'PURCHASE',
        returnNo,
        reference:s.reference,
        referenceId:Number(s.record.id||0),
        stockAlreadyApplied:false,
        reason:text($('#return-reason')?.value),
        amount:s.amount,
        revisedAmount:revisedAmount(s.type,s.reference,s.record,s.amount,s.items),
        date:new Date().toISOString().slice(0,10),
        items:s.items.map(line=>({medicineId:Number(line.medicineId||line.id),batchId:Number(line.batchId||0),batch:String(line.batch||line.batchNo||''),name:line.name||'',quantity:Number(line.qty||0),rate:Number(line.price||line.purchaseRate||0),amount:Number(line.amount||0),unit:line.unit||line.saleUnit||'Unit'}))
      })});
      const out=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(out.error||'Return could not be saved permanently.');
      if(out.returnNo)returnNo=out.returnNo;
    }catch(error){notify(error.message||'Return could not be saved permanently.');return}
    changes.forEach(c=>{if(c.stock)c.stock.qty=Math.max(0,num(c.stock.qty)+c.delta)});
    const revised=revisedAmount(s.type,s.reference,s.record,s.amount,s.items);
    const entry={id:`return-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,returnNo,type:s.type,reference:s.reference,date:new Date().toLocaleDateString('en-GB'),time:new Date().toLocaleTimeString(),reason:text($('#return-reason')?.value),items:s.items,amount:s.amount,originalAmount:original,previousReturnedAmount:previous,totalReturnedAmount:previous+s.amount,revisedAmount:revised,customer:isSale?text(s.record.customer):'',supplier:isSale?'':text(s.record.supplier)};
    data.returns=Array.isArray(data.returns)?data.returns:[];data.returns.unshift(entry);saveStore(data);latestGeneratedReturn=entry;render('returns');notify(`${isSale?'Sales':'Purchase'} return invoice ${returnNo} generated`);
  }
  function setup(){
    const type=$('#return-type'),reference=$('#return-reference');if(!type||!reference)return;
    type.onchange=()=>{referenceOptions();renderSelectedReference()};
    reference.onchange=renderSelectedReference;
    referenceOptions();renderSelectedReference();
  }
  const baseRender=window.render;
  if(typeof baseRender==='function'&&!window.__returnsFinalRender){
    window.__returnsFinalRender=true;
    window.render=function(page='dashboard'){const result=baseRender(page);if(page==='returns')setTimeout(setup,0);return result};
  }
  window.populateMultiReturnReferences=referenceOptions;
  window.renderMultiReturnLines=renderSelectedReference;
  window.generateMultiReturn=generateReturn;
})();
