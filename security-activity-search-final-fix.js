/* Final UX fixes: invoice/purchase search highlighting + inactive session remove styling. */
(function(){
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const mark=(v,q)=>{
    const text=String(v??''); if(!q)return esc(text);
    const re=new RegExp('('+q.replace(/[.*+?^${}()|[\\]\\\\]/g,'\\$&')+')','ig');
    return esc(text).replace(re,'<mark>$1</mark>');
  };
  function history(kind){
    const invoice=kind==='invoice', data=storeData(), records=invoice?(data.sales||[]):(data.purchases||[]);
    const title=invoice?'Invoice bills':'Purchase orders';
    modal(title,'Search from the first character. Matching text is highlighted.',`<div class="account-section"><label>Search<input id="history-live-search" type="search" autocomplete="off" placeholder="${invoice?'Search invoice or customer':'Search order or supplier'}"></label><div id="history-live-results" class="full-table" style="max-height:430px;overflow:auto"></div></div>`,'');
    const input=$('#history-live-search'),root=$('#history-live-results');
    function draw(){
      const q=input.value.trim().toLowerCase();
      const rows=records.map((r,i)=>({r,i,hay:(invoice?[r.invoice,r.customer,r.date,r.payment,r.amount]:[r.orderNo,r.supplier,r.date,r.payment,r.total]).join(' ').toLowerCase()})).filter(x=>!q||x.hay.includes(q));
      if(!rows.length){root.innerHTML='<div class="empty">No matching records found.</div>';return}
      root.innerHTML=`<table class="table"><thead><tr>${invoice?'<th>INVOICE</th><th>CUSTOMER</th>':'<th>ORDER</th><th>SUPPLIER</th>'}<th>DATE</th><th>PAYMENT</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${rows.map(({r,i})=>invoice
        ?`<tr><td><strong>${mark(r.invoice,q)}</strong></td><td>${mark(r.customer,q)}</td><td>${mark(r.date,q)}</td><td>${mark(r.payment,q)}</td><td><strong>${money(r.amount)}</strong></td><td><button class="more" onclick="openSavedInvoice(${i},'preview')">View</button> <button class="more" onclick="editSavedInvoice(${i})">Edit</button> <button class="more" onclick="openSavedInvoice(${i},'print')">Print</button></td></tr>`
        :`<tr><td><strong>${mark(r.orderNo,q)}</strong></td><td>${mark(r.supplier,q)}</td><td>${mark(r.date,q)}</td><td>${mark(r.payment,q)}</td><td><strong>${money(r.total)}</strong></td><td><button class="more" onclick="openSavedPurchase(${i},'preview')">View</button> <button class="more" onclick="editSavedPurchase(${i})">Edit</button> <button class="more" onclick="openSavedPurchase(${i},'print')">Print</button></td></tr>`).join('')}</tbody></table>`;
    }
    input.oninput=draw; draw(); setTimeout(()=>input.focus(),0);
  }
  window.invoiceHistory=()=>history('invoice');
  window.purchaseHistory=()=>history('purchase');
  const style=document.createElement('style');
  style.textContent='.session-remove-button{margin-top:10px;border:1px solid #e39a9a;background:#fff7f7;color:#b43d3d;border-radius:8px;padding:7px 12px;font-weight:700;cursor:pointer}.session-remove-button:hover{background:#fff0f0}#history-live-results mark{background:#fff1a8;color:inherit;border-radius:3px;padding:0 1px}';
  document.head.appendChild(style);
})();
