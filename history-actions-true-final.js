/* TRUE FINAL SCOPED FIX: Invoice Bills + Purchase Orders View/Edit/Print only.
   Uses an in-memory action registry created from the exact records rendered in the modal.
   This avoids stale index / overwritten storeData mismatches without changing layout or other modules.
*/
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const moneySafe=v=>typeof window.money==='function'?window.money(Number(v)||0):'₹'+(Number(v)||0).toLocaleString('en-IN');
  const getData=()=>typeof window.storeData==='function'?(window.storeData()||{}):{};
  const notify=m=>{if(typeof window.notify==='function')window.notify(m)};
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,body)=>{const headers={'Accept':'application/json','Content-Type':'application/json'},t=token();if(t)headers.Authorization=`Bearer ${t}`;const r=await fetch(url,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store'}),out=await r.json().catch(()=>({}));if(!r.ok)throw new Error(out.error||`Request failed (${r.status})`);return out};
  async function moveHistoryToDb(kind,selected,all){
    const ids=selected.map(r=>Number(r?.id)).filter(Number.isSafeInteger);
    if(!ids.length)return {count:0};
    const type=kind==='sales'?'INVOICE':'PURCHASE';
    return api('/api/transactions/trash-delete',{type,ids});
  }
  const registry=new Map();
  let seq=0;

  function register(kind,record){
    const token=`__hist_${kind}_${++seq}_${Date.now()}`;
    registry.set(token,{kind,record});
    return token;
  }
  function findCurrent(kind,record){
    const arr=Array.isArray(getData()[kind])?getData()[kind]:[];
    if(!record)return null;
    const id=record.id!=null&&String(record.id)!==''?String(record.id):'';
    const number=kind==='sales'?String(record.invoice||record.invoiceNo||''):String(record.orderNo||'');
    return arr.find(r=>id&&String(r.id??'')===id) || arr.find(r=>number&&(kind==='sales'?String(r.invoice||r.invoiceNo||''):String(r.orderNo||''))===number) || null;
  }
  function resolveToken(token,kind){
    const item=registry.get(String(token));
    if(!item || item.kind!==kind)return null;
    return item.record||null;
  }
  function output(kind,token,mode){
    const record=resolveToken(token,kind);
    if(!record){notify(kind==='sales'?'Invoice not found':'Purchase order not found');return}
    if(kind==='sales')window.latestGeneratedSale=record;else window.latestPurchase=record;
    const fn=kind==='sales'?window.invoiceOutput:window.purchaseOutput;
    if(typeof fn!=='function'){notify(kind==='sales'?'Invoice preview is unavailable':'Purchase order preview is unavailable');return}
    fn(mode||'preview');
  }
  function edit(kind,token){
    const snapshot=resolveToken(token,kind);
    if(!snapshot){notify(kind==='sales'?'Invoice not found':'Purchase order not found');return}
    const record=findCurrent(kind,snapshot)||snapshot;
    const title=kind==='sales'?`Edit ${esc(record.invoice||snapshot.invoice||'Invoice')}`:`Edit ${esc(record.orderNo||snapshot.orderNo||'Purchase Order')}`;
    if(kind==='sales'){
      modal(title,'Update the selected saved invoice only.',`<div class="form-grid"><label>Customer<input id="true-hist-inv-customer" value="${esc(record.customer||snapshot.customer||'')}"></label><label>Payment mode<input id="true-hist-inv-payment" value="${esc(record.payment||record.paymentMode||snapshot.payment||'')}"></label><label>Amount<input id="true-hist-inv-amount" type="number" min="0" step="0.01" value="${Number(record.amount??snapshot.amount)||0}"></label><label>Invoice date<input id="true-hist-inv-date" value="${esc(record.date||snapshot.date||'')}"></label></div>`,'Save changes');
      $('#modal-save').onclick=()=>{record.customer=$('#true-hist-inv-customer').value.trim();record.payment=$('#true-hist-inv-payment').value.trim();record.amount=Number($('#true-hist-inv-amount').value)||0;record.date=$('#true-hist-inv-date').value.trim();if(typeof window.saveStore==='function')window.saveStore(getData());$('#account-modal')?.classList.add('hidden');notify('Invoice updated');window.invoiceHistory?.()};
    }else{
      modal(title,'Update the selected saved purchase order only.',`<div class="form-grid"><label>Supplier<input id="true-hist-po-supplier" value="${esc(record.supplier||snapshot.supplier||'')}"></label><label>Payment mode<input id="true-hist-po-payment" value="${esc(record.payment||record.paymentMode||snapshot.payment||'')}"></label><label>Total<input id="true-hist-po-total" type="number" min="0" step="0.01" value="${Number(record.total??snapshot.total)||0}"></label><label>Purchase date<input id="true-hist-po-date" value="${esc(record.date||snapshot.date||'')}"></label></div>`,'Save changes');
      $('#modal-save').onclick=()=>{record.supplier=$('#true-hist-po-supplier').value.trim();record.payment=$('#true-hist-po-payment').value.trim();record.total=Number($('#true-hist-po-total').value)||0;record.date=$('#true-hist-po-date').value.trim();if(typeof window.saveStore==='function')window.saveStore(getData());$('#account-modal')?.classList.add('hidden');notify('Purchase order updated');window.purchaseHistory?.()};
    }
  }
  window.__trueHistoryAction=(kind,token,mode)=>mode==='edit'?edit(kind,token):output(kind,token,mode);

  function history(kind){
    const sale=kind==='sales';
    const d=getData();
    const arr=Array.isArray(d[kind])?d[kind]:[];
    modal(sale?'Invoice bills':'Purchase orders',sale?'Search, select, delete, view, edit or print saved invoice bills.':'Search, select, delete, view, edit or print saved purchase orders.',`<div class="msms-history-tools"><input id="true-hist-search" class="search" placeholder="Search ${sale?'invoice or customer':'order or supplier'}"><label><input type="checkbox" id="true-hist-all"> Select all</label><span id="true-hist-count">0 selected</span><button type="button" class="danger" id="true-hist-delete" disabled>Delete selected</button><button type="button" class="danger" id="true-hist-delete-all">Delete all</button></div><div id="true-hist-results" class="full-table"></div>`,'Close');
    const input=$('#true-hist-search'),root=$('#true-hist-results');
    function sync(){const checks=[...root.querySelectorAll('input[data-true-hidx]')],n=checks.filter(x=>x.checked).length;$('#true-hist-count').textContent=`${n} selected`;$('#true-hist-delete').disabled=n===0;const all=$('#true-hist-all');all.checked=checks.length>0&&n===checks.length;all.indeterminate=n>0&&n<checks.length}
    function draw(){
      const q=(input.value||'').trim().toLowerCase();
      const rows=arr.map((r,i)=>({r,i})).filter(x=>`${sale?x.r.invoice:x.r.orderNo} ${sale?x.r.customer:x.r.supplier} ${x.r.mobile||''} ${x.r.date||''} ${x.r.payment||x.r.paymentMode||''}`.toLowerCase().includes(q));
      const body=rows.map(x=>{const token=register(kind,x.r);return '<tr><td><input type="checkbox" data-true-hidx="'+x.i+'"></td><td><strong>'+esc(sale?x.r.invoice:x.r.orderNo)+'</strong></td><td>'+esc(sale?x.r.customer:x.r.supplier)+'</td><td>'+esc(x.r.date||'—')+'</td><td>'+moneySafe(sale?x.r.amount:x.r.total)+'</td><td><button type="button" class="more" onclick="__trueHistoryAction(\''+kind+'\',\''+token+'\',\'preview\')">View</button> <button type="button" class="more" onclick="__trueHistoryAction(\''+kind+'\',\''+token+'\',\'edit\')">Edit</button> <button type="button" class="more" onclick="__trueHistoryAction(\''+kind+'\',\''+token+'\',\'print\')">Print</button></td></tr>'}).join('');
      root.innerHTML=rows.length?'<table class="table selectable-table"><thead><tr><th></th><th>'+(sale?'INVOICE':'ORDER')+'</th><th>'+(sale?'CUSTOMER':'SUPPLIER')+'</th><th>DATE</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>'+body+'</tbody></table>':'<div class="empty">No matching records found.</div>';
      sync();
    }
    $('#true-hist-all').onchange=e=>{root.querySelectorAll('input[data-true-hidx]').forEach(x=>x.checked=e.target.checked);sync()};
    root.addEventListener('change',e=>{if(e.target.matches('input[data-true-hidx]'))sync()});
    $('#true-hist-delete').onclick=async()=>{const idx=[...root.querySelectorAll('input[data-true-hidx]:checked')].map(x=>Number(x.dataset.trueHidx)).sort((a,b)=>b-a);if(!idx.length)return;if(!confirm(`Move ${idx.length} selected ${sale?'invoice bill':'purchase order'} record(s) to Trash?`))return;const fresh=getData(),items=Array.isArray(fresh[kind])?fresh[kind]:[],chosen=idx.map(i=>items[i]).filter(Boolean),ids=chosen.map(r=>Number(r.id)).filter(Number.isSafeInteger);if(ids.length!==chosen.length)return notify('Selected records are missing database IDs.');try{const out=await moveHistoryToDb(kind,chosen,false);if(Number(out.count||0)!==ids.length)throw new Error(`Only ${Number(out.count||0)} of ${ids.length} records were moved to Trash.`);fresh[kind]=items.filter(r=>!ids.includes(Number(r.id)));if(typeof window.saveStore==='function')await window.saveStore(fresh);await window.render?.(sale?'sales':'purchases');notify(`${ids.length} selected record(s) moved to Trash`)}catch(e){notify(`Delete failed: ${e.message}`)};};
    $('#true-hist-delete-all').onclick=async()=>{const fresh=getData(),items=Array.isArray(fresh[kind])?fresh[kind]:[],ids=items.map(r=>Number(r.id)).filter(Number.isSafeInteger);if(!items.length){notify('No records available');return}if(ids.length!==items.length)return notify('Some records are missing database IDs.');if(!confirm(`Move all ${items.length} ${sale?'invoice bills':'purchase orders'} to Trash?`))return;try{const out=await moveHistoryToDb(kind,items,true);if(Number(out.count||0)!==ids.length)throw new Error(`Only ${Number(out.count||0)} of ${ids.length} records were moved to Trash.`);fresh[kind]=[];if(typeof window.saveStore==='function')await window.saveStore(fresh);await window.render?.(sale?'sales':'purchases');notify(`${ids.length} records moved to Trash`);$('#account-modal')?.classList.add('hidden')}catch(e){notify(`Delete all failed: ${e.message}`)}};
    input.oninput=draw;draw();
  }
  window.invoiceHistory=()=>history('sales');
  window.purchaseHistory=()=>history('purchases');
})();
