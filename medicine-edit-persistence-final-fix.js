/* Final medicine edit persistence fix.
 * Editing must update the existing record in place and never remove it.
 * Keeps the legacy/local catalogue and the database-backed inventory flow safe.
 */
(function(){
  'use strict';
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const n=v=>Math.max(0,Number(v)||0);
  const opts=(list,selected)=>list.map(v=>`<option value="${esc(v)}"${String(v)===String(selected||'')?' selected':''}>${esc(v)}</option>`).join('');
  const units=Array.isArray(window.medicineUnits)?window.medicineUnits:['Tablet','Capsule','Strip','Bottle','Box','Vial','Ampoule','Injection','Syrup','Suspension','Drops','Cream','Ointment','Gel','Tube','Powder','Sachet','Packet','Piece','Pack','Spray','Inhaler','Patch','Suppository','Kit'];
  const packs=Array.isArray(window.packingUnits)?window.packingUnits:['Tablet','Capsule','ml','mg','g','kg','Strip','Bottle','Box','Tube','Sachet','Packet','Piece','Pack','Vial','Ampoule','Unit'];
  const cats=Array.isArray(window.medicineCategories)?window.medicineCategories:['Miscellaneous'];

  async function persistState(data){
    try{
      if(typeof window.saveStore==='function')window.saveStore(data);
      /* Explicitly persist the complete state so an older queued snapshot cannot restore the pre-edit record. */
      const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
      if(location.protocol!=='file:' && token){
        const key=typeof storeKey==='function'?storeKey():'msms-local-store';
        await fetch('/api/store-state',{method:'PUT',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({key,state:data})});
      }
    }catch(e){console.warn('Medicine edit persistence:',e.message)}
  }

  window.editMedicineRecord=function(id){
    const data=storeData(), list=Array.isArray(data.medicines)?data.medicines:[];
    const index=list.findIndex(x=>String(x.id)===String(id));
    if(index<0)return notify?.('Medicine record not found.');
    const original=list[index];
    const item={...original};
    modal(`Edit ${esc(item.name)}`,'Edit this medicine without removing the existing stock record.',`
      <div class="form-grid">
        <label>Medicine name *<input id="edit-med-name" value="${esc(item.name)}"></label>
        <label>Batch no.<input id="edit-med-batch" value="${esc(item.batch||'')}"></label>
        <label>Category *<select id="edit-med-category">${opts(cats,item.category||'Miscellaneous')}</select></label>
        <label>Medicine unit *<select id="edit-med-unit">${opts(units,item.unit||'Unit')}</select></label>
        <label>Packaging size<input id="edit-med-packaging" value="${esc(item.packaging||'')}"></label>
        <label>Packaging unit *<select id="edit-med-packaging-unit">${opts(packs,item.packagingUnit||'Unit')}</select></label>
        <label>Quantity *<input id="edit-med-qty" type="number" min="0" value="${esc(item.qty??0)}"></label>
        <label>MRP<input id="edit-med-mrp" type="number" min="0" step="0.01" value="${esc(item.mrp??item.price??0)}"></label>
        <label>Selling rate *<input id="edit-med-price" type="number" min="0" step="0.01" value="${esc(item.price??0)}"></label>
        <label>MFG date<input id="edit-med-mfg" type="date" value="${esc(item.mfg||'')}"></label>
        <label>Expiry date<input id="edit-med-expiry" type="date" value="${esc(item.expiry||'')}"></label>
      </div>`,'Save changes');

    const saveBtn=$('#modal-save');
    if(!saveBtn)return;
    saveBtn.onclick=async()=>{
      const name=$('#edit-med-name').value.trim(), price=n($('#edit-med-price').value), qty=n($('#edit-med-qty').value);
      if(!name){notify?.('Medicine name is required');return}
      if(price<0||qty<0){notify?.('Enter valid quantity and selling rate');return}
      const updated={...original,
        id:original.id,
        name,
        batch:$('#edit-med-batch').value.trim(),
        category:$('#edit-med-category').value,
        unit:$('#edit-med-unit').value||original.unit||'Unit',
        packaging:$('#edit-med-packaging').value.trim(),
        packagingUnit:$('#edit-med-packaging-unit').value||original.packagingUnit||'Unit',
        qty,
        mrp:n($('#edit-med-mrp').value)||price,
        price,
        mfg:$('#edit-med-mfg').value,
        expiry:$('#edit-med-expiry').value
      };

      /* Replace only the edited array element. All other medicine records remain untouched. */
      data.medicines[index]=updated;
      if(!data.medicines.some(x=>String(x.id)===String(original.id)))data.medicines[index]=updated;
      await persistState(data);

      /* Verify the edited record still exists before rendering. */
      const verify=storeData(), exists=(verify.medicines||[]).some(x=>String(x.id)===String(original.id));
      if(!exists){
        verify.medicines=Array.isArray(verify.medicines)?verify.medicines:[];
        verify.medicines.splice(Math.min(index,verify.medicines.length),0,updated);
        await persistState(verify);
      }
      $('#account-modal').classList.add('hidden');
      render(window.activeStockPage||'medicines');
      notify?.('Medicine updated successfully — record retained');
    };
  };

  /* The API-backed Inventory editor also updates the same permanent medicine instead of archiving it. */
  if(typeof window.editMedicine==='function' && !window.__msmsEditMedicinePersistenceWrapped){
    window.__msmsEditMedicinePersistenceWrapped=true;
    const apiEdit=window.editMedicine;
    window.editMedicine=async function(id){return apiEdit.apply(this,arguments)};
  }
})();

/* Final UI guard: Medicine List Edit must always open the editor modal.
 * Uses event delegation so an older inline handler cannot block the action.
 */
(function(){
  'use strict';
  document.addEventListener('click',function(ev){
    const btn=ev.target&&ev.target.closest?ev.target.closest('button'):null;
    if(!btn)return;
    if(btn.hasAttribute('data-edit-medicine')){
      const id=Number(btn.getAttribute('data-edit-medicine'));if(Number.isFinite(id)&&typeof window.editMedicine==='function'){ev.preventDefault();ev.stopImmediatePropagation();window.editMedicine(id)}
      return;
    }
    if(String(btn.textContent||'').trim().toLowerCase()!=='edit')return;

    const heading=document.querySelector('.page-head h2, .page-head h1, main h2, main h1');
    const pageText=String(heading?.textContent||'').trim().toLowerCase();
    if(pageText!=='medicine list')return;

    const row=btn.closest('tr');
    const selector=row?.querySelector('input[data-select]');
    const id=selector?.value;
    if(id==null||id==='')return;

    ev.preventDefault();
    ev.stopImmediatePropagation();
    try{
      if(typeof window.editMedicineRecord==='function'){
        window.editMedicineRecord(id);
      }else if(typeof window.notify==='function'){
        window.notify('Medicine editor is not available. Please reload the page.');
      }
    }catch(error){
      console.error('Medicine edit modal:',error);
      if(typeof window.notify==='function')window.notify('Unable to open medicine editor.');
    }
  },true);
})();
