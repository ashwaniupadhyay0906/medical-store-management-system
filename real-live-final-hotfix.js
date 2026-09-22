/* Pragati Medical Store — final live-data hotfix
 * Keeps the existing UI/layout. Fixes only authoritative data flows:
 * returns, sold-item filters, invoice/return preview, and profile avatar sync.
 */
(function(){
  'use strict';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  async function api(url,options={}){const h=new Headers(options.headers||{});h.set('Accept','application/json');if(options.body!==undefined)h.set('Content-Type','application/json');const t=token();if(t)h.set('Authorization','Bearer '+t);const r=await fetch(url,{...options,headers:h,cache:'no-store'});const out=await r.json().catch(()=>({}));if(!r.ok)throw new Error(out.error||`Request failed (${r.status})`);return out}
  const notify=m=>window.notify?.(m);

  /* ---------- Sold Items: original UI, real filters ---------- */
  async function loadSold(){
    const q=new URLSearchParams();
    const get=id=>document.getElementById(id);
    const search=get('sold-search')?.value.trim()||'',from=get('sold-from')?.value||'',to=get('sold-to')?.value||'',payment=get('sold-payment')?.value||'',status=get('sold-status')?.value||'';
    if(from&&to&&from>to){notify('Date From cannot be later than Date To.');return}
    if(search)q.set('search',search);if(from)q.set('from',from);if(to)q.set('to',to);if(payment)q.set('payment',payment);if(status)q.set('status',status);q.set('page','1');q.set('limit','10');
    const out=await api('/api/sold-items?'+q.toString());
    const root=document.getElementById('content');
    if(!root)return;
    renderSoldItemsLive(out,{search,from,to,payment,status});
  }
  function renderSoldItemsLive(out,state){
    const root=document.getElementById('content');if(!root)return;
    const s=out.stats||{},rows=out.rows||[];
    const card=(icon,title,value,sub,kind)=>`<article class="msms-stat ${kind}"><span class="msms-stat-icon">${icon}</span><div><small>${esc(title)}</small><strong>${esc(value)}</strong><em>${esc(sub)}</em></div></article>`;
    const m=money;
    root.innerHTML=`<div class="msms-live-head"><div><h2>Sold Items</h2><p>Live item-wise sales register for bill tracking and insights.</p></div><div class="msms-head-actions"><button class="secondary" id="sold-export">⇩ Export</button></div></div>
      <div class="msms-stats">${card('🛒','Total Invoices',s.totalInvoices||0,'Filtered period','green')}${card('◉','Total Quantity Sold',s.totalQuantity||0,'Sold quantity','blue')}${card('₹','Total Sales Amount',m(s.totalSales),'Invoice totals','purple')}${card('▥','Average Invoice Value',m(s.averageInvoice),'Per invoice','orange')}${card('↩','Total Returns',s.totalReturns||0,'Invoices with returns','red')}</div>
      <div class="msms-filter"><input id="sold-search" placeholder="Search medicine, invoice or customer..." value="${esc(state.search)}"><label>Date From<input id="sold-from" type="date" value="${esc(state.from)}"></label><label>Date To<input id="sold-to" type="date" value="${esc(state.to)}"></label><select id="sold-payment"><option value="">All payment modes</option>${['Cash','UPI','Card','Credit'].map(x=>`<option value="${x}" ${state.payment===x?'selected':''}>${x}</option>`).join('')}</select><select id="sold-status"><option value="">All status</option><option value="Completed" ${!state.status||state.status==='Completed'?'selected':''}>Completed</option></select><button class="primary" id="sold-filter">⚱ Filter</button><button class="secondary" id="sold-reset">Reset</button></div>
      <div class="msms-panel"><div class="msms-table-wrap"><table class="msms-table"><thead><tr><th>INVOICE</th><th>DATE & TIME</th><th>CUSTOMER</th><th>MEDICINE</th><th>BATCH NO.</th><th>QTY</th><th>RATE</th><th>DISCOUNT</th><th>TAX</th><th>AMOUNT</th><th>PAYMENT</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>${rows.length?rows.map(r=>`<tr><td><strong class="linkish">${esc(r.invoice)}</strong><small>Sale item</small></td><td>${esc(r.date||'—')}</td><td><strong>${esc(r.customer)}</strong><small>${esc(r.mobile||'—')}</small></td><td><strong>${esc(r.medicine)}</strong><small>${esc(r.unit||'Unit')}</small></td><td>${esc(r.batchNo||'—')}</td><td>${Number(r.qty||0)}</td><td>${m(r.rate)}</td><td>${Number(r.discount||0)}%</td><td>${Number(r.tax||0)}%</td><td>${m(r.amount)}</td><td><span class="msms-chip ${String(r.payment||'').toLowerCase()}">${esc(r.payment)}</span></td><td><span class="msms-status success">Completed</span></td><td><button class="icon-action" data-sold-view="${Number(r.invoiceId||0)}" title="View invoice">◉</button><button class="icon-action" data-sold-print="${Number(r.invoiceId||0)}" title="Print invoice">⎙</button></td></tr>`).join(''):'<tr><td colspan="13"><div class="msms-empty"><strong>No sold items match the filters.</strong><span>Data is loaded from the live database.</span></div></td></tr>'}</tbody></table></div></div>`;
    bindSoldFilters();
  }

  function bindSoldFilters(){
    const btn=document.getElementById('sold-filter');if(!btn)return;
    btn.onclick=()=>loadSold().catch(e=>notify('Sold Items: '+e.message));
    document.getElementById('sold-reset')?.addEventListener('click',()=>setTimeout(()=>loadSold().catch(()=>{}),0));
    document.getElementById('sold-export')?.addEventListener('click',()=>{const rows=[['Invoice','Date','Customer','Medicine','Batch','Qty','Rate','Discount','Tax','Amount','Payment','Status']];document.querySelectorAll('.msms-table tbody tr').forEach(tr=>rows.push([...tr.querySelectorAll('td')].slice(0,12).map(x=>(x.innerText||'').replace(/\s+/g,' ').trim())));window.showUnifiedExportChooser?.(rows,'Sold Items')});
  }

  /* ---------- Live return reference ---------- */
  async function renderReturnReference(){
    const type=document.getElementById('return-type')?.value||'sale';
    const ref=document.getElementById('return-reference')?.value||'';
    const root=document.getElementById('multi-return-lines');
    if(!root||!ref)return;
    try{
      const out=await api('/api/returns/reference?type='+encodeURIComponent(type.toUpperCase())+'&reference='+encodeURIComponent(ref));
      const items=out.items||[];
      root.innerHTML=`<div class="return-lines-heading"><b>${type==='sale'?'Sold':'Purchased'} medicines in this reference</b><small>Select one or more medicines and enter return quantities.</small></div><div class="full-table"><table class="table"><thead><tr><th>RETURN</th><th>MEDICINE</th><th>BATCH</th><th>${type==='sale'?'SOLD':'BOUGHT'} QTY</th><th>RETURNED</th><th>AVAILABLE</th><th>RATE</th><th>RETURN QTY</th></tr></thead><tbody>${items.length?items.map((x,i)=>`<tr><td><input class="real-return-check" type="checkbox" data-index="${i}" ${x.available>0?'':'disabled'}></td><td><strong>${esc(x.name)}</strong></td><td>${esc(x.batch||'—')}</td><td>${x.originalQty}</td><td>${x.returnedQty}</td><td><strong>${x.available}</strong></td><td>${money(x.rate)}</td><td><input class="real-return-qty" data-index="${i}" type="number" min="1" max="${x.available}" value="${x.available>0?1:0}" ${x.available>0?'':'disabled'}></td></tr>`).join(''):'<tr><td colspan="8">No medicines found for this reference.</td></tr>'}</tbody></table></div>`;
      root.querySelectorAll('.real-return-check,.real-return-qty').forEach(el=>el.addEventListener('input',syncReturnSummary));
      root.querySelectorAll('.real-return-check').forEach(el=>el.addEventListener('change',syncReturnSummary));
      root.dataset.liveItems=JSON.stringify(items);
      const summary=document.getElementById('return-summary');if(summary){summary.dataset.previous=String(out.previousReturns||0);summary.dataset.original=String(out.originalAmount||0)}
      syncReturnSummary();
    }catch(e){root.innerHTML=`<div class="empty">${esc(e.message)}</div>`}
  }
  function selectedReturnItems(){
    const root=document.getElementById('multi-return-lines');if(!root)return [];
    let items=[];try{items=JSON.parse(root.dataset.liveItems||'[]')}catch{}
    return items.map((x,i)=>{const c=root.querySelector(`.real-return-check[data-index="${i}"]`),q=root.querySelector(`.real-return-qty[data-index="${i}"]`);const qty=Number(q?.value||0);return c?.checked&&qty>0?{...x,qty,quantity:qty,amount:qty*Number(x.rate||0)}:null}).filter(Boolean);
  }
  function syncReturnSummary(){
    const s=selectedReturnItems();const root=document.getElementById('return-summary');if(!root)return;const previous=Number(root.dataset.previous||0),original=Number(root.dataset.original||0),amount=s.reduce((a,x)=>a+Number(x.amount||0),0);root.innerHTML=`<div class="summary-line"><span>Selected items</span><span>${s.length}</span></div><div class="summary-line"><span>Return amount</span><span>− ${money(amount)}</span></div><div class="summary-line"><span>Previous returns</span><span>− ${money(previous)}</span></div><div class="summary-line total"><span>Revised amount</span><span>${money(Math.max(0,original-previous-amount))}</span></div>`;
  }
  async function bindReturnReference(){
    const type=document.getElementById('return-type'),ref=document.getElementById('return-reference');if(!type||!ref)return;
    if(type.dataset.realLiveReturn==='1')return;
    type.dataset.realLiveReturn='1';ref.dataset.realLiveReturn='1';
    const reload=()=>setTimeout(renderReturnReference,40);
    type.addEventListener('change',reload,true);ref.addEventListener('change',reload,true);
    await renderReturnReference();
  }

  async function generateLiveReturn(){
    const type=(document.getElementById('return-type')?.value||'sale').toUpperCase()==='PURCHASE'?'PURCHASE':'SALE';
    const reference=document.getElementById('return-reference')?.value||'';const root=document.getElementById('multi-return-lines');
    let items=[];try{items=JSON.parse(root?.dataset.liveItems||'[]')}catch{}
    const selected=items.map((x,i)=>{const c=root?.querySelector(`.real-return-check[data-index=\"${i}\"]`),q=root?.querySelector(`.real-return-qty[data-index=\"${i}\"]`);const qty=Number(q?.value||0);return c?.checked&&qty>0?{medicineId:x.medicineId,batchId:x.batchId||0,batch:x.batch,name:x.name,quantity:qty,rate:Number(x.rate||0),amount:qty*Number(x.rate||0),unit:x.unit||'Unit'}:null}).filter(Boolean);
    if(!reference||!selected.length){notify('Select a reference and at least one medicine.');return}
    const outRef=await api('/api/returns/reference?type='+type+'&reference='+encodeURIComponent(reference));
    const max=Number(outRef.originalAmount||0)-Number(outRef.previousReturns||0),amount=selected.reduce((a,x)=>a+x.amount,0);if(amount>max+0.005){notify(`Return amount cannot exceed remaining amount ${money(max)}`);return}
    let prefix=(type==='SALE'?window.currentUser?.salesReturnPrefix:window.currentUser?.purchaseReturnPrefix)|| (type==='SALE'?'SR':'PR');prefix=String(prefix).replace(/[^A-Za-z0-9]/g,'')|| (type==='SALE'?'SR':'PR');
    const body={type,returnNo:`${prefix}-000001`,reference,referenceId:Number(outRef.referenceId),stockAlreadyApplied:false,reason:document.getElementById('return-reason')?.value||'',items:selected};
    const saved=await api('/api/returns/durable',{method:'POST',body:JSON.stringify(body)});notify(`${type==='SALE'?'Sales':'Purchase'} return invoice ${saved.returnNo||body.returnNo} generated`);if(typeof window.render==='function')window.render('returns');
  }
  function bindLiveReturnButton(){
    const b=[...document.querySelectorAll('button')].find(x=>/generate return invoice/i.test(x.textContent||''));if(!b||b.dataset.realLiveBound==='1')return;
    const clone=b.cloneNode(true);clone.removeAttribute('onclick');clone.dataset.realLiveBound='1';b.replaceWith(clone);clone.addEventListener('click',e=>{e.preventDefault();generateLiveReturn().catch(err=>notify(err.message))});
  }

  /* ---------- Invoice / return actions: same tab, saved document ---------- */
  function overlay(title,markup,autoPrint){
    document.querySelector('.msms-final-document-overlay')?.remove();
    const d=document.createElement('div');d.className='msms-final-document-overlay';d.innerHTML=`<div class="msms-final-document-head"><strong>${esc(title)}</strong><div><button type="button" class="primary" data-doc-print>Print</button><button type="button" data-doc-close>Close</button></div></div><div class="msms-final-document-body">${markup}</div>`;document.body.appendChild(d);
    d.querySelector('[data-doc-close]').onclick=()=>d.remove();d.querySelector('[data-doc-print]').onclick=()=>printMarkup(markup);if(autoPrint)setTimeout(()=>printMarkup(markup),120);
  }
  function printMarkup(markup){const f=document.createElement('iframe');f.style.cssText='position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';document.body.appendChild(f);f.srcdoc=String(markup).replace('</head>','<style>@page{size:A4;margin:8mm}@media print{body{margin:0}}</style></head>');f.onload=()=>setTimeout(()=>{try{f.contentWindow.focus();f.contentWindow.print()}finally{setTimeout(()=>f.remove(),1500)}},150)}
  async function viewInvoice(id,print){
    try{const out=await api('/api/invoices/persistent?id='+id),sale=out.invoices?.[0];if(!sale)throw new Error('Original invoice was not found.');const markup=window.professionalInvoiceMarkup?.(sale)||window.invoiceMarkup?.(sale);if(!markup)throw new Error('Original invoice layout is unavailable.');overlay(`Invoice ${sale.invoice||''}`,markup,print)}catch(e){notify(e.message)}
  }
  async function viewReturn(id,print){
    try{const out=await api('/api/returns/invoice?id='+id),inv=out.invoice;if(!inv)throw new Error('Return invoice was not found.');const entry={returnNo:inv.returnNo,type:inv.type,reference:inv.reference,date:inv.date,time:'',reason:inv.reason,amount:inv.amount,originalAmount:inv.originalAmount,revisedAmount:inv.revisedAmount,customer:inv.type==='sale'?inv.party:'',supplier:inv.type==='purchase'?inv.party:'',items:(inv.items||[]).map(x=>({name:x.name,batch:x.batch,qty:x.qty,price:x.price,amount:x.amount}))};const markup=window.returnInvoiceMarkup?.(entry);if(!markup)throw new Error('Return invoice layout is unavailable.');overlay(`${inv.type==='sale'?'Sales':'Purchase'} Return ${inv.returnNo}`,markup,print)}catch(e){notify(e.message)}
  }
  function actionInterceptor(){
    document.addEventListener('click',e=>{const v=e.target.closest('[data-sold-view]'),p=e.target.closest('[data-sold-print]'),rv=e.target.closest('[data-return-view]'),rp=e.target.closest('[data-return-print]');if(v||p){e.preventDefault();e.stopImmediatePropagation();viewInvoice(Number((v||p).dataset.soldView||(v||p).dataset.soldPrint),Boolean(p));}else if(rv||rp){e.preventDefault();e.stopImmediatePropagation();viewReturn(Number((rv||rp).dataset.returnView||(rv||rp).dataset.returnPrint),Boolean(rp));}},true);
  }

  /* Profile photo is always refreshed from the DB, never from stale localStorage. */
  async function syncProfile(){const app=document.getElementById('app');if(!app || app.classList.contains('hidden'))return;try{const out=await api('/api/profile');if(out.user){let photo=String(out.user.profilePhoto||'');
      /* One-time migration for older releases: if the DB is empty but the old
       * account cache still contains a real /uploads/... path, ask the server to
       * make that existing file authoritative. Never migrate data URLs or unknown
       * paths, and never guess a random upload. */
      if(!photo){try{const legacy=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');const candidate=String(legacy.photo||'');if(/^\/uploads\/[A-Za-z0-9._-]+$/.test(candidate)){const saved=await api('/api/profile-photo',{method:'POST',body:JSON.stringify({fileUrl:candidate})});photo=String(saved.fileUrl||candidate)}}catch{}}
      window.currentUser={...(window.currentUser||{}),...out.user,photo};window.__MSMS_AUTH_USER={...(window.__MSMS_AUTH_USER||{}),...out.user,photo};window.MSMSProfileAvatar?.renderAll?.(true);window.updateUserUI?.()}}catch(e){console.warn('Final profile sync:',e.message)}}

  function injectStyle(){if(document.getElementById('msms-final-live-hotfix-style'))return;const s=document.createElement('style');s.id='msms-final-live-hotfix-style';s.textContent=`.msms-final-document-overlay{position:fixed;inset:0;z-index:99999;background:rgba(17,47,54,.45);padding:28px;overflow:auto}.msms-final-document-head{max-width:1120px;margin:0 auto;background:#fff;border-radius:12px 12px 0 0;padding:14px 18px;display:flex;justify-content:space-between;gap:12px;align-items:center;border-bottom:1px solid #d9e7e4}.msms-final-document-head button{margin-left:8px;padding:9px 14px;border:1px solid #d3e3df;border-radius:8px;background:#fff;font-weight:700;cursor:pointer}.msms-final-document-head .primary{background:#0a9e8c;color:#fff;border-color:#0a9e8c}.msms-final-document-body{max-width:1120px;margin:0 auto;background:#eef4f2;padding:20px;min-height:70vh}.msms-final-document-body .sheet{margin:0 auto;background:#fff}@media(max-width:700px){.msms-final-document-overlay{padding:8px}.msms-final-document-head{padding:10px}.msms-final-document-body{padding:8px}}`;document.head.appendChild(s)}

  function hook(){
    injectStyle();actionInterceptor();
    const base=window.render;if(typeof base==='function'&&!window.__realLiveFinalHook){window.__realLiveFinalHook=true;window.render=function(page='dashboard'){const out=base.apply(this,arguments);if(page==='sold-items')setTimeout(()=>loadSold().catch(()=>{}),120);return out}}
    setTimeout(()=>{bindSoldFilters();syncProfile();if(typeof window.currentPageName==='function'&&window.currentPageName()==='sold-items')loadSold().catch(()=>{})},250);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',hook,{once:true});else hook();
})();
