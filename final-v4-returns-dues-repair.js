/* V4 final repair: Returns selection + Sales/Purchase Dues controls.
 * Keeps existing layout/template. Uses MySQL-authoritative return reference data,
 * the existing professional invoice template, and existing reminder API.
 */
(function(){
  'use strict';
  if(window.__MSMS_V4_RETURNS_DUES_REPAIR__)return;
  window.__MSMS_V4_RETURNS_DUES_REPAIR__=true;

  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const auth=()=>token()?{Authorization:'Bearer '+token()}:{};
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(String(v??'')):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  const notify=m=>window.notify?.(m);
  async function api(url,options={}){
    const headers={Accept:'application/json',...(options.body?{'Content-Type':'application/json'}:{}),...auth(),...(options.headers||{})};
    const r=await fetch(url,{...options,headers,cache:'no-store'});
    const out=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(out.error||`Request failed (${r.status})`);
    return out;
  }

  /* ---------------- Returns ---------------- */
  function getReturnNodes(){
    return {type:document.getElementById('return-type'),ref:document.getElementById('return-reference'),reason:document.getElementById('return-reason'),preview:document.getElementById('return-medicine-preview'),lines:document.getElementById('multi-return-lines'),summary:document.getElementById('return-summary')};
  }
  function hideLegacyReturnRenderer(){
    const {lines}=getReturnNodes();
    if(lines){lines.dataset.msmsHiddenSelection='1';lines.style.display='none';}
  }
  function selectionFromPreview(){
    const {preview}=getReturnNodes();if(!preview)return [];
    let items=[];try{items=JSON.parse(preview.dataset.liveItems||'[]')}catch{}
    return items.map((x,i)=>{
      const cb=preview.querySelector(`.msms-return-check[data-index="${i}"]`);
      const q=preview.querySelector(`.msms-return-qty[data-index="${i}"]`);
      const qty=Number(q?.value||0);
      return cb?.checked&&Number.isInteger(qty)&&qty>0?{...x,qty,quantity:qty,amount:qty*Number(x.rate||0)}:null;
    }).filter(Boolean);
  }
  function syncReturnSummary(){
    const {preview,summary}=getReturnNodes();if(!summary)return;
    let meta={original:0,previous:0};try{meta=JSON.parse(preview?.dataset.meta||'{}')}catch{}
    const selected=selectionFromPreview(),amount=selected.reduce((s,x)=>s+Number(x.amount||0),0);
    summary.innerHTML=`<div class="summary-line"><span>Selected items</span><span>${selected.length}</span></div><div class="summary-line"><span>Return amount</span><span>− ${money(amount)}</span></div><div class="summary-line"><span>Previous returns</span><span>− ${money(meta.previous||0)}</span></div><div class="summary-line total"><span>Revised amount</span><span>${money(Math.max(0,Number(meta.original||0)-Number(meta.previous||0)-amount))}</span></div>`;
  }
  async function loadReturnReference(){
    const {type,ref,preview}=getReturnNodes();if(!type||!ref||!preview)return;
    const kind=String(type.value||'sale').toLowerCase()==='purchase'?'PURCHASE':'SALE';
    const reference=String(ref.value||'').trim();
    if(!reference){preview.innerHTML='<div class="empty">Select an invoice or purchase order to see its medicine details.</div>';preview.dataset.liveItems='[]';preview.dataset.meta='{}';syncReturnSummary();return;}
    preview.innerHTML='<div class="empty">Loading medicine return details…</div>';
    try{
      const out=await api(`/api/returns/reference?type=${kind}&reference=${encodeURIComponent(reference)}`);
      const items=Array.isArray(out.items)?out.items:[];
      preview.dataset.liveItems=JSON.stringify(items);
      preview.dataset.meta=JSON.stringify({original:Number(out.originalAmount||0),previous:Number(out.previousReturns||0)});
      const title=kind==='SALE'?'Sold medicines in this reference':'Purchased medicines in this reference';
      if(!items.length){
        preview.innerHTML=`<div class="return-preview"><strong>${title}</strong><div class="empty">No medicine is available for return from this reference.</div></div>`;
        syncReturnSummary();return;
      }
      preview.innerHTML=`<div class="return-preview"><div class="return-lines-heading"><b>${title}</b><small>Select one or more medicines and enter return quantities.</small></div><div class="full-table"><table class="table"><thead><tr><th>RETURN</th><th>MEDICINE</th><th>BATCH</th><th>${kind==='SALE'?'SOLD':'BOUGHT'} QTY</th><th>RETURNED</th><th>AVAILABLE</th><th>RATE</th><th>RETURN QTY</th></tr></thead><tbody>${items.map((x,i)=>{
        const available=Math.max(0,Number(x.available||0));
        return `<tr><td><input class="msms-return-check" type="checkbox" data-index="${i}" ${available>0?'':'disabled'} aria-label="Select ${esc(x.name||'medicine')} for return"></td><td><strong>${esc(x.name||'—')}</strong></td><td>${esc(x.batch||'—')}</td><td>${Number(x.originalQty||0)}</td><td>${Number(x.returnedQty||0)}</td><td><strong>${available}</strong></td><td>${money(x.rate||0)}</td><td><input class="msms-return-qty" data-index="${i}" type="number" min="1" max="${available}" value="${available>0?1:0}" ${available>0?'':'disabled'} aria-label="Return quantity for ${esc(x.name||'medicine')}"></td></tr>`;
      }).join('')}</tbody></table></div></div>`;
      preview.querySelectorAll('.msms-return-check,.msms-return-qty').forEach(el=>{
        el.addEventListener('change',syncReturnSummary);
        el.addEventListener('input',()=>{
          const i=Number(el.dataset.index),x=items[i],q=preview.querySelector(`.msms-return-qty[data-index="${i}"]`);
          if(q&&x){const max=Math.max(0,Number(x.available||0));let v=Number(q.value||0);if(v<0)v=0;if(v>max)v=max;q.value=String(v);}
          syncReturnSummary();
        });
      });
      syncReturnSummary();
    }catch(e){
      preview.dataset.liveItems='[]';preview.dataset.meta='{}';
      preview.innerHTML=`<div class="return-preview"><strong>Return details</strong><div class="empty">${esc(e.message||'Return medicines could not be loaded.')}</div></div>`;
      syncReturnSummary();
    }
  }
  async function generateReturnFromLiveSelection(){
    const {type,ref,reason,preview}=getReturnNodes();
    const kind=String(type?.value||'sale').toLowerCase()==='purchase'?'PURCHASE':'SALE';
    const reference=String(ref?.value||'').trim();
    const selected=selectionFromPreview();
    if(!reference)return notify('Select an invoice or purchase order first.');
    if(!selected.length)return notify('Select at least one medicine and enter a valid return quantity.');
    let meta={};try{meta=JSON.parse(preview?.dataset.meta||'{}')}catch{}
    const amount=selected.reduce((s,x)=>s+Number(x.amount||0),0),remaining=Math.max(0,Number(meta.original||0)-Number(meta.previous||0));
    if(amount>remaining+0.005)return notify(`Return amount cannot exceed the remaining amount of ${money(remaining)}.`);
    const outRef=await api(`/api/returns/reference?type=${kind}&reference=${encodeURIComponent(reference)}`);
    const payload={type:kind,returnNo:'',reference,referenceId:Number(outRef.referenceId||0),stockAlreadyApplied:false,reason:String(reason?.value||'').trim(),items:selected.map(x=>({medicineId:Number(x.medicineId||0),batchId:Number(x.batchId||0),batch:String(x.batch||''),name:String(x.name||''),quantity:Number(x.qty||0),rate:Number(x.rate||0),amount:Number(x.amount||0),unit:String(x.unit||'Unit')}))};
    const saved=await api('/api/returns/durable',{method:'POST',body:JSON.stringify(payload)});
    const returnId=Number(saved.returnId||0),returnNo=String(saved.returnNo||'');
    if(returnId){
      try{
        const invOut=await api(`/api/returns/invoice?id=${returnId}`),inv=invOut.invoice;
        if(inv)window.latestGeneratedReturn={id:inv.id,returnNo:inv.returnNo,type:inv.type,reference:inv.reference,date:inv.date,time:'',reason:inv.reason,amount:Number(inv.amount||0),originalAmount:Number(inv.originalAmount||0),revisedAmount:Number(inv.revisedAmount||0),customer:inv.type==='sale'?inv.party:'',supplier:inv.type==='purchase'?inv.party:'',items:(inv.items||[]).map(x=>({name:x.name,batch:x.batch,qty:Number(x.qty||0),price:Number(x.price||0),amount:Number(x.amount||0)}))};
      }catch{}
    }
    notify(`${kind==='SALE'?'Sales':'Purchase'} return invoice ${returnNo} generated successfully.`);
    if(typeof window.render==='function')window.render('returns');
  }
  function bindReturnControls(){
    const {type,ref}=getReturnNodes();if(!type||!ref)return;
    hideLegacyReturnRenderer();
    if(type.dataset.msmsFinalReturnBound!=='1'){
      type.dataset.msmsFinalReturnBound='1';
      type.addEventListener('change',()=>setTimeout(loadReturnReference,30),true);
    }
    if(ref.dataset.msmsFinalReturnBound!=='1'){
      ref.dataset.msmsFinalReturnBound='1';
      ref.addEventListener('change',()=>setTimeout(loadReturnReference,30),true);
    }
    const button=[...document.querySelectorAll('button')].find(b=>/generate return invoice/i.test(b.textContent||''));
    if(button&&!button.dataset.msmsFinalReturnBound){
      const clone=button.cloneNode(true);clone.removeAttribute('onclick');clone.dataset.msmsFinalReturnBound='1';button.replaceWith(clone);
      clone.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();generateReturnFromLiveSelection().catch(err=>notify(err.message||'Return could not be generated.'));},{capture:true});
    }
    loadReturnReference();
  }

  /* ---------------- Dues ---------------- */
  const dueSelected={sale:new Set(),purchase:new Set()};
  function dueTypeFromPage(){
    const hash=String(location.hash||'').toLowerCase();
    if(hash.includes('purchase-dues'))return 'purchase';
    if(hash.includes('sales-dues'))return 'sale';
    return document.querySelector('.msms-two-col')?.closest('#content')?.dataset?.dueType||'sale';
  }
  function wireDues(){
    const content=document.getElementById('content'),host=document.querySelector('.msms-two-col');if(!content||!host)return;
    const type=dueTypeFromPage(),rows=[...host.querySelectorAll('.msms-table tbody tr')];
    const master=host.querySelector('.msms-bulk input[type="checkbox"]');
    rows.forEach(tr=>{
      const cb=tr.querySelector('td:first-child input[type="checkbox"]');
      const ref=String(tr.querySelector('.linkish')?.textContent||'').trim();
      if(cb&&ref){tr.dataset.dueRef=ref;cb.dataset.msmsDueRef=ref;cb.checked=dueSelected[type].has(ref);}
    });
    const rowBoxes=rows.map(tr=>tr.querySelector('td:first-child input[type="checkbox"]')).filter(Boolean);
    if(master){
      master.checked=rowBoxes.length>0&&rowBoxes.every(x=>x.checked);
      master.indeterminate=rowBoxes.some(x=>x.checked)&&!master.checked;
      if(master.dataset.msmsFinalDuesBound!=='1'){
        master.dataset.msmsFinalDuesBound='1';
        master.addEventListener('change',()=>{
          rowBoxes.forEach(cb=>{cb.checked=master.checked;const ref=String(cb.dataset.msmsDueRef||'');if(!ref)return;if(master.checked)dueSelected[type].add(ref);else dueSelected[type].delete(ref);});
          wireDues();
        });
      }
    }
    rowBoxes.forEach(cb=>{
      if(cb.dataset.msmsFinalDuesBound==='1')return;
      cb.dataset.msmsFinalDuesBound='1';
      cb.addEventListener('change',()=>{const ref=String(cb.dataset.msmsDueRef||'');if(cb.checked)dueSelected[type].add(ref);else dueSelected[type].delete(ref);wireDues();});
    });
    host.querySelectorAll('[data-due-view]').forEach(btn=>{
      if(btn.dataset.msmsFinalViewBound==='1')return;
      btn.dataset.msmsFinalViewBound='1';
      btn.addEventListener('click',()=>{const ref=String(btn.closest('tr')?.dataset.dueRef||btn.closest('tr')?.querySelector('.linkish')?.textContent||'').trim();window.__MSMS_DUE_SELECTED_REF__=ref;});
    });
    const open=document.getElementById('due-open-side');
    if(open&&!open.dataset.msmsFinalOpenBound&&!window.__MSMS_SALES_DUES_ACTIONS_V6__){
      open.dataset.msmsFinalOpenBound='1';
      open.addEventListener('click',async e=>{
        if(window.__MSMS_SALES_DUES_ACTIONS_V6__)return;
        e.preventDefault();e.stopImmediatePropagation();
        const ref=String(window.__MSMS_DUE_SELECTED_REF__||'').trim();
        if(!ref)return notify('Select an invoice first.');
        try{
          const out=await api(`/api/due-summary?type=${type}`),r=(out.records||[]).find(x=>String(x.reference||x.invoice||x.orderNo||'')===ref);
          if(!r)throw new Error('Original invoice/order could not be found.');
          if(type!=='sale')return notify('Purchase order view is not an invoice.');
          const invOut=await api(`/api/invoices/persistent?id=${Number(r.id||0)}`),inv=(invOut.invoices||[])[0];
          if(!inv)throw new Error('Original invoice could not be found.');
          const builder=window.professionalInvoiceMarkup||window.invoiceMarkup;if(typeof builder!=='function')throw new Error('Original invoice template is unavailable.');
          let markup=builder(inv);if(typeof window.withInvoiceQr==='function')markup=window.withInvoiceQr(markup,Number(inv.balance||inv.amount||0),String(inv.invoice||ref));
          const popup=window.open('','_blank');if(!popup)throw new Error('Please allow pop-ups to view the invoice.');popup.document.write(markup);popup.document.close();
        }catch(err){notify('Invoice could not be opened: '+err.message)}
      },true);
    }
    const reminder=document.getElementById('due-reminder-side');
    if(reminder&&!reminder.dataset.msmsFinalReminderBound&&!window.__MSMS_SALES_DUES_ACTIONS_V6__){
      reminder.dataset.msmsFinalReminderBound='1';
      reminder.addEventListener('click',()=>{if(window.__MSMS_SALES_DUES_ACTIONS_V6__)return;const ref=String(window.__MSMS_DUE_SELECTED_REF__||'').trim();if(!ref)return notify('Select an invoice first.');const bulk=document.getElementById('due-reminder');if(bulk){const rows=[...host.querySelectorAll('tbody tr')];const cb=rows.find(x=>String(x.dataset.dueRef||'')===ref)?.querySelector('input[type="checkbox"]');if(cb){cb.checked=true;dueSelected[type].add(ref);}}bulk?.click();},{capture:true});
    }
    const bulk=document.getElementById('due-reminder');
    if(bulk&&!bulk.dataset.msmsFinalReminderBound&&!window.__MSMS_SALES_DUES_ACTIONS_V6__){
      bulk.dataset.msmsFinalReminderBound='1';
      bulk.addEventListener('click',e=>{
        if(window.__MSMS_SALES_DUES_ACTIONS_V6__)return;
        if(!dueSelected[type].size)return;
        /* The earlier reminder handler performs the provider/API call. This listener
           only prevents accidental multi-customer sends and never reports success. */
        if(dueSelected[type].size>1){e.preventDefault();e.stopImmediatePropagation();notify('एक समय में एक customer/invoice का reminder भेजें ताकि गलत amount किसी दूसरे customer को न जाए।');}
      },true);
    }
  }

  const oldRender=window.render;
  if(typeof oldRender==='function'){
    window.render=function(page='dashboard'){
      const result=oldRender.apply(this,arguments);
      if(page==='returns')setTimeout(bindReturnControls,80);
      if(page==='sales-dues'||page==='purchase-dues')setTimeout(wireDues,120);
      return result;
    };
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{setTimeout(bindReturnControls,250);setTimeout(wireDues,300)},{once:true});
  else {setTimeout(bindReturnControls,250);setTimeout(wireDues,300);}
})();
