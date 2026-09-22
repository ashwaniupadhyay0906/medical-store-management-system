/* Inventory module: database-backed inventory UI. Existing site theme/components are reused. */
(function(){
  const api=async(url,options={})=>{const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';const headers=new Headers(options.headers||{});if(options.body!==undefined&&!headers.has('Content-Type'))headers.set('Content-Type','application/json');if(token)headers.set('Authorization',`Bearer ${token}`);const r=await fetch(url,{...options,headers});let data={};try{data=await r.json()}catch{}if(!r.ok)throw new Error(data.error||`Request failed (${r.status})`);return data};
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>`₹${Number(v||0).toLocaleString('en-IN',{minimumFractionDigits:0,maximumFractionDigits:2})}`;
  const date=v=>v?new Date(`${String(v).slice(0,10)}T00:00:00`).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}):'—';
  const statusClass=s=>s==='Expired'||s==='Out of Stock'?'danger':s==='Low Stock'||s==='Near Expiry'?'warning':'okay';
  let activeTab='medicines',cache=null,refreshSequence=0;
  if(!document.getElementById('msms-inventory-alert-row-style')){const style=document.createElement('style');style.id='msms-inventory-alert-row-style';style.textContent='.inventory-alert-row td{background:rgba(217,70,82,.075)!important;border-top-color:rgba(217,70,82,.18)!important;border-bottom-color:rgba(217,70,82,.18)!important}.inventory-alert-row td:first-child{box-shadow:inset 3px 0 0 #d34e5a}.inventory-alert-row:hover td{background:rgba(217,70,82,.11)!important}';document.head.appendChild(style)}
  function closeMobileSidebar(){
    const isMobile =
      window.innerWidth <= 1024 ||
      window.matchMedia('(pointer: coarse)').matches;

    if(!isMobile) return;

    const sidebar=document.querySelector('#app .sidebar, .sidebar');
    const overlay=document.querySelector('.sidebar-overlay, .mobile-sidebar-overlay, .nav-overlay');

    sidebar?.classList.remove('open','active');
    document.body.classList.remove('sidebar-open');
    document.documentElement.classList.remove('sidebar-open');

    if(overlay){
      overlay.classList.remove('open','active');
      overlay.style.display='';
    }
  }

  function inventoryNav(){
    const old=document.querySelector('.nav-item[data-page="medicines"]');
    if(old)old.remove();

    const inv=document.querySelector('.nav-item[data-page="inventory"]');
    if(!inv)return;

    inv.classList.add('inventory-parent');

    if(!inv.querySelector('.inventory-chevron')){
      const c=document.createElement('span');
      c.className='inventory-chevron';
      c.textContent='⌄';
      inv.appendChild(c);
    }

    let box=document.getElementById('inventory-subnav');
    if(!box){
      box=document.createElement('div');
      box.id='inventory-subnav';
      box.className='inventory-subnav';
      inv.insertAdjacentElement('afterend',box);
    }

    box.innerHTML=[
      ['medicines','Medicine List'],
      ['locations','Stock Location'],
      ['adjustment','Stock Adjustment'],
      ['transfer','Stock Transfer'],
      ['expiry','Expiry Management'],
      ['damage','Damage Stock']
    ].map(([k,l])=>
      `<button type="button" data-inventory-tab="${k}" aria-current="${k===activeTab?'page':'false'}">${l}</button>`
    ).join('');

    box.querySelectorAll('[data-inventory-tab]').forEach(b=>{
      b.classList.toggle('active',b.dataset.inventoryTab===activeTab);

      b.onclick=e=>{
        e.preventDefault();
        e.stopPropagation();

        activeTab=b.dataset.inventoryTab;
        renderInventory(activeTab);

        // Close the drawer after selecting any Inventory submenu item.
        closeMobileSidebar();
      };
    });

    // Inventory parent itself must also close the mobile drawer.
    inv.onclick=e=>{
      if(e.target.closest('[data-inventory-tab]'))return;

      e.preventDefault();
      e.stopPropagation();

      activeTab='medicines';
      renderInventory('medicines');

      closeMobileSidebar();
    };

    box.classList.remove('hidden');
  }

  async function load(url){return api(url)}
  function cards(s){const low=Number(s.lowStockLimit||10),days=Number(s.expiryDays||60);return `<div class="cards inventory-cards"><div class="card"><div class="card-top"><span>Total Medicines</span><span class="card-icon">✚</span></div><div class="amount">${s.totalMedicines}</div><div class="trend">Active medicine records</div></div><div class="card"><div class="card-top"><span>In Stock</span><span class="card-icon blue">▣</span></div><div class="amount">${s.inStock}</div><div class="trend">Medicines with available stock</div></div><div class="card"><div class="card-top"><span>Low Stock</span><span class="card-icon orange">▧</span></div><div class="amount">${s.lowStock}</div><div class="trend">Includes out-of-stock · Alert ≤ ${low}</div></div><div class="card"><div class="card-top"><span>Near Expiry (${days} Days)</span><span class="card-icon red">◷</span></div><div class="amount">${s.nearExpiry}</div><div class="trend">Valid stock expiring soon</div></div><div class="card"><div class="card-top"><span>Expired</span><span class="card-icon red">!</span></div><div class="amount">${s.expired}</div><div class="trend">Expired stock remaining</div></div><div class="card"><div class="card-top"><span>Inventory Value</span><span class="card-icon orange">₹</span></div><div class="amount">${money(s.inventoryValue)}</div><div class="trend">Quantity × purchase rate</div></div></div>`}
  function table(data){
    return `<div class="full-table"><table class="table"><thead><tr><th></th><th>MEDICINE NAME</th><th>GENERIC NAME</th><th>CATEGORY</th><th>MEDICINE TYPE</th><th>PACKAGING SIZE</th><th>PACKAGING UNIT</th><th>BATCH NO.</th><th>EXPIRY DATE</th><th colspan="2">STOCK</th><th>LOCATION</th><th>MRP</th><th>PURCHASE RATE</th><th>SALE RATE</th><th>GST %</th><th>STATUS</th><th>ACTION</th></tr><tr class="stock-subhead"><th colspan="9"></th><th>MEDICINE UNIT</th><th>PACKAGING UNIT</th><th colspan="7"></th></tr></thead><tbody>${data.length?data.map(m=>{
      const rawPack=String(m.packSize??m.packagingSize??'').trim();
      const nums=(rawPack.match(/\d+(?:\.\d+)?/g)||[]).map(Number).filter(n=>n>0);
      const packCount=nums.length?( /[x×*]/i.test(rawPack)&&nums.length>1?nums.reduce((a,b)=>a*b,1):nums[0]):1;
      const unit=String(m.unit||'Unit').trim()||'Unit';
      const packUnit=String(m.packUnit||m.packagingUnit||unit).trim()||unit;
      const baseStock=Number(m.stock||0);
      const innerStock=packUnit.toLowerCase()!==unit.toLowerCase()&&packCount>1?Math.floor(baseStock*packCount):baseStock;
      const fmt=n=>Number.isInteger(n)?String(n):Number(n).toFixed(2).replace(/0+$/,'').replace(/\.$/,'');
      const locations=Array.isArray(m.locations)&&m.locations.length?m.locations.map(x=>`${esc(x.name||'Main Store')} (${fmt(Number(x.quantity||0))} ${esc(unit)})`).join('<br>'):esc(m.location||'Main Store');
      const alertRow=(m.flags?.outOfStock||m.flags?.lowStock||m.flags?.expired)?' inventory-alert-row':' ';const statusBadges=(Array.isArray(m.statuses)&&m.statuses.length?m.statuses:[m.status]).map(st=>`<span class="status ${st==='Out of Stock'||st==='Expired'?'danger':st==='Low Stock'||st==='Near Expiry'?'warning':'okay'}" style="margin-right:4px">${esc(st)}</span>`).join('');return `<tr class="${alertRow.trim()}"><td><input type="checkbox" data-select-medicine="${m.medicineId}"></td><td><strong>${esc(m.name)}</strong><small>${esc(m.manufacturer||m.brandName||'')} · Unit: ${esc(unit)}</small></td><td>${esc(m.genericName||'—')}</td><td>${esc(m.category||'—')}</td><td>${esc(m.medicineType||'—')}</td><td>${esc(rawPack||'—')}</td><td>${esc(packUnit)}</td><td>${esc(m.batchNo||'—')}</td><td>${date(m.expiryDate)}</td><td><strong>${fmt(baseStock)} ${esc(unit)}</strong></td><td><strong>${fmt(innerStock)} ${esc(packUnit)}</strong></td><td>${locations}</td><td>${money(m.mrp)}</td><td>${money(m.purchaseRate)}</td><td>${money(m.saleRate)}</td><td>${Number(m.gst||0)}%</td><td>${statusBadges}</td><td><button class="more" data-view-medicine="${m.medicineId}">View</button> <button class="more" data-edit-medicine="${m.medicineId}">Edit</button> <button class="danger" data-delete-medicine="${m.medicineId}" data-delete-batch="${m.id}" data-delete-batch-no="${esc(m.batchNo||'')}">Delete</button></td></tr>`;
    }).join(''):'<tr><td colspan="18"><div class="empty">No medicine records found.</div></td></tr>'}</tbody></table></div>`;
  }
  async function medicinesPage(){
    const q=document.getElementById('inventory-search')?.value||'',category=document.getElementById('inventory-category')?.value||'',status=document.getElementById('inventory-status')?.value||'';
    const result=await load(`/api/inventory/medicines?search=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}&status=${encodeURIComponent(status)}&page=1&limit=5000`);cache=result;const badge=document.querySelector('.nav-item[data-page="inventory"] .alert-dot');if(badge&&result.summary)badge.textContent=String(result.summary.totalMedicines||0);
    return `<div class="page-head"><div><h2>Medicine List</h2><p>Real medicine, batch and stock records from your database.</p></div><div class="action-group"><button class="secondary" id="inventory-export">⇩ Export</button><button class="primary" id="inventory-add">+ Add Medicine</button></div></div><div id="inventory-summary-cards">${cards(result.summary)}</div><div class="toolbar"><input id="inventory-search" class="search" value="${esc(q)}" placeholder="⌕ Search medicine, generic name, barcode or batch"><select id="inventory-category" class="secondary"><option value="">All categories</option>${(result.categories||[]).map(c=>`<option value="${esc(c)}" ${c===category?'selected':''}>${esc(c)}</option>`).join('')}</select><select id="inventory-status" class="secondary"><option value="">All stock status</option><option value="In Stock" ${status==='In Stock'?'selected':''}>In Stock</option><option value="Low Stock" ${status==='Low Stock'?'selected':''}>Low Stock</option><option value="Near Expiry" ${status==='Near Expiry'?'selected':''}>Near Expiry</option><option value="Expired" ${status==='Expired'?'selected':''}>Expired</option><option value="Out of Stock" ${status==='Out of Stock'?'selected':''}>Out of Stock</option></select></div><div id="inventory-results-table">${table(result.records)}</div>`;
  }
  async function refreshMedicineResults(){
    const search=document.getElementById('inventory-search'),cat=document.getElementById('inventory-category'),status=document.getElementById('inventory-status');
    if(!search||!cat||!status)return;
    const q=search.value||'',category=cat.value||'',stockStatus=status.value||'',sequence=++refreshSequence;
    try{
      const result=await load(`/api/inventory/medicines?search=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}&status=${encodeURIComponent(stockStatus)}&page=1&limit=5000`);
      if(sequence!==refreshSequence)return;
      cache=result;
      const summary=document.getElementById('inventory-summary-cards'),rows=document.getElementById('inventory-results-table');
      if(summary)summary.innerHTML=cards(result.summary);
      if(rows)rows.innerHTML=table(result.records);
      bindMedicineRows();
      window.__refreshInventoryBulk?.();
      window.__universalLiveSearch?.filter(search);
    }catch(e){notify(e.message)}
  }
  function bindMedicineRows(){
    document.querySelectorAll('[data-view-medicine]').forEach(b=>b.onclick=()=>viewMedicine(Number(b.dataset.viewMedicine)));
    document.querySelectorAll('[data-edit-medicine]').forEach(b=>b.onclick=()=>editMedicine(Number(b.dataset.editMedicine)));
    document.querySelectorAll('[data-delete-medicine]').forEach(b=>b.onclick=()=>deleteInventoryMedicine(Number(b.dataset.deleteMedicine),Number(b.dataset.deleteBatch||0),b.dataset.deleteBatchNo||''));
  }
  function bindMedicines(){
    const search=document.getElementById('inventory-search'),cat=document.getElementById('inventory-category'),status=document.getElementById('inventory-status');
    search?.addEventListener('input',()=>refreshMedicineResults());
    cat?.addEventListener('change',()=>refreshMedicineResults());
    status?.addEventListener('change',()=>refreshMedicineResults());
    document.getElementById('inventory-add')?.addEventListener('click',addMedicine);
    document.getElementById('inventory-export')?.addEventListener('click',exportInventory);
    bindMedicineRows();
  }
  const medicineTypeOptions=['Tablet','Capsule','Syrup','Suspension','Drops','Injection','Cream','Ointment','Gel','Lotion','Powder','Granules','Inhaler','Respules','Spray','Mouthwash','Gargle','Solution','Suppository','Pessary','Patch','Sachet','Lozenge','Chewable Tablet','Dispersible Tablet','Effervescent Tablet','Dry Syrup','Oral Solution','Medicinal Oil','Medicated Shampoo'];
  const medicineUnitOptions=(typeof medicineUnits!=='undefined'&&Array.isArray(medicineUnits)?medicineUnits:['Tablet','Capsule','Strip','Bottle','Box','Vial','Ampoule','Injection','Syrup','Suspension','Drops','Cream','Ointment','Gel','Tube','Powder','Sachet','Packet','Piece','Pack','Spray','Inhaler','Patch','Suppository','Kit']);
  const packagingUnitOptions=(typeof packingUnits!=='undefined'&&Array.isArray(packingUnits)?packingUnits:['Tablet','Capsule','ml','mg','g','kg','Strip','Bottle','Box','Tube','Sachet','Packet','Piece','Pack','Vial','Ampoule','Unit']);
  const medicineCategoryOptions=(typeof completeMedicineCategories!=='undefined'&&Array.isArray(completeMedicineCategories)?completeMedicineCategories:(typeof medicineCategories!=='undefined'&&Array.isArray(medicineCategories)?medicineCategories:['Miscellaneous']));
  const optionTags=list=>list.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
  async function addMedicine(){
    modal('Add Medicine','Create a real medicine master and optional opening batch.',`<div class="form-grid"><label>Medicine Name *<input id="inv-name" autocomplete="off"></label><label>Generic Name<input id="inv-generic" autocomplete="off"></label><label>Brand Name<input id="inv-brand" autocomplete="off"></label><label>Category<select id="inv-category"><option value="">Select category</option>${optionTags(medicineCategoryOptions)}</select></label><label>Medicine Type<select id="inv-type"><option value="">Select medicine type</option>${optionTags(medicineTypeOptions)}</select></label><label>Medicine Unit<select id="inv-unit"><option value="">Select medicine unit</option>${optionTags(medicineUnitOptions)}</select></label><label>Strength<input id="inv-strength" autocomplete="off"></label><label>Packaging Size<input id="inv-pack" autocomplete="off" placeholder="Example: 10 × 5"></label><label>Packaging Unit<select id="inv-pack-unit"><option value="">Select packaging unit</option>${optionTags(packagingUnitOptions)}</select></label><label>Manufacturer<input id="inv-manufacturer" autocomplete="off"></label><label>Barcode<input id="inv-barcode" autocomplete="off"></label><label>HSN Code<input id="inv-hsn" autocomplete="off"></label><label>GST %<input id="inv-gst" type="number" min="0" step="0.01"></label><label>Batch No.<input id="inv-batch" autocomplete="off"></label><label>Mfg Date<input id="inv-mfg" type="date"></label><label>Expiry Date<input id="inv-expiry" type="date"></label><label>Opening Stock<input id="inv-qty" type="number" min="0" step="0.01" value="0"></label><label>Purchase Rate<input id="inv-purchase" type="number" min="0" step="0.01"></label><label>MRP<input id="inv-mrp" type="number" min="0" step="0.01"></label><label>Sale Rate<input id="inv-sale" type="number" min="0" step="0.01"></label><label>Medicine Location<input id="inv-location" list="stock-location-options" placeholder="Rack-1 / Shelf-2"><datalist id="stock-location-options"></datalist></label><label>Prescription Required<select id="inv-rx"><option value="0">No</option><option value="1">Yes</option></select></label><label>Storage Condition<input id="inv-storage"></label><label>Description<textarea id="inv-description"></textarea></label></div>`,'Save Medicine');
    fetch('/api/inventory/locations',{headers:{Authorization:`Bearer ${localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||''}`}}).then(r=>r.json()).then(x=>{const dl=document.getElementById('stock-location-options');if(dl)dl.innerHTML=(x.locations||[]).map(v=>`<option value="${esc(v.name)}"></option>`).join('')}).catch(()=>{});
    document.getElementById('modal-save').onclick=async()=>{const saveButton=document.getElementById('modal-save');if(saveButton?.dataset.saving==='1')return;try{if(saveButton)saveButton.dataset.saving='1';if(saveButton)saveButton.disabled=true;const body={name:$('#inv-name').value.trim(),genericName:$('#inv-generic').value.trim(),brandName:$('#inv-brand').value.trim(),category:$('#inv-category').value,medicineType:$('#inv-type').value,strength:$('#inv-strength').value.trim(),packSize:$('#inv-pack').value.trim(),packUnit:$('#inv-pack-unit').value,unit:$('#inv-unit').value||'Tablet',manufacturer:$('#inv-manufacturer').value.trim(),barcode:$('#inv-barcode').value.trim(),hsnCode:$('#inv-hsn').value.trim(),gstPercent:Number($('#inv-gst').value||0),batchNo:$('#inv-batch').value.trim(),mfgDate:$('#inv-mfg').value,expiryDate:$('#inv-expiry').value,quantity:Number($('#inv-qty').value||0),purchaseRate:Number($('#inv-purchase').value||0),mrp:Number($('#inv-mrp').value||0),sellingRate:Number($('#inv-sale').value||0),location:$('#inv-location').value.trim(),reorderLevel:0,prescriptionRequired:Number($('#inv-rx').value||0),storageCondition:$('#inv-storage').value.trim(),description:$('#inv-description').value.trim()};if(!body.name)throw new Error('Medicine name is required.');const result=await api('/api/inventory/medicines',{method:'POST',body:JSON.stringify(body)});$('#account-modal').classList.add('hidden');notify('Medicine saved to database');renderInventory('medicines')}catch(e){notify(e.message);if(saveButton){saveButton.dataset.saving='';saveButton.disabled=false}}};
  }
  async function viewMedicine(id){const d=await load(`/api/inventory/medicines/${id}`);const m=d.medicine;const profit=Number(m.saleRate)-Number(m.purchaseRate),margin=Number(m.saleRate)?profit/Number(m.saleRate)*100:0;modal(esc(m.name),'Medicine details, batch history and stock movement',`<div class="account-section"><div class="form-grid"><div><strong>Generic Name</strong><p>${esc(m.genericName||'—')}</p></div><div><strong>Category</strong><p>${esc(m.category||'—')}</p></div><div><strong>Medicine Type</strong><p>${esc(m.medicineType||'—')}</p></div><div><strong>Strength</strong><p>${esc(m.strength||'—')}</p></div><div><strong>Pack Size</strong><p>${esc(m.packSize||'—')}</p></div><div><strong>Manufacturer</strong><p>${esc(m.manufacturer||'—')}</p></div><div><strong>Barcode</strong><p>${esc(m.barcode||'—')}</p></div><div><strong>HSN</strong><p>${esc(m.hsnCode||'—')}</p></div><div><strong>GST</strong><p>${Number(m.gst||0)}%</p></div><div><strong>MRP</strong><p>${money(m.mrp)}</p></div><div><strong>Purchase Rate</strong><p>${money(m.purchaseRate)}</p></div><div><strong>Sale Rate</strong><p>${money(m.saleRate)}</p></div><div><strong>Profit / Unit</strong><p>${money(profit)}</p></div><div><strong>Profit Margin</strong><p>${margin.toFixed(1)}%</p></div><div><strong>Supplier</strong><p>${esc(m.supplier||'—')}</p></div><div><strong>Total Stock</strong><p>${Number(m.totalStock||0)}</p></div></div></div><div class="account-section"><div class="option-row"><strong>Details</strong><span>Permanent medicine information</span></div><div class="option-row"><strong>Batch History</strong><span>${(d.batches||[]).length} batch${(d.batches||[]).length===1?'':'es'}</span></div>${(d.batches||[]).map(b=>`<div class="option-row"><span><strong>${esc(b.batchNo)}</strong><small>Mfg ${date(b.mfgDate)} · Exp ${date(b.expiryDate)} · Qty ${Number(b.quantity)}</small></span><span class="status ${statusClass(b.status)}">${esc(b.status)}</span></div>`).join('')}</div><div class="account-section"><h3>Stock Movement</h3><div class="full-table"><table class="table"><thead><tr><th>DATE</th><th>TYPE</th><th>BATCH</th><th>IN</th><th>OUT</th><th>BALANCE</th><th>REFERENCE</th><th>USER</th><th>NOTES</th></tr></thead><tbody>${(d.movements||[]).map(x=>`<tr><td>${date(x.createdAt)}</td><td>${esc(x.type)}</td><td>${esc(x.batchNo||'—')}</td><td>${Number(x.quantityIn||0)}</td><td>${Number(x.quantityOut||0)}</td><td>${Number(x.balanceAfter||0)}</td><td>${esc(x.reference||'—')}</td><td>${esc(x.user||'—')}</td><td>${esc(x.notes||'')}</td></tr>`).join('')||'<tr><td colspan="9">No movement history.</td></tr>'}</tbody></table></div></div>`,'Close');document.getElementById('modal-save').onclick=()=>$('#account-modal').classList.add('hidden')}
  async function editMedicine(id){
    const d=await load(`/api/inventory/medicines/${id}`),m=d.medicine,batches=Array.isArray(d.batches)?d.batches:[],first=batches[0]||{};
    const batchOptions=batches.map(b=>`<option value="${b.id}">${esc(b.batchNo||'Batch')} · Qty ${Number(b.quantity||0)}</option>`).join('');
    modal('Edit Medicine','Update the same medicine record. Existing medicine ID and selected batch are preserved.',`<div class="form-grid"><label>Medicine Name *<input id="edit-name" value="${esc(m.name)}"></label><label>Generic Name<input id="edit-generic" value="${esc(m.genericName||'')}"></label><label>Brand Name<input id="edit-brand" value="${esc(m.brandName||'')}"></label><label>Category<input id="edit-category" value="${esc(m.category||'')}"></label><label>Medicine Type<input id="edit-type" value="${esc(m.medicineType||'')}"></label><label>Strength<input id="edit-strength" value="${esc(m.strength||'')}"></label><label>Pack Size<input id="edit-pack" value="${esc(m.packSize||'')}"></label><label>Packaging Unit<input id="edit-pack-unit" value="${esc(first.packUnit||m.unit||'')}"></label><label>Unit<input id="edit-unit" value="${esc(m.unit||'Tablet')}"></label><label>Manufacturer<input id="edit-manufacturer" value="${esc(m.manufacturer||'')}"></label><label>Barcode<input id="edit-barcode" value="${esc(m.barcode||'')}"></label><label>HSN Code<input id="edit-hsn" value="${esc(m.hsnCode||'')}"></label><label>GST %<input id="edit-gst" type="number" min="0" step="0.01" value="${Number(m.gst||0)}"></label><label>Reorder Level<input id="edit-reorder" type="number" min="0" step="0.01" value="${Number(m.reorderLevel||0)}"></label><label>Batch to edit<select id="edit-batch-id">${batchOptions||'<option value="">No batch</option>'}</select></label><label>Batch No.<input id="edit-batch" value="${esc(first.batchNo||'')}"></label><label>MFG Date<input id="edit-mfg" type="date" value="${esc(first.mfgDate||'')}"></label><label>Expiry Date<input id="edit-expiry" type="date" value="${esc(first.expiryDate||'')}"></label><label>Stock Quantity<input id="edit-qty" type="number" min="0" step="0.01" value="${Number(first.quantity||0)}"></label><label>Purchase Rate<input id="edit-purchase" type="number" min="0" step="0.01" value="${Number(first.purchaseRate||m.purchaseRate||0)}"></label><label>MRP<input id="edit-mrp" type="number" min="0" step="0.01" value="${Number(first.mrp||m.mrp||0)}"></label><label>Sale Rate<input id="edit-sale" type="number" min="0" step="0.01" value="${Number(first.sellingRate||m.saleRate||0)}"></label><label>Storage Condition<input id="edit-storage" value="${esc(m.storageCondition||'')}"></label><label>Active<select id="edit-active"><option value="1" ${m.active?'selected':''}>Active</option><option value="0" ${!m.active?'selected':''}>Inactive</option></select></label><label>Description<textarea id="edit-description">${esc(m.description||'')}</textarea></label></div>`,'Save changes');
    const setBatch=b=>{if(!b)return;$('#edit-batch').value=b.batchNo||'';$('#edit-mfg').value=b.mfgDate||'';$('#edit-expiry').value=b.expiryDate||'';$('#edit-qty').value=Number(b.quantity||0);$('#edit-purchase').value=Number(b.purchaseRate||0);$('#edit-mrp').value=Number(b.mrp||0);$('#edit-sale').value=Number(b.sellingRate||0);$('#edit-pack-unit').value=b.packUnit||m.unit||''};
    $('#edit-batch-id')?.addEventListener('change',()=>setBatch(batches.find(b=>String(b.id)===String($('#edit-batch-id').value))));
    document.getElementById('modal-save').onclick=async()=>{try{const batchId=Number($('#edit-batch-id')?.value||0),body={name:$('#edit-name').value.trim(),genericName:$('#edit-generic').value.trim(),brandName:$('#edit-brand').value.trim(),category:$('#edit-category').value.trim(),medicineType:$('#edit-type').value.trim(),strength:$('#edit-strength').value.trim(),packSize:$('#edit-pack').value.trim(),packUnit:$('#edit-pack-unit').value.trim(),unit:$('#edit-unit').value.trim(),manufacturer:$('#edit-manufacturer').value.trim(),barcode:$('#edit-barcode').value.trim(),hsnCode:$('#edit-hsn').value.trim(),gstPercent:Number($('#edit-gst').value||0),reorderLevel:Number($('#edit-reorder').value||0),storageCondition:$('#edit-storage').value.trim(),active:Number($('#edit-active').value),description:$('#edit-description').value};if(!body.name)throw new Error('Medicine name is required.');if(batchId)Object.assign(body,{batchId,batchNo:$('#edit-batch').value.trim(),mfgDate:$('#edit-mfg').value,expiryDate:$('#edit-expiry').value,quantity:Number($('#edit-qty').value||0),purchaseRate:Number($('#edit-purchase').value||0),mrp:Number($('#edit-mrp').value||0),sellingRate:Number($('#edit-sale').value||0)});await api(`/api/inventory/medicines/${id}`,{method:'PUT',body:JSON.stringify(body)});$('#account-modal').classList.add('hidden');notify('Medicine updated successfully');renderInventory('medicines')}catch(e){notify(e.message)}}
  }
  async function deleteInventoryMedicine(id,batchId=0,batchNo=''){
    const detail=await load(`/api/inventory/medicines/${id}`),name=detail.medicine?.name||'this medicine';
    if(String(batchNo||'').toUpperCase().startsWith('LEGACY-')){
      if(!batchId)return notify('Legacy batch identity is missing.');
      if(!window.confirm(`Remove legacy batch ${batchNo}? The medicine will be kept.`))return;
      try{await api(`/api/inventory/batches/${batchId}`,{method:'DELETE'});notify('Legacy batch removed. Medicine kept safely.');renderInventory('medicines')}catch(e){notify(e.message)}
      return;
    }
    if(!window.confirm(`Delete ${name}? It will be moved to Trash and can be restored for 30 days.`))return;
    try{
      const result=await api(`/api/inventory/medicines/${id}`,{method:'DELETE'}),deleted=result.deletedRecord||{};
      const data=typeof storeData==='function'?storeData():{};data.trash=Array.isArray(data.trash)?data.trash:[];
      const snap=deleted.snapshot||{medicine:detail.medicine,batches:detail.batches||[]},med=snap.medicine||detail.medicine||{},first=(snap.batches||[])[0]||{};
      data.trash.unshift({id:`trash-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,type:'Inventory medicine',title:deleted.title||name,deletedId:Number(deleted.deletedId||0),record:{id:Number(med.id)||Number(id),medicineId:Number(med.id)||Number(id),name:med.name||name,category:med.category||'',genericName:med.genericName||'',batch:first.batchNo||'',mfg:first.mfgDate||'',expiry:first.expiryDate||'',qty:Number(first.quantity||0),price:Number(first.sellingRate||med.saleRate||0),mrp:Number(first.mrp||med.mrp||0),purchaseRate:Number(first.purchaseRate||med.purchaseRate||0),unit:med.unit||'Tablet',packaging:med.packSize||'',packagingUnit:first.packUnit||med.packUnit||med.unit||'',__inventoryDeletedId:Number(deleted.deletedId||0)},deletedAt:Date.now(),expiresAt:Date.now()+30*86400000});
      if(Array.isArray(data.medicines))data.medicines=data.medicines.filter(x=>String(x.id)!==String(id)&&String(x.medicineId)!==String(id));
      if(typeof saveStore==='function')saveStore(data);
      $('#account-modal')?.classList.add('hidden');notify(`${name} moved to Trash for 30 days`);renderInventory('medicines');
    }catch(e){notify(e.message)}
  }
  async function locationsPage(){const d=await load('/api/inventory/locations'),stock=await load('/api/inventory/location-stock'),byLocation=new Map();(stock.records||[]).forEach(x=>{const id=Number(x.locationId);if(!byLocation.has(id))byLocation.set(id,[]);byLocation.get(id).push(x)});const options=(d.locations||[]).map(l=>`<option value="${esc(l.name)}">${esc(l.name)} · ${l.medicineCount} medicines · ${l.stock} stock</option>`).join('');let rows='';for(const l of (d.locations||[])){const meds=byLocation.get(Number(l.id))||[];rows+=`<tr><td><strong>${esc(l.name)}</strong></td><td>${meds.length?meds.map(x=>`${esc(x.medicineName)} <small>${esc(x.batchNo||'')} · ${Number(x.quantity)} ${esc(x.unit||'Unit')}</small>`).join('<br>'):'—'}</td><td>${l.stock}</td></tr>`}return `<div class="page-head"><div><h2>Stock Location</h2><p>Create and manage medicine storage locations. Medicines added with the same name stay at their existing location unless moved by Stock Transfer.</p></div></div><div class="panel"><div class="form-grid inventory-form-grid"><label>New Stock Location<input id="new-stock-location" list="stock-location-list" placeholder="Enter location name (e.g. Rack-1)"><datalist id="stock-location-list">${options}</datalist></label><label>&nbsp;<button class="primary" id="save-stock-location" type="button">Add Location</button></label></div></div><div class="full-table" style="margin-top:20px"><table class="table"><thead><tr><th>LOCATION</th><th>MEDICINES STORED</th><th>TOTAL STOCK</th></tr></thead><tbody>${rows||'<tr><td colspan="3">No stock locations yet.</td></tr>'}</tbody></table></div>`}
  async function adjustmentPage(){return `<div class="page-head"><div><h2>Stock Adjustment</h2><p>Increase or decrease actual database stock with an auditable movement.</p></div></div><div class="panel"><div class="form-grid inventory-form-grid"><label>Medicine<select id="adj-medicine"><option value="">Select medicine</option></select></label><label>Batch<select id="adj-batch"><option value="">Select batch</option></select></label><label>Location<select id="adj-location"><option value="">Select location</option></select></label><label>Adjustment Type<select id="adj-type"><option value="INCREASE">Increase</option><option value="DECREASE">Decrease</option></select></label><label>Quantity<input id="adj-qty" type="number" min="0.01" step="0.01"></label><label>Reason<select id="adj-reason"><option>Opening Stock</option><option>Correction</option><option>Damage</option><option>Missing</option><option>Expired</option><option>Other</option></select></label><label>Date<input id="adj-date" type="date" value="${new Date().toISOString().slice(0,10)}"></label><label>Notes<textarea id="adj-notes"></textarea></label></div><div id="adj-preview" class="option-row" style="margin-top:16px">Select a batch to see previous and new stock.</div><button class="primary" id="adj-save">Save Adjustment</button></div>`}
  async function transferPage(){const d=await load('/api/inventory/stock-transfers');return `<div class="page-head"><div><h2>Stock Transfer</h2><p>Transfer stock between configured locations using a database transaction.</p></div></div><div class="panel"><div class="form-grid inventory-form-grid"><label>From Location<select id="tr-from"><option value="">Select location</option></select></label><label>To Location<select id="tr-to"><option value="">Select location</option></select></label><label>Medicine<select id="tr-medicine"><option value="">Select medicine</option></select></label><label>Batch<select id="tr-batch"><option value="">Select batch</option></select></label><label>Transfer Quantity<input id="tr-qty" type="number" min="0.01" step="0.01"></label><label>Transfer Date<input id="tr-date" type="date" value="${new Date().toISOString().slice(0,10)}"></label><label>Reason<input id="tr-reason" placeholder="Replenishment"></label><label>Notes<textarea id="tr-notes"></textarea></label></div><button class="primary" id="tr-save">Confirm Transfer</button></div><div class="full-table" style="margin-top:20px"><table class="table"><thead><tr><th>REFERENCE</th><th>FROM</th><th>TO</th><th>DATE</th><th>STATUS</th></tr></thead><tbody>${(d.transfers||[]).map(t=>`<tr><td><strong>${esc(t.referenceNo)}</strong></td><td>${esc(t.fromLocation)}</td><td>${esc(t.toLocation)}</td><td>${date(t.transferDate)}</td><td><span class="status okay">Completed</span></td></tr>`).join('')||'<tr><td colspan="5">No stock transfers yet.</td></tr>'}</tbody></table></div>`}
  async function expiryPage(){const d=await load('/api/inventory/expiry');const records=Array.isArray(d.records)?d.records:[];const rows=list=>list.length?list.map(x=>`<tr><td><strong>${esc(x.medicineName)}</strong></td><td>${esc(x.batchNo)}</td><td>${date(x.mfgDate)}</td><td>${date(x.expiryDate)}</td><td>${x.daysRemaining}</td><td>${x.quantity}</td><td>${money(x.mrp)}</td><td>${esc(x.supplier||'—')}</td><td><span class="status ${statusClass(x.status)}">${esc(x.status)}</span></td><td><button class="more" data-view-medicine="${x.medicineId}">View</button></td></tr>`).join(''):'<tr><td colspan="10"><div class="empty">No expiry records in this filter.</div></td></tr>';return `<div class="page-head"><div><h2>Expiry Management</h2><p>Actual days remaining and batch status calculated from today's date.</p></div></div><div class="toolbar"><button class="secondary active" data-expiry-filter="all">All</button><button class="secondary" data-expiry-filter="30">30 Days</button><button class="secondary" data-expiry-filter="60">60 Days</button><button class="secondary" data-expiry-filter="90">90 Days</button><button class="secondary" data-expiry-filter="expired">Expired</button></div><div class="full-table"><table class="table"><thead><tr><th>MEDICINE</th><th>BATCH NO.</th><th>MFG DATE</th><th>EXPIRY DATE</th><th>DAYS REMAINING</th><th>QUANTITY</th><th>MRP</th><th>SUPPLIER</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody id="expiry-results">${rows(records)}</tbody></table></div><script type="application/json" id="expiry-data">${JSON.stringify(records).replace(/</g,'\u003c')}</script>`}
    async function damagePage(){const d=await load('/api/inventory/damage');return `<div class="page-head"><div><h2>Damage Stock</h2><p>Remove damaged quantities from actual stock and keep the audit trail.</p></div></div><div class="panel"><div class="form-grid inventory-form-grid"><label>Medicine<select id="damage-medicine"><option value="">Select medicine</option></select></label><label>Batch<select id="damage-batch"><option value="">Select batch</option></select></label><label>Available Stock<input id="damage-available" readonly></label><label>Damaged Quantity<input id="damage-qty" type="number" min="0.01" step="0.01"></label><label>Damage Reason<select id="damage-reason"><option>Broken</option><option>Leakage</option><option>Damaged Packaging</option><option>Storage Damage</option><option>Other</option></select></label><label>Date<input id="damage-date" type="date" value="${new Date().toISOString().slice(0,10)}"></label><label>Notes<textarea id="damage-notes"></textarea></label></div><button class="primary" id="damage-save">Save Damage</button></div><div class="full-table" style="margin-top:20px"><table class="table"><thead><tr><th>MEDICINE</th><th>BATCH</th><th>QUANTITY</th><th>REASON</th><th>DATE</th><th>USER</th></tr></thead><tbody>${(d.records||[]).map(x=>`<tr><td>${esc(x.medicineName)}</td><td>${esc(x.batchNo)}</td><td>${x.quantity}</td><td>${esc(x.reason)}</td><td>${date(x.date)}</td><td>${esc(x.user||'—')}</td></tr>`).join('')||'<tr><td colspan="6">No damage records.</td></tr>'}</tbody></table></div>`}
  async function populateMedicineSelect(selectId,batchId,options={}){const d=await load('/api/inventory/medicines?limit=5000');const s=document.getElementById(selectId);if(!s)return;const medicines=[...new Map((d.records||[]).filter(m=>Number(m.medicineId)>0).map(m=>[Number(m.medicineId),m])).values()];s.innerHTML='<option value="">Select medicine</option>'+medicines.map(m=>`<option value="${m.medicineId}">${esc(m.name)}</option>`).join('');const b=document.getElementById(batchId);if(b)b.innerHTML='<option value="">Select batch</option>';const refreshBatches=async()=>{if(!b)return;b.innerHTML='<option value="">Select batch</option>';if(!s.value)return;const detail=await load(`/api/inventory/medicines/${Number(s.value)}`);let batches=detail.batches||[];if(options.locationSelectId){const loc=Number(document.getElementById(options.locationSelectId)?.value||0);if(loc){const stock=await load(`/api/inventory/location-stock?locationId=${loc}`);const allowed=new Set((stock.records||[]).filter(x=>Number(x.medicineId)===Number(s.value)&&Number(x.quantity)>0).map(x=>Number(x.batchId)));batches=batches.filter(x=>allowed.has(Number(x.id)))}}b.innerHTML='<option value="">Select batch</option>'+batches.map(x=>`<option value="${x.id}" data-quantity="${Number(x.quantity||0)}">${esc(x.batchNo)} · ${Number(x.quantity||0)} units · exp ${date(x.expiryDate)}</option>`).join('');const sync=()=>{const x=batches.find(y=>String(y.id)===String(b.value));const preview=document.getElementById('adj-preview');if(preview)preview.textContent=x?`Selected batch stock: ${Number(x.quantity||0)} units. Select a location to see location stock.`:'Select a batch.';if(document.getElementById('damage-available'))document.getElementById('damage-available').value=x?.quantity??''};b.onchange=sync;sync()};s.onchange=refreshBatches; if(options.locationSelectId)document.getElementById(options.locationSelectId)?.addEventListener('change',refreshBatches);}
  async function bindActionPage(tab){
    if(tab==='locations'){document.getElementById('save-stock-location').onclick=async()=>{try{const input=document.getElementById('new-stock-location');const name=input?.value.trim();if(!name){input?.focus();return notify('Enter a stock location name');}await api('/api/inventory/locations',{method:'POST',body:JSON.stringify({name})});notify('Stock location saved');renderInventory('locations')}catch(e){notify(e.message)}};return}
    if(tab==='adjustment'||tab==='transfer'||tab==='damage'){const ld=await load('/api/inventory/locations');const fill=id=>{const el=document.getElementById(id);if(el)el.innerHTML='<option value="">Select location</option>'+(ld.locations||[]).map(x=>`<option value="${x.id}" data-name="${esc(x.name)}">${esc(x.name)}</option>`).join('')};if(tab==='adjustment')fill('adj-location');if(tab==='transfer'){fill('tr-from');fill('tr-to')}await populateMedicineSelect(tab==='adjustment'?'adj-medicine':tab==='transfer'?'tr-medicine':'damage-medicine',tab==='adjustment'?'adj-batch':tab==='transfer'?'tr-batch':'damage-batch',tab==='adjustment'?{locationSelectId:'adj-location'}:tab==='transfer'?{locationSelectId:'tr-from'}:{});}
    if(tab==='adjustment'){const updatePreview=async()=>{const mid=Number(document.getElementById('adj-medicine')?.value||0),bid=Number(document.getElementById('adj-batch')?.value||0),loc=Number(document.getElementById('adj-location')?.value||0),qty=Number(document.getElementById('adj-qty')?.value||0),type=document.getElementById('adj-type')?.value||'INCREASE',p=document.getElementById('adj-preview');if(!p)return;if(!mid||!bid||!loc){p.textContent='Select medicine, batch and location.';return}try{const d=await load(`/api/inventory/location-stock?locationId=${loc}`),row=(d.records||[]).find(x=>Number(x.medicineId)===mid&&Number(x.batchId)===bid),old=Number(row?.quantity||0),next=type==='DECREASE'?old-qty:old+qty;p.textContent=`Previous Stock: ${old} units · Adjustment: ${qty||0} units · New Stock: ${Math.max(0,next)} units`;p.dataset.available=String(old)}catch{p.textContent='Unable to calculate location stock.'}};['adj-medicine','adj-batch','adj-location','adj-type','adj-qty'].forEach(id=>document.getElementById(id)?.addEventListener('change',updatePreview));document.getElementById('adj-qty')?.addEventListener('input',updatePreview);document.getElementById('adj-save').onclick=async()=>{try{const qty=Number(document.getElementById('adj-qty').value||0);if(!qty||qty<=0)throw new Error('Enter a valid adjustment quantity.');await api('/api/inventory/stock-adjustments',{method:'POST',body:JSON.stringify({medicineId:Number($('#adj-medicine').value),batchId:Number($('#adj-batch').value),locationId:Number($('#adj-location').value),adjustmentType:$('#adj-type').value,quantity:qty,reason:$('#adj-reason').value,notes:$('#adj-notes').value,date:$('#adj-date').value})});notify('Stock adjustment saved');renderInventory('adjustment')}catch(e){notify(e.message)}}}
    if(tab==='transfer'){document.getElementById('tr-from')?.addEventListener('change',async()=>{if(document.getElementById('tr-medicine')?.value)document.getElementById('tr-medicine').dispatchEvent(new Event('change'))});document.getElementById('tr-save').onclick=async()=>{try{const qty=Number($('#tr-qty').value||0);if(!qty||qty<=0)throw new Error('Enter a valid transfer quantity.');await api('/api/inventory/stock-transfers',{method:'POST',body:JSON.stringify({fromLocation:$('#tr-from option:checked')?.dataset.name||$('#tr-from').value,toLocation:$('#tr-to option:checked')?.dataset.name||$('#tr-to').value,medicineId:Number($('#tr-medicine').value),batchId:Number($('#tr-batch').value),quantity:qty,transferDate:$('#tr-date').value,reason:$('#tr-reason').value,notes:$('#tr-notes').value})});notify('Stock transfer completed');renderInventory('transfer')}catch(e){notify(e.message)}}}
    if(tab==='damage')document.getElementById('damage-save').onclick=async()=>{try{const qty=Number($('#damage-qty').value||0);if(!qty||qty<=0)throw new Error('Enter a valid damaged quantity.');await api('/api/inventory/damage',{method:'POST',body:JSON.stringify({medicineId:Number($('#damage-medicine').value),batchId:Number($('#damage-batch').value),quantity:qty,reason:$('#damage-reason').value,date:$('#damage-date').value,notes:$('#damage-notes').value})});notify('Damage stock recorded');renderInventory('damage')}catch(e){notify(e.message)}};
    if(tab==='expiry'){const raw=document.getElementById('expiry-data')?.textContent||'[]';let records=[];try{records=JSON.parse(raw)}catch{};const body=document.getElementById('expiry-results');const render=list=>{body.innerHTML=list.length?list.map(x=>`<tr><td><strong>${esc(x.medicineName)}</strong></td><td>${esc(x.batchNo)}</td><td>${date(x.mfgDate)}</td><td>${date(x.expiryDate)}</td><td>${x.daysRemaining}</td><td>${x.quantity}</td><td>${money(x.mrp)}</td><td>${esc(x.supplier||'—')}</td><td><span class="status ${statusClass(x.status)}">${esc(x.status)}</span></td><td><button class="more" data-view-medicine="${x.medicineId}">View</button></td></tr>`).join(''):'<tr><td colspan="10"><div class="empty">No expiry records in this filter.</div></td></tr>';document.querySelectorAll('[data-view-medicine]').forEach(b=>b.onclick=()=>viewMedicine(Number(b.dataset.viewMedicine)))};document.querySelectorAll('[data-expiry-filter]').forEach(btn=>btn.onclick=()=>{const f=btn.dataset.expiryFilter;document.querySelectorAll('[data-expiry-filter]').forEach(x=>x.classList.toggle('active',x===btn));render(records.filter(x=>f==='all'?true:f==='expired'?x.daysRemaining<0:x.daysRemaining>=0&&x.daysRemaining<=Number(f))) });render(records)}
  }
  function instantInventoryShell(tab){
    if(tab!=='medicines')return `<div class="page-head"><div><h2>${tab==='adjustment'?'Stock Adjustment':tab==='transfer'?'Stock Transfer':tab==='expiry'?'Expiry Management':'Damage Stock'}</h2><p>Inventory & stock management.</p></div></div><div class="panel"><p class="inventory-loading" aria-live="polite">Loading inventory data…</p></div>`;
    const s=cache?.summary||{totalMedicines:0,inStock:0,lowStock:0,nearExpiry:0,expired:0,inventoryValue:0};
    return `<div class="page-head"><div><h2>Medicine List</h2><p>Real medicine, batch and stock records from your database.</p></div><div class="action-group"><button class="secondary" id="inventory-export">⇩ Export</button><button class="primary" id="inventory-add">+ Add Medicine</button></div></div><div id="inventory-summary-cards">${cards(s)}</div><div class="toolbar"><input id="inventory-search" class="search" value="${esc(document.getElementById('inventory-search')?.value||'')}" placeholder="⌕ Search medicine, generic name, barcode or batch"><select id="inventory-category" class="secondary"><option value="">All categories</option></select><select id="inventory-status" class="secondary"><option value="">All stock status</option><option>In Stock</option><option>Low Stock</option><option>Near Expiry</option><option>Expired</option><option>Out of Stock</option></select></div><div id="inventory-results-table">${cache?.records?.length?table(cache.records):table([])}</div>`;
  }
  async function renderInventory(tab='medicines'){
    const authToken=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
    if(!authToken)return;
    activeTab=['medicines','locations','adjustment','transfer','expiry','damage'].includes(tab)?tab:'medicines';inventoryNav();document.querySelectorAll('#inventory-subnav [data-inventory-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.inventoryTab===activeTab);b.setAttribute('aria-current',b.dataset.inventoryTab===activeTab?'page':'false')});document.querySelectorAll('.nav-item').forEach(n=>n.classList.toggle('active',n.dataset.page==='inventory'));document.getElementById('crumb').textContent='Inventory & Stock';document.getElementById('page-title').textContent='Inventory';const root=document.getElementById('content');
    root.innerHTML=instantInventoryShell(tab);bindMedicines();
    try{
      let html;
      if(tab==='medicines'){
        const search=document.getElementById('inventory-search'),cat=document.getElementById('inventory-category'),status=document.getElementById('inventory-status');
        const q=search?.value||'',category=cat?.value||'',stockStatus=status?.value||'';
        const result=await load(`/api/inventory/medicines?search=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}&status=${encodeURIComponent(stockStatus)}&page=1&limit=5000`);cache=result;
        const currentSearch=document.getElementById('inventory-search');
        if(currentSearch&&document.activeElement!==currentSearch)currentSearch.value=q;
        html=await medicinesPage();
      } else html=tab==='locations'?await locationsPage():tab==='adjustment'?await adjustmentPage():tab==='transfer'?await transferPage():tab==='expiry'?await expiryPage():await damagePage();
      if(tab==='medicines'&&document.getElementById('content')!==root)return;
      root.innerHTML=html;bindMedicines();await bindActionPage(tab);
    }catch(e){
      notify?.(`Inventory refresh failed: ${e.message}`);
    }
  }
  function printMedicineList(){
    const records=Array.isArray(cache?.records)?cache.records:[];
    const q=document.getElementById('inventory-search')?.value||'';
    const category=document.getElementById('inventory-category')?.value||'';
    const status=document.getElementById('inventory-status')?.value||'';
    const rows=records.length?records.map(m=>`<tr><td><strong>${esc(m.name||'—')}</strong><small>${esc(m.manufacturer||m.brandName||'')} · Unit: ${esc(m.unit||'—')}</small></td><td>${esc(m.genericName||'—')}</td><td>${esc(m.category||'—')}</td><td>${esc(m.medicineType||'—')}</td><td>${esc(m.packSize||m.packagingSize||'—')}</td><td>${esc(m.packUnit||m.packagingUnit||'—')}</td><td>${esc(m.batchNo||'—')}</td><td>${date(m.expiryDate)}</td><td>${Number(m.stock||0)}</td><td>${money(m.mrp)}</td><td>${money(m.purchaseRate)}</td><td>${money(m.saleRate)}</td><td>${Number(m.gst||0)}%</td><td>${esc(m.status||'—')}</td></tr>`).join(''):`<tr><td colspan="15" class="empty">No medicine records found.</td></tr>`;
    const now=new Date().toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'});
    const filterText=[q?`Search: ${esc(q)}`:'',category?`Category: ${esc(category)}`:'',status?`Status: ${esc(status)}`:''].filter(Boolean).join(' · ');
    const html=`<!doctype html><html><head><meta charset="utf-8"><title>Medicine List - Print</title><style>
      *{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#173f4b;font-family:Arial,Helvetica,sans-serif}body{padding:18px}
      .report{width:100%;max-width:1500px;margin:0 auto}.brand{background:#087f72;color:#fff;padding:18px 22px;border-radius:8px 8px 0 0}.brand h1{margin:0;font-size:25px}.brand p{margin:5px 0 0;font-size:12px;opacity:.9}
      .heading{padding:16px 2px 12px}.heading h2{margin:0;font-size:20px}.heading p{margin:5px 0 0;color:#637b82;font-size:12px}.filters{margin-top:6px;color:#637b82;font-size:11px}
      .table-wrap{overflow:visible;border:1px solid #d6e5e2;border-radius:0 0 8px 8px}table{width:100%;border-collapse:collapse;table-layout:auto}thead th{background:#145b54;color:#fff;font-size:10px;font-weight:700;text-align:left;padding:9px 7px;border-right:1px solid rgba(255,255,255,.18);white-space:nowrap}tbody td{font-size:10px;padding:8px 7px;border-bottom:1px solid #dfeae8;vertical-align:top;word-break:normal;overflow-wrap:anywhere}tbody tr:last-child td{border-bottom:0}td strong{display:block;font-size:10px}td small{display:block;margin-top:3px;color:#72858a;font-size:8px;line-height:1.35}.empty{text-align:center;padding:18px!important;color:#6f8388}.footer{margin-top:9px;color:#70868b;font-size:9px}
      @page{size:A4 landscape;margin:8mm}@media print{body{padding:0}.report{max-width:none}.brand{border-radius:0}.table-wrap{border-radius:0;border-left:0;border-right:0}thead{display:table-header-group}tr{break-inside:avoid} }
      @media screen and (max-width:900px){body{padding:10px}.table-wrap{overflow-x:auto}table{min-width:1200px}}
    </style></head><body><main class="report"><div class="brand"><h1>Pragati Medical Store</h1><p>Medicine & Inventory Report</p></div><div class="heading"><h2>Medicine List</h2><p>Medicine, batch, stock and pricing details</p>${filterText?`<div class="filters">${filterText}</div>`:''}</div><div class="table-wrap"><table><thead><tr><th>MEDICINE NAME</th><th>GENERIC NAME</th><th>CATEGORY</th><th>MEDICINE TYPE</th><th>PACKAGING SIZE</th><th>PACKAGING UNIT</th><th>BATCH NO.</th><th>EXPIRY DATE</th><th>STOCK</th><th>MRP</th><th>PURCHASE RATE</th><th>SALE RATE</th><th>GST %</th><th>STATUS</th></tr></thead><tbody>${rows}</tbody></table></div><div class="footer">Computer generated medicine report · ${esc(now)}</div></main></body></html>`;
    let frame=document.getElementById('msms-medicine-print-frame');
    if(frame)frame.remove();
    frame=document.createElement('iframe');frame.id='msms-medicine-print-frame';frame.setAttribute('aria-hidden','true');frame.style.cssText='position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
    document.body.appendChild(frame);
    const doc=frame.contentDocument||frame.contentWindow.document;doc.open();doc.write(html);doc.close();
    const doPrint=()=>{try{frame.contentWindow.focus();frame.contentWindow.print()}catch(e){console.warn('Medicine print failed:',e)}setTimeout(()=>frame.remove(),1500)};
    if(frame.contentDocument.readyState==='complete')setTimeout(doPrint,80);else frame.addEventListener('load',()=>setTimeout(doPrint,80),{once:true});
  }
  function exportInventory(){const rows=[['Medicine','Batch','Expiry','Stock','MRP','Purchase Rate','Sale Rate','GST','Status'],...(cache?.records||[]).map(m=>[m.name,m.batchNo,m.expiryDate,m.stock,m.mrp,m.purchaseRate,m.saleRate,m.gst,m.status])];const blob=new Blob([rows.map(r=>r.map(x=>`"${String(x??'').replace(/"/g,'""')}"`).join(',')).join('\n')],{type:'text/csv'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`inventory-${new Date().toISOString().slice(0,10)}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500)}

  async function syncProfileFromDatabase(){
    const app=document.getElementById('app');
    if(!app || app.classList.contains('hidden')) return;
    const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';if(!token)return;
    try{const r=await api('/api/profile');if(r.user){currentUser={...currentUser,...r.user,photo:r.user.profilePhoto||currentUser.photo||''};localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}'),...currentUser}));window.updateUserUI?.()}}catch(e){console.warn('Profile sync skipped:',e.message)}
  }
  function attachProfileUpload(){
    const input=document.getElementById('photo-upload');if(!input||input.dataset.dbPhotoHandler)return;input.dataset.dbPhotoHandler='inventory-legacy';
    input.onchange=async event=>{const file=event.target.files?.[0];if(!file)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type)){notify('Choose a JPG, PNG or WEBP profile photo');input.value='';return}if(file.size>10*1024*1024){notify('Profile photo must be 10 MB or smaller');input.value='';return}try{notify('Uploading profile photo...');const reader=new FileReader();const data=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Could not read file'));reader.readAsDataURL(file)});const uploaded=await api('/api/uploads',{method:'POST',body:JSON.stringify({fileName:file.name,mimeType:file.type,data})});await api('/api/profile-photo',{method:'POST',body:JSON.stringify({fileUrl:uploaded.fileUrl})});currentUser.photo=uploaded.fileUrl;localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}'),...currentUser}));const preview=document.getElementById('modal-photo');if(preview){preview.src=uploaded.fileUrl;preview.classList.remove('hidden')}window.updateUserUI?.();notify('Profile photo uploaded and saved to database');input.value=''}catch(e){notify(e.message)}};
  }
  const profileObserver=new MutationObserver(()=>attachProfileUpload());profileObserver.observe(document.body,{subtree:true,childList:true});
  syncProfileFromDatabase();
  window.renderInventory=renderInventory;window.openInventory=()=>renderInventory('medicines');window.viewMedicine=viewMedicine;window.editMedicine=editMedicine;window.deleteInventoryMedicine=deleteInventoryMedicine;
  const oldOpen=window.openPage;window.openPage=function(page){
    const inventoryPage=page==='inventory'||page==='medicines';
    const subnav=document.getElementById('inventory-subnav');
    if(!inventoryPage&&subnav){subnav.querySelectorAll('[data-inventory-tab]').forEach(b=>{b.classList.remove('active');b.setAttribute('aria-current','false')})}
    if(inventoryPage)return renderInventory('medicines');
    return oldOpen?oldOpen(page):undefined;
  };
  const oldStart=window.startApp;window.startApp=function(name){const r=oldStart?oldStart(name):undefined;setTimeout(inventoryNav,0);return r};
  inventoryNav();
})();


/* Mobile sidebar safety: dynamically generated Inventory controls */
document.addEventListener('click', e=>{
  if(window.innerWidth>1024 && !window.matchMedia('(pointer: coarse)').matches)return;

  const item=e.target.closest(
    '#inventory-subnav [data-inventory-tab], .nav-item[data-page="inventory"]'
  );
  if(!item)return;

  setTimeout(()=>{
    const sidebar=document.querySelector('#app .sidebar, .sidebar');
    sidebar?.classList.remove('open','active');
    document.body.classList.remove('sidebar-open');
    document.documentElement.classList.remove('sidebar-open');

    document.querySelectorAll(
      '.sidebar-overlay, .mobile-sidebar-overlay, .nav-overlay'
    ).forEach(el=>{
      el.classList.remove('open','active');
      el.style.display='';
    });
  },0);
});
