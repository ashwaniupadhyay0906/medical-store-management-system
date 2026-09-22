/* Authoritative final repair: database-backed transactions, Trash, inventory actions and live search. */
(function(){
  'use strict';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,options={})=>{
    const headers=new Headers(options.headers||{});headers.set('Accept','application/json');
    if(options.body!==undefined&&!headers.has('Content-Type'))headers.set('Content-Type','application/json');
    const t=token();if(t)headers.set('Authorization',`Bearer ${t}`);
    const r=await fetch(url,{...options,headers});const d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||`Request failed (${r.status})`);return d;
  };
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const notifySafe=m=>{if(typeof window.notify==='function')window.notify(m);};
  const closeModal=()=>document.getElementById('account-modal')?.classList.add('hidden');

  async function deleteAllTransactions(){
    try{
      const summary=(await api('/api/inventory/summary')).summary||{};
      const hasStock=Number(summary.inStock||0)>0||Number(summary.inventoryValue||0)>0||Number(summary.totalMedicines||0)>0;
      if(!hasStock){
        const probe=await api('/api/trash?search=');
        void probe;
      }
      if(!confirm('Delete all transactions? All transaction records will be moved to Trash and stock will be recalculated.'))return;
      const result=await api('/api/inventory/clear-all-transactions',{method:'POST',body:'{}'});
      if(typeof window.storeData==='function'&&typeof window.saveStore==='function'){const d=storeData();d.sales=[];d.purchases=[];d.returns=[];d.expenses=[];d.outstanding=0;d.inventoryValue=0;d.medicines=(d.medicines||[]).map(m=>({...m,qty:0,quantity:0}));saveStore(d)}
      if(typeof window.render==='function')window.render('dashboard');
      notifySafe('All transactions moved to Trash successfully.');
      return result;
    }catch(e){notifySafe(`Delete all failed: ${e.message}`)}
  }
  window.deleteAllTransactions=deleteAllTransactions;

  /* Inventory medicine edit: same real fields as Add Medicine, without replacing the record. */
  async function editMedicine(id){
    try{
      const d=await api(`/api/inventory/medicines/${Number(id)}`),m=d.medicine||{},batches=Array.isArray(d.batches)?d.batches:[],first=batches[0]||{};
      const options=(list,selected='')=>list.map(v=>`<option value="${esc(v)}" ${String(v)===String(selected)?'selected':''}>${esc(v)}</option>`).join('');
      const types=['Tablet','Capsule','Syrup','Suspension','Drops','Injection','Cream','Ointment','Gel','Lotion','Powder','Granules','Inhaler','Respules','Spray','Mouthwash','Gargle','Solution','Suppository','Pessary','Patch','Sachet','Lozenge','Chewable Tablet','Dispersible Tablet','Effervescent Tablet','Dry Syrup','Oral Solution','Medicinal Oil','Medicated Shampoo'];
      const units=(typeof medicineUnits!=='undefined'&&Array.isArray(medicineUnits)?medicineUnits:['Tablet','Capsule','Strip','Bottle','Box','Vial','Ampoule','Injection','Syrup','Suspension','Drops','Cream','Ointment','Gel','Tube','Powder','Sachet','Packet','Piece','Pack','Spray','Inhaler','Patch','Suppository','Kit']);
      const packs=(typeof packingUnits!=='undefined'&&Array.isArray(packingUnits)?packingUnits:['Tablet','Capsule','ml','mg','g','kg','Strip','Bottle','Box','Tube','Sachet','Packet','Piece','Pack','Vial','Ampoule','Unit']);
      const cats=(typeof completeMedicineCategories!=='undefined'&&Array.isArray(completeMedicineCategories)?completeMedicineCategories:(typeof medicineCategories!=='undefined'&&Array.isArray(medicineCategories)?medicineCategories:[]));
      const batchOptions=batches.map((b,i)=>`<option value="${Number(b.id)}" ${i===0?'selected':''}>${esc(b.batchNo||'Batch')} · Qty ${Number(b.quantity||0)}</option>`).join('');
      modal('Edit Medicine','Update the existing medicine record. Medicine ID and stock history are preserved.',`<div class="form-grid">
        <label>Medicine Name *<input id="auth-edit-name" value="${esc(m.name)}"></label>
        <label>Generic Name<input id="auth-edit-generic" value="${esc(m.genericName||'')}"></label>
        <label>Brand Name<input id="auth-edit-brand" value="${esc(m.brandName||'')}"></label>
        <label>Medicine Code<input id="auth-edit-code" value="${esc(m.medicineCode||'')}"></label>
        <label>Medicine Type<select id="auth-edit-type"><option value="">Select medicine type</option>${options(types,m.medicineType)}</select></label>
        <label>Medicine Unit<select id="auth-edit-unit"><option value="">Select medicine unit</option>${options(units,m.unit)}</select></label>
        <label>Category<select id="auth-edit-category"><option value="">Select category</option>${options(cats,m.category)}</select></label>
        <label>Strength<input id="auth-edit-strength" value="${esc(m.strength||'')}"></label>
        <label>Packaging Size<input id="auth-edit-pack" value="${esc(m.packSize||'')}"></label>
        <label>Packaging Unit<select id="auth-edit-pack-unit"><option value="">Select packaging unit</option>${options(packs,first.packUnit||m.packagingUnit||m.unit||'')}</select></label>
        <label>Manufacturer<input id="auth-edit-manufacturer" value="${esc(m.manufacturer||'')}"></label>
        <label>Barcode<input id="auth-edit-barcode" value="${esc(m.barcode||'')}"></label>
        <label>HSN Code<input id="auth-edit-hsn" value="${esc(m.hsnCode||'')}"></label>
        <label>GST %<input id="auth-edit-gst" type="number" min="0" step="0.01" value="${Number(m.gst||0)}"></label>
        <label>Batch to edit<select id="auth-edit-batch-id"><option value="">No batch selected</option>${batchOptions}</select></label>
        <label>Batch No.<input id="auth-edit-batch" value="${esc(first.batchNo||'')}"></label>
        <label>Mfg Date<input id="auth-edit-mfg" type="date" value="${esc(first.mfgDate||'')}"></label>
        <label>Expiry Date<input id="auth-edit-expiry" type="date" value="${esc(first.expiryDate||'')}"></label>
        <label>Stock Quantity<input id="auth-edit-qty" type="number" min="0" step="0.01" value="${Number(first.quantity||0)}"></label>
        <label>Purchase Rate<input id="auth-edit-purchase" type="number" min="0" step="0.01" value="${Number(first.purchaseRate||m.purchaseRate||0)}"></label>
        <label>MRP<input id="auth-edit-mrp" type="number" min="0" step="0.01" value="${Number(first.mrp||m.mrp||0)}"></label>
        <label>Sale Rate<input id="auth-edit-sale" type="number" min="0" step="0.01" value="${Number(first.sellingRate||m.saleRate||0)}"></label>
        <label>Reorder Level<input id="auth-edit-reorder" type="number" min="0" step="0.01" value="${Number(m.reorderLevel||0)}"></label>
        <label>Prescription Required<select id="auth-edit-rx"><option value="0" ${!m.prescriptionRequired?'selected':''}>No</option><option value="1" ${m.prescriptionRequired?'selected':''}>Yes</option></select></label>
        <label>Storage Condition<input id="auth-edit-storage" value="${esc(m.storageCondition||'')}"></label>
        <label>Default Supplier<input id="auth-edit-supplier" type="number" min="0" value="${m.defaultSupplierId?Number(m.defaultSupplierId):''}" placeholder="Supplier ID"></label>
        <label>Active/Inactive<select id="auth-edit-active"><option value="1" ${m.active?'selected':''}>Active</option><option value="0" ${!m.active?'selected':''}>Inactive</option></select></label>
        <label>Description<textarea id="auth-edit-description">${esc(m.description||'')}</textarea></label>
      </div>`,'Save changes');
      const setBatch=b=>{if(!b)return;document.getElementById('auth-edit-batch').value=b.batchNo||'';document.getElementById('auth-edit-mfg').value=b.mfgDate||'';document.getElementById('auth-edit-expiry').value=b.expiryDate||'';document.getElementById('auth-edit-qty').value=Number(b.quantity||0);document.getElementById('auth-edit-purchase').value=Number(b.purchaseRate||0);document.getElementById('auth-edit-mrp').value=Number(b.mrp||0);document.getElementById('auth-edit-sale').value=Number(b.sellingRate||0)};
      document.getElementById('auth-edit-batch-id')?.addEventListener('change',()=>setBatch(batches.find(b=>String(b.id)===String(document.getElementById('auth-edit-batch-id').value))));
      document.getElementById('modal-save').onclick=async()=>{try{
        const body={name:document.getElementById('auth-edit-name').value.trim(),genericName:document.getElementById('auth-edit-generic').value.trim(),brandName:document.getElementById('auth-edit-brand').value.trim(),medicineCode:document.getElementById('auth-edit-code').value.trim(),medicineType:document.getElementById('auth-edit-type').value,unit:document.getElementById('auth-edit-unit').value||'Tablet',category:document.getElementById('auth-edit-category').value,strength:document.getElementById('auth-edit-strength').value.trim(),packSize:document.getElementById('auth-edit-pack').value.trim(),packUnit:document.getElementById('auth-edit-pack-unit').value,manufacturer:document.getElementById('auth-edit-manufacturer').value.trim(),barcode:document.getElementById('auth-edit-barcode').value.trim(),hsnCode:document.getElementById('auth-edit-hsn').value.trim(),gstPercent:Number(document.getElementById('auth-edit-gst').value||0),reorderLevel:Number(document.getElementById('auth-edit-reorder').value||0),prescriptionRequired:Number(document.getElementById('auth-edit-rx').value||0),storageCondition:document.getElementById('auth-edit-storage').value.trim(),defaultSupplierId:Number(document.getElementById('auth-edit-supplier').value||0)||null,active:Number(document.getElementById('auth-edit-active').value),description:document.getElementById('auth-edit-description').value};
        const batchId=Number(document.getElementById('auth-edit-batch-id').value||0);if(batchId)Object.assign(body,{batchId,batchNo:document.getElementById('auth-edit-batch').value.trim(),mfgDate:document.getElementById('auth-edit-mfg').value,expiryDate:document.getElementById('auth-edit-expiry').value,quantity:Number(document.getElementById('auth-edit-qty').value||0),purchaseRate:Number(document.getElementById('auth-edit-purchase').value||0),mrp:Number(document.getElementById('auth-edit-mrp').value||0),sellingRate:Number(document.getElementById('auth-edit-sale').value||0)});
        if(!body.name)throw new Error('Medicine name is required.');await api(`/api/inventory/medicines/${Number(id)}`,{method:'PUT',body:JSON.stringify(body)});closeModal();notifySafe('Medicine updated successfully.');window.renderInventory?.('medicines');
      }catch(e){notifySafe(e.message)}};
    }catch(e){notifySafe(e.message)}
  }
  window.editMedicine=editMedicine;

  const inventorySelected=new Set();
  function selectedVisibleIds(){return [...document.querySelectorAll('[data-select-medicine]:checked')].map(x=>Number(x.dataset.selectMedicine)).filter(Number.isSafeInteger)}
  function refreshInventorySelection(){
    const boxes=[...document.querySelectorAll('[data-select-medicine]')],master=document.getElementById('inventory-select-all');boxes.forEach(b=>b.checked=inventorySelected.has(Number(b.dataset.selectMedicine)));if(master){master.checked=boxes.length>0&&boxes.every(b=>b.checked);master.indeterminate=boxes.some(b=>b.checked)&&!master.checked}
  }
  function injectInventoryControls(){
    const print=document.getElementById('inventory-print');if(print)print.remove();
    const toolbar=document.querySelector('#content .toolbar');if(!toolbar||toolbar.dataset.authoritativeControls==='1')return;
    toolbar.dataset.authoritativeControls='1';
    const select=document.createElement('label');select.className='inventory-select-all-control';select.innerHTML='<input type="checkbox" id="inventory-select-all"> <span>Select All</span>';toolbar.appendChild(select);
    const actions=document.createElement('div');actions.className='inventory-bulk-actions';actions.style.display='inline-flex';actions.style.gap='8px';
    actions.innerHTML='<button type="button" class="secondary" id="inventory-delete-selected">Delete Selected</button><button type="button" class="danger" id="inventory-delete-all">Delete All</button>';toolbar.appendChild(actions);
    select.querySelector('input').onchange=e=>{document.querySelectorAll('[data-select-medicine]').forEach(b=>{b.checked=e.target.checked;const id=Number(b.dataset.selectMedicine);if(e.target.checked)inventorySelected.add(id);else inventorySelected.delete(id)});refreshInventorySelection()};
    document.querySelectorAll('[data-select-medicine]').forEach(b=>b.onchange=()=>{const id=Number(b.dataset.selectMedicine);if(b.checked)inventorySelected.add(id);else inventorySelected.delete(id);refreshInventorySelection()});
    document.getElementById('inventory-delete-selected').onclick=async()=>{const ids=selectedVisibleIds();if(!ids.length){notifySafe('Select at least one medicine.');return}if(!confirm(`Move ${ids.length} selected medicine${ids.length===1?'':'s'} to Trash?`))return;try{await api('/api/inventory/medicines/delete-selected',{method:'POST',body:JSON.stringify({ids})});ids.forEach(id=>inventorySelected.delete(id));if(typeof window.storeData==='function'&&typeof window.saveStore==='function'){const d=storeData();d.medicines=(d.medicines||[]).filter(m=>!ids.includes(Number(m.id)));saveStore(d)}notifySafe('Selected medicines moved to Trash successfully.');await window.renderInventory?.('medicines')}catch(e){notifySafe(e.message)}};
    document.getElementById('inventory-delete-all').onclick=async()=>{if(!confirm('Move all medicines in Inventory → Medicine List to Trash?'))return;try{await api('/api/inventory/medicines/delete-all',{method:'POST',body:'{}'});inventorySelected.clear();if(typeof window.storeData==='function'&&typeof window.saveStore==='function'){const d=storeData();d.medicines=[];saveStore(d)}notifySafe('All medicines moved to Trash successfully.');await window.renderInventory?.('medicines')}catch(e){notifySafe(e.message)}};
    refreshInventorySelection();
  }
  document.addEventListener('change',e=>{const box=e.target?.closest?.('[data-select-medicine]');if(!box)return;const id=Number(box.dataset.selectMedicine);if(box.checked)inventorySelected.add(id);else inventorySelected.delete(id);refreshInventorySelection()},true);
  window.__refreshInventoryBulk=refreshInventorySelection;
  const originalRenderInventory=window.renderInventory;
  if(originalRenderInventory){window.renderInventory=async function(tab){const r=await originalRenderInventory(tab);setTimeout(injectInventoryControls,0);return r}}
  setTimeout(injectInventoryControls,0);

  /* Authoritative medicine delete handler: backend snapshot + real DB transaction. */
  document.addEventListener('click',async e=>{
    const del=e.target?.closest?.('[data-delete-medicine]');if(!del)return;e.preventDefault();e.stopImmediatePropagation();
    const id=Number(del.dataset.deleteMedicine);if(!Number.isSafeInteger(id))return;
    if(!confirm('Move this medicine to Trash? Its complete medicine and batch data will be preserved.'))return;
    try{await api(`/api/inventory/medicines/${id}`,{method:'DELETE'});inventorySelected.delete(id);if(typeof window.storeData==='function'&&typeof window.saveStore==='function'){const d=storeData();d.medicines=(d.medicines||[]).filter(m=>String(m.id)!==String(id));saveStore(d)}notifySafe('Medicine moved to Trash successfully.');await window.renderInventory?.('medicines')}catch(err){notifySafe(err.message)}
  },true);
  document.addEventListener('click',e=>{const edit=e.target?.closest?.('[data-edit-medicine]');if(!edit)return;e.preventDefault();e.stopImmediatePropagation();editMedicine(Number(edit.dataset.editMedicine))},true);

  /* Trash is owned exclusively by trash-authoritative-controller.js. */

  /* Dashboard/header global search: real backend records, first-character live and navigable. */
  let globalSearchSequence=0;async function renderGlobalResults(q){const root=document.getElementById('global-search-results');if(!root)return;const query=String(q||'').trim(),sequence=++globalSearchSequence;if(!query){root.innerHTML='<p>Type a medicine, customer, supplier, invoice or purchase order.</p>';return}try{const d=await api(`/api/search/global?q=${encodeURIComponent(query)}`);if(sequence!==globalSearchSequence)return;const items=d.results||[];root.innerHTML=items.length?items.map(x=>`<button type="button" class="support-link header-live-result" data-global-page="${esc(x.page)}" data-global-id="${Number(x.id)||0}"><strong>${esc(x.type)}: ${highlight(x.title,query)}</strong><small>${highlight(x.detail,query)}</small></button>`).join(''):'<p>No matching live record found.</p>';root.querySelectorAll('[data-global-page]').forEach(b=>b.onclick=()=>openGlobalRecord(b.dataset.globalPage,Number(b.dataset.globalId)))}catch(e){if(sequence===globalSearchSequence)root.innerHTML=`<p>${esc(e.message)}</p>`}}
  function openGlobalRecord(page,id){closeModal();if(page==='inventory'){window.renderInventory?.('medicines');setTimeout(()=>window.viewMedicine?.(id),250);return}if(page==='sales'){window.openPage?.('sales');return}if(page==='purchases'){window.openPage?.('purchases');return}if(page==='customers'){window.openPage?.('customers');return}if(page==='suppliers'){window.openPage?.('suppliers');return}}
  function openGlobalSearchAuthoritative(){modal('Search live records','Start typing to search actual software records.',`<div class="account-section"><label>Search<input id="global-search-input" autofocus placeholder="Medicine, customer, invoice or purchase order"></label><div id="global-search-results" style="max-height:340px;overflow:auto"></div></div>`,'');const input=document.getElementById('global-search-input');input.oninput=()=>renderGlobalResults(input.value);renderGlobalResults('');setTimeout(()=>input?.focus(),0)}
  window.openGlobalSearch=openGlobalSearchAuthoritative;
  document.addEventListener('click',e=>{const search=e.target?.closest?.('.header-actions .icon-btn:not(.notification),.global-search-button');if(!search)return;e.preventDefault();e.stopImmediatePropagation();openGlobalSearchAuthoritative()},true);

  /* Keep only safe client-side highlighting for existing search results; actual filtering stays server-backed. */
  const style=document.createElement('style');style.textContent='.live-search-highlight{background:#ffe66d;color:inherit;padding:0 1px;border-radius:2px}';document.head.appendChild(style);
  const observer=new MutationObserver(()=>{if(document.querySelector('.nav-item[data-page="inventory"].active'))setTimeout(injectInventoryControls,0)});observer.observe(document.body,{childList:true,subtree:true});
})();
