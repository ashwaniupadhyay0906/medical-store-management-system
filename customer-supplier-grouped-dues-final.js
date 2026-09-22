/* Targeted customer/supplier grouped dues workflow.
   Sales Dues are grouped once per customer; Purchase Dues once per supplier.
   Payment history and generated due invoices live only inside the dues view and
   never become normal sales/purchase records. Scope: dues only. */
(function(){
  'use strict';
  if(window.__msmsGroupedDuesFinalV2)return;
  window.__msmsGroupedDuesFinalV2=true;

  const n=v=>Math.max(0,Number(v)||0);
  const txt=v=>String(v??'').trim();
  const key=v=>txt(v).toLowerCase().replace(/\s+/g,' ');
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v):txt(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cash=v=>typeof money==='function'?money(n(v)):`₹${n(v).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
  const data=()=>typeof storeData==='function'?storeData():{sales:[],purchases:[],returns:[],duePayments:[],dueGeneratedInvoices:[]};
  const save=d=>typeof saveStore==='function'&&saveStore(d);
  const now=()=>({date:new Date().toLocaleDateString('en-GB'),time:new Date().toLocaleTimeString()});

  /* Return records can temporarily exist in both durable DB form and the
     legacy browser mirror. Both records may carry the same return invoice
     number, so never count/render the same return invoice twice. Prefer the
     durable row (numeric DB id) and otherwise keep the newest row. */
  function uniqueReturns(rows){
    const map=new Map();
    for(const r of Array.isArray(rows)?rows:[]){
      const type=key(r.type||r.returnType);
      const no=key(r.returnNo||r.returnInvoiceNo);
      const ref=key(r.reference||r.invoiceNo||r.orderNo);
      const identity=no?`${type}|${no}`:`${type}|${ref}|${key(r.date||r.returnDate)}|${n(r.amount||r.returnAmount)}`;
      const prev=map.get(identity);
      const rDb=Number.isFinite(Number(r.id))&&Number(r.id)>0;
      const pDb=prev&&Number.isFinite(Number(prev.id))&&Number(prev.id)>0;
      if(!prev||(!pDb&&rDb)||(!pDb&&!rDb))map.set(identity,r);
    }
    return [...map.values()];
  }

  function displayDate(v){
    const raw=txt(v);
    if(!raw)return '—';
    const iso=raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if(iso)return `${iso[3]}/${iso[2]}/${iso[1]}`;
    return raw;
  }

  function returnAmount(d,type,ref){
    return uniqueReturns((d.returns||[]).filter(r=>{
      const rt=key(r.type||r.returnType);
      if(type==='sale'&&!rt.includes('sale'))return false;
      if(type==='purchase'&&!rt.includes('purchase'))return false;
      return key(r.reference||r.invoiceNo||r.orderNo)===key(ref);
    })).reduce((s,r)=>s+n(r.amount||r.returnAmount),0);
  }

  function baseDue(record,type){
    const stored=n(record?._dueBase);
    if(stored>0)return stored;
    return n(type==='sale'?record?.amount:record?.total);
  }

  function invoiceDue(d,type,record){
    const original=baseDue(record,type);
    const returned=Math.min(original,returnAmount(d,type,type==='sale'?record.invoice:record.orderNo));
    const paid=record&&record.amountPaid!==undefined?n(record.amountPaid):0;
    return Math.max(0,original-returned-paid);
  }

  function sourceRecords(type){return type==='sale'?(data().sales||[]):(data().purchases||[])}

  function groupPayments(d,type,party){
    return (d.duePayments||[]).filter(p=>key(p.type)===type&&key(p.party)===key(party)&&key(p.reference).startsWith('group:')&&!p.appliedToInvoices);
  }

  function recordsFor(type){
    const d=data(),source=sourceRecords(type);
    return source.filter(r=>{
      /* Dues are strictly credit transactions. A cash/card/UPI purchase with a
         stale positive balance must never appear in Purchase Dues. */
      if(key(r.payment)!=='credit')return false;
      return invoiceDue(d,type,r)>0;
    });
  }

  function grouped(type){
    const d=data(),map=new Map();
    recordsFor(type).forEach(record=>{
      const party=txt(type==='sale'?record.customer:record.supplier)||'Walk-in Customer';
      const k=key(party);if(!map.has(k))map.set(k,{party,records:[]});map.get(k).records.push(record);
    });
    return [...map.values()].map(group=>{
      const invoiceGross=group.records.reduce((s,r)=>s+invoiceDue(d,type,r),0);
      const groupPaid=groupPayments(d,type,group.party).reduce((s,p)=>s+n(p.amount),0);
      const total=Math.max(0,invoiceGross-groupPaid);
      return {...group,total,gross:total,invoiceGross,groupPaid};
    }).filter(g=>g.total>0);
  }

  function allPartyDuePayments(d,type,party){
    return (d.duePayments||[]).filter(p=>key(p.type)===type&&key(p.party)===key(party)).sort((a,b)=>{
      const da=String(a.date||''),db=String(b.date||'');
      return `${da} ${a.time||''}`.localeCompare(`${db} ${b.time||''}`);
    });
  }

  function paymentHistory(d,type,party){
    return allPartyDuePayments(d,type,party).map(p=>({
      amount:n(p.amount),date:p.date||'—',time:p.time||'',reference:p.reference||''
    }));
  }

  function totalOriginalForParty(type,party){
    const d=data(),source=sourceRecords(type).filter(r=>key(r.payment)==='credit'&&key(type==='sale'?r.customer:r.supplier)===key(party));
    return source.reduce((s,r)=>s+n(type==='sale'?r.amount:r.total),0);
  }

  function returnTotalForParty(type,party){
    const d=data(),source=sourceRecords(type).filter(r=>key(r.payment)==='credit'&&key(type==='sale'?r.customer:r.supplier)===key(party));
    return source.reduce((s,r)=>s+returnAmount(d,type,type==='sale'?r.invoice:r.orderNo),0);
  }

  function currentDueForParty(type,party){
    const group=grouped(type).find(g=>key(g.party)===key(party));
    return group?group.total:0;
  }

  function generatedStore(d){
    d.dueGeneratedInvoices=Array.isArray(d.dueGeneratedInvoices)?d.dueGeneratedInvoices:[];
    return d.dueGeneratedInvoices;
  }

  function generatedFor(d,type,party){
    return generatedStore(d).filter(x=>x.type===type&&key(x.party)===key(party));
  }

  function clearGenerated(d,type,party){
    d.dueGeneratedInvoices=generatedStore(d).filter(x=>!(x.type===type&&key(x.party)===key(party)));
  }

  function aggregateItems(records,type){
    const items=[];
    records.forEach(record=>(record.items||[]).forEach(item=>items.push({...item,qty:n(item.qty),price:n(item.price??item.purchaseRate),purchaseRate:item.purchaseRate!==undefined?n(item.purchaseRate):undefined})));
    return items;
  }

  function sourceReference(records,type){
    const first=records[records.length-1]||records[0];
    return type==='sale'?(first?.invoice||''):(first?.orderNo||'');
  }

  function makeGeneratedInvoice(type,party,records,payments){
    const first=records[records.length-1]||records[0];
    const total=records.reduce((s,r)=>s+n(type==='sale'?r.amount:r.total),0);
    const returned=records.reduce((s,r)=>s+returnAmount(data(),type,type==='sale'?r.invoice:r.orderNo),0);
    const paid=payments.reduce((s,p)=>s+n(p.amount),0);
    const payable=Math.max(0,total-returned-paid);
    const stamp=now();
    return {
      id:`DUE-INV-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,
      type,party,
      invoice:type==='sale'?sourceReference(records,type):undefined,
      orderNo:type==='purchase'?sourceReference(records,type):undefined,
      reference:sourceReference(records,type),
      date:stamp.date,time:stamp.time,
      originalDate:first?.date||stamp.date,
      total,
      returned,
      amountPaid:paid,
      payable,
      paymentHistory:payments.map(p=>({amount:n(p.amount),date:p.date||stamp.date,time:p.time||''})),
      items:aggregateItems(records,type),
      sourceRefs:records.map(r=>type==='sale'?r.invoice:r.orderNo)
    };
  }

  function generatedMarkup(inv){
    const isSale=inv.type==='sale';
    const shop=esc(currentUser?.shop||'Pragati Medical Store');
    const address=esc([currentUser?.address,currentUser?.city,currentUser?.state,currentUser?.pin].filter(Boolean).join(', ')||'Address not set');
    const party=esc(inv.party||'—');
    const ref=esc(inv.reference||'—');
    const items=inv.items||[];
    const rows=items.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.name||'—')}</td><td>${esc(x.batch||'—')}</td><td>${esc(x.unit||x.saleUnit||'Unit')}</td><td>${n(x.qty)}</td><td>${cash(x.price??x.purchaseRate??0)}</td><td>${cash(n(x.qty)*(n(x.price??x.purchaseRate??0)))}</td></tr>`).join('');
    const history=(inv.paymentHistory||[]).map((p,i)=>`<div class="due-pay-line"><span>Amount paid${(inv.paymentHistory||[]).length>1?' '+(i+1):''}</span><b>${cash(p.amount)}</b><small>${esc(p.date||'')} ${esc(p.time||'')}</small></div>`).join('');
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(inv.reference||'Due invoice')}</title><style>@page{size:A4;margin:10mm}*{box-sizing:border-box}body{margin:0;font:12px Arial;color:#173940;background:#fff}.sheet{border:1px solid #b9d8d1;border-radius:12px;overflow:hidden}.head{padding:20px 24px;background:#164f46;color:#fff;display:flex;justify-content:space-between;gap:20px}.head h1{margin:0;font-size:24px}.head p{margin:7px 0 0;line-height:1.45}.title{text-align:right;font-size:18px;font-weight:700}.title small{font-size:11px;font-weight:400}.meta{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:16px;background:#f7fbf9}.box{padding:12px;border:1px solid #dcebe5;border-radius:10px;background:#fff;line-height:1.55}.items{width:100%;border-collapse:collapse}.items th,.items td{padding:8px;border-bottom:1px solid #dcebe5;text-align:left}.items th{background:#e8f8f3;color:#0b675a}.items td:nth-child(n+5),.items th:nth-child(n+5){text-align:right}.summary{margin:16px;padding:14px;border:1px solid #dcebe5;border-radius:10px;background:#f7fbf9}.line,.due-pay-line{display:flex;align-items:center;gap:12px;padding:6px 0}.line span,.due-pay-line span{flex:1}.due-pay-line small{font-size:10px;color:#718880}.payable{margin-top:6px;padding:10px;border-top:1px solid #bdd9d1;font-size:16px;color:#076556}.status{margin:0 16px 16px;padding:10px;border-radius:9px;background:#e8f8f3;color:#076556;font-weight:700}@media print{.sheet{border:0}.head{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body><main class="sheet"><header class="head"><div><h1>${shop}</h1><p>${address}<br>Mobile: ${esc(currentUser?.mobile||'Not set')}</p></div><div class="title">${isSale?'SALES DUE INVOICE':'PURCHASE DUE INVOICE'}<br><small>${ref}</small></div></header><section class="meta"><div class="box"><b>${isSale?'Customer':'Supplier'}:</b> ${party}<br><b>Original ${isSale?'invoice':'order'}:</b> ${ref}<br><b>Date:</b> ${esc(inv.originalDate||inv.date||'—')}</div><div class="box"><b>Generated on:</b> ${esc(inv.date||'—')} ${esc(inv.time||'')}<br><b>Status:</b> ${inv.payable>0?'Pending':'Dues clear'}</div></section><table class="items"><thead><tr><th>#</th><th>Medicine</th><th>Batch</th><th>Unit</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${rows||'<tr><td colspan="7">No medicine details available.</td></tr>'}</tbody></table><section class="summary"><div class="line"><span>Total amount</span><b>${cash(inv.total)}</b></div>${inv.returned?`<div class="line"><span>Return adjustment</span><b>− ${cash(inv.returned)}</b></div>`:''}${history||'<div class="line"><span>Amount paid</span><b>${cash(0)}</b></div>'}<div class="line payable"><span>Payable amount</span><b>${cash(inv.payable)}</b></div></section><div class="status">${inv.payable>0?'Pending dues':'Dues clear'}</div></main></body></html>`;
  }

  function finalSalesInvoiceMarkup(inv){
    const items=(inv.items||[]).map(x=>({...x,price:n(x.price??x.purchaseRate??0),mrp:n(x.mrp??x.price??x.purchaseRate??0),expiry:x.expiry||x.exp||'—',saleUnit:x.saleUnit||x.unit||'Unit'}));
    const sale={
      invoice:inv.reference||inv.invoice||'—',
      customer:inv.party||'—',
      mobile:inv.mobile||'',address:inv.address||'',doctor:inv.doctor||'',prescription:inv.prescription||'',
      date:inv.originalDate||inv.date||'—',time:inv.time||'',payment:'Credit',paymentStatus:'Dues clear',
      amount:n(inv.total),amountPaid:Math.max(0,n(inv.total)-n(inv.returned)-n(inv.payable)),balance:n(inv.payable),items,
      totals:{
        subtotal:n(inv.total),discount:0,cgst:0,sgst:0,gst:0,roundOff:0,grandTotal:n(inv.total),
        totalItems:items.length,totalQty:items.reduce((s,i)=>s+n(i.qty),0),discountRate:0,gstRate:0
      }
    };
    let markup=typeof professionalInvoiceMarkup==='function'?professionalInvoiceMarkup(sale):'';
    if(!markup && typeof invoiceMarkup==='function')markup=invoiceMarkup(sale);
    if(!markup)return generatedMarkup(inv);
    const totalsStart=markup.indexOf('<div class="totals">');
    const footerStart=markup.indexOf('</section><footer',totalsStart);
    if(totalsStart>=0&&footerStart>totalsStart){
      const history=Array.isArray(inv.paymentHistory)?inv.paymentHistory:[];
      const paymentLines=history.map((p,i)=>`<div class="line"><span>Amount paid${history.length>1?' '+(i+1):''}</span><b>${cash(p.amount)}</b></div>`).join('');
      const replacement=`<div class="totals"><div class="line"><span>Total amount</span><b>${cash(inv.total)}</b></div>${n(inv.returned)>0?`<div class="line"><span>Return adjustment</span><b>− ${cash(inv.returned)}</b></div>`:''}${paymentLines||'<div class="line"><span>Amount paid</span><b>₹0</b></div>'}<div class="line grand"><span>Payable amount</span><span>${cash(inv.payable)}</span></div>${n(inv.payable)<=0?'<div class="line" style="font-weight:800;color:#087d70"><span>Status</span><b>Dues clear</b></div>':''}</div>`;
      markup=markup.slice(0,totalsStart)+replacement+markup.slice(footerStart);
    }
    /* Final Sales Due preview is shown inside a narrower in-app dialog.
       Keep the same invoice design, but make the document responsive so the
       complete bill fits the dialog width instead of being horizontally cut. */
    if(markup){
      const responsive=`<style>
        html,body{width:100%!important;max-width:100%!important;overflow-x:hidden!important;}
        body{margin:0!important;padding:14px!important;box-sizing:border-box!important;}
        .invoice{width:100%!important;max-width:1120px!important;margin:0 auto!important;box-sizing:border-box!important;}
        table{width:100%!important;max-width:100%!important;table-layout:fixed!important;}
        th,td{word-break:break-word!important;overflow-wrap:anywhere!important;min-width:0!important;}
        .invoice,.invoice *{max-width:100%!important;}
        @media (max-width:900px){
          body{padding:8px!important;}
          .invoice{width:100%!important;max-width:100%!important;border-radius:10px!important;}
          .head{padding:16px 14px!important;gap:10px!important;}
          .head h1{font-size:22px!important;}
          .head p{font-size:9px!important;}
          .tax{font-size:13px!important;padding:7px 8px!important;}
          .tax small{font-size:8px!important;}
          .bar{font-size:9px!important;padding:6px!important;}
          .grid{padding:9px!important;gap:8px!important;}
          .box{min-height:92px!important;padding:8px!important;}
          .box h3{margin:-8px -8px 7px!important;padding:6px 8px!important;font-size:9px!important;}
          .pair{grid-template-columns:68px minmax(0,1fr)!important;gap:3px!important;font-size:8px!important;}
          .pair b{font-size:7px!important;}
          table{font-size:7px!important;}
          th,td{padding:5px 3px!important;font-size:7px!important;line-height:1.2!important;}
          .summary{grid-template-columns:minmax(0,1fr) 190px!important;margin:9px!important;}
          .note{padding:9px!important;font-size:8px!important;}
          .totals{padding:7px!important;font-size:8px!important;}
          .line{padding:3px 0!important;}
          .grand{font-size:12px!important;padding:7px!important;}
          .foot div{min-height:70px!important;padding:9px!important;font-size:8px!important;}
          .signature{padding-top:22px!important;}
          .bottom{padding:7px 9px!important;font-size:8px!important;}
        }
      </style>`;
      markup=markup.replace('</head>',responsive+'</head>');
      /* The dues dialog is narrower than the normal invoice page.  Fit the
         complete professional invoice into the iframe viewport instead of
         allowing the right side/table columns to be clipped. This is scoped
         only to the Sales Dues final-invoice preview. */
      const fitScript=`<script>
        (function(){
          function fitInvoice(){
            var root=document.querySelector('.invoice');
            if(!root)return;
            root.style.transform='none';
            root.style.transformOrigin='top left';
            root.style.width='max-content';
            root.style.maxWidth='none';
            root.style.margin='0';
            var natural=Math.max(root.scrollWidth,root.getBoundingClientRect().width,1);
            var available=Math.max((document.documentElement.clientWidth||window.innerWidth)-16,120);
            var scale=Math.min(1,available/natural);
            root.style.transform='scale('+scale+')';
            root.style.width=natural+'px';
            document.documentElement.style.overflowX='hidden';
            document.body.style.overflowX='hidden';
            document.body.style.width=Math.ceil(natural*scale+16)+'px';
            document.body.style.minHeight=Math.ceil(root.scrollHeight*scale+24)+'px';
          }
          window.addEventListener('load',function(){setTimeout(fitInvoice,30);setTimeout(fitInvoice,250);});
          window.addEventListener('resize',fitInvoice);
          if(document.fonts&&document.fonts.ready)document.fonts.ready.then(fitInvoice);
          setTimeout(fitInvoice,0);
        })();
      <\/script>`;
      markup=markup.replace('</body>',fitScript+'</body>');
    }
    return markup;
  }

  function viewGenerated(inv){
    /* Sales due invoices, including the final fully-paid invoice, must always
       use the normal Sales & Billing invoice layout and open inside the
       existing dues dialog in the SAME browser tab. Never open a new tab/window. */
    if(inv?.type==='sale'){
      const markup=finalSalesInvoiceMarkup(inv);
      const safe=String(markup||generatedMarkup(inv)||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
      modal(inv?.final || n(inv?.payable)<=0 ? 'Final sales due invoice' : 'Sales due invoice',
        `Invoice ${esc(inv.reference||'—')}${inv?.final || n(inv?.payable)<=0 ? ' — final payment received.' : ''}`,
        `<div class="sales-due-final-preview-frame"><iframe title="Sales due invoice" srcdoc="${safe}"></iframe></div>`,
        'Close');
      /* The normal account dialog is intentionally narrow (about 720px), but
         the existing Sales & Billing invoice is a wide A4 document with all
         medicine columns. For this Sales Dues invoice only, widen the same
         in-app dialog so the complete invoice—including every sold-medicine
         column—stays visible. Do not change the global modal styling. */
      const modalRoot=document.getElementById('account-modal');
      const card=modalRoot?.querySelector('.account-card');
      if(card){
        card.classList.add('sales-due-final-invoice-modal');
        card.style.width='min(96vw,1240px)';
        card.style.maxWidth='1240px';
        card.style.maxHeight='calc(100dvh - 16px)';
        card.style.padding='18px';
        card.style.overflow='hidden';
      }
      const frame=card?.querySelector('.sales-due-final-preview-frame');
      if(frame){
        frame.style.cssText='width:100%;height:min(82vh,920px);min-height:520px;border:1px solid #d8e7e1;border-radius:10px;overflow:hidden;background:#eef3f1;box-sizing:border-box';
        const iframe=frame.querySelector('iframe');
        if(iframe)iframe.style.cssText='display:block;width:100%;height:100%;border:0;background:#fff';
      }
      const cancel=document.getElementById('modal-cancel');
      if(cancel){
        cancel.addEventListener('click',()=>{
          card?.classList.remove('sales-due-final-invoice-modal');
          if(card){card.style.removeProperty('width');card.style.removeProperty('max-width');card.style.removeProperty('max-height');card.style.removeProperty('padding');card.style.removeProperty('overflow');}
        },{once:true});
      }
      return;
    }
    /* Purchase dues remain in the existing in-app dialog as well; do not
       create a browser popup for any generated dues invoice. */
    const markup=generatedMarkup(inv);
    const safe=String(markup||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    modal('Purchase due invoice',`Order ${esc(inv.reference||'—')}`,`<div style="height:78vh;min-height:520px;border:1px solid #d8e7e1;border-radius:10px;overflow:hidden;background:#eef3f1"><iframe title="Purchase due invoice" srcdoc="${safe}" style="width:100%;height:100%;border:0;background:#fff"></iframe></div>`,'Close');
  }

  function viewRecord(type,record){
    const d=data(),arr=type==='sale'?(d.sales||[]):(d.purchases||[]),idx=arr.indexOf(record);
    if(type==='sale'){
      if(typeof openSavedInvoiceByKey==='function'&&typeof recordKey==='function')return openSavedInvoiceByKey(recordKey(record,'sales'),'preview');
      if(typeof openSavedInvoice==='function'&&idx>=0)return openSavedInvoice(idx,'preview');
      if(typeof invoiceOutput==='function'){window.latestGeneratedSale=record;return invoiceOutput('preview');}
    }else{
      if(typeof openSavedPurchaseByKey==='function'&&typeof recordKey==='function')return openSavedPurchaseByKey(recordKey(record,'purchases'),'preview');
      if(typeof openSavedPurchase==='function'&&idx>=0)return openSavedPurchase(idx,'preview');
      if(typeof purchaseOutput==='function'){window.latestPurchase=record;return purchaseOutput('preview');}
    }
    notify('Invoice/order view is not available right now');
  }

  function openHistory(type,party){
    const d=data(),history=paymentHistory(d,type,party);
    const rows=history.map((p,i)=>`<tr><td>${i+1}</td><td>${esc(p.date)}</td><td>${esc(p.time)}</td><td>${cash(p.amount)}</td><td>${esc(p.reference||'Party payment')}</td></tr>`).join('');
    modal(`${type==='sale'?'Sales':'Purchase'} payment history — ${esc(party)}`,'Date-wise payment history for this customer/supplier.',`<div class="full-table"><table class="table"><thead><tr><th>#</th><th>DATE</th><th>TIME</th><th>AMOUNT</th><th>REFERENCE</th></tr></thead><tbody>${rows||'<tr><td colspan="5">No payment history found.</td></tr>'}</tbody></table></div>`,'Close');
  }

  function returnRecordsFor(d,type,party){
    const sale=type==='sale';
    return uniqueReturns((d.returns||[]).filter(r=>{
      const rt=key(r.type||r.returnType);
      if(sale ? !rt.includes('sale') : !rt.includes('purchase')) return false;
      const ref=key(r.reference||r.invoiceNo||r.orderNo);
      const source=(sourceRecords(type)||[]).find(x=>key(sale?x.invoice:x.orderNo)===ref);
      const owner=key(r.customer||r.supplier||r.party||source?.[sale?'customer':'supplier']);
      return owner===key(party);
    }));
  }

  function viewReturnRecord(type,ret){
    const d=data();
    const arr=(d.returns||[]).filter(r=>key(r.type||r.returnType).includes(type==='sale'?'sale':'purchase'));
    const idx=arr.indexOf(ret);
    if(typeof openSavedReturn==='function' && idx>=0) return openSavedReturn(type,idx,'preview');
    if(typeof msmsViewReturn==='function' && idx>=0) return msmsViewReturn(idx,type);
    const ref=ret?.reference||ret?.invoiceNo||ret?.orderNo||'—';
    modal(type==='sale'?'Sales return':'Purchase return','Return invoice details',`<div class="account-section"><div class="form-grid"><div><strong>Return invoice</strong><p>${esc(ret?.returnNo||'—')}</p></div><div><strong>Reference</strong><p>${esc(ref)}</p></div><div><strong>Amount</strong><p>${cash(ret?.amount||ret?.returnAmount||0)}</p></div><div><strong>Date</strong><p>${esc(ret?.date||'—')}</p></div></div></div>`,'Close');
  }

  function openDues(type,party){
    const d=data(),sale=type==='sale',group=grouped(type).find(g=>key(g.party)===key(party));
    const allRecords=sourceRecords(type).filter(r=>key(r.payment)==='credit'&&key(type==='sale'?r.customer:r.supplier)===key(party));
    const currentRecords=recordsFor(type).filter(r=>key(type==='sale'?r.customer:r.supplier)===key(party));
    const totalOriginal=allRecords.reduce((s,r)=>s+n(type==='sale'?r.amount:r.total),0);
    const returned=returnTotalForParty(type,party);
    const history=paymentHistory(d,type,party);
    const paid=history.reduce((s,p)=>s+n(p.amount),0);
    const payable=Math.max(0,totalOriginal-returned-paid);
    const generated=generatedFor(d,type,party);
    const returnRecords=returnRecordsFor(d,type,party);
    const rows=currentRecords.map(r=>{
      const ref=sale?r.invoice:r.orderNo,amount=invoiceDue(d,type,r),ret=returnAmount(d,type,ref);
      return `<tr><td><strong>${esc(ref)}</strong></td><td>${esc(r.date||'—')}</td><td>${cash(amount)}</td><td>${ret?`<small>Return adjusted: ${cash(ret)}</small>`:''}</td><td><button type="button" class="more" data-group-view="${esc(type)}" data-group-ref="${esc(ref)}">View</button></td></tr>`;
    }).join('');
    const generatedRows=generated.map((inv,i)=>`<tr><td><strong>${esc(inv.reference||'—')}</strong>${inv.final?'<small style="display:block;color:#087d70">Final due invoice</small>':''}</td><td>${esc(inv.date||'—')}</td><td>${cash(inv.total)}</td><td>${cash(inv.payable)}</td><td><button type="button" class="more" data-generated-view="${esc(inv.id)}">View</button></td></tr>`).join('');
    const returnRows=returnRecords.map((r,i)=>{const ref=r.reference||r.invoiceNo||r.orderNo||'—';const amt=n(r.amount||r.returnAmount);return `<tr><td><strong>${esc(r.returnNo||r.returnInvoiceNo||'Return invoice')}</strong></td><td>${esc(ref)}</td><td>${esc(displayDate(r.date||r.returnDate))}</td><td>${cash(amt)}</td><td><button type="button" class="more" data-return-view="${i}">View</button></td></tr>`}).join('');
    const paymentRows=history.map((p,i)=>`<tr><td>${i+1}</td><td>${esc(p.date)}</td><td>${esc(p.time)}</td><td>${cash(p.amount)}</td></tr>`).join('');
    modal(`${sale?'Sales dues':'Purchase dues'} — ${esc(party)}`,'Credit invoice/order details and payment summary.',`<div class="account-section"><div style="display:grid;gap:7px;margin-bottom:15px"><div class="option-row"><span><strong>Total amount</strong></span><strong>${cash(totalOriginal)}</strong></div>${returned?`<div class="option-row"><span><strong>Return adjustment</strong></span><strong>− ${cash(returned)}</strong></div>`:''}<div class="option-row"><span><strong>Amount paid</strong></span><strong>${cash(paid)}</strong></div><div class="option-row"><span><strong>Payable amount</strong></span><strong>${cash(payable)}</strong></div></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"><button type="button" class="secondary" id="party-history-btn">History</button></div><div class="full-table"><table class="table"><thead><tr><th>${sale?'INVOICE':'ORDER'}</th><th>DATE</th><th>DUE</th><th>ADJUSTMENT</th><th>VIEW</th></tr></thead><tbody>${rows||'<tr><td colspan="5">No pending invoice/order.</td></tr>'}</tbody></table></div>${returnRows?`<div style="margin-top:18px"><h4 style="margin:0 0 8px">Return invoices</h4><div class="full-table"><table class="table"><thead><tr><th>RETURN INVOICE</th><th>REFERENCE</th><th>DATE</th><th>RETURN AMOUNT</th><th>VIEW</th></tr></thead><tbody>${returnRows}</tbody></table></div></div>`:''}${generatedRows?`<div style="margin-top:18px"><h4 style="margin:0 0 8px">Generated due invoices</h4><div class="full-table"><table class="table"><thead><tr><th>${sale?'INVOICE':'ORDER'}</th><th>DATE</th><th>TOTAL</th><th>PAYABLE</th><th>VIEW</th></tr></thead><tbody>${generatedRows}</tbody></table></div></div>`:''}${paymentRows?`<div style="margin-top:18px"><h4 style="margin:0 0 8px">Payment history</h4><div class="full-table"><table class="table"><thead><tr><th>#</th><th>DATE</th><th>TIME</th><th>AMOUNT</th></tr></thead><tbody>${paymentRows}</tbody></table></div></div>`:''}${payable<=0?'<div style="margin-top:14px;font-weight:700;color:#087d70">Dues clear</div>':''}</div>`,'Close');
    const root=document.getElementById('account-modal-content');if(!root)return;
    const historyBtn=root.querySelector('#party-history-btn');if(historyBtn)historyBtn.onclick=()=>openHistory(type,party);
    root.querySelectorAll('[data-group-view]').forEach(btn=>btn.onclick=()=>{const ref=btn.dataset.groupRef;const rec=(sale?(data().sales||[]):(data().purchases||[])).find(r=>key(sale?r.invoice:r.orderNo)===key(ref));if(rec)viewRecord(type,rec)});
    root.querySelectorAll('[data-generated-view]').forEach(btn=>btn.onclick=()=>{const inv=generatedFor(data(),type,party).find(x=>x.id===btn.dataset.generatedView);if(inv)viewGenerated(inv)});
    root.querySelectorAll('[data-return-view]').forEach(btn=>{const ret=returnRecords[Number(btn.dataset.returnView)];if(ret)btn.onclick=()=>viewReturnRecord(type,ret)});
  }

  function refreshDerived(d){
    const sales=grouped('sale').reduce((s,g)=>s+g.total,0),purchases=grouped('purchase').reduce((s,g)=>s+g.total,0);
    d.outstanding=sales+purchases;return {sales,purchases,total:sales+purchases};
  }

  function duePage(type){
    const sale=type==='sale';
    return `<div class="page-head"><div><h2>${sale?'Sales dues':'Purchase dues'}</h2><p>${sale?'Customer-wise pending credit sales.':'Supplier-wise pending credit purchases.'}</p></div></div><div class="toolbar"><input class="search" id="grouped-due-search" placeholder="Search ${sale?'customer or invoice':'supplier or order'}"></div><div id="grouped-due-results" class="panel"></div>`;
  }

  function postDuePayment(endpoint,payload){
    if(location.protocol==='file:')return Promise.resolve();
    const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
    const headers={'Content-Type':'application/json'};if(token)headers.Authorization=`Bearer ${token}`;
    return fetch(endpoint,{method:'POST',headers,body:JSON.stringify(payload)}).catch(()=>{});
  }

  function allocateFullPayment(d,type,party,amount){
    let left=n(amount);
    const records=sourceRecords(type).filter(r=>key(type==='sale'?r.customer:r.supplier)===key(party));
    for(const record of records){
      if(left<=0)break;
      const due=invoiceDue(d,type,record);if(due<=0)continue;
      const applied=Math.min(due,left);
      record._dueBase=baseDue(record,type);
      record.amountPaid=n(record.amountPaid)+applied;
      record.balance=Math.max(0,due-applied);
      record.dueAmount=record.balance;
      record.paymentStatus=record.balance===0?'Paid':'Partially paid';
      record.paymentHistory=Array.isArray(record.paymentHistory)?record.paymentHistory:[];
      const stamp=now();record.paymentHistory.push({amount:applied,date:stamp.date,time:stamp.time,party});
      left-=applied;
    }
    return left;
  }

  async function receiveParty(type,party,group,rowIndex){
    const field=document.getElementById(`group-pay-${type}-${rowIndex}`),modeEl=document.getElementById(`group-pay-mode-${type}-${rowIndex}`),amount=n(field?.value),paymentMode=String(modeEl?.value||'').toUpperCase();
    if(!amount){notify(`Enter the ${type==='sale'?'receive':'pay'} amount`);return;} if(!paymentMode){notify('Select a valid payment method.');return;}
    if(amount>n(group.total)){notify(`Amount cannot exceed the payable amount of ${cash(group.total)}`);return;}
    const d=data(),before=currentDueForParty(type,party),records=group.records.slice();
    const exact=records.find(r=>Math.abs(invoiceDue(d,type,r)-amount)<0.005);
    const stamp=now(),after=Math.max(0,before-amount),reference=exact?(type==='sale'?exact.invoice:exact.orderNo):`GROUP:${party}`;
    try{
      /* Database first: a successful response is required before any local due
         balance is changed. This prevents a green success toast with stale DB data. */
      await postDuePayment(exact?'/api/due-payments':'/api/due-payments-group',exact?{recordType:type==='sale'?'SALE':'PURCHASE',reference,party,amount,paymentMode,remainingAmount:after}:{recordType:type==='sale'?'SALE':'PURCHASE',party,amount,paymentMode,remainingAmount:after});
      d.duePayments=d.duePayments||[];
      const payment={id:`DUE-G-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,type,party,amount,date:stamp.date,time:stamp.time,invoiceSettled:!!exact,reference,remaining:after};
      if(exact){
        exact._dueBase=baseDue(exact,type);exact.amountPaid=n(exact.amountPaid)+amount;exact.balance=Math.max(0,n(exact.balance)-amount);exact.dueAmount=exact.balance;exact.paymentStatus=exact.balance===0?'Paid':'Partially paid';
        exact.paymentHistory=Array.isArray(exact.paymentHistory)?exact.paymentHistory:[];exact.paymentHistory.push({amount,date:stamp.date,time:stamp.time,party});
      }
      d.duePayments.unshift(payment);
      if(after<=0){
        const groupedPaid=(d.duePayments||[]).filter(p=>key(p.type)===type&&key(p.party)===key(party)&&key(p.reference).startsWith('group:')&&!p.appliedToInvoices).reduce((s,p)=>s+n(p.amount),0);
        if(groupedPaid>0){
          allocateFullPayment(d,type,party,groupedPaid);
          (d.duePayments||[]).forEach(p=>{if(key(p.type)===type&&key(p.party)===key(party)&&key(p.reference).startsWith('group:'))p.appliedToInvoices=true});
        }
        const finalHistory=paymentHistory(d,type,party),finalRecords=sourceRecords(type).filter(r=>key(r.payment)==='credit'&&key(type==='sale'?r.customer:r.supplier)===key(party));
        finalRecords.forEach(r=>{r.duePaymentHistory=finalHistory.map(p=>({...p}))});
        const finalInv=makeGeneratedInvoice(type,party,finalRecords,finalHistory);finalInv.final=true;finalInv.payable=0;finalInv.amountPaid=Math.max(0,finalInv.total-finalInv.returned);finalInv.status='Dues clear';
        d.dueGeneratedInvoices=generatedStore(d).filter(x=>!(x.type===type&&key(x.party)===key(party)));d.dueGeneratedInvoices.unshift(finalInv);
      }
      refreshDerived(d);save(d);render(type==='sale'?'sales-dues':'purchase-dues');notify(`${cash(amount)} ${type==='sale'?'received':'paid'} successfully${after?`. Payable amount: ${cash(after)}`:'. Dues clear.'}`);
    }catch(e){notify(`Payment failed: ${e.message||'Could not save payment.'}`)}
  }

  function generateDueInvoice(type,party){
    const d=data(),group=grouped(type).find(g=>key(g.party)===key(party));
    const all=sourceRecords(type).filter(r=>key(r.payment)==='credit'&&key(type==='sale'?r.customer:r.supplier)===key(party));
    if(!all.length){notify('No invoice/order found for this party');return;}
    const payments=paymentHistory(d,type,party);
    if(!payments.length){notify(`Receive ${type==='sale'?'amount':'payment'} first, then generate the new invoice`);return;}
    const total=all.reduce((s,r)=>s+n(type==='sale'?r.amount:r.total),0),returned=returnTotalForParty(type,party),paid=payments.reduce((s,p)=>s+n(p.amount),0),payable=Math.max(0,total-returned-paid);
    if(payable<=0){notify('Dues are already clear');return;}
    const inv=makeGeneratedInvoice(type,party,all,payments);
    inv.total=total;inv.returned=returned;inv.amountPaid=paid;inv.payable=payable;
    d.dueGeneratedInvoices=generatedStore(d).filter(x=>!(x.type===type&&key(x.party)===key(party)));
    d.dueGeneratedInvoices.unshift(inv);
    save(d);openDues(type,party);notify(`${type==='sale'?'Sales':'Purchase'} due invoice generated inside View Dues only`);
  }

  let livePurchaseSyncPromise=null;
  async function syncLivePurchaseDues(){
    if(livePurchaseSyncPromise)return livePurchaseSyncPromise;
    if(location.protocol==='file:')return;
    const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
    if(!token)return;
    livePurchaseSyncPromise=(async()=>{
      try{
        const response=await fetch('/api/purchase-dues-live',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
        if(!response.ok)return;
        const payload=await response.json();
        const live=Array.isArray(payload.purchases)?payload.purchases:[];
        const livePayments=Array.isArray(payload.payments)?payload.payments:[];
        const d=data();
        d.purchases=Array.isArray(d.purchases)?d.purchases:[];
        d.duePayments=Array.isArray(d.duePayments)?d.duePayments:[];
        const byRef=new Map(d.purchases.map(r=>[key(r.orderNo||r.id),r]));
        live.forEach(row=>{
          const k=key(row.orderNo||row.id),old=byRef.get(k);
          const normalized={...row,orderNo:row.orderNo,supplier:row.supplier||old?.supplier||'',date:row.date||old?.date||'',payment:row.payment||old?.payment||'Cash',total:n(row.total),amountPaid:n(row.amountPaid),balance:n(row.balance),returned:n(row.returned),items:old?.items||[]};
          if(old)Object.assign(old,normalized);else d.purchases.unshift(normalized);
        });
        const paymentMap=new Map(d.duePayments.map(p=>[String(p.id||`${p.type}|${p.reference}|${p.date}|${p.time}|${p.amount}`),p]));
        livePayments.forEach(p=>{
          const id=String(p.id||`${p.type}|${p.reference}|${p.date}|${p.time}|${p.amount}`);
          if(!paymentMap.has(id)){
            d.duePayments.push({id:Number(p.id)||`DB-${id}`,type:'purchase',party:p.party||'',amount:n(p.amount),date:p.date||'',time:p.time||'',reference:p.reference||'',invoiceSettled:!String(p.reference||'').toUpperCase().startsWith('GROUP:')});
          }
        });
        refreshDerived(d);save(d);
      }catch(error){console.warn('Purchase dues live sync:',error.message)}
      finally{livePurchaseSyncPromise=null}
    })();
    return livePurchaseSyncPromise;
  }

  function draw(type){
    const input=document.getElementById('grouped-due-search'),root=document.getElementById('grouped-due-results');if(!root)return;
    const q=key(input?.value),rows=grouped(type).filter(g=>!q||key(g.party).includes(q)||g.records.some(r=>key(type==='sale'?r.invoice:r.orderNo).includes(q)));
    const head=type==='sale'?'CUSTOMER':'SUPPLIER';
    const paymentLabel=type==='sale'?'RECEIVE MONEY':'PAY MONEY';
    const empty='No pending '+(type==='sale'?'sales':'purchase')+' dues found.';
    const u=window.currentUser||{},paymentOptions=[u.cashEnabled!==false?['CASH','Cash']:null,u.upiEnabled!==false?['UPI','UPI']:null,u.cardEnabled!==false?['CARD','Card']:null,u.bankEnabled===true?['BANK','Bank Transfer']:null,u.creditEnabled!==false?['CREDIT','Credit']:null].filter(Boolean),paymentSelect=paymentOptions.map(x=>'<option value="'+x[0]+'">'+x[1]+'</option>').join('');
    const body=rows.map((g,i)=>{
      const refCount=g.records.length+' '+(type==='sale'?'credit invoice':'credit order')+(g.records.length===1?'':'s');
      return '<tr><td><strong>'+esc(g.party)+'</strong><small>'+refCount+'</small></td><td><strong>'+cash(g.total)+'</strong></td><td><button type="button" class="more" data-view-party="'+esc(g.party)+'">View dues</button> <button type="button" class="more" data-history-party="'+esc(g.party)+'">History</button></td><td><input id="group-pay-'+type+'-'+i+'" type="number" min="0.01" max="'+n(g.total)+'" step="0.01" placeholder="Enter amount" style="min-width:120px"><select id="group-pay-mode-'+type+'-'+i+'" data-due-payment-mode aria-label="Payment method" style="margin-left:6px;min-width:110px"><option value="">Payment method</option>'+paymentSelect+'</select></td><td><button type="button" class="primary" data-pay-party="'+esc(g.party)+'" data-due-type="'+type+'" data-party-id="'+esc(g.party)+'">'+(type==='sale'?'Receive amount':'Pay amount')+'</button> <button type="button" class="secondary" data-generate-party="'+esc(g.party)+'">Generate new Invoice</button></td></tr>';
    }).join('');
    root.innerHTML=rows.length?'<div class="full-table"><table class="table"><thead><tr><th>'+head+'</th><th>PAYABLE AMOUNT</th><th>VIEW DUES / HISTORY</th><th>'+paymentLabel+'</th><th>ACTION</th></tr></thead><tbody>'+body+'</tbody></table></div>':'<div class="empty">'+empty+'</div>';
    root.querySelectorAll('[data-view-party]').forEach(btn=>btn.onclick=()=>openDues(type,btn.dataset.viewParty));
    root.querySelectorAll('[data-history-party]').forEach(btn=>btn.onclick=()=>openHistory(type,btn.dataset.historyParty));
    root.querySelectorAll('[data-pay-party]').forEach((btn,i)=>btn.onclick=()=>receiveParty(type,btn.dataset.payParty,rows[i],i));
    root.querySelectorAll('[data-generate-party]').forEach(btn=>btn.onclick=()=>generateDueInvoice(type,btn.dataset.generateParty));
  }

  /* The authoritative DB dues controller owns rendering and payment. Keep the
     helper functions available for View dues / History, but never let this
     legacy module write due balances back to local app-state. */
  if(!window.__MSMS_SKIP_GROUPED_DUES_RENDER__){
    const oldGeneric=generic;
    generic=function(page){if(page==='sales-dues')return duePage('sale');if(page==='purchase-dues')return duePage('purchase');return oldGeneric(page)};
    const oldRender=render;
    render=function(page='dashboard'){
      const out=oldRender(page);
      if(page==='sales-dues'||page==='purchase-dues'){
        const type=page==='sales-dues'?'sale':'purchase';
        setTimeout(async()=>{const input=document.getElementById('grouped-due-search');if(input)input.oninput=()=>draw(type);if(type==='purchase')await syncLivePurchaseDues();draw(type)},0);
      }
      return out;
    };
  }
  window.openDues=openDues;
  window.openHistory=openHistory;
  window.generateDueInvoice=generateDueInvoice;
  window.refreshGroupedDues=function(){if(typeof window.refreshAuthoritativeDues==='function'){const type=typeof currentPageName==='function'&&currentPageName()==='purchase-dues'?'purchase':'sale';return window.refreshAuthoritativeDues(type)}return undefined};
})();
