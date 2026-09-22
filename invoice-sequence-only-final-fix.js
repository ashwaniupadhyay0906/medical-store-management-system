/* Final requested fix: document numbering sequence + customer/supplier IDs only. */
(function(){
  'use strict';
  const data=()=>typeof storeData==='function'?storeData():{};
  const save=d=>{if(typeof saveStore==='function')saveStore(d)};
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const numberPart=v=>{const m=String(v??'').match(/(\d+)\s*$/);return m?Number(m[1]):0};
  const pad=n=>String(Math.max(1,n)).padStart(6,'0');
  function nextFor(list,field){
    const nums=(Array.isArray(list)?list:[]).map(x=>numberPart(x?.[field])).filter(n=>n>0);
    return (nums.length?Math.max(...nums):0)+1;
  }
  function saleNumber(){
    const d=data(),prefix=String(window.currentUser?.invoicePrefix||'PMS').replace(/[^A-Za-z0-9]/g,'')||'PMS';
    return `#${prefix}-${pad(nextFor(d.sales,'invoice'))}`;
  }
  function purchaseNumber(){
    const d=data(),prefix='PO';
    return `${prefix}-${pad(nextFor(d.purchases,'orderNo'))}`;
  }
  function returnNumberFixed(type){
    const d=data(),sale=String(type||'').toLowerCase().startsWith('sale'),prefix=sale?(window.currentUser?.salesReturnPrefix||'SR'):(window.currentUser?.purchaseReturnPrefix||'PR');
    const list=(d.returns||[]).filter(x=>sale?String(x.type||'').toLowerCase()==='sale':String(x.type||'').toLowerCase()!=='sale');
    return `${String(prefix).replace(/[^A-Za-z0-9]/g,'')|| (sale?'SR':'PR')}-${pad(nextFor(list,'returnNo'))}`;
  }
  /* Make every newly generated sales invoice use the next real number, not array length. */
  window.billNumber=saleNumber;
  window.returnNumber=returnNumberFixed;

  /* Purchase generator: preserve all existing behavior, then correct only its sequence/reference. */
  const originalPurchase=window.generatePurchaseOrder;
  if(typeof originalPurchase==='function'){
    window.generatePurchaseOrder=function(){
      const before=data(),beforeLast=Array.isArray(before.purchases)?before.purchases[0]:null;
      const oldNext=purchaseNumber();
      const result=originalPurchase.apply(this,arguments);
      const d=data(),order=window.latestPurchase||(d.purchases||[])[0];
      if(order){
        const old=String(order.orderNo||'');
        if(old!==oldNext){
          order.orderNo=oldNext;
          (d.stockMovements||[]).forEach(m=>{if(String(m.reference||'')===old)m.reference=oldNext});
          window.latestPurchase=order;
          save(d);
        }
      }
      return result;
    };
  }

  /* Returns: the original workflow remains intact; only the generated number is normalized. */
  const originalReturn=window.generateMultiReturn;
  if(typeof originalReturn==='function'){
    window.generateMultiReturn=function(){
      const dBefore=data(),countBefore=(dBefore.returns||[]).length;
      const result=originalReturn.apply(this,arguments);
      const d=data(),entry=window.latestGeneratedReturn||(d.returns||[])[0];
      if(entry){
        const desired=returnNumberFixed(entry.type),old=String(entry.returnNo||'');
        if(old!==desired){
          entry.returnNo=desired;
          (d.stockMovements||[]).forEach(m=>{if(String(m.reference||'')===old)m.reference=desired});
          window.latestGeneratedReturn=entry;
          save(d);
        }
      }
      return result;
    };
  }

  /* Add generated Customer ID / Supplier ID to every document preview without changing its layout. */
  const entityInfo=(kind,name)=>{
    const list=data()[kind]||[];
    return list.find(x=>String(x.name||'').trim().toLowerCase()===String(name||'').trim().toLowerCase())||{};
  };
  function inject(markup,label,id){
    if(!markup||!id||new RegExp(label+'\\s*ID','i').test(markup))return markup;
    const text=`<br><b>${esc(label)} ID:</b> ${esc(id)}`;
    const re=/<b>(Supplier|Customer)<\/b>([\s\S]*?)(<\/div>)/i;
    return markup.replace(re,(m,h,body,end)=>`${m.replace(body+end,body+text+end)}`);
  }
  const originalProfessionalInvoice=window.professionalInvoiceMarkup;
  if(typeof originalProfessionalInvoice==='function'){
    window.professionalInvoiceMarkup=function(sale){
      let markup=originalProfessionalInvoice(sale);
      const c=entityInfo('customers',sale?.customer),id=c.customerId||sale?.customerId||'';
      if(id&&!/Customer\s*ID/i.test(markup)){
        markup=markup.replace(/(<div class="box">[\s\S]*?<h3>Customer Details<\/h3>)/i,'$1');
        markup=markup.replace(/(<div class="box">)([\s\S]*?)(<\/div>)/i,(m,a,b,cend)=>m.includes('Bill To')?m:`${a}${b}<div class="pair"><b>Customer ID</b><span>${esc(id)}</span></div>${cend}`);
        if(!/Customer\s*ID/i.test(markup))markup=markup.replace(/(<h3[^>]*>[^<]*(?:Bill To|Customer)[^<]*<\/h3>[\s\S]*?)(<\/div>)/i,'$1<div><b>Customer ID:</b> '+esc(id)+'</div>$2');
      }
      return markup;
    };
  }
  const originalProfessionalPurchase=window.professionalPurchaseMarkup;
  if(typeof originalProfessionalPurchase==='function'){
    window.professionalPurchaseMarkup=function(order){
      let markup=originalProfessionalPurchase(order);
      const s=entityInfo('suppliers',order?.supplier),id=s.supplierId||order?.supplierId||'';
      if(id&&!/Supplier\s*ID/i.test(markup)){
        markup=markup.replace(/(<p>[^<]*<br>[^<]*<\/p>[\s\S]*?<h2>Purchase Order<\/h2>[\s\S]*?<p>)([\s\S]*?)(<\/p>)/i,(m,a,b,c)=>`${a}${b}<br><b>Supplier ID:</b> ${esc(id)}${c}`);
        if(!/Supplier\s*ID/i.test(markup))markup=markup.replace(/(<h2>Purchase Order<\/h2>[\s\S]*?<p>)([\s\S]*?)(<\/p>)/i,(m,a,b,c)=>`${a}${b}<br><b>Supplier ID:</b> ${esc(id)}${c}`);
      }
      return markup;
    };
  }
  const originalReturnMarkup=window.returnInvoiceMarkup;
  if(typeof originalReturnMarkup==='function'){
    window.returnInvoiceMarkup=function(entry){
      let markup=originalReturnMarkup(entry);
      const sale=String(entry?.type||'').toLowerCase()==='sale',e=entityInfo(sale?'customers':'suppliers',sale?entry?.customer:entry?.supplier),id=sale?(e.customerId||entry?.customerId):(e.supplierId||entry?.supplierId);
      if(id&&!new RegExp((sale?'Customer':'Supplier')+'\\s*ID','i').test(markup)){
        const label=sale?'Customer':'Supplier';
        markup=markup.replace(/(<section class="info">[\s\S]*?<div>)([\s\S]*?)(<\/div>)/i,(m,a,b,c)=>`${a}${b}<br><b>${label} ID:</b> ${esc(id)}${c}`);
      }
      return markup;
    };
  }

  /* Keep View lists in actual ascending invoice/order sequence. */
  const oldInvoiceHistory=window.invoiceHistory;
  if(typeof oldInvoiceHistory==='function')window.invoiceHistory=function(){
    const originalMap=Array.prototype.map;
    const d=data();
    if(!(d.sales||[]).length)return oldInvoiceHistory.apply(this,arguments);
    const sorted=d.sales.map((r,i)=>({r,i})).sort((a,b)=>numberPart(a.r.invoice)-numberPart(b.r.invoice));
    const modalFn=window.modal;if(typeof modalFn!=='function')return oldInvoiceHistory.apply(this,arguments);
    modalFn('Invoice bills','All bills generated from New Sale.',`<div class="full-table"><table class="table"><thead><tr><th>INVOICE</th><th>CUSTOMER</th><th>DATE</th><th>PAYMENT</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${sorted.map(x=>`<tr><td><strong>${esc(x.r.invoice)}</strong></td><td>${esc(x.r.customer)}</td><td>${esc(x.r.date)}</td><td>${esc(x.r.payment)}</td><td><strong>${typeof money==='function'?money(x.r.amount):x.r.amount}</strong></td><td><button class="more" onclick="openSavedInvoice(${x.i},'preview')">View</button> <button class="more" onclick="openSavedInvoice(${x.i},'print')">Print</button></td></tr>`).join('')}</tbody></table></div>`,'');
  };
  const oldPurchaseHistory=window.purchaseHistory;
  if(typeof oldPurchaseHistory==='function')window.purchaseHistory=function(){
    const d=data(),arr=(d.purchases||[]).map((r,i)=>({r,i})).sort((a,b)=>numberPart(a.r.orderNo)-numberPart(b.r.orderNo));
    if(!arr.length)return oldPurchaseHistory.apply(this,arguments);
    modal('Purchase orders','All saved supplier purchase orders.',`<div class="full-table"><table class="table"><thead><tr><th>ORDER</th><th>SUPPLIER</th><th>DATE</th><th>PAYMENT</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${arr.map(x=>`<tr><td><strong>${esc(x.r.orderNo)}</strong></td><td>${esc(x.r.supplier)}</td><td>${esc(x.r.date)}</td><td>${esc(x.r.payment)}</td><td><strong>${money(x.r.total)}</strong></td><td><button class="more" onclick="openSavedPurchase(${x.i},'preview')">View</button><button class="more" onclick="openSavedPurchase(${x.i},'print')">Print</button></td></tr>`).join('')}</tbody></table></div>`,'');
  };
  const oldViewReturns=window.viewMultiReturns;
  if(typeof oldViewReturns==='function')window.viewMultiReturns=function(type){
    const d=data(),entries=(d.returns||[]).map((r,i)=>({r,i})).filter(x=>String(x.r.type||'').toLowerCase()===String(type||'').toLowerCase()).sort((a,b)=>numberPart(a.r.returnNo)-numberPart(b.r.returnNo));
    if(!entries.length)return oldViewReturns.apply(this,arguments);
    modal(type==='sale'?'Sales return invoices':'Purchase return invoices','Saved return invoices.',`<div class="full-table"><table class="table"><thead><tr><th>RETURN NO.</th><th>REFERENCE</th><th>DATE</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${entries.map(x=>`<tr><td><strong>${esc(x.r.returnNo)}</strong></td><td>${esc(x.r.reference)}</td><td>${esc(x.r.date)}</td><td>${money(x.r.amount)}</td><td><button class="more" onclick="openSavedReturn('${esc(type)}',${x.i},'preview')">View</button><button class="more" onclick="openSavedReturn('${esc(type)}',${x.i},'print')">Print</button></td></tr>`).join('')}</tbody></table></div>`,'');
  };

  /* Backfill only missing IDs on already-saved records. */
  const d=data(),customers=d.customers||[],suppliers=d.suppliers||[];
  let changed=false;
  customers.forEach((x,i)=>{if(!x.customerId){x.customerId=`${String(window.currentUser?.customerIdPrefix||'CUS').replace(/[^A-Za-z0-9]/g,'')||'CUS'}-${String(i+1).padStart(6,'0')}`;changed=true}});
  suppliers.forEach((x,i)=>{if(!x.supplierId){x.supplierId=`${String(window.currentUser?.supplierIdPrefix||'SUP').replace(/[^A-Za-z0-9]/g,'')||'SUP'}-${String(i+1).padStart(6,'0')}`;changed=true}});
  if(changed)save(d);
})();
