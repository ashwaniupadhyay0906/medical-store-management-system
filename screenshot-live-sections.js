/* Pragati Medical Store — screenshot-aligned live sections.
 * Database/API are authoritative. UI only renders and triggers real actions.
 */
(function(){
  'use strict';
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  const api=async(url,options={})=>{const r=await fetch(url,{...options,headers:{Accept:'application/json','Content-Type':'application/json',...(options.headers||{})},cache:'no-store'});const out=await r.json().catch(()=>({}));if(!r.ok)throw new Error(out.error||`Request failed (${r.status})`);return out};
  const notifySafe=m=>typeof window.notify==='function'?window.notify(m):alert(m);
  const fmtDate=v=>{const d=new Date(String(v||''));return Number.isNaN(d.getTime())?String(v||'—'):d.toLocaleDateString('en-GB')};
  const fmtDateTime=v=>{const d=new Date(String(v||''));return Number.isNaN(d.getTime())?String(v||'—'):d.toLocaleDateString('en-GB')+' '+d.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})};
  const initials=name=>String(name||'A').trim().split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase()||'A';

  const pageMeta={
    'sold-items':['Sales & Billing','Sold Items'],
    customers:['Customers','Customer accounts & purchase history'],
    suppliers:['Suppliers','Supplier contacts & balances'],
    'sales-dues':['Accounts','Sales dues payment'],
    'purchase-dues':['Accounts','Purchase dues payment'],
    trash:['Trash','Deleted records retained for 30 days']
  };
  Object.keys(pageMeta).forEach(k=>{try{if(typeof navInfo!=='undefined')navInfo[k]=pageMeta[k]}catch{}});

  function card(icon,title,value,sub,kind='green'){
    return `<article class="msms-stat ${kind}"><span class="msms-stat-icon">${icon}</span><div><small>${esc(title)}</small><strong>${esc(value)}</strong><em>${esc(sub)}</em></div></article>`;
  }
  function pageHead(title,desc,actions=''){
    return `<div class="msms-live-head"><div><h2>${esc(title)}</h2><p>${esc(desc)}</p></div><div class="msms-head-actions">${actions}</div></div>`;
  }
  function empty(msg='No records found.') { return `<div class="msms-empty"><strong>${esc(msg)}</strong><span>Data is loaded from the live database.</span></div>`; }
  function pager(page,pages,total,label,fn){
    const buttons=[];
    buttons.push(`<button ${page<=1?'disabled':''} data-live-page="${page-1}">‹</button>`);
    const start=Math.max(1,Math.min(page-2,Math.max(1,pages-4)));
    const end=Math.min(pages,start+4);
    for(let i=start;i<=end;i++)buttons.push(`<button class="${i===page?'active':''}" data-live-page="${i}">${i}</button>`);
    if(end<pages)buttons.push(`<span>…</span><button data-live-page="${pages}">${pages}</button>`);
    buttons.push(`<button ${page>=pages?'disabled':''} data-live-page="${page+1}">›</button>`);
    return `<div class="msms-pager"><span>Showing ${label} of ${total} results</span><div>${buttons.join('')}<select data-live-limit><option value="10">10 / page</option><option value="25">25 / page</option><option value="50">50 / page</option></select></div></div>`;
  }

  /* ---------- Sold Items ---------- */
  const soldState={page:1,limit:10,search:'',from:'',to:'',customer:'',payment:'',status:'',payload:null};
  async function soldLoad(){
    const qs=new URLSearchParams({page:soldState.page,limit:soldState.limit});
    ['search','from','to','customer','payment','status'].forEach(k=>{if(soldState[k])qs.set(k,soldState[k])});
    const out=await api('/api/sold-items?'+qs.toString());soldState.payload=out;drawSold(out);
  }
  function drawSold(out){
    const s=out.stats||{},rows=out.rows||[],customers=[...new Set(rows.map(x=>x.customer).filter(Boolean))];
    const root=document.getElementById('content');if(!root)return;
    root.innerHTML=pageHead('Sold Items','Live item-wise sales register for bill tracking and insights.',
      `<button class="secondary" id="sold-export">⇩ Export</button>`)+
      `<div class="msms-stats">${card('🛒','Total Invoices',s.totalInvoices||0,'Filtered period','green')}${card('◉','Total Quantity Sold',s.totalQuantity||0,'Net after returns','blue')}${card('₹','Total Sales Amount',money(s.totalSales),'Net sales','purple')}${card('▥','Average Invoice Value',money(s.averageInvoice),'Per invoice','orange')}${card('↩','Total Returns',s.totalReturns||0,'Returned invoices','red')}</div>
      <div class="msms-filter"><input id="sold-search" placeholder="Search medicine, invoice or customer..." value="${esc(soldState.search)}"><label>Date From<input id="sold-from" type="date" value="${esc(soldState.from)}"></label><label>Date To<input id="sold-to" type="date" value="${esc(soldState.to)}"></label><select id="sold-payment"><option value="">All payment modes</option>${['Cash','UPI','Card','Credit'].map(x=>`<option ${soldState.payment===x?'selected':''}>${x}</option>`).join('')}</select><select id="sold-status"><option value="">All status</option><option ${soldState.status==='Completed'?'selected':''}>Completed</option><option ${soldState.status==='Returned'?'selected':''}>Returned</option></select><button class="primary" id="sold-filter">⚱ Filter</button><button class="secondary" id="sold-reset">Reset</button></div>
      <div class="msms-panel"><div class="msms-table-wrap"><table class="msms-table"><thead><tr><th>INVOICE</th><th>DATE & TIME</th><th>CUSTOMER</th><th>MEDICINE</th><th>BATCH NO.</th><th>QTY</th><th>RATE</th><th>DISCOUNT</th><th>TAX</th><th>AMOUNT</th><th>PAYMENT</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>${rows.length?rows.map(r=>`<tr><td><strong class="linkish">${esc(r.invoice)}</strong><small>${r.qty<0?'Return':'Sale item'}</small></td><td>${fmtDateTime(r.date)}</td><td><strong>${esc(r.customer)}</strong><small>${esc(r.mobile||'—')}</small></td><td><strong>${esc(r.medicine)}</strong><small>${esc(r.unit||'Unit')}</small></td><td>${esc(r.batchNo||'—')}</td><td class="${r.qty<0?'negative':''}">${r.qty}</td><td>${money(r.rate)}</td><td>${r.discount}%</td><td>${r.tax}%</td><td class="${r.amount<0?'negative':''}">${money(r.amount)}</td><td><span class="msms-chip ${String(r.payment).toLowerCase()}" title="Payment status: ${esc(r.paymentStatus||'—')}">${esc(r.payment)}</span></td><td><span class="msms-status ${r.status==='Returned'?'danger':'success'}" title="Invoice payment status: ${esc(r.paymentStatus||'—')}">${esc(r.status)}</span></td><td><button class="icon-action" data-sold-view="${r.invoiceId}" title="View invoice">◉</button><button class="icon-action" data-sold-print="${r.invoiceId}" title="Print invoice">⎙</button></td></tr>`).join(''):'<tr><td colspan="13">'+empty('No sold items match the filters.')+'</td></tr>'}</tbody></table></div>${pager(out.page,out.pages,rows.length?out.total:0,`${((out.page-1)*out.limit)+1}–${Math.min(out.page*out.limit,out.total)}`,null)}</div>`;
    bindSold();
  }
  function bindSold(){
    const filter=()=>{soldState.search=document.getElementById('sold-search')?.value.trim()||'';soldState.from=document.getElementById('sold-from')?.value||'';soldState.to=document.getElementById('sold-to')?.value||'';soldState.payment=document.getElementById('sold-payment')?.value||'';soldState.status=document.getElementById('sold-status')?.value||'';if(soldState.from&&soldState.to&&soldState.from>soldState.to){notifySafe('Date From cannot be later than Date To.');return}soldState.page=1;soldLoad().catch(e=>notifySafe('Sold Items: '+e.message))};
    document.getElementById('sold-filter')?.addEventListener('click',filter);
    document.getElementById('sold-reset')?.addEventListener('click',()=>{Object.assign(soldState,{page:1,search:'',from:'',to:'',payment:'',status:''});soldLoad().catch(()=>{})});
    document.getElementById('sold-export')?.addEventListener('click',()=>{const rows=[['Invoice','Date','Customer','Medicine','Batch','Qty','Rate','Discount','Tax','Amount','Payment','Status'],...(soldState.payload?.rows||[]).map(r=>[r.invoice,r.date,r.customer,r.medicine,r.batchNo,r.qty,r.rate,r.discount,r.tax,r.amount,r.payment,r.status])];window.showUnifiedExportChooser?.(rows,'Sold Items')});
    document.querySelectorAll('[data-live-page]').forEach(b=>b.addEventListener('click',()=>{soldState.page=Number(b.dataset.livePage);soldLoad().catch(()=>{})}));
    document.querySelectorAll('[data-live-limit]').forEach(s=>s.addEventListener('change',()=>{soldState.limit=Number(s.value);soldState.page=1;soldLoad().catch(()=>{})}));
    document.querySelectorAll('[data-sold-view]').forEach(b=>b.addEventListener('click',()=>showInvoiceQuick(Number(b.dataset.soldView),false)));
    document.querySelectorAll('[data-sold-print]').forEach(b=>b.addEventListener('click',()=>showInvoiceQuick(Number(b.dataset.soldPrint),true)));
  }
  async function showInvoiceQuick(id,print){
    const out=await api(`/api/dashboard-summary`);
    const inv=(out.invoices||[]).find(x=>Number(x.id)===id)||null;
    const row=(soldState.payload?.rows||[]).find(x=>Number(x.invoiceId)===id);
    modal('Invoice details','Live invoice record from the database.',`<div class="msms-detail-box"><h3>${esc(inv?.invoiceNo||row?.invoice||'Invoice')}</h3><p>${esc(inv?.customer||row?.customer||'Walk-in Customer')}</p><div class="msms-detail-grid"><span>Total<strong>${money(inv?.amount||0)}</strong></span><span>Paid<strong>${money(inv?.paid||0)}</strong></span><span>Balance<strong>${money(inv?.balance||0)}</strong></span><span>Payment<strong>${esc(inv?.paymentMode||row?.payment||'')}</strong></span></div><button class="primary" id="quick-print-invoice">⎙ Print invoice</button></div>`,'Close');
    document.getElementById('quick-print-invoice')?.addEventListener('click',()=>{window.print();});
    if(print)setTimeout(()=>window.print(),150);
  }

  /* ---------- Customers / Suppliers ---------- */
  const entityState={customers:{records:[],selected:null,search:'',page:1},suppliers:{records:[],selected:null,search:'',page:1}};
  async function loadEntities(type){
    if(type==='suppliers'&&typeof window.repairSupplierReferences==='function')await window.repairSupplierReferences();
    const [out,sum]=await Promise.all([api(`/api/entities?type=${type}`),api(`/api/entity-summary?type=${type}`)]);entityState[type].records=out.records||[];entityState[type].summary=sum.summary||{};drawEntity(type);
  }
  async function entityDetail(type,id){
    const out=await api(`/api/entity-detail?type=${type==='customers'?'customer':'supplier'}&id=${id}`);entityState[type].selected=out;drawEntity(type);
  }
  function entityStats(type,records){
    const selected=entityState[type].selected?.summary;
    if(selected)return selected;
    return entityState[type].summary||{total:records.length,outstanding:0,totalPurchase:0,credit:0};
  }
  function drawEntity(type){
    const isCustomer=type==='customers',st=entityState[type],q=st.search.toLowerCase();
    const rows=st.records.filter(r=>`${r.name} ${r.mobile} ${r.city} ${isCustomer?r.customerId:r.supplierId}`.toLowerCase().includes(q));
    const pageRows=rows.slice((st.page-1)*10,st.page*10),summary=entityStats(type,st.records);
    const creditCount=rows.filter(r=>isCustomer&&String(r.customerType).toLowerCase()==='credit').length;
    const root=document.getElementById('content');if(!root)return;
    root.innerHTML=pageHead(isCustomer?'Customers':'Suppliers',isCustomer?'Manage all your customers and their purchase history.':'Manage all your suppliers and purchase history.',`<button class="primary" id="entity-add">＋ Add ${isCustomer?'Customer':'Supplier'}</button><button class="secondary" id="entity-export">⇩ Export</button>`)+
      `<div class="msms-stats">${card('👥',isCustomer?'Total Customers':'Total Suppliers',summary.total||st.records.length,'All time','green')}${card('＋',isCustomer?'New This Month':'Active Suppliers',isCustomer?(summary.fresh||0):(summary.active||0),'Live database','blue')}${card('▣',isCustomer?'Total Sales (Receivable)':'Total Purchase',money(summary.totalPurchase),'Live database','purple')}${card('₹','Outstanding Amount',money(summary.outstanding),'Live balance','orange')}${card('▤',isCustomer?'Customers on Credit':'Suppliers on Credit',summary.credit||creditCount,'Active','red')}</div>
      <div class="msms-filter"><input id="entity-search" placeholder="Search ${isCustomer?'customer name, mobile or address':'supplier name, mobile or address'}..." value="${esc(st.search)}"><select id="entity-type-filter"><option>All Types</option></select><select id="entity-city-filter"><option>All Cities</option>${[...new Set(st.records.map(r=>r.city).filter(Boolean))].map(c=>`<option>${esc(c)}</option>`).join('')}</select><button class="secondary" id="entity-clear">Reset</button></div>
      <div class="msms-two-col"><div class="msms-panel"><div class="msms-bulk"><label><input type="checkbox" id="entity-all"> Select all</label><button class="danger" id="entity-delete">Delete</button><button class="secondary" id="entity-export2">⇩ Export</button></div><div class="msms-table-wrap"><table class="msms-table"><thead><tr><th></th><th>${isCustomer?'CUSTOMER ID':'SUPPLIER ID'}</th><th>${isCustomer?'CUSTOMER NAME':'SUPPLIER NAME'}</th><th>MOBILE</th><th>${isCustomer?'TYPE':'EMAIL'}</th><th>CITY</th><th>OUTSTANDING</th><th>${isCustomer?'TOTAL PURCHASE':'LAST PURCHASE'}</th><th>ACTION</th></tr></thead><tbody>${pageRows.length?pageRows.map(r=>{const sel=st.selected?.entity?.id===r.id;return `<tr><td><input type="checkbox" data-entity-check="${r.id}"></td><td>${esc(isCustomer?r.customerId:r.supplierId)}</td><td><strong>${esc(r.name)}</strong></td><td>${esc(r.mobile||'—')}</td><td>${esc(isCustomer?r.customerType||'Retail':r.email||'—')}</td><td>${esc(r.city||'—')}</td><td>${Number(r.outstanding||0)>0?`<strong class="negative">${money(r.outstanding)}</strong>`:money(0)}</td><td>${isCustomer?money(r.totalPurchase||0):(fmtDate(r.lastPurchase)||'—')}</td><td><button class="icon-action" data-entity-view="${r.id}">◉</button><button class="icon-action" data-entity-edit="${r.id}">✎</button></td></tr>`}).join(''):'<tr><td colspan="9">'+empty()+'</td></tr>'}</tbody></table></div><div class="msms-pager"><span>Showing ${pageRows.length?((st.page-1)*10+1):0} to ${Math.min(st.page*10,rows.length)} of ${rows.length} results</span><div><button ${st.page<=1?'disabled':''} data-entity-page="${st.page-1}">‹</button><button class="active">${st.page}</button><button ${st.page*10>=rows.length?'disabled':''} data-entity-page="${st.page+1}">›</button></div></div></div>${entitySide(type)}</div>`;
    bindEntity(type);
  }
  function entitySide(type){
    const d=entityState[type].selected;if(!d)return `<aside class="msms-side"><div class="msms-side-empty">Select a record to view details.</div></aside>`;
    const e=d.entity,s=d.summary||{};
    return `<aside class="msms-side"><div class="msms-side-head"><h3>${type==='customers'?'Customer':'Supplier'} Details</h3><button id="entity-close">×</button></div><div class="msms-profile"><span>${initials(e.name)}</span><div><strong>${esc(e.name)}</strong><small>${esc(type==='customers'?e.customerId:e.supplierId)}</small></div></div><div class="msms-actions"><button id="entity-edit-side">✎ Edit</button><button id="entity-payment-side">${type==='customers'?'₹ Payment':'₹ Payment'}</button><button id="entity-more-side">… More</button></div><h4>Contact Information</h4><p>☎ ${esc(e.mobile||'Not provided')}</p><p>✉ ${esc(e.email||'Not provided')}</p><p>⌖ ${esc([e.address,e.city,e.state,e.pin].filter(Boolean).join(', ')||'Not provided')}</p><h4>Summary</h4><div class="msms-mini-grid"><span>Total Purchase<strong>${money(s.totalPurchase)}</strong></span><span>Outstanding<strong class="${s.outstanding>0?'negative':''}">${money(s.outstanding)}</strong></span><span>${type==='customers'?'Total Invoices':'Total Orders'}<strong>${s.invoices||s.orders||0}</strong></span><span>Last Purchase<strong>${fmtDate(s.lastPurchase)||'—'}</strong></span></div><h4>Recent Transactions</h4><div class="msms-recent">${(d.transactions||[]).slice(0,5).map(x=>`<div><span>${esc(type==='customers'?x.invoice:x.orderNo)}</span><small>${fmtDate(x.date)}</small><b>${money(x.total)}</b><em>${x.balance>0?'Due':'Paid'}</em></div>`).join('')||'<p>No transactions.</p>'}</div></aside>`;
  }
  function bindEntity(type){
    const isCustomer=type==='customers',st=entityState[type];
    document.getElementById('entity-search')?.addEventListener('input',e=>{st.search=e.target.value;st.page=1;drawEntity(type)});
    document.getElementById('entity-clear')?.addEventListener('click',()=>{st.search='';st.page=1;drawEntity(type)});
    document.getElementById('entity-add')?.addEventListener('click',()=>entityForm(type,null));
    document.getElementById('entity-export')?.addEventListener('click',()=>exportEntity(type));
    document.getElementById('entity-export2')?.addEventListener('click',()=>exportEntity(type));
    document.getElementById('entity-close')?.addEventListener('click',()=>{st.selected=null;drawEntity(type)});
    document.querySelectorAll('[data-entity-view]').forEach(b=>b.addEventListener('click',()=>entityDetail(type,Number(b.dataset.entityView)).catch(e=>notifySafe(e.message))));
    document.querySelectorAll('[data-entity-edit]').forEach(b=>b.addEventListener('click',()=>{const r=st.records.find(x=>x.id===Number(b.dataset.entityEdit));if(r)entityForm(type,r)}));
    document.getElementById('entity-edit-side')?.addEventListener('click',()=>{const r=st.records.find(x=>x.id===st.selected?.entity?.id);if(r)entityForm(type,r)});
    document.querySelectorAll('[data-entity-page]').forEach(b=>b.addEventListener('click',()=>{st.page=Number(b.dataset.entityPage);drawEntity(type)}));
    document.getElementById('entity-all')?.addEventListener('change',e=>document.querySelectorAll('[data-entity-check]').forEach(c=>c.checked=e.target.checked));
    document.getElementById('entity-delete')?.addEventListener('click',async()=>{const ids=[...document.querySelectorAll('[data-entity-check]:checked')].map(x=>Number(x.dataset.entityCheck));if(!ids.length)return notifySafe('Select at least one record.');if(!confirm(`Move ${ids.length} record(s) to Trash?`))return;try{await api('/api/catalog/trash-delete',{method:'POST',body:JSON.stringify({type:isCustomer?'CUSTOMER':'SUPPLIER',ids})});st.selected=null;await loadEntities(type);notifySafe('Selected records moved to Trash.')}catch(e){notifySafe(e.message)}});
  }
  function exportEntity(type){const rs=entityState[type].records;window.showUnifiedExportChooser?.([[type==='customers'?'Customer ID':'Supplier ID','Name','Mobile','Email','City'],...rs.map(r=>[type==='customers'?r.customerId:r.supplierId,r.name,r.mobile,r.email,r.city])],type==='customers'?'Customers':'Suppliers')}
  function entityForm(type,record){
    const isCustomer=type==='customers',r=record||{};
    modal(`${record?'Edit':'Add'} ${isCustomer?'Customer':'Supplier'}`,`Save changes directly to the MySQL database.`, `<div class="form-grid"><label>Name<input id="live-ent-name" value="${esc(r.name||'')}"></label><label>Mobile<input id="live-ent-mobile" value="${esc(r.mobile||'')}"></label><label>Email<input id="live-ent-email" type="email" value="${esc(r.email||'')}"></label><label>City<input id="live-ent-city" value="${esc(r.city||'')}"></label><label>State<input id="live-ent-state" value="${esc(r.state||'')}"></label><label>PIN<input id="live-ent-pin" value="${esc(r.pin||'')}"></label>${isCustomer?`<label>Customer Type<select id="live-ent-type"><option ${r.customerType==='Retail'?'selected':''}>Retail</option><option ${r.customerType==='Credit'?'selected':''}>Credit</option></select></label><label>Doctor<input id="live-ent-doctor" value="${esc(r.doctor||'')}"></label>`:`<label>GSTIN<input id="live-ent-gstin" value="${esc(r.gstin||'')}"></label><label>Supplier Invoice<input id="live-ent-invoice" value="${esc(r.supplierInvoice||'')}"></label><label>Payment Mode<input id="live-ent-payment" value="${esc(r.paymentMode||'Credit')}"></label>`}<label style="grid-column:1/-1">Address<textarea id="live-ent-address">${esc(r.address||'')}</textarea></label></div>`,'Save changes');
    document.getElementById('modal-save').onclick=async()=>{const name=document.getElementById('live-ent-name').value.trim();if(!name)return notifySafe('Name is required.');const item={...(record||{}),name,mobile:document.getElementById('live-ent-mobile').value.trim(),email:document.getElementById('live-ent-email').value.trim(),city:document.getElementById('live-ent-city').value.trim(),state:document.getElementById('live-ent-state').value.trim(),pin:document.getElementById('live-ent-pin').value.trim(),address:document.getElementById('live-ent-address').value.trim()};if(isCustomer){item.customerType=document.getElementById('live-ent-type').value;item.doctor=document.getElementById('live-ent-doctor').value.trim()}else{item.gstin=document.getElementById('live-ent-gstin').value.trim();item.supplierInvoice=document.getElementById('live-ent-invoice').value.trim();item.paymentMode=document.getElementById('live-ent-payment').value.trim()||'Credit'};try{await api('/api/entities',{method:'PUT',body:JSON.stringify({type,records:[item]})});document.getElementById('account-modal')?.classList.add('hidden');st.selected=null;await loadEntities(type);notifySafe(`${isCustomer?'Customer':'Supplier'} saved successfully.`)}catch(e){notifySafe(e.message)}};
  }

  /* ---------- Dues ---------- */
  const dueState={sale:{rows:[],selected:null,selectedRefs:new Set(),search:'',page:1},purchase:{rows:[],selected:null,selectedRefs:new Set(),search:'',page:1}};
  async function loadDues(type){
    if(type==='purchase'&&typeof window.repairSupplierReferences==='function')await window.repairSupplierReferences();
    const out=await api(`/api/due-summary?type=${type}`);
    dueState[type].rows=(out.records||[]).filter(r=>Number(r.balance||0)>0);drawDue(type);
  }
  function dueAge(date){const d=new Date(String(date||''));if(Number.isNaN(d.getTime()))return 0;return Math.max(0,Math.floor((Date.now()-d.getTime())/86400000))}
  function drawDue(type){
    const sale=type==='sale',st=dueState[type],q=st.search.toLowerCase(),rows=st.rows.filter(r=>`${r.reference||r.invoice||r.orderNo||''} ${r.party||r.customer||r.supplier||''}`.toLowerCase().includes(q));
    const pageRows=rows.slice((st.page-1)*10,st.page*10),total=rows.reduce((s,r)=>s+Number(r.balance||0),0),overdue=rows.filter(r=>dueAge(r.date)>7).reduce((s,r)=>s+Number(r.balance||0),0),week=rows.filter(r=>dueAge(r.date)<=7).reduce((s,r)=>s+Number(r.balance||0),0);
    const parties=new Set(rows.map(r=>r.party||r.customer||r.supplier).filter(Boolean));
    const selected=st.selected?.record;
    const root=document.getElementById('content');if(!root)return;
    root.innerHTML=pageHead(sale?'Sales dues payment':'Purchase dues payment',sale?'Customer invoice balances from saved sales.':'Supplier balances from saved purchase orders.')+
      `<div class="msms-stats">${card('▱','Total Outstanding',money(total),`${rows.length} ${sale?'invoices':'orders'}`,'green')}${card('◫','Overdue Amount',money(overdue),'Older than 7 days','blue')}${card('▣','Due This Week',money(week),'Open balances','orange')}${card('◷','Due This Month',money(total),'Live database','purple')}${card('👤',sale?'Customers With Dues':'Suppliers With Dues',parties.size,'Active','red')}</div>
      <div class="msms-filter"><input id="due-search-live" placeholder="Search ${sale?'invoice or customer':'order or supplier'}..." value="${esc(st.search)}"><button class="primary" id="due-filter-live">⚱ Filter</button><button class="secondary" id="due-reset-live">Reset</button></div>
      <div class="msms-two-col"><div class="msms-panel"><div class="msms-bulk"><label><input type="checkbox"> Select all</label>${sale?'<button class="secondary" id="due-reminder">↗ Send Reminder</button>':''}<button class="secondary" id="due-export">⇩ Export</button></div><div class="msms-table-wrap"><table class="msms-table"><thead><tr><th></th><th>${sale?'INVOICE NO.':'ORDER NO.'}</th><th>DATE</th><th>${sale?'CUSTOMER':'SUPPLIER'}</th><th>AGE</th><th>TOTAL</th><th>PAID</th><th>OUTSTANDING</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>${pageRows.length?pageRows.map(r=>{const ref=r.reference||r.invoice||r.orderNo,party=r.party||r.customer||r.supplier,age=dueAge(r.date),bal=Number(r.balance||0);return `<tr data-due-ref="${esc(ref)}"><td><input type="checkbox" data-due-select="${esc(r.id)}" ${st.selectedRefs.has(String(r.id))?'checked':''}></td><td><strong class="linkish">${esc(ref)}</strong></td><td>${fmtDate(r.date)}</td><td><strong>${esc(party)}</strong></td><td class="${age>7?'negative':''}">${age} Days</td><td>${money(r.total)}</td><td>${money(r.paid)}</td><td class="negative">${money(bal)}</td><td><span class="msms-status ${age>7?'danger':'warning'}">${age>7?'Overdue':'Due'}</span></td><td><button class="icon-action" data-due-view="${r.id}">◉</button><button class="icon-action" data-due-pay="${r.id}">₹</button><button class="icon-action" data-due-more="${r.id}">⋮</button></td></tr>`}).join(''):'<tr><td colspan="10">'+empty('No outstanding dues found.')+'</td></tr>'}</tbody></table></div><div class="msms-pager"><span>Showing ${pageRows.length?((st.page-1)*10+1):0} to ${Math.min(st.page*10,rows.length)} of ${rows.length} results</span><div><button ${st.page<=1?'disabled':''} data-due-page="${st.page-1}">‹</button><button class="active">${st.page}</button><button ${st.page*10>=rows.length?'disabled':''} data-due-page="${st.page+1}">›</button></div></div></div>${dueSide(type,selected)}</div>`;
    bindDue(type);
  }
  function dueSide(type,r){
    if(!r)return `<aside class="msms-side"><div class="msms-side-empty">Select an invoice/order to view details.</div></aside>`;
    const sale=type==='sale',ref=r.reference||r.invoice||r.orderNo,party=r.party||r.customer||r.supplier;
    return `<aside class="msms-side"><div class="msms-side-head"><h3>${sale?'Invoice':'Order'} Details</h3><button id="due-close">×</button></div><div class="msms-profile"><span>${initials(party)}</span><div><strong>${esc(ref)}</strong><small>${esc(party)}</small></div></div><div class="msms-mini-grid"><span>Date<strong>${fmtDate(r.date)}</strong></span><span>Age<strong>${dueAge(r.date)} Days</strong></span><span>Total<strong>${money(r.total)}</strong></span><span>Paid<strong>${money(r.paid)}</strong></span><span>Outstanding<strong class="negative">${money(r.balance)}</strong></span><span>Status<strong>${dueAge(r.date)>7?'Overdue':'Due'}</strong></span></div><h4>Actions</h4><button class="primary wide" id="due-pay-side">₹ ${sale?'Receive Payment':'Pay Supplier'}</button><button class="secondary wide" id="due-open-side">◉ View ${sale?'Original Invoice':'Original Purchase Order'}</button><button class="secondary wide" id="due-history-side">Payment History</button>${sale?'<button class="secondary wide" id="due-reminder-side">↗ Send Reminder (SMS/WhatsApp)</button>':''}</aside>`;
  }
  function bindDue(type){
    const st=dueState[type],sale=type==='sale';
    document.getElementById('due-search-live')?.addEventListener('input',e=>{st.search=e.target.value;st.page=1;drawDue(type)});
    document.getElementById('due-reset-live')?.addEventListener('click',()=>{st.search='';st.page=1;drawDue(type)});
    document.getElementById('due-filter-live')?.addEventListener('click',()=>{st.search=document.getElementById('due-search-live')?.value||'';st.page=1;drawDue(type)});
    document.querySelectorAll('[data-due-page]').forEach(b=>b.addEventListener('click',()=>{st.page=Number(b.dataset.duePage);drawDue(type)}));
    /* Authoritative dues selection: keep checkbox UI, selected invoice and reminder ref synchronized. */
    const rowCheckboxes=[...document.querySelectorAll('.msms-table tbody tr input[data-due-select]')];
    rowCheckboxes.forEach(cb=>{
      const tr=cb.closest('tr'), id=String(cb.dataset.dueSelect||''), ref=String(tr?.dataset.dueRef||'').trim();
      const row=st.rows.find(x=>String(x.id)===id);
      if(!row||!ref)return;
      cb.checked=st.selectedRefs.has(id);
      /* pointerdown happens before document-level click handlers, so the reminder
         handler always sees the invoice the user is actually selecting. */
      cb.addEventListener('pointerdown',()=>{
        if(cb.checked){
          st.selected={record:row};
          window.__MSMS_DUE_SELECTED_REF__=ref;
        }else{
          st.selected={record:row};
          window.__MSMS_DUE_SELECTED_REF__=ref;
        }
      });
      cb.addEventListener('change',()=>{
        if(cb.checked){
          st.selectedRefs.add(id);
          st.selected={record:row};
          window.__MSMS_DUE_SELECTED_REF__=ref;
        }else{
          st.selectedRefs.delete(id);
          if(String(window.__MSMS_DUE_SELECTED_REF__||'')===ref)window.__MSMS_DUE_SELECTED_REF__='';
          if(Number(st.selected?.record?.id)===Number(row.id)){
            const nextId=[...st.selectedRefs][0];
            const next=st.rows.find(x=>String(x.id)===String(nextId));
            st.selected=next?{record:next}:null;
            window.__MSMS_DUE_SELECTED_REF__=next?String(next.reference||next.invoice||next.orderNo||''):'';
          }
        }
        drawDue(type);
      });
    });
    const selectAll=document.querySelector('.msms-bulk input[type=checkbox]');
    if(selectAll){
      const checks=[...document.querySelectorAll('.msms-table tbody tr input[data-due-select]')];
      selectAll.checked=checks.length>0&&checks.every(x=>x.checked);
      selectAll.indeterminate=checks.some(x=>x.checked)&&!selectAll.checked;
      selectAll.addEventListener('pointerdown',()=>{
        const first=checks[0], row=first?st.rows.find(x=>String(x.id)===String(first.dataset.dueSelect||'')):null;
        if(row){window.__MSMS_DUE_SELECTED_REF__=String(row.reference||row.invoice||row.orderNo||'');st.selected={record:row};}
      });
      selectAll.addEventListener('change',()=>{
        if(selectAll.checked){
          checks.forEach(cb=>st.selectedRefs.add(String(cb.dataset.dueSelect||'')));
          const first=checks[0],row=first?st.rows.find(x=>String(x.id)===String(first.dataset.dueSelect||'')):null;
          if(row){st.selected={record:row};window.__MSMS_DUE_SELECTED_REF__=String(row.reference||row.invoice||row.orderNo||'');}
        }else{
          checks.forEach(cb=>st.selectedRefs.delete(String(cb.dataset.dueSelect||'')));
          st.selected=null;
          window.__MSMS_DUE_SELECTED_REF__='';
        }
        drawDue(type);
      });
    }
    document.querySelectorAll('[data-due-view]').forEach(b=>b.addEventListener('click',()=>{st.selected={record:st.rows.find(x=>Number(x.id)===Number(b.dataset.dueView))};window.__MSMS_DUE_SELECTED_REF__=String(b.closest('tr')?.querySelector('.linkish')?.textContent||'').trim();drawDue(type)}));
    document.querySelectorAll('[data-due-more]').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();const r=st.rows.find(x=>Number(x.id)===Number(b.dataset.dueMore));if(!r)return;const old=document.getElementById('msms-due-more-menu');old?.remove();const m=document.createElement('div');m.id='msms-due-more-menu';m.style.cssText='position:fixed;z-index:9999;background:#fff;border:1px solid #dce7e7;border-radius:10px;box-shadow:0 12px 30px #17394024;padding:6px;min-width:190px';m.innerHTML=`<button type="button" data-m="details">View Details</button><button type="button" data-m="original">View Original ${sale?'Invoice':'Purchase Order'}</button><button type="button" data-m="history">Payment History</button>`;document.body.appendChild(m);const rect=b.getBoundingClientRect();m.style.left=Math.max(8,rect.right-195)+'px';m.style.top=(rect.bottom+5)+'px';const close=ev=>{if(!m.contains(ev.target)&&ev.target!==b){m.remove();document.removeEventListener('click',close)}};document.addEventListener('click',close);m.onclick=ev=>{const a=ev.target.closest('[data-m]');if(!a)return;st.selected={record:r};if(a.dataset.m==='details')drawDue(type);else if(a.dataset.m==='original')document.getElementById('due-open-side')?.click();else document.getElementById('due-history-side')?.click();m.remove();document.removeEventListener('click',close)}}));
    document.querySelectorAll('[data-due-pay]').forEach(b=>b.addEventListener('click',()=>{const r=st.rows.find(x=>Number(x.id)===Number(b.dataset.duePay));if(r)paymentForm(type,r)}));
    document.getElementById('due-close')?.addEventListener('click',()=>{st.selected=null;drawDue(type)});
    document.getElementById('due-pay-side')?.addEventListener('click',()=>paymentForm(type,st.selected?.record));
    document.getElementById('due-open-side')?.addEventListener('click',async()=>{const r=st.selected?.record;if(!r)return;try{if(sale){const out=await api(`/api/invoices/persistent?id=${Number(r.id)}`),inv=(out.invoices||[])[0];if(!inv)throw new Error('Invoice not found.');const rows=(inv.items||[]).map(x=>`<tr><td>${esc(x.name||x.medicineName||'')}</td><td>${Number(x.quantity||x.qty||0)}</td><td>${money(x.rate||0)}</td><td>${Number(x.discountPercent||0)}%</td><td>${money(x.amount||0)}</td></tr>`).join('');modal('Original Invoice',r.reference,`<div class="full-table"><table class="table"><thead><tr><th>MEDICINE</th><th>QTY</th><th>RATE</th><th>DISC.</th><th>AMOUNT</th></tr></thead><tbody>${rows||'<tr><td colspan="5" class="empty">No items found.</td></tr>'}</tbody></table></div><div class="account-section"><p><strong>Customer:</strong> ${esc(inv.customer||r.party)}</p><p><strong>Grand Total:</strong> ${money(inv.amount||r.total)}</p><p><strong>Paid:</strong> ${money(inv.paid||r.paid)}</p><p><strong>Outstanding:</strong> ${money(inv.balance||r.balance)}</p></div>`,'Close')}else{const out=await api(`/api/purchases/persistent?id=${Number(r.id)}`),p=out.purchase;if(!p)throw new Error('Purchase order not found.');const rows=(p.items||[]).map(x=>`<tr><td>${esc(x.name||'')}</td><td>${Number(x.qty||0)}</td><td>${money(x.purchaseRate||0)}</td><td>${Number(x.discountReceivedPercent||0)}%</td><td>${money(x.amount||0)}</td></tr>`).join('');modal('Original Purchase Order',r.reference,`<div class="full-table"><table class="table"><thead><tr><th>MEDICINE</th><th>QTY</th><th>RATE</th><th>DISC.</th><th>AMOUNT</th></tr></thead><tbody>${rows||'<tr><td colspan="5" class="empty">No items found.</td></tr>'}</tbody></table></div><div class="account-section"><p><strong>Supplier:</strong> ${esc(p.supplier||r.party)}</p><p><strong>Purchase Total:</strong> ${money(p.totalAmount||r.total)}</p><p><strong>Individual Discount Received:</strong> − ${money(p.itemDiscountAmount||0)}</p><p><strong>Subtotal Discount Received:</strong> − ${money(p.subtotalDiscountAmount||0)} (${Number(p.subtotalDiscountPercent||0)}%)</p><p><strong>Paid:</strong> ${money(p.paidAmount||r.paid)}</p><p><strong>Outstanding:</strong> ${money(p.balance||r.balance)}</p></div>`,'Close')}}catch(e){notifySafe(e.message)}});
    document.getElementById('due-history-side')?.addEventListener('click',async()=>{const r=st.selected?.record;if(!r)return;try{if(sale){const out=await api(`/api/invoice-payment-audit?invoice=${encodeURIComponent(r.reference)}`),rows=out.transactions||[];modal('Payment History',r.reference,`<div class="full-table"><table class="table"><thead><tr><th>DATE</th><th>MODE</th><th>AMOUNT</th><th>STATUS</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.paidAt||'—')}</td><td>${esc(x.paymentMode||'—')}</td><td>${money(x.amount)}</td><td>${esc(x.paymentStatus||'—')}</td></tr>`).join('')||'<tr><td colspan="4" class="empty">No payment transactions found.</td></tr>'}</tbody></table></div>`,'Close')}else{const out=await api(`/api/purchases/persistent?id=${Number(r.id)}`),rows=out.purchase?.payments||[];modal('Payment History',r.reference,`<div class="full-table"><table class="table"><thead><tr><th>DATE</th><th>MODE</th><th>AMOUNT</th><th>STATUS</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.paidAt||'—')}</td><td>${esc(x.paymentMode||'—')}</td><td>${money(x.amount)}</td><td>${esc(x.paymentStatus||'—')}</td></tr>`).join('')||'<tr><td colspan="4" class="empty">No payment transactions found.</td></tr>'}</tbody></table></div>`,'Close')}}catch(e){notifySafe(e.message)}});
    const sendReminder=()=>{const r=st.selected?.record;if(!r)return notifySafe('Select a sales due invoice first.');const digits=String(r.mobile||'').replace(/\D/g,'');if(!digits)return notifySafe('Customer mobile number is not saved.');const message=`🙏 नमस्कार ${r.party||'ग्राहक'} जी,\nआपके बिल ${r.reference} की ${money(r.balance)} राशि बकाया है। कृपया सुविधानुसार भुगतान कर दें।\nधन्यवाद।`;modal('Send Due Reminder','Customer reminder',`<div class="account-section"><p><strong>Customer:</strong> ${esc(r.party)}</p><p><strong>Mobile:</strong> ${esc(r.mobile)}</p><p><strong>Outstanding:</strong> ${money(r.balance)}</p><label>Channel<select id="live-rem-channel"><option value="WHATSAPP">WhatsApp</option><option value="SMS">SMS</option></select></label><label>Message<textarea id="live-rem-message" rows="6">${esc(message)}</textarea></label></div>`,'Send Reminder');const btn=document.getElementById('modal-save');if(btn)btn.onclick=async()=>{btn.disabled=true;try{await api('/api/sales-dues/reminder',{method:'POST',body:JSON.stringify({channel:document.getElementById('live-rem-channel')?.value||'WHATSAPP',customerId:Number(r.partyId||0),reference:r.reference,message:document.getElementById('live-rem-message')?.value||message})});document.getElementById('account-modal')?.classList.add('hidden');notifySafe('Reminder sent successfully.')}catch(e){btn.disabled=false;notifySafe('Reminder failed: '+e.message)}}};
    document.getElementById('due-reminder')?.addEventListener('click',sendReminder);
    document.getElementById('due-reminder-side')?.addEventListener('click',sendReminder);
    document.getElementById('due-export')?.addEventListener('click',()=>window.showUnifiedExportChooser?.([['Reference','Party','Date','Total','Paid','Outstanding','Status'],...st.rows.map(r=>[r.reference||r.invoice||r.orderNo,r.party||r.customer||r.supplier,r.date,r.total,r.paid,r.balance,dueAge(r.date)>7?'Overdue':'Due'])],sale?'Sales Dues':'Purchase Dues'));
  }
  function paymentForm(type,r){
    if(!r)return notifySafe('Select a due record first.');
    const sale=type==='sale',ref=r.reference||r.invoice||r.orderNo,party=r.party||r.customer||r.supplier;
    modal(sale?'Record Sales Due Payment':'Make Purchase Due Payment','This payment is saved to the MySQL payment ledger and updates the balance.',`<div class="form-grid"><label>Party<input value="${esc(party)}" readonly></label><label>Reference<input value="${esc(ref)}" readonly></label><label>Outstanding<input value="${money(r.balance)}" readonly></label><label>Payment Amount<input id="live-due-amount" type="number" min="0.01" step="0.01" max="${Number(r.balance||0)}" value="${Number(r.balance||0).toFixed(2)}"></label><label>Payment Mode<select id="live-due-mode"><option>Cash</option><option>UPI</option><option>Card</option><option>Bank</option></select></label><label>Notes<input id="live-due-notes" placeholder="Optional note"></label></div>`,'Save payment');
    document.getElementById('modal-save').onclick=async()=>{const amount=Number(document.getElementById('live-due-amount').value||0),mode=document.getElementById('live-due-mode').value;if(amount<=0||amount>Number(r.balance)+.001)return notifySafe('Enter a valid outstanding amount.');try{await api('/api/due-payments',{method:'POST',body:JSON.stringify({recordType:sale?'SALE':'PURCHASE',reference:ref,party,amount,paymentMode:mode,notes:document.getElementById('live-due-notes').value})});document.getElementById('account-modal')?.classList.add('hidden');stRefresh(type);notifySafe(`${money(amount)} ${sale?'received':'paid'} successfully.`)}catch(e){notifySafe('Payment failed: '+e.message)}};
  }
  async function stRefresh(type){await loadDues(type);if(window.refreshSingleSourceDashboard)window.refreshSingleSourceDashboard();}

  /* ---------- Trash ---------- */
  const trashState={rows:[],selected:null,filter:'ALL',search:''};
  async function loadTrashLive(){const out=await api('/api/trash?search='+encodeURIComponent(trashState.search));trashState.rows=out.records||[];drawTrash()}
  function trashLabel(t){return ({INVOICE:'Sales Invoice',CUSTOMER:'Customer',SUPPLIER:'Supplier',PURCHASE:'Purchase Order',EXPENSE:'Expense',INCOME:'Income',RETURN:'Return',MEDICINE:'Medicine'})[t]||t}
  function drawTrash(){
    const all=trashState.rows,filtered=trashState.filter==='ALL'?all:all.filter(r=>String(r.entityType)===trashState.filter);
    const restorable=all.filter(r=>new Date(r.expiresAt)>new Date()).length,expired=all.length-restorable,selected=trashState.selected;
    const root=document.getElementById('content');if(!root)return;
    root.innerHTML=pageHead('Trash','Deleted records remain available for restoration until permanently deleted or expired.',
      `<button class="secondary" id="trash-restore-selected">↻ Restore selected</button><button class="danger" id="trash-delete-selected">♜ Permanent delete selected</button><button class="danger" id="trash-delete-all">♜ Permanent delete all</button>`)+
      `<div class="msms-stats">${card('♻','Total Deleted Records',all.length,'All modules','red')}${card('▣','Can Be Restored',restorable,'Within 30 days','blue')}${card('◷','Expired Records',expired,'Auto removed after 30 days','orange')}${card('◈','Space Used','Database','Live storage','purple')}</div>
      <div class="msms-filter"><input id="trash-live-search" placeholder="Search deleted records..." value="${esc(trashState.search)}"><select id="trash-live-filter"><option value="ALL">All Modules</option>${['INVOICE','CUSTOMER','SUPPLIER','PURCHASE','EXPENSE','INCOME','RETURN','MEDICINE'].map(x=>`<option value="${x}" ${trashState.filter===x?'selected':''}>${trashLabel(x)}</option>`).join('')}</select><button class="secondary" id="trash-live-reset">Reset</button></div>
      <div class="msms-two-col"><div class="msms-panel"><div class="msms-tabs">${['ALL','INVOICE','CUSTOMER','SUPPLIER','PURCHASE','EXPENSE','RETURN','MEDICINE'].map(x=>`<button class="${trashState.filter===x?'active':''}" data-trash-tab="${x}">${x==='ALL'?'All Records':trashLabel(x)}</button>`).join('')}</div><div class="msms-table-wrap"><table class="msms-table"><thead><tr><th></th><th>DATE DELETED</th><th>MODULE</th><th>RECORD / DETAILS</th><th>DELETED BY</th><th>TIME LEFT</th><th>ACTION</th></tr></thead><tbody>${filtered.length?filtered.map(r=>`<tr><td><input type="checkbox" data-trash-check="${r.id}" ${selected===Number(r.id)?'checked':''}></td><td>${fmtDateTime(r.deletedAt)}</td><td><span class="msms-chip">${esc(trashLabel(r.entityType))}</span></td><td><strong>${esc(r.title)}</strong><small>${esc(r.deletedFrom||'')}</small></td><td>${esc(r.deletedBy||currentUser?.name||'Administrator')}</td><td><span class="msms-status success">${Math.max(0,Math.ceil((new Date(r.expiresAt)-Date.now())/86400000))} days left</span></td><td><button class="secondary" data-trash-restore-one="${r.id}">Restore</button><button class="icon-action" data-trash-delete-one="${r.id}">♜</button></td></tr>`).join(''):'<tr><td colspan="7">'+empty('Trash is empty.')+'</td></tr>'}</tbody></table></div></div>${trashSide(selected)}</div>`;
    bindTrash();
  }
  function trashSide(id){
    const r=trashState.rows.find(x=>Number(x.id)===Number(id));if(!r)return `<aside class="msms-side"><div class="msms-side-empty">Select a deleted record to inspect its details.</div></aside>`;
    let snap=r.snapshot||{};let rec=snap.record||snap.medicine||snap;
    return `<aside class="msms-side"><div class="msms-side-head"><h3>Record Details</h3><button id="trash-side-close">×</button></div><div class="msms-profile"><span>${initials(r.title)}</span><div><strong>${esc(r.title)}</strong><small>${esc(trashLabel(r.entityType))}</small></div></div><div class="msms-mini-grid"><span>Deleted On<strong>${fmtDateTime(r.deletedAt)}</strong></span><span>Deleted By<strong>${esc(r.deletedBy||currentUser?.name||'Administrator')}</strong></span><span>Reason<strong>${esc(r.reason||'Deleted record')}</strong></span><span>Time Left<strong>${Math.max(0,Math.ceil((new Date(r.expiresAt)-Date.now())/86400000))} days</strong></span></div><h4>Record Snapshot</h4><div class="msms-side-empty">${Object.entries(rec||{}).slice(0,8).map(([k,v])=>`<div style="display:flex;justify-content:space-between;gap:10px;padding:5px 0"><span>${esc(k)}</span><strong>${esc(typeof v==='object'?JSON.stringify(v):v)}</strong></div>`).join('')}</div><button class="primary wide" id="trash-side-restore">↻ Restore Record</button><button class="danger wide" id="trash-side-delete">♜ Permanent Delete</button></aside>`;
  }
  function bindTrash(){
    document.getElementById('trash-live-search')?.addEventListener('input',e=>{trashState.search=e.target.value;loadTrashLive().catch(()=>{})});
    document.getElementById('trash-live-filter')?.addEventListener('change',e=>{trashState.filter=e.target.value;drawTrash()});
    document.getElementById('trash-live-reset')?.addEventListener('click',()=>{trashState.search='';trashState.filter='ALL';loadTrashLive().catch(()=>{})});
    document.querySelectorAll('[data-trash-tab]').forEach(b=>b.addEventListener('click',()=>{trashState.filter=b.dataset.trashTab;drawTrash()}));
    document.querySelectorAll('[data-trash-check]').forEach(b=>b.addEventListener('change',()=>{trashState.selected=b.checked?Number(b.dataset.trashCheck):null;drawTrash()}));
    document.querySelectorAll('[data-trash-restore-one]').forEach(b=>b.addEventListener('click',()=>restoreTrash(Number(b.dataset.trashRestoreOne))));
    document.querySelectorAll('[data-trash-delete-one]').forEach(b=>b.addEventListener('click',()=>deleteTrash(Number(b.dataset.trashDeleteOne))));
    document.getElementById('trash-side-close')?.addEventListener('click',()=>{trashState.selected=null;drawTrash()});
    document.getElementById('trash-side-restore')?.addEventListener('click',()=>restoreTrash(Number(trashState.selected)));
    document.getElementById('trash-side-delete')?.addEventListener('click',()=>deleteTrash(Number(trashState.selected)));
    document.getElementById('trash-restore-selected')?.addEventListener('click',()=>{if(trashState.selected)restoreTrash(trashState.selected);else notifySafe('Select a Trash record.')});
    document.getElementById('trash-delete-selected')?.addEventListener('click',()=>{if(trashState.selected)deleteTrash(trashState.selected);else notifySafe('Select a Trash record.')});
    document.getElementById('trash-delete-all')?.addEventListener('click',async()=>{if(!confirm('Permanently delete all Trash records? This cannot be undone.'))return;try{await api('/api/trash/delete-all',{method:'POST',body:'{}'});trashState.selected=null;await loadTrashLive();notifySafe('All Trash records permanently deleted.')}catch(e){notifySafe(e.message)}});
  }
  async function restoreTrash(id){if(!confirm('Restore this record to its original location?'))return;try{await api('/api/trash/restore',{method:'POST',body:JSON.stringify({id})});trashState.selected=null;await loadTrashLive();notifySafe('Record restored successfully.')}catch(e){notifySafe(e.message)}}
  async function deleteTrash(id){if(!confirm('Permanently delete this record? This cannot be undone.'))return;try{await api(`/api/trash/${id}`,{method:'DELETE'});trashState.selected=null;await loadTrashLive();notifySafe('Record permanently deleted.')}catch(e){notifySafe(e.message)}}

  /* ---------- Notifications ---------- */
  let notificationData={notifications:[],unreadCount:0,readIds:[]};
  async function loadNotifications(){try{notificationData=await api('/api/notifications');updateNotificationBadge();}catch(e){console.warn('Notifications:',e.message)}}
  function updateNotificationBadge(){const btn=document.querySelector('.header-actions .notification');if(!btn)return;let i=btn.querySelector('i');if(!i){i=document.createElement('i');btn.appendChild(i)}i.textContent=notificationData.unreadCount>99?'99+':String(notificationData.unreadCount);i.style.display=notificationData.unreadCount?'block':'none';}
  function notificationPopover(){
    document.getElementById('msms-notification-popover')?.remove();
    let activeTab='All';
    const renderPopover=()=>{
      const filtered=notificationData.notifications.filter(n=>activeTab==='All'||(activeTab==='Alerts'&&n.type==='alert')||(activeTab==='Sales'&&n.type==='sales')||(activeTab==='Purchase'&&n.type==='purchase')||(activeTab==='System'&&n.type==='system'));
      const rows=filtered.slice(0,8);
      pop.innerHTML=`<div class="msms-notif-head"><h2>Notifications <b>${notificationData.unreadCount}</b></h2><button id="msms-mark-all">Mark all as read</button></div><div class="msms-notif-tabs"><span data-notif-tab="All" class="${activeTab==='All'?'active':''}">All (${notificationData.notifications.length})</span><span data-notif-tab="Alerts" class="${activeTab==='Alerts'?'active':''}">Alerts (${notificationData.notifications.filter(x=>x.type==='alert').length})</span><span data-notif-tab="Sales" class="${activeTab==='Sales'?'active':''}">Sales (${notificationData.notifications.filter(x=>x.type==='sales').length})</span><span data-notif-tab="Purchase" class="${activeTab==='Purchase'?'active':''}">Purchase (${notificationData.notifications.filter(x=>x.type==='purchase').length})</span><span data-notif-tab="System" class="${activeTab==='System'?'active':''}">System (${notificationData.notifications.filter(x=>x.type==='system').length})</span></div><div class="msms-notif-list">${rows.length?rows.map(n=>`<button class="msms-notif-row ${notificationData.readIds.includes(n.id)?'read':''}" data-notif-id="${esc(n.id)}" data-notif-page="${esc(n.page||'dashboard')}"><span class="msms-notif-icon ${n.severity}">${n.type==='alert'?'⚠':n.type==='purchase'?'▣':n.type==='payment'?'₹':'▤'}</span><span><strong>${esc(n.title)}</strong><small>${esc(n.message)}</small></span><time>${relativeTime(n.createdAt)}</time>${notificationData.readIds.includes(n.id)?'':'<i></i>'}</button>`).join(''):'<div class="msms-empty">No notifications in this category.</div>'}</div><button class="msms-notif-footer" id="msms-view-all-notifications">View all notifications ›</button>`;
      pop.querySelectorAll('[data-notif-tab]').forEach(t=>t.onclick=()=>{activeTab=t.dataset.notifTab;renderPopover()});
      pop.querySelectorAll('[data-notif-id]').forEach(b=>b.onclick=async()=>{const id=b.dataset.notifId;try{await api('/api/notifications/read',{method:'POST',body:JSON.stringify({id})});await loadNotifications();openPage(b.dataset.notifPage);pop.remove()}catch(e){notifySafe(e.message)}});
      document.getElementById('msms-mark-all').onclick=async()=>{try{await api('/api/notifications/read',{method:'POST',body:JSON.stringify({all:true,ids:notificationData.notifications.map(x=>x.id)})});await loadNotifications();renderPopover()}catch(e){notifySafe(e.message)}};
      document.getElementById('msms-view-all-notifications').onclick=()=>{pop.remove();openPage('dashboard')};
    };
    const pop=document.createElement('div');pop.id='msms-notification-popover';document.body.appendChild(pop);renderPopover();
    setTimeout(()=>document.addEventListener('click',function close(e){if(!pop.contains(e.target)&&!e.target.closest('.notification')){pop.remove();document.removeEventListener('click',close)}}),0);
  }
  function relativeTime(v){const d=new Date(v),sec=Math.max(0,(Date.now()-d.getTime())/1000);if(sec<60)return `${Math.round(sec)} sec ago`;if(sec<3600)return `${Math.floor(sec/60)} min ago`;if(sec<86400)return `${Math.floor(sec/3600)} hour ago`;return `${Math.floor(sec/86400)} day ago`}

  function wireNotifications(){
    const btn=document.querySelector('.header-actions .notification');if(!btn||btn.dataset.liveBound)return;
    btn.dataset.liveBound='1';btn.onclick=e=>{e.preventDefault();e.stopPropagation();notificationPopover()};loadNotifications();setInterval(()=>{if(!document.hidden)loadNotifications()},30000);
  }

  /* ---------- Navigation and rendering ---------- */
  function addSoldNav(){
    const nav=document.getElementById('nav');if(!nav)return;
    if(!nav.querySelector('[data-page="sold-items"]')){
      const returns=nav.querySelector('[data-page="returns"]');
      const b=document.createElement('button');b.className='nav-item';b.dataset.page='sold-items';b.innerHTML='<span>▤</span> Sold Items';
      returns?.insertAdjacentElement('afterend',b);
    }
    if(!nav.querySelector('[data-page="trash"]')){
      const reports=nav.querySelector('[data-page="reports"]');
      const b=document.createElement('button');b.className='nav-item';b.dataset.page='trash';b.innerHTML='<span>♲</span> Trash';reports?.insertAdjacentElement('afterend',b);
    }
    nav.querySelectorAll('.nav-item').forEach(b=>{if(b.dataset.liveNavBound)return;b.dataset.liveNavBound='1';b.addEventListener('click',()=>openPage(b.dataset.page))});
  }
  const oldRender=window.render;
  if(oldRender&&!window.__msmsScreenshotLiveRender){
    window.__msmsScreenshotLiveRender=true;
    window.render=function(page='dashboard'){
      if(page==='sold-items'){renderSoldShell();soldLoad().catch(e=>notifySafe(e.message));return}
      if(page==='customers'){renderEntityShell('customers');loadEntities('customers').catch(e=>notifySafe(e.message));return}
      if(page==='suppliers'){renderEntityShell('suppliers');loadEntities('suppliers').catch(e=>notifySafe(e.message));return}
      if(page==='sales-dues'){renderDueShell('sale');loadDues('sale').catch(e=>notifySafe(e.message));return}
      if(page==='purchase-dues'){renderDueShell('purchase');loadDues('purchase').catch(e=>notifySafe(e.message));return}
      if(page==='trash'){renderTrashShell();loadTrashLive().catch(e=>notifySafe(e.message));return}
      return oldRender.apply(this,arguments);
    };
  }
  function renderSoldShell(){document.getElementById('content').innerHTML=pageHead('Sold Items','Live item-wise sales register for bill tracking and insights.');}
  function renderEntityShell(type){document.getElementById('content').innerHTML=pageHead(type==='customers'?'Customers':'Suppliers','Loading live records from database...')}
  function renderDueShell(type){document.getElementById('content').innerHTML=pageHead(type==='sale'?'Sales dues payment':'Purchase dues payment','Loading live balances from database...')}
  function renderTrashShell(){document.getElementById('content').innerHTML=pageHead('Trash','Loading deleted records from database...')}

  window.refreshScreenshotLiveSections=async()=>{await Promise.all([loadNotifications(),...['customers','suppliers'].map(loadEntities)]).catch(()=>{})};window.renderSoldShell=renderSoldShell;window.soldLoad=soldLoad;window.renderDueShell=renderDueShell;window.loadDues=loadDues;window.renderEntityShell=renderEntityShell;window.loadLiveEntities=loadEntities;
  addSoldNav();wireNotifications();
  document.addEventListener('DOMContentLoaded',()=>{addSoldNav();wireNotifications()});
  setTimeout(()=>{addSoldNav();wireNotifications()},500);
  /* Export helpers for navigation/debugging. */
  window.openSoldItems=()=>openPage('sold-items');
})();
