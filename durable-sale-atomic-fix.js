/* Durable Sales Ledger Fix
 * Keeps the existing Billing UI/workflow unchanged while making the relational
 * invoice ledger authoritative across refresh/logout/login and preventing a
 * stale local invoice sequence from reusing an already-saved invoice number.
 */
(function(){
  'use strict';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const headers=()=>{const t=token();return t?{Authorization:`Bearer ${t}`}:{} };

  async function nextPersistentInvoiceNumber(){
    const prefix=String(window.currentUser?.invoicePrefix||'').trim();
    const qs=prefix?`?prefix=${encodeURIComponent(prefix)}`:'';
    const response=await fetch(`/api/invoices/next-number${qs}`,{headers:headers(),cache:'no-store'});
    if(!response.ok){const out=await response.json().catch(()=>({}));throw new Error(out.error||'Could not allocate the next invoice number.');}
    const out=await response.json();
    if(!out.invoiceNo)throw new Error('Could not allocate the next invoice number.');
    return String(out.invoiceNo);
  }

  const originalGenerate=window.generateLiveBill;
  if(typeof originalGenerate==='function'&&!window.__durableSaleAtomicGenerateWrapped){
    window.__durableSaleAtomicGenerateWrapped=true;
    window.generateLiveBill=async function(){
      /* The existing generator reads billNumber() synchronously. Reserve the
         number from the durable invoices table first, then let the existing
         generator perform its unchanged sale/stock workflow. */
      let reserved='';
      try{reserved=await nextPersistentInvoiceNumber();}
      catch(error){try{notify(error.message)}catch{};return}
      const oldBillNumber=window.billNumber;
      window.billNumber=()=>reserved;
      try{return await originalGenerate.apply(this,arguments)}
      finally{window.billNumber=oldBillNumber}
    };
  }

  /* Reconcile the current UI cache with the durable invoice ledger whenever
     Invoice Bills is opened. This also recovers invoices created before the
     latest login/session cache was rebuilt. */
  const originalHistory=window.invoiceHistory;
  if(typeof originalHistory==='function'&&!window.__durableInvoiceHistoryWrapped){
    window.__durableInvoiceHistoryWrapped=true;
    window.invoiceHistory=async function(){
      try{
        const response=await fetch('/api/invoices/persistent',{headers:headers(),cache:'no-store'});
        if(!response.ok)throw new Error('Persistent invoice history unavailable.');
        const out=await response.json();
        const invoices=Array.isArray(out.invoices)?out.invoices:[];
        if(!invoices.length){return originalHistory.apply(this,arguments)}
        const data=typeof storeData==='function'?storeData():{};
        const local=Array.isArray(data.sales)?data.sales:[];
        const byNo=new Map(local.map(x=>[String(x.invoice||'').trim().toLowerCase(),x]));
        const rows=invoices.map(i=>({...byNo.get(String(i.invoice||'').trim().toLowerCase()),...i}));
        const keySet=new Set(rows.map(x=>String(x.invoice||'').trim().toLowerCase()));
        rows.push(...local.filter(x=>!keySet.has(String(x.invoice||'').trim().toLowerCase())));
        rows.sort((a,b)=>String(b.invoiceDate||b.date||'').localeCompare(String(a.invoiceDate||a.date||'')));
        const esc=v=>typeof escapeHtml==='function'?escapeHtml(v??''):String(v??'');
        const moneyFn=v=>typeof money==='function'?money(v):`₹${Number(v||0).toLocaleString('en-IN')}`;
        window.__durableInvoiceHistoryRows=rows;
        window.openDurableInvoice=function(index,mode){
          const sale=window.__durableInvoiceHistoryRows?.[Number(index)];
          if(!sale)return;
          window.latestGeneratedSale=sale;
          if(typeof window.invoiceOutput==='function')window.invoiceOutput(mode||'preview');
        };
        const body=rows.map((sale,index)=>`<tr><td><strong>${esc(sale.invoice)}</strong></td><td>${esc(sale.customer||'Walk-in Customer')}</td><td>${esc(sale.date||'—')}</td><td>${esc(sale.payment||'Cash')}</td><td><strong>${moneyFn(sale.amount)}</strong></td><td><button class="more" onclick="openDurableInvoice(${index},'preview')">View</button> <button class="more" onclick="openDurableInvoice(${index},'print')">Print</button></td></tr>`).join('');
        modal('Invoice bills','All bills saved in the permanent database ledger.',`<div class="full-table"><table class="table"><thead><tr><th>INVOICE</th><th>CUSTOMER</th><th>DATE</th><th>PAYMENT</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${body}</tbody></table></div>`,'');
      }catch(error){
        console.warn('Durable invoice history unavailable:',error.message);
        return originalHistory.apply(this,arguments);
      }
    };
  }
})();
