/* Live page search and medicine-management controls. */
function liveSearchRecords(query=''){
  const data=storeData(),term=query.trim().toLowerCase();
  const records=[
    ...(data.medicines||[]).map((item,index)=>({kind:'Medicine',title:item.name,detail:`Batch: ${item.batch||'—'} · Stock: ${item.qty||0}`,page:'medicines',index})),
    ...(data.customers||[]).map((item,index)=>({kind:'Customer',title:item.name,detail:item.mobile||'No mobile saved',page:'customers',index})),
    ...(data.suppliers||[]).map((item,index)=>({kind:'Supplier',title:item.name,detail:item.mobile||'No mobile saved',page:'suppliers',index})),
    ...(data.sales||[]).map((item,index)=>({kind:'Invoice',title:item.invoice,detail:`${item.customer||'Walk-in customer'} · ${money(item.amount)}`,page:'billing',index})),
    ...(data.purchases||[]).map((item,index)=>({kind:'Purchase order',title:item.orderNo,detail:`${item.supplier||'Supplier'} · ${money(item.total)}`,page:'purchases',index}))
  ];
  return term?records.filter(item=>`${item.kind} ${item.title} ${item.detail}`.toLowerCase().includes(term)).slice(0,10):[];
}
function markMatch(text,query){
  const safe=escapeHtml(String(text||'')),needle=String(query||'').trim();
  if(!needle)return safe;
  const expression=new RegExp(`(${needle.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')})`,'ig');
  return safe.replace(expression,'<mark>$1</mark>');
}
function openLiveSearchRecord(page,index,kind){
  $('#account-modal')?.classList.add('hidden');
  openPage(page);
  setTimeout(()=>{
    if(kind==='Invoice')openSavedInvoice(index,'preview');
    else if(kind==='Purchase order')openSavedPurchase(index,'preview');
    else notify(`${kind} details opened`);
  },80);
}
function renderPageSearchResults(input){
  const results=liveSearchRecords(input.value),box=document.querySelector('#page-live-search-results');
  if(!box)return;
  box.innerHTML=results.length?results.map(item=>`<button type="button" class="live-page-result" data-page="${item.page}" data-index="${item.index}" data-kind="${item.kind}"><strong>${item.kind}: ${markMatch(item.title,input.value)}</strong><small>${markMatch(item.detail,input.value)}</small></button>`).join(''):(input.value.trim()?'<span class="live-page-empty">No matching live record found.</span>':'');
  box.querySelectorAll('.live-page-result').forEach(button=>button.onclick=()=>openLiveSearchRecord(button.dataset.page,Number(button.dataset.index),button.dataset.kind));
}
function addPageSearch(page){
  const root=$('#page-content');
  if(!root||root.querySelector('#page-live-search'))return;
  const heading=root.querySelector('.page-head,.overview-head')||root.firstElementChild;
  if(!heading)return;
  heading.insertAdjacentHTML('afterend',`<div class="page-live-search"><span>⌕</span><input id="page-live-search" autocomplete="off" placeholder="Search medicine, customer, supplier, invoice or purchase order"><div id="page-live-search-results"></div></div>`);
  const input=$('#page-live-search');
  input.oninput=()=>renderPageSearchResults(input);
  input.onfocus=()=>renderPageSearchResults(input);
}
function deleteMedicinePicker(){
  const medicines=storeData().medicines||[];
  modal('Delete medicine','Search a medicine, then remove only the selected stock record.',`<label>Search medicine or batch<input id="delete-medicine-search" autofocus placeholder="Type name or batch number"></label><div id="delete-medicine-results" class="delete-medicine-results"></div>`,'');
  const input=$('#delete-medicine-search'),root=$('#delete-medicine-results');
  const draw=()=>{
    const query=input.value.toLowerCase();
    const matches=medicines.filter(item=>`${item.name} ${item.batch||''}`.toLowerCase().includes(query));
    root.innerHTML=matches.length?matches.map(item=>`<div class="delete-medicine-row"><div><strong>${markMatch(item.name,input.value)}</strong><small>Batch: ${markMatch(item.batch||'—',input.value)} · Stock: ${item.qty||0} · ${escapeHtml(item.unit||'Unit')}</small></div><button type="button" class="danger" data-id="${item.id}">Delete</button></div>`).join(''):'<div class="empty">No medicine record found.</div>';
    root.querySelectorAll('.danger').forEach(button=>button.onclick=()=>deleteMedicineById(button.dataset.id));
  };
  input.oninput=draw;draw();setTimeout(()=>input.focus(),0);
}
function deleteMedicineById(id){
  const data=storeData(),medicine=(data.medicines||[]).find(item=>String(item.id)===String(id));
  if(!medicine)return;
  if(!window.confirm(`Delete ${medicine.name}${medicine.batch?` (Batch ${medicine.batch})`:''}?`))return;
  data.medicines=data.medicines.filter(item=>String(item.id)!==String(id));
  saveStore(data);$('#account-modal')?.classList.add('hidden');render('medicines');notify('Medicine deleted');
}
function addMedicineDeleteAction(page){
  if(page!=='medicines')return;
  const head=$('#page-content .page-head');
  if(head&&!head.querySelector('#delete-medicine-button'))head.insertAdjacentHTML('beforeend','<button id="delete-medicine-button" class="secondary" type="button" onclick="deleteMedicinePicker()">Delete medicine</button>');
}
function medicineDetails(id){
  const item=(storeData().medicines||[]).find(record=>String(record.id)===String(id));
  if(!item)return;
  modal(item.name,'Live medicine stock details.',`<div class="form-grid"><div><b>Category</b><br>${escapeHtml(item.category||'Other')}</div><div><b>Batch</b><br>${escapeHtml(item.batch||'—')}</div><div><b>Available stock</b><br>${item.qty||0} ${escapeHtml(item.unit||'Unit')}</div><div><b>Selling rate</b><br>${money(item.price)}</div><div><b>MRP</b><br>${money(item.mrp||item.price)}</div><div><b>MFG / Expiry</b><br>${escapeHtml(item.mfg||'—')} / ${escapeHtml(item.expiry||'—')}</div></div>`,'');
}
function stockPage(type){
  const data=storeData(),categories=[...new Set((data.medicines||[]).map(item=>item.category).filter(Boolean))],title=type==='medicines'?'Medicines':'Inventory & Stock';
  window.activeStockPage=type;
  return `<div class="page-head"><div><h2>${title}</h2><p>Only live medicine stock records are listed here.</p></div><div class="action-group"><button id="delete-medicine-button" class="secondary" type="button" onclick="deleteMedicinePicker()">Delete medicine</button><button class="primary" type="button" onclick="addMedicineRecord()">+ Add medicine stock</button></div></div><div class="toolbar"><input class="search" id="inventory-search" autocomplete="off" placeholder="Search medicine name or batch number"><select id="inventory-category"><option value="">All category</option>${categories.map(category=>`<option>${escapeHtml(category)}</option>`).join('')}</select><select id="inventory-filter"><option value="">Filter</option><option value="low">Low stock</option><option value="expiry">Near expiry</option></select><button class="secondary" type="button" onclick="exportInventory()">Export</button></div><div id="inventory-results"></div>`;
}
function renderStockResults(){
  const data=storeData(),query=$('#inventory-search')?.value||'',term=query.toLowerCase(),category=$('#inventory-category')?.value||'',filter=$('#inventory-filter')?.value||'',lowLimit=Number(currentUser.lowStock||100),expiryDays=Number(currentUser.expiryDays||60);
  let items=(data.medicines||[]).filter(item=>`${item.name} ${item.batch||''}`.toLowerCase().includes(term)&&(!category||item.category===category));
  if(filter==='low')items=items.filter(item=>Number(item.qty)<=lowLimit);
  if(filter==='expiry')items=items.filter(item=>item.expiry&&daysUntil(item.expiry)>=0&&daysUntil(item.expiry)<=expiryDays);
  const root=$('#inventory-results');if(!root)return;
  root.innerHTML=`<div class="panel">${items.length?`<div class="full-table"><table class="table"><thead><tr><th>MEDICINE</th><th>CATEGORY</th><th>BATCH</th><th>MFG / EXPIRY</th><th>UNIT / PACKING</th><th>STOCK</th><th>MRP / SELL</th></tr></thead><tbody>${items.map(item=>`<tr class="stock-row" data-id="${item.id}"><td><strong>${markMatch(item.name,query)}</strong></td><td>${escapeHtml(item.category||'Other')}</td><td>${markMatch(item.batch||'—',query)}</td><td>${escapeHtml(item.mfg||'—')}<small>Exp: ${escapeHtml(item.expiry||'—')}</small></td><td>${escapeHtml(item.unit||'Unit')}<small>${escapeHtml(item.packaging||'—')} ${escapeHtml(item.packagingUnit||'')}</small></td><td><strong>${item.qty}</strong></td><td>${money(item.mrp||item.price)}<small>Sell: ${money(item.price)}</small></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty"><strong>No matching stock record</strong><span>Change the search text or filter.</span></div>'}</div>`;
  root.querySelectorAll('.stock-row').forEach(row=>{row.tabIndex=0;row.onclick=()=>medicineDetails(row.dataset.id);row.onkeydown=event=>{if(event.key==='Enter')medicineDetails(row.dataset.id)}});
}
function configureStockSearch(){
  ['inventory-search','inventory-category','inventory-filter'].forEach(id=>{const field=$('#'+id);if(field){field.oninput=renderStockResults;field.onchange=renderStockResults}});renderStockResults();
}
function customerAutofill(){
  const input=$('#bill-customer');if(!input)return;
  const customers=storeData().customers||[];
  input.setAttribute('list','billing-customer-list');
  document.querySelector('#billing-customer-list')?.remove();
  input.insertAdjacentHTML('afterend',`<datalist id="billing-customer-list">${customers.map(customer=>`<option value="${escapeHtml(customer.name)}">${escapeHtml(customer.mobile||'')} · ${escapeHtml(customer.address||'')}</option>`).join('')}</datalist>`);
  input.oninput=()=>{const customer=customers.find(item=>item.name.toLowerCase()===input.value.trim().toLowerCase());if(!customer)return;$('#bill-mobile').value=customer.mobile||'';$('#bill-address').value=customer.address||'';$('#bill-doctor').value=customer.doctor||'';storeInvoiceDetails();notify('Saved customer details filled automatically')};
}
function salesSections(){
  const form=$('.sale-fields-polished');if(!form||form.dataset.salesSections)return;
  form.dataset.salesSections='yes';
  const customer=$('#bill-customer')?.closest('label');
  if(customer)customer.insertAdjacentHTML('beforebegin','<div class="sales-section-title">1. Shop information <small>Store details will be printed automatically on the invoice.</small></div><div class="sales-section-title">2. Customer details</div>');
  const picker=$('.medicine-picker-wrap');
  if(picker)picker.insertAdjacentHTML('beforebegin','<div class="sales-section-title sales-medicine-title">3. Medicine details <small>Select stock medicine, set quantity, then add it as a bill row.</small></div>');
}
function renderReturnMedicinePreview(){
  const type=$('#return-type')?.value||'sale',reference=$('#return-reference')?.value||'',data=storeData(),records=type==='sale'?(data.sales||[]):(data.purchases||[]),record=records.find(item=>(type==='sale'?item.invoice:item.orderNo)===reference),root=$('#return-medicine-preview');
  if(!root)return;
  const items=record?.items||[];
  root.innerHTML=items.length?`<div class="return-preview"><strong>${type==='sale'?'Sold':'Purchased'} medicines in this reference</strong><div class="full-table"><table class="table"><thead><tr><th>MEDICINE</th><th>BATCH</th><th>QTY</th><th>RATE</th></tr></thead><tbody>${items.map(item=>`<tr><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.batch||'—')}</td><td>${item.qty}</td><td>${money(item.price||item.purchaseRate||0)}</td></tr>`).join('')}</tbody></table></div></div>`:'<div class="empty">Select an invoice or purchase order to see its medicine details.</div>';
}
function ensureReturnPreview(){
  const reference=$('#return-reference');
  if(reference&&!$('#return-medicine-preview'))reference.closest('label')?.insertAdjacentHTML('afterend','<div id="return-medicine-preview" class="return-medicine-preview"></div>');
  renderReturnMedicinePreview();
}
function soldItemsPage(){
  return '<div class="page-head"><div><h2>Sold items</h2><p>Live item-wise sales register.</p></div></div><div id="sold-items-results" class="panel"></div>';
}
function renderSoldItems(){
  /* Sold Items is owned by screenshot-live-sections.js and /api/sold-items.
     Never read storeData().sales here; that was the legacy/local renderer. */
  return;
}
function addSoldItemsNavigation(){ return; }
function replaceDashboardSearchIcon(){
  const button=document.querySelector('.header-actions .icon-btn:not(.notification)');
  if(!button)return;
  button.innerHTML='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.8-3.8"></path></svg>';
  button.title='Search live records';
}
const finalRenderBase=render;
render=function(page='dashboard'){
  finalRenderBase(page);
  if(page==='medicines'||page==='inventory')configureStockSearch();else addPageSearch(page);
  if(page==='billing'){customerAutofill();salesSections()}
  if(page==='returns')ensureReturnPreview();
    addMedicineDeleteAction(page);
  replaceDashboardSearchIcon();
};
const finalTablePageBase=tablePage;
tablePage=function(type){return stockPage(type)};
const finalGenericBase=generic;
generic=function(page){if(page==='sold-items')return soldItemsPage();return finalGenericBase(page)};
const finalReturnReferences=renderReturnReferences;
renderReturnReferences=function(){finalReturnReferences();ensureReturnPreview();const reference=$('#return-reference');if(reference)reference.onchange=()=>{finalReturnReferences();ensureReturnPreview();returnMedicineChoices()}};
addSoldItemsNavigation();
window.deleteMedicinePicker=deleteMedicinePicker;
window.deleteMedicineById=deleteMedicineById;
window.openLiveSearchRecord=openLiveSearchRecord;
replaceDashboardSearchIcon();
