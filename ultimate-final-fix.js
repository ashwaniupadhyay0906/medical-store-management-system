/* MSMS ultimate final repair - documents, exports, returns, entities and session UX. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const data=()=>typeof storeData==='function'?storeData():{};
  const save=()=>typeof saveStore==='function'&&saveStore(data());
  const moneySafe=v=>typeof money==='function'?money(Number(v)||0):`₹${Number(v||0).toLocaleString('en-IN')}`;
  const notifySafe=m=>{try{window.notify?.(m)}catch{}};
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,opt={})=>{const headers={...(opt.headers||{}),...(token()?{Authorization:'Bearer '+token()}:{})};if(opt.body&&!headers['Content-Type'])headers['Content-Type']='application/json';const r=await fetch(url,{...opt,headers});const out=await r.json().catch(()=>({}));if(!r.ok)throw new Error(out.error||`Request failed (${r.status})`);return out};
  const account=()=>{try{return JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')}catch{return {}}};

  /* ---------- Stable document viewer: same tab, full window, no Close button ---------- */
  function documentMarkup(kind,record){
    let markup='';
    if(kind==='invoice')markup=typeof professionalInvoiceMarkup==='function'?professionalInvoiceMarkup(record):invoiceMarkup(record);
    else if(kind==='purchase')markup=typeof professionalPurchaseMarkup==='function'?professionalPurchaseMarkup(record):purchaseMarkup(record);
    else markup=typeof returnInvoiceMarkup==='function'?returnInvoiceMarkup(record):'';
    if(!markup)return '';
    if(kind==='purchase'){
      const fix=`<style id="msms-purchase-print-fix">body{max-width:none!important;margin:0!important;padding:0!important;background:#fff!important}.page{width:100%!important;max-width:1120px!important;margin:0 auto!important;box-shadow:none!important}.page table{width:calc(100% - 60px)!important;table-layout:fixed!important}.page th,.page td{word-break:break-word!important;overflow-wrap:anywhere!important}@media print{@page{size:A4 portrait;margin:10mm}body{padding:0!important;background:#fff!important}.page{width:100%!important;max-width:none!important;margin:0!important;border-radius:0!important;box-shadow:none!important}.page table{width:100%!important;margin:14px 0 0!important}.page h1{font-size:26px!important}.page h2{padding-left:0!important}.page h2+p{margin-left:0!important;margin-right:0!important}}</style>`;
      markup=markup.includes('</head>')?markup.replace('</head>',fix+'</head>'):fix+markup;
    }
    if(kind==='return'){
      const fix=`<style>@media print{@page{size:A4 portrait;margin:10mm}body{margin:0!important}.sheet{width:100%!important;max-width:none!important;border-radius:0!important}.summary{width:310px!important;max-width:100%!important}}</style>`;
      markup=markup.includes('</head>')?markup.replace('</head>',fix+'</head>'):fix+markup;
    }
    return markup;
  }
  function addQr(markup,record){
    if(!markup||!record)return markup;
    const u=window.currentUser||{};let localUpi='';try{const raw=localStorage.getItem(`msmsBusinessSettings:${String(u.email||account().email||'owner').toLowerCase()}`)||'';localUpi=JSON.parse(raw)?.upiId||raw}catch{}
    const upi=String(u.upiId||account().upiId||localUpi||'').trim();
    if(!upi)return markup;
    let amount=Number(record.balance);if(!(amount>0))amount=Number(record.grandTotal||record.total||record.amount||record.revisedAmount||0);if(!(amount>0))return markup;
    const ref=record.invoice||record.orderNo||record.returnNo||'Medical Store Payment';
    const uri=`upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(u.shop||'Pragati Medical Store')}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(ref)}`;
    const qr=`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(uri)}`;
    const block=`<section class="msms-invoice-upi"><div><strong>UPI payment</strong><small>UPI ID: ${esc(upi)}<br>Amount payable: ${moneySafe(amount)}<br>Scan this QR to pay.</small></div><img src="${qr}" alt="UPI payment QR code"></section>`;
    const css=`<style>.msms-invoice-upi{margin:16px 22px;padding:14px 16px;border:1px solid #cfe4dd;border-radius:12px;background:#f4fbf8;display:flex;align-items:center;justify-content:space-between;gap:18px}.msms-invoice-upi strong{display:block;color:#087565;font-size:14px}.msms-invoice-upi small{display:block;margin-top:5px;color:#5e7770;line-height:1.55}.msms-invoice-upi img{width:120px;height:120px;object-fit:contain;background:#fff;padding:5px;border-radius:8px}@media print{.msms-invoice-upi{margin:12px 0;break-inside:avoid}}</style>`;
    if(markup.includes('</head>'))markup=markup.replace('</head>',css+'</head>');
    if(markup.includes('</footer>'))markup=markup.replace('</footer>',block+'</footer>');else if(markup.includes('</main>'))markup=markup.replace('</main>',block+'</main>');else markup+=block;
    return markup;
  }
  async function ensureBusiness(){
    const u=window.currentUser||{};if(u.upiId)return;
    try{const r=await api('/api/business-settings');if(r.settings?.upiId){Object.assign(u,{upiId:r.settings.upiId});try{localStorage.setItem(`msmsBusinessSettings:${String(u.email||'owner').toLowerCase()}`,JSON.stringify({...r.settings}))}catch{}}}catch{}
  }
  function closeDoc(){
    $('#msms-ultimate-document-viewer')?.remove();
    document.body.classList.remove('msms-document-open');document.documentElement.classList.remove('msms-document-open');
    const back=window.__msmsDocumentReturnPage;window.__msmsDocumentReturnPage=null;
    if(back&&typeof window.openPage==='function'&&back!==window.currentPageName?.())try{window.openPage(back)}catch{}
  }
  function showDoc(title,markup,autoPrint){
    $('#msms-ultimate-document-viewer')?.remove();
    window.__msmsDocumentReturnPage=typeof currentPageName==='function'?currentPageName():window.__msmsCurrentPage||'dashboard';
    const root=document.createElement('section');root.id='msms-ultimate-document-viewer';
    root.innerHTML=`<div class="msms-ultimate-doc-bar"><button type="button" id="msms-ultimate-back">← Back</button><strong>${esc(title)}</strong><div class="msms-ultimate-doc-tools"><label>Orientation <select id="msms-ultimate-orientation"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label><button type="button" id="msms-ultimate-print">Print</button></div></div><iframe id="msms-ultimate-frame" title="${esc(title)}"></iframe>`;
    document.body.appendChild(root);document.body.classList.add('msms-document-open');document.documentElement.classList.add('msms-document-open');
    const frame=$('#msms-ultimate-frame'),orientation=$('#msms-ultimate-orientation');frame.srcdoc=markup;
    const apply=()=>{try{const d=frame.contentDocument;if(!d)return;let st=d.getElementById('msms-ultimate-orientation-style');if(!st){st=d.createElement('style');st.id='msms-ultimate-orientation-style';d.head.appendChild(st)}st.textContent=`@page{size:A4 ${orientation.value==='landscape'?'landscape':'portrait'};margin:10mm}@media print{html,body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`}catch{}};
    const print=()=>{apply();try{frame.contentWindow.focus();frame.contentWindow.print()}catch{notifySafe('Print could not be opened')}};
    $('#msms-ultimate-back').onclick=closeDoc;$('#msms-ultimate-print').onclick=print;orientation.onchange=apply;frame.addEventListener('load',()=>{apply();if(autoPrint)setTimeout(print,300)},{once:true});
  }
  window.invoiceOutput=async function(mode){const d=data(),sale=window.latestGeneratedSale||(d.sales||[])[0];if(!sale)return notifySafe('Invoice not found');await ensureBusiness();const markup=addQr(documentMarkup('invoice',sale),sale);showDoc(`Invoice ${sale.invoice||''}`,markup,mode==='print')};
  window.purchaseOutput=async function(mode){const d=data(),order=window.latestPurchase||(d.purchases||[])[0];if(!order)return notifySafe('Purchase order not found');await ensureBusiness();const markup=addQr(documentMarkup('purchase',order),order);showDoc(`Purchase Order ${order.orderNo||''}`,markup,mode==='print')};
  window.returnOutput=async function(mode){const r=window.latestGeneratedReturn;if(!r)return notifySafe('Return invoice not found');await ensureBusiness();const markup=addQr(documentMarkup('return',r),r);showDoc(`${String(r.type||'').toLowerCase()==='sale'?'Sales Return':'Purchase Return'} ${r.returnNo||''}`,markup,mode==='print')};
  window.openSavedInvoice=(i,m)=>{const d=data();window.latestGeneratedSale=(d.sales||[])[Number(i)];window.invoiceOutput(m||'preview')};
  window.openSavedPurchase=(i,m)=>{const d=data();window.latestPurchase=(d.purchases||[])[Number(i)];window.purchaseOutput(m||'preview')};
  window.openSavedReturn=(type,i,m)=>{const d=data(),all=d.returns||[],want=String(type||'').toLowerCase(),saleWanted=want.startsWith('sale'),match=t=>{const v=String(t||'').toLowerCase();return v===want||v.startsWith(want)||want.startsWith(v)||(saleWanted&&/sale.*return|return.*sale/.test(v))||(!saleWanted&&/purchase.*return|return.*purchase/.test(v))};const n=Number(i);let record=Number.isInteger(n)?all[n]:null;if(!record||!match(record.type)){const filtered=all.map((r,idx)=>({r,idx})).filter(x=>match(x.r.type));record=filtered[n]?.r||null}if(!record)return notifySafe('Return invoice not found');const normalized={...record,type:saleWanted?'sale':'purchase',items:Array.isArray(record.items)?record.items:[]};window.latestGeneratedReturn=normalized;window.returnOutput(m||'preview')};

  /* ---------- Returns history: live search, highlight, View/Edit/Print, bulk controls ---------- */
  function highlight(v,q){let s=esc(v||'—');if(!q)return s;const re=new RegExp('('+q.replace(/[.*+?^${}()|[\\]\\]/g,'\\$&')+')','ig');return s.replace(re,'<mark>$1</mark>')}
  function editReturn(index,type){
    const d=data(),all=d.returns||[],w=String(type).toLowerCase(),matchType=r=>{const v=String(r.type||'').toLowerCase();return v===w||v.startsWith(w)||w.startsWith(v)};const n=Number(index);let r=Number.isInteger(n)?all[n]:null;if(!r||!matchType(r)){const arr=all.filter(matchType);r=arr[n]||null}if(!r)return notifySafe('Return invoice not found');
    const item=r.items?.[0]||{};modal('Edit return','Update the saved return and keep it in the database.',`<div class="form-grid"><label>Return number<input id="ue-rno" value="${esc(r.returnNo||'')}"></label><label>Reference<input id="ue-ref" value="${esc(r.reference||'')}"></label><label>Customer / Supplier<input id="ue-party" value="${esc(r.customer||r.supplier||'')}"></label><label>Medicine<input id="ue-med" value="${esc(r.medicine||item.name||'')}"></label><label>Quantity<input id="ue-qty" type="number" min="0" value="${Number(r.qty??item.qty??0)}"></label><label>Rate<input id="ue-rate" type="number" min="0" step="0.01" value="${Number(item.price??item.purchaseRate??r.rate??0)}"></label><label style="grid-column:1/-1">Reason<input id="ue-reason" value="${esc(r.reason||'')}"></label></div>`,'Save changes');
    $('#modal-save').onclick=async()=>{const qty=Math.max(0,Number($('#ue-qty').value)||0),rate=Math.max(0,Number($('#ue-rate').value)||0);r.returnNo=$('#ue-rno').value.trim()||r.returnNo;r.reference=$('#ue-ref').value.trim();if(r.type==='sale')r.customer=$('#ue-party').value.trim();else r.supplier=$('#ue-party').value.trim();r.medicine=$('#ue-med').value.trim();r.qty=qty;r.reason=$('#ue-reason').value.trim();r.items=Array.isArray(r.items)?r.items:[{}];r.items[0]={...r.items[0],name:r.medicine,qty,price:rate,amount:qty*rate};r.amount=qty*rate;r.revisedAmount=Math.max(0,Number(r.originalAmount||0)-r.amount);save();$('#account-modal').classList.add('hidden');await syncAppState();notifySafe('Return updated');window.viewMultiReturns(type)};
  }
  window.msmsEditReturn=editReturn;
  window.viewMultiReturns=function(type){
    const label=String(type).toLowerCase()==='sale'?'Sales returns':'Purchase returns';
    const drawState=()=>{
      const d=data(),all=d.returns||[],q=String($('#msms-returns-search')?.value||'').trim().toLowerCase(),arr=all.map((r,i)=>({r,i})).filter(x=>{const v=String(x.r.type||'').toLowerCase(),w=String(type).toLowerCase();return v===w||v.startsWith(w)||w.startsWith(v)}).filter(x=>`${x.r.returnNo||''} ${x.r.reference||''} ${x.r.medicine||''} ${x.r.customer||''} ${x.r.supplier||''} ${x.r.date||''}`.toLowerCase().includes(q));
      const root=$('#msms-returns-results');if(!root)return;const body=arr.map(x=>{const r=x.r;return '<tr><td><input type="checkbox" data-return-index="'+x.i+'"></td><td>'+highlight(r.returnNo,q)+'</td><td>'+highlight(r.reference,q)+'</td><td>'+highlight(r.customer||r.supplier,q)+'</td><td>'+highlight(r.medicine||r.items?.[0]?.name,q)+'</td><td>'+(r.qty??r.items?.[0]?.qty??0)+'</td><td>'+moneySafe(r.amount)+'</td><td><button type="button" class="more us-return-view" data-index="'+x.i+'" data-type="'+esc(type)+'">View</button> <button type="button" class="more us-return-edit" data-index="'+x.i+'" data-type="'+esc(type)+'">Edit</button> <button type="button" class="more us-return-print" data-index="'+x.i+'" data-type="'+esc(type)+'">Print</button></td></tr>'}).join('');root.innerHTML=arr.length?'<table class="table selectable-table"><thead><tr><th></th><th>RETURN NO.</th><th>REFERENCE</th><th>PARTY</th><th>MEDICINE</th><th>QTY</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>'+body+'</tbody></table>':'<div class="empty">No matching return records found.</div>';
      syncReturnBulk();
    };
    modal(label,'Search from the first character. Matching records are highlighted.',`<div class="account-section"><div class="toolbar"><input id="msms-returns-search" class="search" autocomplete="off" placeholder="Search return number, reference, party or medicine"><label style="display:flex;align-items:center;gap:7px;white-space:nowrap"><input type="checkbox" id="msms-returns-all"> Select all</label><span id="msms-returns-count">0 selected</span></div><div class="toolbar"><button type="button" class="danger" id="msms-returns-delete" disabled>Delete selected</button><button type="button" class="danger" id="msms-returns-delete-all">Delete all</button></div><div id="msms-returns-results" class="full-table"></div></div>`,'Close');
    $('#msms-returns-search').oninput=drawState;
    $('#msms-returns-all').onchange=e=>{$('#msms-returns-results')?.querySelectorAll('input[data-return-index]').forEach(b=>b.checked=e.target.checked);syncReturnBulk()};
    $('#msms-returns-results').onchange=e=>{if(e.target.matches('input[data-return-index]'))syncReturnBulk()};
    $('#msms-returns-results').onclick=e=>{const b=e.target.closest('button');if(!b)return;const i=Number(b.dataset.index),t=b.dataset.type;if(b.classList.contains('us-return-view'))openSavedReturn(t,i,'preview');else if(b.classList.contains('us-return-edit'))msmsEditReturn(i,t);else if(b.classList.contains('us-return-print'))openSavedReturn(t,i,'print')};
    $('#msms-returns-delete').onclick=async()=>{const idx=[...$('#msms-returns-results').querySelectorAll('input[data-return-index]:checked')].map(x=>Number(x.dataset.returnIndex)).sort((a,b)=>b-a);if(!idx.length)return;if(!confirm(`Move ${idx.length} return record(s) to Trash?`))return;const d=data();d.trash=Array.isArray(d.trash)?d.trash:[];idx.forEach(i=>{const r=d.returns?.[i];if(r)d.trash.unshift({id:`trash-${Date.now()}-${i}`,type:'Return invoice',title:r.returnNo||'Return invoice',record:r,deletedAt:Date.now(),expiresAt:Date.now()+30*86400000})});d.returns=(d.returns||[]).filter((r,i)=>!idx.includes(i));save();await syncAppState();notifySafe('Selected returns moved to Trash');drawState()};
    $('#msms-returns-delete-all').onclick=async()=>{const d=data(),chosen=(d.returns||[]).filter(r=>{const v=String(r.type||'').toLowerCase(),w=String(type).toLowerCase();return v===w||v.startsWith(w)||w.startsWith(v)});if(!chosen.length)return notifySafe('No records available');if(!confirm(`Move all ${chosen.length} ${label.toLowerCase()} to Trash?`))return;d.trash=Array.isArray(d.trash)?d.trash:[];chosen.forEach(r=>d.trash.unshift({id:`trash-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,type:'Return invoice',title:r.returnNo||'Return invoice',record:r,deletedAt:Date.now(),expiresAt:Date.now()+30*86400000}));d.returns=(d.returns||[]).filter(r=>{const v=String(r.type||'').toLowerCase(),w=String(type).toLowerCase();return !(v===w||v.startsWith(w)||w.startsWith(v))});save();await syncAppState();notifySafe('All returns moved to Trash');drawState()};
    drawState();setTimeout(()=>$('#msms-returns-search')?.focus(),0);
  };
  function syncReturnBulk(){const root=$('#msms-returns-results');if(!root)return;const boxes=[...root.querySelectorAll('input[data-return-index]')],n=boxes.filter(x=>x.checked).length;const all=$('#msms-returns-all');if(all){all.checked=boxes.length>0&&n===boxes.length;all.indeterminate=n>0&&n<boxes.length}if($('#msms-returns-count'))$('#msms-returns-count').textContent=`${n} selected`;if($('#msms-returns-delete'))$('#msms-returns-delete').disabled=n===0}

  /* ---------- Invoice/Purchase history search with first-character highlight ---------- */
  function historyModal(kind){
    const sales=kind==='sales',title=sales?'Invoice bills':'Purchase orders',list=(data()[sales?'sales':'purchases']||[]);
    modal(title,'Search from the first character. Matching text is highlighted.',`<div class="account-section"><input id="msms-history-live-search" class="search" autocomplete="off" placeholder="Search ${sales?'invoice, customer, date':'order, supplier, date'}"><div id="msms-history-live-results" class="full-table" style="margin-top:12px"></div></div>`,'Close');
    const draw=()=>{const q=String($('#msms-history-live-search')?.value||'').trim().toLowerCase(),items=list.map((r,i)=>({r,i})).filter(x=>`${sales?x.r.invoice:x.r.orderNo||''} ${x.r.customer||x.r.supplier||''} ${x.r.date||''} ${x.r.payment||''}`.toLowerCase().includes(q)),root=$('#msms-history-live-results');if(!root)return;const body=items.map(x=>{const r=x.r;return '<tr><td>'+highlight(sales?r.invoice:r.orderNo,q)+'</td><td>'+highlight(sales?r.customer:r.supplier,q)+'</td><td>'+highlight(r.date,q)+'</td><td>'+highlight(r.payment,q)+'</td><td>'+moneySafe(r.amount??r.total)+'</td><td><button type="button" class="more us-history-view" data-index="'+x.i+'" data-kind="'+(sales?'sales':'purchases')+'">View</button> <button type="button" class="more us-history-print" data-index="'+x.i+'" data-kind="'+(sales?'sales':'purchases')+'">Print</button></td></tr>'}).join('');root.innerHTML=items.length?'<table class="table"><thead><tr><th>'+(sales?'INVOICE':'ORDER')+'</th><th>'+(sales?'CUSTOMER':'SUPPLIER')+'</th><th>DATE</th><th>PAYMENT</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>'+body+'</tbody></table>':'<div class="empty">No matching records found.</div>'};$('#msms-history-live-search').oninput=draw;draw();setTimeout(()=>$('#msms-history-live-search')?.focus(),0);
    $('#msms-history-live-results').onclick=e=>{const b=e.target.closest('button');if(!b)return;const idx=Number(b.dataset.index),kind=b.dataset.kind;if(b.classList.contains('us-history-view')){if(kind==='sales')openSavedInvoice(idx,'preview');else openSavedPurchase(idx,'preview')}else if(b.classList.contains('us-history-print')){if(kind==='sales')openSavedInvoice(idx,'print');else openSavedPurchase(idx,'print')}};
  }
  window.invoiceHistory=()=>historyModal('sales');window.purchaseHistory=()=>historyModal('purchases');

  /* ---------- Plain Excel .xlsx export + PDF preview ---------- */
  function collectRows(){const table=$('#content table')||document.querySelector('#content table');if(!table)return [['Report','No data available']];return [...table.querySelectorAll('tr')].map(tr=>[...tr.querySelectorAll('th,td')].map(c=>(c.innerText||'').replace(/\s+/g,' ').trim()));}
  function safeBase(t){return String(t||'msms-report').replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'').toLowerCase()||'msms-report'}
  function xmlEscape(v){return String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;')}
  function colName(n){let out='';n=Number(n)+1;while(n){let r=(n-1)%26;out=String.fromCharCode(65+r)+out;n=Math.floor((n-1)/26)}return out}
  function crc32(bytes){let table=crc32.table;if(!table){table=crc32.table=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);table[n]=c>>>0}}let c=0xffffffff;for(const b of bytes)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0}
  function u16(n){return new Uint8Array([n&255,(n>>>8)&255])}
  function u32(n){return new Uint8Array([n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255])}
  function concatBytes(parts){const total=parts.reduce((n,p)=>n+p.length,0),out=new Uint8Array(total);let at=0;for(const part of parts){out.set(part,at);at+=part.length}return out}
  function zipStore(files){const encoder=new TextEncoder(),local=[],central=[];let offset=0;for(const file of files){const name=encoder.encode(file.name),data=typeof file.data==='string'?encoder.encode(file.data):file.data,crc=crc32(data);const head=concatBytes([u32(0x04034b50),u16(20),u16(0),u16(0),u16(0),u16(0),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0),name]);local.push(head,data);const ch=concatBytes([u32(0x02014b50),u16(20),u16(20),u16(0),u16(0),u16(0),u16(0),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(offset),name]);central.push(ch);offset+=head.length+data.length}const cdOffset=offset,cd=concatBytes(central),end=concatBytes([u32(0x06054b50),u16(0),u16(0),u16(files.length),u16(files.length),u32(cd.length),u32(cdOffset),u16(0)]);return concatBytes([...local,cd,end])}
  function xlsxBytes(rows){
    const clean=Array.isArray(rows)&&rows.length?rows:[['Report','No data available']],cols=Math.max(1,...clean.map(r=>Array.isArray(r)?r.length:0));
    const sheetRows=clean.map((row,ri)=>{const cells=[];for(let ci=0;ci<cols;ci++){const value=Array.isArray(row)?row[ci]??'':'';const ref=colName(ci)+(ri+1);const text=String(value??'');const numeric=text!==''&&/^-?(?:\d+\.?\d*|\.\d+)$/.test(text.replace(/,/g,''));if(numeric){const n=Number(text.replace(/,/g,''));cells.push(`<c r="${ref}"><v>${Number.isFinite(n)?n:0}</v></c>`)}else cells.push(`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(text)}</t></is></c>`) }return `<row r="${ri+1}">${cells.join('')}</row>`}).join('');
    const lastRef=colName(cols-1)+clean.length;
    const contentTypes=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`;
    const rels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    const workbook=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`;
    const workbookRels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;
    const sheet=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${lastRef}"/><sheetData>${sheetRows}</sheetData></worksheet>`;
    return zipStore([{name:'[Content_Types].xml',data:contentTypes},{name:'_rels/.rels',data:rels},{name:'xl/workbook.xml',data:workbook},{name:'xl/_rels/workbook.xml.rels',data:workbookRels},{name:'xl/worksheets/sheet1.xml',data:sheet}]);
  }
  function downloadXlsx(rows,name){const bytes=xlsxBytes(rows);downloadBlob(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),name,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}
  function pdfRaw(rows,title,orientation='portrait'){
    const u=window.currentUser||{},shop=u.shop||'Pragati Medical Store',address=[u.address,u.city,u.state,u.pin].filter(Boolean).join(', ')||'Medical Store';
    const clean=rows.map(r=>Array.isArray(r)?r.map(v=>String(v??'')):[]),maxCols=Math.max(1,...clean.map(r=>r.length));
    const landscape=orientation==='landscape',pageW=landscape?842:595,pageH=landscape?595:842,left=28,right=28,top=28,bottom=28,usable=pageW-left-right;
    const safe=v=>String(v??'').replace(/₹/g,'Rs.').replace(/[^\x20-\x7E]/g,' ').replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');
    const widths=Array.from({length:maxCols},(_,c)=>{let m=0;clean.forEach(r=>m=Math.max(m,(r[c]||'').length));return Math.max(44,Math.min(125,m*3.1+16))});
    const total=widths.reduce((a,b)=>a+b,0),scale=Math.min(1,usable/total),w=widths.map(x=>x*scale),tableW=w.reduce((a,b)=>a+b,0);
    const headerH=72,titleH=34,theadH=22,rowH=20,footH=20,contentTop=pageH-top;
    const rowsPerPage=Math.max(1,Math.floor((pageH-top-bottom-headerH-titleH-theadH-footH)/rowH));
    const dataRows=clean.slice(1),pages=[];for(let i=0;i<dataRows.length;i+=rowsPerPage)pages.push(dataRows.slice(i,i+rowsPerPage));if(!pages.length)pages.push([]);
    const objs=[];objs[1]='<< /Type /Catalog /Pages 2 0 R >>';objs[3]='<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';const refs=[];let oi=5;
    function escText(v){return safe(v).slice(0,55)}
    pages.forEach((page,pi)=>{
      const po=oi++,co=oi++;refs.push(po);let y=contentTop;
      const cmd=[];
      // Preview-matching sheet/header: green header, light-green title, dark-green table header.
      cmd.push('q','0.043 0.467 0.412 rg',`${left} ${y-headerH} ${tableW} ${headerH} re f`,'Q');
      cmd.push('BT','/F1 18 Tf','1 1 1 rg',`${left+16} ${y-25} Td`,`(${escText(shop)}) Tj`,'/F1 8 Tf','0 -14 Td',`(${escText(address)}) Tj`,'ET');
      y-=headerH;
      cmd.push('q','0.914 0.969 0.949 rg',`${left} ${y-titleH} ${tableW} ${titleH} re f`,'Q');
      cmd.push('BT','/F1 12 Tf','0.027 0.365 0.318 rg',`${left+12} ${y-22} Td`,`(${escText(title)}) Tj`,'ET');
      y-=titleH;
      const header=clean[0]||[];let x=left;
      cmd.push('q','0.086 0.310 0.275 rg',`${left} ${y-theadH} ${tableW} ${theadH} re f`,'Q');
      cmd.push('BT','/F1 7 Tf','1 1 1 rg');
      header.forEach((cell,c)=>{cmd.push(`${x+4} ${y-15} Td`,`(${escText(cell)}) Tj`,`${-(x+4)} 0 Td`);x+=w[c]||70});cmd.push('ET');
      y-=theadH;
      page.forEach((row,ri)=>{
        if(ri%2===1){cmd.push('q','0.973 0.988 0.984 rg',`${left} ${y-rowH} ${tableW} ${rowH} re f`,'Q')}
        // cell borders
        cmd.push('q','0.812 0.886 0.867 RG','0.5 w',`${left} ${y-rowH} ${tableW} ${rowH} re S`);
        let bx=left;for(let c=0;c<maxCols;c++){bx+=w[c]||70;if(c<maxCols-1)cmd.push(`${bx} ${y-rowH} m ${bx} ${y} l S`)}cmd.push('Q');
        cmd.push('BT','/F1 7 Tf','0.09 0.224 0.22 rg');let tx=left;for(let c=0;c<maxCols;c++){cmd.push(`${tx+4} ${y-13} Td`,`(${escText(row[c]??'')}) Tj`,`${-(tx+4)} 0 Td`);tx+=w[c]||70}cmd.push('ET');y-=rowH;
      });
      // Footer matching preview style
      cmd.push('BT','/F1 6 Tf','0.40 0.51 0.48 rg',`${left} ${bottom} Td`,`(Computer generated report - ${escText(new Date().toLocaleString('en-IN'))}) Tj`,'ET');
      const stream=cmd.join('\n');objs[co]=`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;objs[po]=`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${co} 0 R >>`;
    });
    objs[2]=`<< /Type /Pages /Kids [${refs.map(x=>x+' 0 R').join(' ')}] /Count ${refs.length} >>`;
    let pdf='%PDF-1.4\n',offs=[0];for(let i=1;i<objs.length;i++){if(!objs[i])continue;offs[i]=pdf.length;pdf+=`${i} 0 obj\n${objs[i]}\nendobj\n`}const xref=pdf.length;pdf+=`xref\n0 ${objs.length}\n0000000000 65535 f \n`;for(let i=1;i<objs.length;i++)pdf+=offs[i]!==undefined?String(offs[i]).padStart(10,'0')+' 00000 n \n':'0000000000 00000 f \n';pdf+=`trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;return pdf;
  }
  function exportPdfPreview(rows,title){
    document.querySelector('#msms-export-pdf-preview')?.remove();
    const root=document.createElement('section');root.id='msms-export-pdf-preview';root.innerHTML=`<div class="msms-export-preview-bar"><button type="button" id="msms-export-back">← Back</button><strong>PDF Preview · ${esc(title)}</strong><div><label>Orientation <select id="msms-export-orientation"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label><button type="button" id="msms-export-print">Print</button></div></div><iframe id="msms-export-frame" title="PDF Preview"></iframe>`;
    document.body.appendChild(root);
    const frame=root.querySelector('#msms-export-frame'),orientation=root.querySelector('#msms-export-orientation');
    const markup=()=>{const shop=esc((window.currentUser||{}).shop||'Pragati Medical Store'),address=esc([(window.currentUser||{}).address,(window.currentUser||{}).city,(window.currentUser||{}).state,(window.currentUser||{}).pin].filter(Boolean).join(', '));const landscape=orientation.value==='landscape';return `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4 ${landscape?'landscape':'portrait'};margin:10mm}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#eef4f2;color:#173940;font:10px Arial,sans-serif}.sheet{width:${landscape?'277mm':'190mm'};min-height:${landscape?'190mm':'277mm'};margin:14px auto;background:#fff;border:1px solid #b9d9d1;box-shadow:0 5px 20px rgba(20,60,55,.12);overflow:hidden}.head{padding:18px 20px;background:#0b7769;color:#fff}.head h1{margin:0;font-size:23px}.head p{margin:4px 0 0;font-size:10px}.title{padding:11px 14px;background:#e9f7f2;color:#075d51;font-size:16px;font-weight:800}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{padding:6px;border:1px solid #cfe2dd;text-align:left;vertical-align:top;word-break:break-word;overflow-wrap:anywhere}th{background:#164f46;color:#fff;font-size:9px;text-transform:uppercase}tbody tr:nth-child(even){background:#f8fcfb}.foot{padding:9px;color:#66817a;font-size:8px}@media print{html,body{background:#fff}.sheet{width:auto;min-height:auto;margin:0;border:0;box-shadow:none}}</style></head><body><main class="sheet"><header class="head"><h1>${shop}</h1><p>${address}</p></header><div class="title">${esc(title)}</div><table><thead><tr>${(rows[0]||[]).map(v=>`<th>${esc(v)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r=>`<tr>${(rows[0]||[]).map((_,i)=>`<td>${esc(r[i]??'')}</td>`).join('')}</tr>`).join('')}</tbody></table><footer class="foot">Computer generated report · ${esc(new Date().toLocaleString('en-IN'))}</footer></main></body></html>`};
    const apply=()=>{frame.srcdoc=markup()};
    const back=()=>{root.remove();document.body.classList.remove('msms-export-open')};
    orientation.addEventListener('change',apply);root.querySelector('#msms-export-back').addEventListener('click',e=>{e.preventDefault();e.stopPropagation();back()});
    root.querySelector('#msms-export-print').addEventListener('click',e=>{e.preventDefault();e.stopPropagation();const print=()=>{try{frame.contentWindow.focus();frame.contentWindow.print()}catch{notifySafe('Print could not be opened')}};if(frame.contentDocument?.readyState==='complete')print();else frame.addEventListener('load',print,{once:true})});
    document.body.classList.add('msms-export-open');apply();
  }
  function exportChooser(rows,title){
    const base=safeBase(title);modal('Export','Choose a format. Excel downloads as a normal .xlsx file; PDF opens a preview first.',`<div class="export-choice-list"><button type="button" class="export-choice" id="ultimate-xls"><span>📊</span><span><strong>Excel file</strong><small>Download a normal Excel .xlsx file without styling.</small></span><b>↓</b></button><button type="button" class="export-choice" id="ultimate-pdf"><span>📄</span><span><strong>PDF download</strong><small>Preview first, choose Portrait/Landscape, then download.</small></span><b>↓</b></button></div>`,'Close');$('#ultimate-xls').onclick=()=>{try{downloadXlsx(rows,base+'.xlsx');$('#account-modal').classList.add('hidden');notifySafe('Excel file downloaded')}catch(e){notifySafe('Excel download failed')}};$('#ultimate-pdf').onclick=()=>{$('#account-modal').classList.add('hidden');exportPdfPreview(rows,title)};
  }
  window.exportRows=(filename,rows)=>{const title=String(filename||'MSMS Report').replace(/\.[^.]+$/,'').replace(/[-_]/g,' ').replace(/\b\w/g,c=>c.toUpperCase());exportChooser(rows?.length?rows:collectRows(),title)};
  window.styledPdf=(title,columns,rows)=>exportChooser([columns||[],...(rows||[])],title||'Report');
  document.addEventListener('click',e=>{const b=e.target.closest?.('button');if(!b||b.closest('#account-modal,#msms-ultimate-document-viewer,#msms-export-pdf-preview')||b.hasAttribute('data-export-current'))return;const txt=String(b.innerText||b.textContent||'').trim().toLowerCase();if(!/export/.test(txt))return;e.preventDefault();e.stopImmediatePropagation();exportChooser(collectRows(),document.querySelector('#content h2')?.textContent?.trim()||'MSMS Directory')},true);

  /* ---------- Full customer/supplier form + database persistence + complete display ---------- */
  async function syncAppState(){
    if(!token())return;try{const d=data();await api('/api/store-state',{method:'PUT',body:JSON.stringify({key:(typeof window.storeKey==='function'?window.storeKey():`pragatiStoreData:${String(window.currentUser?.email||'owner')}`),state:d})})}catch{}
  }
  async function syncEntities(kind){if(!token())return;try{const d=data();await api('/api/entities',{method:'PUT',body:JSON.stringify({type:kind,records:Array.isArray(d[kind])?d[kind]:[]})})}catch(e){console.warn('Entity sync:',e.message)}}
  async function loadEntitiesFromDb(kind){if(!token())return;try{const r=await api('/api/entities?type='+kind);if(Array.isArray(r.records)){const d=data();d[kind]=r.records;saveStore(d)}}catch(e){console.warn('Entity load:',e.message)}}
  function entityForm(kind,item){
    const customer=kind==='customers',label=customer?'Customer':'Supplier',x=item||{};
    modal(`${item?'Edit ':'Add '}${label}`,'All saved details are stored in the database and shown in the directory.',`<div class="form-grid"><label>${label} name *<input id="ue-name" value="${esc(x.name||'')}"></label><label>${customer?'Customer ID':'Supplier ID'}<input id="ue-id" value="${esc(customer?x.customerId||'':x.supplierId||'')}" placeholder="Auto-generated" readonly></label>${customer?'<label>Customer type<select id="ue-type"><option>Retail</option><option>Wholesale</option><option>Credit Customer</option></select></label>':''}<label>Mobile<input id="ue-mobile" value="${esc(x.mobile||'')}"></label><label>Email<input id="ue-email" type="email" value="${esc(x.email||'')}"></label><label>Address<input id="ue-address" value="${esc(x.address||'')}"></label><label>City<input id="ue-city" value="${esc(x.city||'')}"></label><label>State<input id="ue-state" value="${esc(x.state||'')}"></label><label>PIN Code<input id="ue-pin" value="${esc(x.pin||'')}"></label>${customer?'<label>Doctor name<input id="ue-doctor" value="'+esc(x.doctor||'')+'"></label><label>Prescription / notes<input id="ue-prescription" value="'+esc(x.prescription||'')+'"></label>':'<label>GSTIN<input id="ue-gstin" value="'+esc(x.gstin||'')+'"></label><label>Supplier invoice no.<input id="ue-supplier-invoice" value="'+esc(x.supplierInvoice||'')+'"></label><label>Payment mode<select id="ue-payment"><option>Cash</option><option>UPI</option><option>Card</option><option>Credit</option></select></label>'}</div>`,'Save');
    if(customer&&$('#ue-type'))$('#ue-type').value=x.customerType||'Retail';if(!customer&&$('#ue-payment'))$('#ue-payment').value=x.paymentMode||'Cash';
    $('#modal-save').onclick=async()=>{const name=$('#ue-name').value.trim();if(!name)return notifySafe(`${label} name is required`);const d=data(),arr=Array.isArray(d[kind])?d[kind]:[];let obj=item||{id:Date.now()};Object.assign(obj,{name,mobile:$('#ue-mobile').value.trim(),email:$('#ue-email').value.trim(),address:$('#ue-address').value.trim(),city:$('#ue-city').value.trim(),state:$('#ue-state').value.trim(),pin:$('#ue-pin').value.trim()});if(customer){obj.customerType=$('#ue-type').value;obj.doctor=$('#ue-doctor').value.trim();obj.prescription=$('#ue-prescription').value.trim();if(!obj.customerId)obj.customerId=(typeof generateConfiguredCustomerId==='function'?generateConfiguredCustomerId():'CUS-'+String(Date.now()).slice(-6))}else{obj.gstin=$('#ue-gstin').value.trim();obj.supplierInvoice=$('#ue-supplier-invoice').value.trim();obj.paymentMode=$('#ue-payment').value;if(!obj.supplierId)obj.supplierId=(typeof generateConfiguredSupplierId==='function'?generateConfiguredSupplierId():'SUP-'+String(Date.now()).slice(-6))}if(!arr.includes(obj))arr.unshift(obj);d[kind]=arr;saveStore(d);await syncEntities(kind);await syncAppState();$('#account-modal').classList.add('hidden');render(kind);notifySafe(`${label} saved to database`) };
  }
  window.openEntityForm=kind=>entityForm(kind,null);
  window.editEntityRecord=(kind,id)=>{const x=(data()[kind]||[]).find(r=>String(r.id)===String(id));if(x)entityForm(kind,x);else notifySafe('Record not found')};
  window.openEntityDetails=(kind,id)=>{const x=(data()[kind]||[]).find(r=>String(r.id)===String(id));if(!x)return notifySafe('Record not found');const c=kind==='customers',label=c?'Customer':'Supplier',rows=c?[['Customer ID',x.customerId],['Name',x.name],['Customer Type',x.customerType],['Mobile',x.mobile],['Email',x.email],['Address',x.address],['City',x.city],['State',x.state],['PIN Code',x.pin],['Doctor',x.doctor],['Prescription / Notes',x.prescription]]:[['Supplier ID',x.supplierId],['Name',x.name],['Mobile',x.mobile],['Email',x.email],['Address',x.address],['City',x.city],['State',x.state],['PIN Code',x.pin],['GSTIN',x.gstin],['Supplier Invoice No.',x.supplierInvoice],['Payment Mode',x.paymentMode]];modal(`${label}: ${x.name}`,`Complete saved ${label.toLowerCase()} details.`, `<div class="account-section">${rows.map(r=>`<div class="option-row"><span><strong>${esc(r[0])}</strong></span><span style="max-width:62%;text-align:right;word-break:break-word">${esc(r[1]||'—')}</span></div>`).join('')}</div>`,'Close')};
  function refreshEntities(kind){
    const root=$('#content'),table=root?.querySelector('.selectable-table');if(!table)return;const d=data(),arr=Array.isArray(d[kind])?d[kind]:[],input=$('#'+kind+'-search'),q=String(input?.value||'').toLowerCase();const c=kind==='customers',items=arr.filter(x=>`${x.customerId||x.supplierId||''} ${x.name||''} ${x.customerType||''} ${x.mobile||''} ${x.email||''} ${x.address||''} ${x.city||''} ${x.state||''} ${x.pin||''} ${x.doctor||''} ${x.gstin||''}`.toLowerCase().includes(q));const heads=c?['','CUSTOMER ID','CUSTOMER NAME','CUSTOMER TYPE','MOBILE','EMAIL','ADDRESS','CITY','STATE','PIN CODE','ACTION']:['','SUPPLIER ID','SUPPLIER NAME','MOBILE','EMAIL','ADDRESS','CITY','STATE','PIN CODE','GSTIN','ACTION'];table.querySelector('thead').innerHTML='<tr>'+heads.map(h=>`<th>${h}</th>`).join('');table.querySelector('tbody').innerHTML=items.map(x=>{const vals=c?[x.customerId,x.name,x.customerType,x.mobile,x.email,x.address,x.city,x.state,x.pin]:[x.supplierId,x.name,x.mobile,x.email,x.address,x.city,x.state,x.pin,x.gstin];return `<tr><td><input type="checkbox" data-select data-msms-key="${esc(x.id)}" value="${esc(x.id)}"></td>${vals.map((v,i)=>`<td>${i===1?`<strong>${esc(v||'—')}</strong>`:esc(v||'—')}</td>`).join('')}<td><button type="button" class="more" onclick="openEntityDetails('${kind}','${esc(x.id)}')">View</button> <button type="button" class="more" onclick="editEntityRecord('${kind}','${esc(x.id)}')">Edit</button></td></tr>`}).join('')||`<tr><td colspan="${heads.length}" class="empty">No ${c?'customer':'supplier'} record found.</td></tr>`;
    if(input){input.removeEventListener('input',input._msmsUltimate);input._msmsUltimate=()=>refreshEntities(kind);input.addEventListener('input',input._msmsUltimate)}
  }
  const oldRender=window.render;if(typeof oldRender==='function'&&!window.__msmsUltimateRenderWrapped){window.__msmsUltimateRenderWrapped=true;window.render=function(page){const r=oldRender.apply(this,arguments);if(page==='customers'||page==='suppliers'){setTimeout(()=>{loadEntitiesFromDb(page).finally(()=>refreshEntities(page))},80)}return r}}
  setTimeout(()=>{if(typeof currentPageName==='function'){const p=currentPageName();if(p==='customers'||p==='suppliers')refreshEntities(p)}},200);

  /* ---------- Active Sessions: active + history + Remove + Remove all ---------- */
  window.activeSessions=async function(){
    modal('Active Sessions','Current devices and signed-out session history.',`<div id="ultimate-session-root" class="account-section"><div class="empty">Loading sessions…</div></div>`,'Close');const root=$('#ultimate-session-root');if(!root)return;
    try{const r=await api('/api/auth/sessions'),list=r.sessions||[];const active=list.filter(s=>s.active),history=list.filter(s=>!s.active);const card=s=>{const hid=String(s.id||'');return `<article class="ultimate-session-card"><div><strong>${esc(s.device||'Unknown device')}${s.current?' · This device':''}</strong><small>${esc(s.browser||'Unknown browser')} · ${esc(s.os||'Unknown OS')}</small></div><span class="status ${s.active?'okay':'warning'}">${s.active?'Active now':'Logged out'}</span><small>IP: ${esc(s.ip||'Unknown')}${s.timezone?' · '+esc(s.timezone):''}</small><small>Logged in: ${esc(s.startedAt||'—')}${s.active?` · Last active: ${esc(s.lastSeen||'—')}`:` · Logged out: ${esc(s.endedAt||'—')}`}</small>${s.active?`<button type="button" class="more us-logout" data-id="${esc(hid)}">${s.current?'Log out current session':'Log out this device'}</button>`:`<button type="button" class="more us-remove" data-id="${esc(hid)}">Remove</button>`}</article>`};root.innerHTML=`<h3>Active devices</h3>${active.length?active.map(card).join(''):'<div class="empty">No active sessions found.</div>'}<div class="session-bulk"><strong>Signed-out history</strong><button type="button" class="danger" id="us-remove-all">Remove all</button></div>${history.length?history.map(card).join(''):'<div class="empty">No signed-out sessions found.</div>'}`;
      root.querySelectorAll('.us-remove').forEach(b=>b.onclick=async()=>{b.disabled=true;try{let id=b.dataset.id;if(/^\d+$/.test(id))id='h-'+id;if(!/^h-\d+$/.test(id))throw new Error('Invalid session history id.');await api('/api/auth/session-history/'+encodeURIComponent(id),{method:'DELETE'});notifySafe('Session history removed');window.activeSessions()}catch(e){b.disabled=false;notifySafe(e.message)}});
      $('#us-remove-all').onclick=async()=>{const btn=$('#us-remove-all');if(btn)btn.disabled=true;try{const inactive=history.slice();await api('/api/auth/session-history',{method:'DELETE'});root.querySelectorAll('.ultimate-session-card').forEach(card=>{if(card.querySelector('.us-remove'))card.remove()});const empty=document.createElement('div');empty.className='empty';empty.textContent='No signed-out sessions found.';root.appendChild(empty);notifySafe(`Removed ${inactive.length} logged-out session${inactive.length===1?'':'s'}`);setTimeout(()=>window.activeSessions(),250)}catch(e){if(btn)btn.disabled=false;notifySafe(e.message)}};
      root.querySelectorAll('.us-logout').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const o=await api('/api/auth/sessions/logout',{method:'POST',body:JSON.stringify({sessionId:Number(b.dataset.id)})});if(o.current){localStorage.removeItem('pragatiAuthToken');sessionStorage.removeItem('pragatiCloudSession');location.reload();return}notifySafe('Device logged out');window.activeSessions()}catch(e){b.disabled=false;notifySafe(e.message)}});
    }catch(e){root.innerHTML=`<div class="empty">${esc(e.message)}</div>`}
  };

  /* ---------- Modal Close/Cancel hard stop: Close must never execute Business Settings save ---------- */
  document.addEventListener('click',function(e){
    const b=e.target.closest?.('#close-account,#modal-cancel,#modal-save');
    if(!b)return;
    const label=String(b.textContent||'').trim().toLowerCase();
    if(b.id==='close-account'||b.id==='modal-cancel'||/^(close|cancel|back|done|×|x)$/.test(label)){
      e.preventDefault();e.stopImmediatePropagation();
      const modalRoot=$('#account-modal');
      if(modalRoot)modalRoot.classList.add('hidden');
    }
  },true);
  const closeAccount=$('#close-account');
  if(closeAccount){closeAccount.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();$('#account-modal')?.classList.add('hidden')}}

  /* Remove conflicting document-view close/save behaviour and style the full-screen views. */
  const style=document.createElement('style');style.id='msms-ultimate-final-style';style.textContent=`
    #msms-ultimate-document-viewer,#msms-export-pdf-preview{position:fixed;inset:0;z-index:99999;background:#eef4f2;display:flex;flex-direction:column}
    .msms-ultimate-doc-bar,.msms-export-preview-bar{height:70px;min-height:70px;background:#fff;border-bottom:1px solid #d8e6e2;display:flex;align-items:center;gap:18px;padding:0 18px;box-shadow:0 3px 12px rgba(20,60,55,.08)}
    .msms-ultimate-doc-bar>strong,.msms-export-preview-bar>strong{flex:1;color:#173940;font-size:15px}.msms-ultimate-doc-tools,.msms-export-preview-bar>div{display:flex;align-items:center;gap:9px}.msms-ultimate-doc-bar button,.msms-export-preview-bar button{border:1px solid #d2e2de;background:#fff;border-radius:8px;padding:10px 15px;font-weight:700;color:#36555c;cursor:pointer}.msms-ultimate-doc-bar button:last-child,.msms-export-preview-bar button:last-child{background:#0a9a85;color:#fff;border-color:#0a9a85}.msms-ultimate-doc-bar select,.msms-export-preview-bar select{border:1px solid #d2e2de;border-radius:8px;padding:10px 12px;background:#fff;font-weight:700;color:#36555c}.msms-ultimate-doc-bar label,.msms-export-preview-bar label{font-size:12px;font-weight:700;color:#5a7471}#msms-ultimate-frame,.msms-export-preview-bar+iframe,#msms-export-frame{border:0;width:100%;height:calc(100vh - 70px);min-height:0;flex:1;background:#eef4f2;display:block}.msms-export-preview-bar{justify-content:space-between}.msms-export-preview-bar>div{flex:0 0 auto}.msms-export-preview-bar~iframe,#msms-export-pdf-preview iframe{border:0;width:100%;flex:1;background:#eef4f2}.msms-session-card{display:grid;grid-template-columns:1fr auto;gap:7px 12px;border:1px solid #d7e8e5;border-radius:13px;padding:13px;margin:9px 0;background:#fff}.msms-session-card small{grid-column:1/-1;color:#68817b;font-size:11px}.msms-session-card .status{align-self:start}.msms-session-card button{grid-column:1/-1;width:max-content;color:#b42318;border-color:#efb3b3}.session-bulk{display:flex;align-items:center;justify-content:space-between;padding:12px 0;margin-top:10px;border-top:1px solid #e4eeeb}.session-bulk .danger{color:#b42318;border:1px solid #efb3b3;background:#fff;border-radius:8px;padding:8px 12px;font-weight:700}.msms-document-open{overflow:hidden!important}.msms-document-open>#app,.msms-document-open>#public-home,.msms-document-open>#auth{filter:none!important}
    @media(max-width:700px){.msms-ultimate-doc-bar,.msms-export-preview-bar{height:auto;min-height:0;flex-wrap:wrap;padding:9px}.msms-ultimate-doc-bar>strong{order:3;width:100%}.msms-ultimate-doc-tools{margin-left:auto}.msms-export-preview-bar>strong{width:100%}.msms-export-preview-bar>div{width:100%;justify-content:flex-end;flex-wrap:wrap}}
  `;document.head.appendChild(style);

  /* Prevent old interval-based modal close repair from hijacking Save/Close after our document viewer is open. */
  document.addEventListener('click',e=>{if(e.target.closest('#msms-ultimate-document-viewer,#msms-export-pdf-preview')){if(e.target.closest('#modal-save,#modal-cancel,#close-account')){e.preventDefault();e.stopImmediatePropagation()}}},true);
  window.__msmsUltimateFinalFixLoaded=true;
})();
