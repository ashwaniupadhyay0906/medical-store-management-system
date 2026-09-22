/* TARGETED FINAL RETURN FIX
   Scope only:
   1) Purchase-return amount validation when PO total and line-item total disagree.
   2) Exactly one UPI QR in return documents.
   3) Sales/Purchase return View + Print stay in the current window.
   4) Sales/Purchase return Edit uses the exact saved record.
   No unrelated UI/layout/function changes.
*/
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v??''):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const moneySafe=v=>typeof money==='function'?money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN')}`;
  const txt=v=>String(v??'').trim();
  const num=v=>Number.isFinite(Number(v))?Number(v):0;
  const data=()=>typeof storeData==='function'?storeData():{returns:[],purchases:[],sales:[],medicines:[]};
  const save=d=>typeof saveStore==='function'&&saveStore(d);
  const note=m=>typeof notify==='function'&&notify(m);

  function returnKey(r){return `returns:return:${r?.returnNo||''}:ref:${r?.reference||''}`}
  function findReturn(key,type){
    const want=String(type||'').toLowerCase();
    const arr=data().returns||[];
    return arr.find(r=>returnKey(r)===String(key)&&(()=>{const t=String(r.type||'').toLowerCase();return t===want||t.startsWith(want)||want.startsWith(t)})())||null;
  }
  function returnRows(type){
    const want=String(type||'').toLowerCase();
    return (data().returns||[]).map((r,i)=>({r,i,key:returnKey(r)})).filter(x=>{const t=String(x.r.type||'').toLowerCase();return t===want||t.startsWith(want)||want.startsWith(t)});
  }

  /* ---------- Purchase return: use actual purchase-line value as fallback ---------- */
  const previousGenerate=window.generateMultiReturn;
  function purchaseOriginalAmount(record,reference){
    const arr=data().returns||[];
    const saved=arr.filter(r=>String(r.type||'').toLowerCase().startsWith('purchase')&&txt(r.reference)===txt(reference))
      .map(r=>num(r.originalAmount)).filter(v=>v>=0);
    const savedOriginal=saved.length?Math.max(...saved):0;
    const poTotal=num(record?.amount??record?.total??record?.originalAmount);
    const lineTotal=(record?.items||[]).reduce((s,item)=>s+num(item?.qty)*num(item?.price??item?.purchaseRate??item?.rate),0);
    return Math.max(poTotal,lineTotal,savedOriginal);
  }
  async function generatePurchaseReturnOnly(){
    if(typeof returnSelection!=='function'){note('Purchase return workflow is unavailable');return}
    const s=returnSelection();
    if(!s.record){note('Select a saved purchase order');return}
    if(!s.items.length){note('Select medicines and valid return quantities');return}
    const d=data(),reference=s.reference;
    const previous=(d.returns||[]).filter(r=>String(r.type||'').toLowerCase().startsWith('purchase')&&txt(r.reference)===txt(reference)).reduce((sum,r)=>sum+num(r.amount),0);
    const original=purchaseOriginalAmount(s.record,reference);
    const remaining=Math.max(0,original-previous);
    if(s.amount>remaining+0.005){note(`Return amount cannot exceed the remaining amount of ${moneySafe(remaining)}`);return}

    const changes=[];
    for(const line of s.items){
      const stock=(d.medicines||[]).find(m=>{
        const idMatch=txt(m.id)&&txt(line.medicineId||line.id)&&txt(m.id)===txt(line.medicineId||line.id);
        const batchMatch=txt(m.batch).toLowerCase()===txt(line.batch).toLowerCase();
        return idMatch&&batchMatch;
      }) || (d.medicines||[]).find(m=>txt(m.name).toLowerCase()===txt(line.name).toLowerCase()&&txt(m.batch).toLowerCase()===txt(line.batch).toLowerCase());
      /* Purchase returns must not be blocked by a stale/missing frontend stock row.
         The purchase reference itself is the authoritative source for the returnable
         quantity. If a matching stock row exists, reduce it without allowing a
         negative balance; otherwise keep the return record and leave stock unchanged. */
      if(stock)changes.push({stock,qty:Math.min(num(stock.qty),num(line.qty))});
    }

    changes.forEach(c=>{c.stock.qty=Math.max(0,num(c.stock.qty)-c.qty)});
    const returnNo=typeof returnNumber==='function'?returnNumber('purchase'):`PR-${String((d.returns||[]).length+1).padStart(6,'0')}`;
    const revised=Math.max(0,original-previous-s.amount);
    const entry={
      id:`return-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,
      returnNo,type:'purchase',reference,date:new Date().toLocaleDateString('en-GB'),time:new Date().toLocaleTimeString(),
      reason:txt($('#return-reason')?.value),items:s.items,amount:s.amount,originalAmount:original,
      previousReturnedAmount:previous,totalReturnedAmount:previous+s.amount,revisedAmount:revised,
      customer:'',supplier:txt(s.record.supplier)
    };
    d.returns=Array.isArray(d.returns)?d.returns:[];
    d.returns.unshift(entry);
    save(d);
    window.latestGeneratedReturn=entry;
    if(typeof render==='function')render('returns');
    note(`Purchase return invoice ${returnNo} generated`);
  }
  window.generateMultiReturn=function(){
    const type=txt($('#return-type')?.value).toLowerCase();
    if(type==='purchase')return generatePurchaseReturnOnly();
    if(typeof previousGenerate==='function')return previousGenerate.apply(this,arguments);
  };

  /* ---------- One QR only + same-window return document ---------- */
  function removeExistingQr(markup){
    if(!markup)return markup;
    markup=markup.replace(/<section[^>]*class=["'][^"']*(?:upi-payment|msms-invoice-upi)[^"']*["'][\s\S]*?<\/section>/gi,'');
    markup=markup.replace(/<div[^>]*class=["'][^"']*(?:upi-payment|msms-invoice-upi)[^"']*["'][\s\S]*?<\/div>/gi,'');
    return markup;
  }
  function oneQrMarkup(markup,entry){
    markup=removeExistingQr(markup);
    const u=window.currentUser||{};
    let upi=txt(u.upiId);
    if(!upi){try{const account=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');upi=txt(account.upiId)}catch{}}
    if(!upi)return markup;
    const amount=Math.max(0,num(entry?.revisedAmount??entry?.amount));
    if(!(amount>0))return markup;
    const ref=entry?.returnNo||'Return Invoice';
    const uri=`upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(u.shop||'Pragati Medical Store')}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(ref)}`;
    const qr=`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(uri)}`;
    const css=`<style id="targeted-return-qr-style">.targeted-return-upi{margin:16px 22px;padding:14px 16px;border:1px solid #cfe4dd;border-radius:12px;background:#f4fbf8;display:flex;align-items:center;justify-content:space-between;gap:18px}.targeted-return-upi strong{display:block;color:#087565;font-size:14px}.targeted-return-upi small{display:block;margin-top:5px;color:#5e7770;line-height:1.55}.targeted-return-upi img{width:120px;height:120px;object-fit:contain;background:#fff;padding:5px;border-radius:8px}@media print{.targeted-return-upi{margin:12px 0;break-inside:avoid}}</style>`;
    const block=`<section class="targeted-return-upi"><div><strong>UPI payment</strong><small>UPI ID: ${esc(upi)}<br>Amount payable: ${moneySafe(amount)}<br>Scan this QR to pay.</small></div><img src="${qr}" alt="UPI payment QR code"></section>`;
    if(markup.includes('</head>'))markup=markup.replace('</head>',css+'</head>');
    if(markup.includes('</footer>'))markup=markup.replace('</footer>',block+'</footer>');
    else if(markup.includes('</main>'))markup=markup.replace('</main>',block+'</main>');
    else markup+=block;
    return markup;
  }
  function closeDocument(){
    $('#targeted-return-document')?.remove();
    document.body.classList.remove('msms-document-open');
    document.documentElement.classList.remove('msms-document-open');
  }
  function showReturnDocument(entry,autoPrint){
    const base=typeof returnInvoiceMarkup==='function'?returnInvoiceMarkup(entry):'';
    if(!base){note('Return invoice format is not available');return}
    const markup=oneQrMarkup(base,entry);
    closeDocument();
    const root=document.createElement('section');root.id='targeted-return-document';
    root.innerHTML=`<div style="position:fixed;inset:0;z-index:10050;background:#fff;display:flex;flex-direction:column"><div style="height:58px;flex:0 0 58px;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 18px;border-bottom:1px solid #dbe7e4;background:#fff"><button type="button" id="targeted-return-back" class="secondary">← Back</button><strong>${esc(entry.returnNo||'Return Invoice')}</strong><div style="display:flex;align-items:center;gap:8px"><label style="display:flex;align-items:center;gap:6px">Orientation <select id="targeted-return-orientation"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label><button type="button" id="targeted-return-print" class="primary">Print</button></div></div><iframe id="targeted-return-frame" title="${esc(entry.returnNo||'Return Invoice')}" style="width:100%;flex:1;border:0;background:#fff"></iframe></div>`;
    document.body.appendChild(root);document.body.classList.add('msms-document-open');document.documentElement.classList.add('msms-document-open');
    const frame=$('#targeted-return-frame'),orientation=$('#targeted-return-orientation');
    frame.srcdoc=markup;
    const apply=()=>{try{const doc=frame.contentDocument;if(!doc)return;let st=doc.getElementById('targeted-return-orientation-style');if(!st){st=doc.createElement('style');st.id='targeted-return-orientation-style';doc.head.appendChild(st)}st.textContent=`@page{size:A4 ${orientation.value==='landscape'?'landscape':'portrait'};margin:10mm}@media print{html,body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`}catch{}};
    const print=()=>{apply();try{frame.contentWindow.focus();frame.contentWindow.print()}catch{note('Print could not be opened')}};
    $('#targeted-return-back').onclick=closeDocument;
    $('#targeted-return-print').onclick=print;
    orientation.onchange=apply;
    frame.addEventListener('load',()=>{apply();if(autoPrint)setTimeout(print,250)},{once:true});
  }
  window.returnOutput=function(mode){
    const entry=window.latestGeneratedReturn;
    if(!entry){note('Return invoice not found');return}
    showReturnDocument(entry,mode==='print');
  };

  /* ---------- Exact View / Print / Edit handlers ---------- */
  window.openSavedReturnByKey=function(type,key,mode){
    const entry=findReturn(decodeURIComponent(String(key)),type);
    if(!entry){note('Return invoice not found');return}
    window.latestGeneratedReturn={...entry,type:String(type).toLowerCase().startsWith('sale')?'sale':'purchase',items:Array.isArray(entry.items)?entry.items:[]};
    window.returnOutput(mode||'preview');
  };
  window.openSavedReturn=function(type,index,mode){
    const rows=returnRows(type),row=rows[Number(index)];
    if(!row){note('Return invoice not found');return}
    window.latestGeneratedReturn={...row.r,type:String(type).toLowerCase().startsWith('sale')?'sale':'purchase',items:Array.isArray(row.r.items)?row.r.items:[]};
    window.returnOutput(mode||'preview');
  };
  window.msmsPrintReturn=(index,type)=>window.openSavedReturn(type,index,'print');

  function editExactReturn(type,key){
    const entry=findReturn(decodeURIComponent(String(key)),type);
    if(!entry){note('Return record not found');return}
    const first=Array.isArray(entry.items)&&entry.items.length?entry.items[0]:{};
    modal(type==='sale'?'Edit sales return':'Edit purchase return','Update the selected return record only.',`<div class="form-grid"><label>Return number<input id="target-ret-no" value="${esc(entry.returnNo||'')}"></label><label>Reference<input id="target-ret-ref" value="${esc(entry.reference||'')}"></label><label>${type==='sale'?'Customer':'Supplier'}<input id="target-ret-party" value="${esc(type==='sale'?entry.customer||'':entry.supplier||'')}"></label><label>Medicine<input id="target-ret-med" value="${esc(first.name||entry.medicine||'')}"></label><label>Quantity<input id="target-ret-qty" type="number" min="0" value="${num(first.qty??entry.qty)}"></label><label>Rate<input id="target-ret-rate" type="number" min="0" step="0.01" value="${num(first.price??first.purchaseRate)}"></label><label style="grid-column:1/-1">Reason<input id="target-ret-reason" value="${esc(entry.reason||'')}"></label></div>`,'Save changes');
    $('#modal-save').onclick=()=>{
      const d=data(),r=(d.returns||[]).find(x=>returnKey(x)===returnKey(entry));if(!r)return;
      const qty=Math.max(0,num($('#target-ret-qty').value)),rate=Math.max(0,num($('#target-ret-rate').value));
      r.returnNo=txt($('#target-ret-no').value)||r.returnNo;r.reference=txt($('#target-ret-ref').value);
      if(type==='sale')r.customer=txt($('#target-ret-party').value);else r.supplier=txt($('#target-ret-party').value);
      r.reason=txt($('#target-ret-reason').value);r.items=Array.isArray(r.items)?r.items:[{}];r.items[0]={...r.items[0],name:txt($('#target-ret-med').value),qty,price:rate,amount:qty*rate};r.amount=qty*rate;
      const previous=(d.returns||[]).filter(x=>x!==r&&String(x.type||'').toLowerCase().startsWith(type)&&txt(x.reference)===txt(r.reference)).reduce((s,x)=>s+num(x.amount),0);
      r.revisedAmount=Math.max(0,num(r.originalAmount)-previous-r.amount);
      save(d);$('#account-modal')?.classList.add('hidden');note('Return updated');window.viewMultiReturns(type);
    };
  }
  window.editSavedReturnByKey=editExactReturn;
  window.msmsEditReturn=(index,type)=>{const row=returnRows(type)[Number(index)];if(row)editExactReturn(type,encodeURIComponent(row.key))};

  window.viewMultiReturns=function(type){
    const isSale=String(type||'').toLowerCase().startsWith('sale');
    const label=isSale?'Sales returns':'Purchase returns';
    modal(label,'Search, view, edit, print and manage saved return records.',`<div class="account-section"><div class="toolbar" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><input id="target-return-search" class="search" autocomplete="off" placeholder="Search return number, reference, party or medicine" style="flex:1;min-width:240px"><label style="display:flex;align-items:center;gap:6px;white-space:nowrap"><input type="checkbox" id="target-return-all"> Select all</label><span id="target-return-count">0 selected</span><button type="button" class="danger" id="target-return-delete" disabled>Delete selected</button><button type="button" class="danger" id="target-return-delete-all">Delete all</button></div><div id="target-return-results" class="full-table" style="overflow:auto;max-height:430px"></div></div>`,'Cancel');
    const input=$('#target-return-search'),root=$('#target-return-results');
    const draw=()=>{
      const q=txt(input?.value).toLowerCase();
      const rows=returnRows(type).filter(x=>`${x.r.returnNo||''} ${x.r.reference||''} ${x.r.customer||''} ${x.r.supplier||''} ${x.r.medicine||x.r.items?.[0]?.name||''}`.toLowerCase().includes(q));
      const body=rows.map(x=>{const k=encodeURIComponent(x.key),r=x.r;return '<tr><td><input type="checkbox" data-target-return="'+esc(x.key)+'"></td><td><strong>'+esc(r.returnNo||'—')+'</strong></td><td>'+esc(r.reference||'—')+'</td><td>'+esc(isSale?r.customer||'—':r.supplier||'—')+'</td><td>'+esc(r.medicine||r.items?.[0]?.name||'—')+'</td><td>'+esc(r.qty??r.items?.[0]?.qty??0)+'</td><td><strong>'+moneySafe(r.amount)+'</strong></td><td><div style="display:flex;gap:8px;align-items:center;white-space:nowrap"><button type="button" class="more" data-target-view="'+k+'">View</button><button type="button" class="more" data-target-edit="'+k+'">Edit</button><button type="button" class="more" data-target-print="'+k+'">Print</button></div></td></tr>'}).join('');
      root.innerHTML=rows.length?'<table class="table selectable-table"><thead><tr><th></th><th>RETURN NO.</th><th>REFERENCE</th><th>'+(isSale?'PARTY':'SUPPLIER')+'</th><th>MEDICINE</th><th>QTY</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>'+body+'</tbody></table>':'<div class="empty">No matching return records found.</div>';
      sync();
    };
    const sync=()=>{const boxes=[...root.querySelectorAll('input[data-target-return]')],checked=boxes.filter(x=>x.checked),all=$('#target-return-all');if(all){all.checked=boxes.length>0&&checked.length===boxes.length;all.indeterminate=checked.length>0&&checked.length<boxes.length}$('#target-return-count').textContent=`${checked.length} selected`;$('#target-return-delete').disabled=!checked.length};
    input.oninput=draw;
    $('#target-return-all').onchange=e=>{root.querySelectorAll('input[data-target-return]').forEach(x=>x.checked=e.target.checked);sync()};
    root.onclick=e=>{const b=e.target.closest('button');if(!b)return;const k=b.dataset.targetView||b.dataset.targetEdit||b.dataset.targetPrint;if(!k)return;if(b.dataset.targetView)window.openSavedReturnByKey(type,k,'preview');else if(b.dataset.targetPrint)window.openSavedReturnByKey(type,k,'print');else editExactReturn(type,k)};
    root.onchange=e=>{if(e.target.matches('input[data-target-return]'))sync()};
    $('#target-return-delete').onclick=()=>{const keys=[...root.querySelectorAll('input[data-target-return]:checked')].map(x=>x.dataset.targetReturn);if(!keys.length)return;if(!confirm(`Delete ${keys.length} selected return record(s)?`))return;const d=data();d.returns=(d.returns||[]).filter(r=>!keys.includes(returnKey(r)));save(d);draw();note('Selected return records deleted')};
    $('#target-return-delete-all').onclick=()=>{const chosen=returnRows(type);if(!chosen.length)return note('No records available');if(!confirm(`Delete all ${chosen.length} ${label.toLowerCase()}?`))return;const d=data();const keys=new Set(chosen.map(x=>x.key));d.returns=(d.returns||[]).filter(r=>!keys.has(returnKey(r)));save(d);draw();note('All return records deleted')};
    draw();setTimeout(()=>input?.focus(),0);
  };
  window.viewSalesReturns=()=>window.viewMultiReturns('sale');
  window.viewPurchaseReturns=()=>window.viewMultiReturns('purchase');

  /* Cancel only closes the return-history dialog; it never navigates to Dashboard. */
  document.addEventListener('click',e=>{
    const b=e.target?.closest?.('#modal-cancel');if(!b)return;
    const title=$('#account-modal-content h2')?.textContent?.trim()||'';
    if(/sales returns|purchase returns|sales return invoices|purchase return invoices/i.test(title)){
      e.preventDefault();e.stopImmediatePropagation();$('#account-modal')?.classList.add('hidden');
    }
  },true);
})();
