(function(){
  'use strict';
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const optionTags=arr=>arr.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
  const getCategories=()=>{
    const a=Array.isArray(window.completeMedicineCategories)?window.completeMedicineCategories:[];
    const b=Array.isArray(window.medicineCategories)?window.medicineCategories:[];
    return [...new Set([...(a.length?a:b),...((typeof storeData==='function'?storeData():{}).medicines||[]).map(x=>x.category).filter(Boolean)])];
  };
  const medicineUnits=()=>Array.isArray(window.medicineUnits)&&window.medicineUnits.length?window.medicineUnits:['Tablet','Capsule','Strip','Bottle','Box','Vial','Ampoule','Injection','Syrup','Suspension','Drops','Cream','Ointment','Gel','Tube','Powder','Sachet','Packet','Piece','Pack','Spray','Inhaler','Patch','Suppository','Kit'];
  const packagingUnits=()=>Array.isArray(window.packingUnits)&&window.packingUnits.length?window.packingUnits:['Tablet','Capsule','ml','mg','g','kg','Strip','Bottle','Box','Tube','Sachet','Packet','Piece','Pack','Vial','Ampoule','Unit'];
  const medicineTypes=()=>Array.isArray(window.medicineTypeOptions)&&window.medicineTypeOptions.length?window.medicineTypeOptions:['Tablet','Capsule','Syrup','Suspension','Drops','Injection','Cream','Ointment','Gel','Lotion','Powder','Granules','Inhaler','Respules','Spray','Mouthwash','Gargle','Solution','Suppository','Pessary','Patch','Sachet','Lozenge','Chewable Tablet','Dispersible Tablet','Effervescent Tablet','Dry Syrup','Oral Solution','Medicinal Oil','Medicated Shampoo'];
  function injectStyle(){
    if(document.getElementById('msms-add-medicine-professional-style'))return;
    const s=document.createElement('style');s.id='msms-add-medicine-professional-style';s.textContent=`
      #account-modal .account-card.msms-add-card{width:min(980px,calc(100vw - 36px));max-width:980px;max-height:calc(100dvh - 34px);padding:26px 28px 20px;border-radius:18px;overflow:auto;box-shadow:0 24px 80px rgba(15,55,60,.22)}
      #account-modal .account-card.msms-add-card h2{font-size:21px;margin-bottom:6px}
      #account-modal .account-card.msms-add-card>p{font-size:12px;line-height:1.55;margin-bottom:18px}
      .msms-add-section{border:1px solid #e2ecea;border-radius:14px;background:#fbfefd;padding:17px 18px;margin-top:14px}
      .msms-add-section:first-child{margin-top:0}
      .msms-add-section-title{display:flex;align-items:center;gap:9px;margin:0 0 14px;font:700 12px 'Plus Jakarta Sans';color:#173f4b;letter-spacing:.02em;text-transform:uppercase}
      .msms-add-section-title span{width:27px;height:27px;border-radius:8px;display:grid;place-items:center;background:#e7f7f3;color:#079a84;font-size:10px}
      .msms-add-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px 15px}
      .msms-add-grid label{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:6px;font-size:11px!important;font-weight:700;margin:0!important;color:#294b54;min-width:0}
      .msms-add-grid label.full{grid-column:1/-1}
      .msms-add-grid input,.msms-add-grid select,.msms-add-grid textarea{box-sizing:border-box;width:100%;min-width:0;min-height:42px;margin:0!important;padding:10px 12px;border:1px solid #d9e7e7;border-radius:9px;background:#fff;color:#173940;font:500 12px 'DM Sans';outline:none;resize:vertical}
      .msms-add-grid textarea{min-height:82px}
      .msms-add-grid input:focus,.msms-add-grid select:focus,.msms-add-grid textarea:focus{border-color:#0a9a85;box-shadow:0 0 0 3px #0a9a8512}
      .msms-add-grid input::placeholder,.msms-add-grid textarea::placeholder{color:#9aadb2;font-weight:400}
      .msms-add-required{color:#e05a63}
      .msms-add-note{font-size:10px;color:#81949a;margin:-3px 0 10px;line-height:1.45}
      #account-modal .account-card.msms-add-card .modal-actions{position:sticky;bottom:-20px;background:#fff;border-top:1px solid #edf2f2;padding-top:14px;margin:18px -28px -20px;padding-left:28px;padding-right:28px;z-index:3}
      #account-modal .account-card.msms-add-card #modal-save{min-width:150px}
      @media(max-width:900px){.msms-add-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:700px){#account-modal .account-card.msms-add-card{width:calc(100vw - 18px);max-height:calc(100dvh - 18px);padding:20px 17px 15px;border-radius:14px}.msms-add-grid{grid-template-columns:1fr;gap:12px}.msms-add-grid label.full{grid-column:auto}.msms-add-section{padding:14px;border-radius:12px}#account-modal .account-card.msms-add-card .modal-actions{bottom:-15px;margin:16px -17px -15px;padding-left:17px;padding-right:17px}.modal-actions{display:flex!important}}
    `;document.head.appendChild(s);
  }
  async function loadLocations(){
    try{const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';const r=await fetch('/api/inventory/locations',{headers:{Authorization:`Bearer ${token}`}});if(!r.ok)return [];const d=await r.json();return d.locations||[]}catch{return []}
  }
  window.addMedicineRecord=function(){
    injectStyle();
    const cats=getCategories(),units=medicineUnits(),packs=packagingUnits(),types=medicineTypes();
    modal('Add Medicine','Add a complete medicine record to your inventory. All existing medicine, stock, pricing, location and storage fields are retained.',`
      <div class="msms-add-section">
        <h3 class="msms-add-section-title"><span>01</span> Medicine information</h3>
        <div class="msms-add-grid">
          <label>Medicine Name <span class="msms-add-required">*</span><input id="inv-name" placeholder="e.g. Dolo 650" autocomplete="off"></label>
          <label>Generic Name<input id="inv-generic" placeholder="Generic name" autocomplete="off"></label>
          <label>Brand Name<input id="inv-brand" placeholder="Brand name" autocomplete="off"></label>
          <label>Category <span class="msms-add-required">*</span><select id="inv-category"><option value="">Select category</option>${optionTags(cats)}</select></label>
          <label>Medicine Type<select id="inv-type"><option value="">Select medicine type</option>${optionTags(types)}</select></label>
          <label>Medicine Unit <span class="msms-add-required">*</span><select id="inv-unit"><option value="">Select medicine unit</option>${optionTags(units)}</select></label>
          <label>Strength<input id="inv-strength" placeholder="e.g. 650 mg"></label>
          <label>Packaging Size <span class="msms-add-required">*</span><input id="inv-pack" placeholder="e.g. 15"></label>
          <label>Packaging Unit <span class="msms-add-required">*</span><select id="inv-pack-unit"><option value="">Select packaging unit</option>${optionTags(packs)}</select></label>
          <label>Manufacturer<input id="inv-manufacturer" placeholder="Manufacturer"></label>
          <label>Barcode<input id="inv-barcode" placeholder="Barcode"></label>
          <label>HSN Code<input id="inv-hsn" placeholder="HSN code"></label>
        </div>
      </div>
      <div class="msms-add-section">
        <h3 class="msms-add-section-title"><span>02</span> Batch, stock & pricing</h3>
        <div class="msms-add-grid">
          <label>GST %<input id="inv-gst" type="number" min="0" max="100" step="0.01" placeholder="0"></label>
          <label>Batch No.<input id="inv-batch" placeholder="Batch number"></label>
          <label>Opening Stock <span class="msms-add-required">*</span><input id="inv-qty" type="number" min="0" step="0.01" value="0"></label>
          <label>Purchase Rate<input id="inv-purchase" type="number" min="0" step="0.01" placeholder="0.00"></label>
          <label>MRP<input id="inv-mrp" type="number" min="0" step="0.01" placeholder="0.00"></label>
          <label>Sale Rate<input id="inv-sale" type="number" min="0" step="0.01" placeholder="0.00"></label>
        </div>
      </div>
      <div class="msms-add-section">
        <h3 class="msms-add-section-title"><span>03</span> Dates & storage</h3>
        <div class="msms-add-grid">
          <label>Manufacturing Date<input id="inv-mfg" type="date"></label>
          <label>Expiry Date<input id="inv-expiry" type="date"></label>
          <label>Medicine Location<input id="inv-location" list="stock-location-options" placeholder="Rack-1 / Shelf-2"><datalist id="stock-location-options"></datalist></label>
          <label>Prescription Required<select id="inv-rx"><option value="0">No</option><option value="1">Yes</option></select></label>
          <label>Storage Condition<input id="inv-storage" placeholder="e.g. Store below 25°C"></label>
          <label class="full">Description<textarea id="inv-description" rows="3" placeholder="Medicine notes or description"></textarea></label>
        </div>
      </div>`, 'Save Medicine');
    const card=document.querySelector('#account-modal .account-card');if(card)card.classList.add('msms-add-card');
    loadLocations().then(locations=>{const dl=document.getElementById('stock-location-options');if(dl)dl.innerHTML=locations.map(x=>`<option value="${esc(x.name)}"></option>`).join('')});
    const save=document.getElementById('modal-save');if(!save)return;
    save.onclick=async()=>{
      if(save.dataset.saving==='1')return;save.dataset.saving='1';save.disabled=true;
      try{
        const body={name:$('#inv-name').value.trim(),genericName:$('#inv-generic').value.trim(),brandName:$('#inv-brand').value.trim(),category:$('#inv-category').value,medicineType:$('#inv-type').value,strength:$('#inv-strength').value.trim(),packSize:$('#inv-pack').value.trim(),packUnit:$('#inv-pack-unit').value,unit:$('#inv-unit').value||'Tablet',manufacturer:$('#inv-manufacturer').value.trim(),barcode:$('#inv-barcode').value.trim(),hsnCode:$('#inv-hsn').value.trim(),gstPercent:Number($('#inv-gst').value||0),batchNo:$('#inv-batch').value.trim(),mfgDate:$('#inv-mfg').value,expiryDate:$('#inv-expiry').value,quantity:Number($('#inv-qty').value||0),purchaseRate:Number($('#inv-purchase').value||0),mrp:Number($('#inv-mrp').value||0),sellingRate:Number($('#inv-sale').value||0),location:$('#inv-location').value.trim(),reorderLevel:0,prescriptionRequired:Number($('#inv-rx').value||0),storageCondition:$('#inv-storage').value.trim(),description:$('#inv-description').value.trim()};
        if(!body.name)throw new Error('Medicine name is required.');
        await api('/api/inventory/medicines',{method:'POST',body:JSON.stringify(body)});
        $('#account-modal').classList.add('hidden');notify('Medicine saved to database');if(typeof renderInventory==='function')renderInventory('medicines');else if(typeof render==='function')render('medicines');
      }catch(e){notify(e.message||'Could not save medicine');save.dataset.saving='';save.disabled=false}
    };
  };
})();
