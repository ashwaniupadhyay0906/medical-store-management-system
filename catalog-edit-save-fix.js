/* Final catalogue editor: save the same live record that was edited. */
(function(){
  const safe=value=>escapeHtml(value==null?'':String(value));
  const options=selected=>(medicineCategories||[]).map(category=>`<option value="${safe(category)}"${category===selected?' selected':''}>${safe(category)}</option>`).join('');
  window.editMedicineRecord=function(id){
    const data=storeData(),medicine=(data.medicines||[]).find(item=>String(item.id)===String(id));
    if(!medicine)return;
    modal(`Edit ${medicine.name}`,'Update the medicine record and save the changes to live stock.',`<div class="form-grid"><label>Medicine name *<input id="edit-med-name" value="${safe(medicine.name)}"></label><label>Batch no.<input id="edit-med-batch" value="${safe(medicine.batch)}"></label><label>Category *<select id="edit-med-category">${options(medicine.category||'Miscellaneous')}</select></label><label>Unit<input id="edit-med-unit" value="${safe(medicine.unit||'Unit')}"></label><label>Packaging size<input id="edit-med-packaging" value="${safe(medicine.packaging)}"></label><label>Packaging unit<input id="edit-med-packaging-unit" value="${safe(medicine.packagingUnit)}"></label><label>Quantity *<input id="edit-med-qty" type="number" min="0" value="${safe(medicine.qty)}"></label><label>MRP<input id="edit-med-mrp" type="number" min="0" step="0.01" value="${safe(medicine.mrp||medicine.price)}"></label><label>Selling rate *<input id="edit-med-price" type="number" min="0" step="0.01" value="${safe(medicine.price)}"></label><label>MFG date<input id="edit-med-mfg" type="date" value="${safe(medicine.mfg)}"></label><label>Expiry date<input id="edit-med-expiry" type="date" value="${safe(medicine.expiry)}"></label></div>`,'Save changes');
    $('#modal-save').onclick=()=>{
      const name=$('#edit-med-name').value.trim(),price=numberValue($('#edit-med-price').value),qty=numberValue($('#edit-med-qty').value);
      if(!name||price<0||qty<0){notify('Enter a medicine name, quantity and selling rate');return}
      Object.assign(medicine,{name,batch:$('#edit-med-batch').value.trim(),category:$('#edit-med-category').value,unit:$('#edit-med-unit').value.trim()||'Unit',packaging:$('#edit-med-packaging').value.trim(),packagingUnit:$('#edit-med-packaging-unit').value.trim(),qty,mrp:numberValue($('#edit-med-mrp').value)||price,price,mfg:$('#edit-med-mfg').value,expiry:$('#edit-med-expiry').value});
      saveStore(data);$('#account-modal').classList.add('hidden');render(window.activeStockPage||'medicines');notify('Medicine updated in stock');
    };
  };
})();
