/* Final Purchase -> Inventory integration.
   Purchase medicine form mirrors Inventory -> Add Medicine fields, except Reorder Level.
   Received stock is persisted to the real MySQL inventory and existing medicine/batch stock is increased. */
(function(){
  'use strict';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,options={})=>{
    const headers=new Headers(options.headers||{});headers.set('Accept','application/json');
    if(options.body!==undefined&&!headers.has('Content-Type'))headers.set('Content-Type','application/json');
    const t=token();if(t)headers.set('Authorization','Bearer '+t);
    const r=await fetch(url,{...options,headers}),d=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(d.error||`Request failed (${r.status})`);return d;
  };
  const notifySafe=m=>{if(typeof window.notify==='function')window.notify(m)};
  const val=id=>document.getElementById(id)?.value??'';
  const num=id=>Math.max(0,Number(val(id)||0)||0);
  const optionTags=(arr,selected='')=>[...new Set((Array.isArray(arr)?arr:[]).filter(Boolean).map(String))].map(v=>`<option value="${esc(v)}" ${String(v)===String(selected)?'selected':''}>${esc(v)}</option>`).join('');
  const units=()=>Array.isArray(window.medicineUnits)&&window.medicineUnits.length?window.medicineUnits:['Tablet','Capsule','Strip','Bottle','Box','Vial','Ampoule','Injection','Syrup','Suspension','Drops','Cream','Ointment','Gel','Tube','Powder','Sachet','Packet','Piece','Pack','Spray','Inhaler','Patch','Suppository','Kit'];
  const packs=()=>Array.isArray(window.packingUnits)&&window.packingUnits.length?window.packingUnits:(Array.isArray(window.packagingUnits)&&window.packagingUnits.length?window.packagingUnits:['Tablet','Capsule','ml','mg','g','kg','Strip','Bottle','Box','Tube','Sachet','Packet','Piece','Pack','Vial','Ampoule','Unit']);
  const types=()=>Array.isArray(window.medicineTypeOptions)&&window.medicineTypeOptions.length?window.medicineTypeOptions:['Tablet','Capsule','Syrup','Suspension','Drops','Injection','Cream','Ointment','Gel','Lotion','Powder','Granules','Inhaler','Respules','Spray','Mouthwash','Gargle','Solution','Suppository','Pessary','Patch','Sachet','Lozenge','Chewable Tablet','Dispersible Tablet','Effervescent Tablet','Dry Syrup','Oral Solution','Medicinal Oil','Medicated Shampoo'];
  const cats=()=>{const all=Array.isArray(window.completeMedicineCategories)&&window.completeMedicineCategories.length?window.completeMedicineCategories:(Array.isArray(window.medicineCategories)?window.medicineCategories:[]);return [...new Set(all.filter(Boolean).map(String))]};
  const localMedicines=()=>{try{return Array.isArray(storeData().medicines)?storeData().medicines:[]}catch{return[]}};
  let liveInventory=[];
  let liveSuppliers=[];
  let medicinePickerTimer=null;
  let supplierPickerTimer=null;
  let liveInventoryPromise=null;
  let liveInventoryLoadedAt=0;
  let medicinePickerItems=[];
  let medicineSelectionLock=false;
  let medicinePickerOpen=false;

  function savePurchaseInfoFinal(){
    if(typeof purchaseInfo==='undefined')return;
    purchaseInfo={...purchaseInfo,
      supplier:val('purchase-supplier')||purchaseInfo.supplier||'',supplierId:val('purchase-supplier-id')||purchaseInfo.supplierId||'',mobile:val('purchase-mobile')||purchaseInfo.mobile||'',
      email:val('purchase-email')||purchaseInfo.email||'',address:val('purchase-address')||purchaseInfo.address||'',city:val('purchase-city')||purchaseInfo.city||'',state:val('purchase-state')||purchaseInfo.state||'',pin:val('purchase-pin')||purchaseInfo.pin||'',gstin:val('purchase-gstin')||purchaseInfo.gstin||'',
      invoice:val('purchase-invoice')||purchaseInfo.invoice||'',date:val('purchase-date')||purchaseInfo.date||'',payment:val('purchase-payment')||purchaseInfo.payment||'Cash',paid:document.getElementById('purchase-paid')?val('purchase-paid'):purchaseInfo.paid??'',subtotalDiscount:document.getElementById('purchase-subtotal-discount')?val('purchase-subtotal-discount'):purchaseInfo.subtotalDiscount??''
    };
  }
  window.savePurchaseInfo=savePurchaseInfoFinal;

  function applyMedicine(m){
    if(!m||medicineSelectionLock)return;
    medicineSelectionLock=true;
    try{
      const set=(id,v)=>{const e=document.getElementById(id);if(e){e.value=v??'';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}};
      const selectSet=(id,v)=>{const e=document.getElementById(id);if(!e)return;const value=String(v??'');if(value&&!Array.from(e.options).some(o=>String(o.value)===value)){const o=document.createElement('option');o.value=value;o.textContent=value;e.appendChild(o)}e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}))};
      set('purchase-medicine',m.name);set('purchase-generic',m.genericName||'');set('purchase-brand',m.brandName||'');
      selectSet('purchase-category',m.category||'');selectSet('purchase-type',m.medicineType||'');selectSet('purchase-unit',m.unit||'Tablet');
      set('purchase-strength',m.strength||'');set('purchase-pack',m.packSize||m.packagingSize||'');selectSet('purchase-pack-unit',m.packUnit||m.packagingUnit||m.unit||'');
      set('purchase-manufacturer',m.manufacturer||'');set('purchase-barcode',m.barcode||'');set('purchase-hsn',m.hsnCode||'');set('purchase-gst',m.gst??m.gstPercent??'');set('purchase-batch',m.batchNo||m.batch||'');
      set('purchase-purchase-rate',m.purchaseRate??'');set('purchase-mrp',m.mrp??'');set('purchase-sale',m.saleRate??m.sellingRate??m.price??'');set('purchase-mfg',m.mfgDate||m.mfg||'');set('purchase-expiry',m.expiryDate||m.expiry||'');
      set('purchase-location',m.location||'');set('purchase-rx',Number(m.prescriptionRequired||0)?'1':'0');set('purchase-storage',m.storageCondition||'');set('purchase-description',m.description||'');set('purchase-item-discount','');
      const q=document.getElementById('purchase-qty');if(q)q.value='';
      medicinePickerOpen=false;
      document.querySelector('#purchase-medicine-picker')?.remove();
      notifySafe('Medicine selected. Complete database details have been filled automatically. Enter received quantity.');
    }finally{setTimeout(()=>{medicineSelectionLock=false},150)}
  }
  function medicineChoices(query){
    const q=String(query||'').trim().toLowerCase();
    const db=liveInventory.map(x=>({id:x.id,medicineId:x.medicineId,name:x.name,genericName:x.genericName,brandName:x.brandName,category:x.category,medicineType:x.medicineType,unit:x.unit,packSize:x.packSize,packUnit:x.packUnit,manufacturer:x.manufacturer,barcode:x.barcode,hsnCode:x.hsnCode,gst:x.gst,gstPercent:x.gst,purchaseRate:x.purchaseRate,mrp:x.mrp,saleRate:x.saleRate,sellingRate:x.saleRate,batchNo:x.batchNo,mfgDate:x.mfgDate||'',expiryDate:x.expiryDate,location:x.location||'',locationData:x.locationData||'',stock:x.stock,prescriptionRequired:x.prescriptionRequired,storageCondition:x.storageCondition,description:x.description}));
    const local=localMedicines().map(x=>({name:x.name,genericName:x.genericName,brandName:x.brandName,category:x.category,medicineType:x.medicineType,unit:x.unit,packSize:x.packSize||x.packaging,packUnit:x.packUnit||x.packagingUnit,manufacturer:x.manufacturer,barcode:x.barcode,hsnCode:x.hsnCode,gst:x.gst||x.gstPercent,purchaseRate:x.purchaseRate,mrp:x.mrp,saleRate:x.saleRate||x.price,batchNo:x.batch||x.batchNo,mfgDate:x.mfg||x.mfgDate,expiryDate:x.expiry||x.expiryDate,location:x.location,stock:x.qty||x.quantity||0,prescriptionRequired:x.prescriptionRequired,storageCondition:x.storageCondition,description:x.description}));
    const all=[...db,...local],seen=new Set(),out=[];
    for(const x of all){const key=`${String(x.name||'').toLowerCase()}|${String(x.batchNo||'').toLowerCase()}`;if(!x.name||seen.has(key))continue;if(q&&!`${x.name} ${x.genericName||''} ${x.brandName||''} ${x.batchNo||''} ${x.barcode||''}`.toLowerCase().includes(q))continue;seen.add(key);out.push(x);if(out.length>=12)break}
    return out;
  }
  function bindMedicinePicker(){
    const input=document.getElementById('purchase-medicine');if(!input)return;
    /* A render creates a brand-new input element, but module state survives page
       renders. Always reset the picker state so a previous open dropdown can
       never reappear automatically on the next Purchases render. */
    medicinePickerOpen=false;
    input.dataset.purchasePickerOpened='0';
    document.querySelector('#purchase-medicine-picker')?.remove();
    clearTimeout(medicinePickerTimer);
    const refresh=()=>{
      if(input.dataset.purchasePickerOpened!=='1'||!medicinePickerOpen)return;
      clearTimeout(medicinePickerTimer);
      medicinePickerTimer=setTimeout(async()=>{
        if(input.dataset.purchasePickerOpened!=='1'||!medicinePickerOpen)return;
        await ensureLiveInventory();
        if(input.dataset.purchasePickerOpened==='1'&&medicinePickerOpen)drawMedicinePicker();
      },60);
    };
    /* STRICT CLICK-ONLY: focus, preload, render and typing must never open the
       list. Only a real trusted pointer interaction on this exact field opens it. */
    input.onfocus=null;
    input.onpointerdown=(event)=>{
      if(!event.isTrusted)return;
      input.dataset.purchasePickerOpened='1';
      medicinePickerOpen=true;
      refresh();
    };
    input.onclick=(event)=>{
      if(!event.isTrusted)return;
      input.dataset.purchasePickerOpened='1';
      medicinePickerOpen=true;
      refresh();
    };
    input.oninput=()=>{
      if(input.dataset.purchasePickerOpened==='1'&&medicinePickerOpen)refresh();
    };
    input.onblur=()=>setTimeout(()=>{
      if(!medicineSelectionLock){
        medicinePickerOpen=false;
        input.dataset.purchasePickerOpened='0';
        document.querySelector('#purchase-medicine-picker')?.remove();
      }
    },180);
  }
  function drawMedicinePicker(){
    const input=document.getElementById('purchase-medicine');
    if(!input||!medicinePickerOpen||input.dataset.purchasePickerOpened!=='1')return;
    const items=medicineChoices(input.value);
    medicinePickerItems=items;
    document.querySelector('#purchase-medicine-picker')?.remove();
    if(!items.length)return;
    input.parentElement.style.position='relative';
    input.insertAdjacentHTML('afterend',`<div id="purchase-medicine-picker" role="listbox" style="position:absolute;left:0;top:100%;z-index:9999;margin-top:2px;max-height:300px;overflow:auto;width:min(620px,calc(100vw - 48px));background:#fff;border:1px solid #cfe3df;border-radius:10px;box-shadow:0 14px 32px #1739402b">${items.map((m,i)=>`<button type="button" role="option" data-purchase-med-index="${i}" style="display:block;width:100%;border:0;border-bottom:1px solid #edf3f1;background:#fff;padding:11px 13px;text-align:left;cursor:pointer"><strong>${esc(m.name)}</strong><small style="display:block;color:#66808a;margin-top:3px">${esc(m.genericName||m.brandName||'')} · Batch: ${esc(m.batchNo||'—')} · <strong>Available stock: ${esc(m.stock??0)} ${esc(m.unit||'Unit')}</strong> · Purchase: ₹${Number(m.purchaseRate||0).toLocaleString('en-IN')} · Sale: ₹${Number(m.saleRate||0).toLocaleString('en-IN')}</small></button>`).join('')}</div>`);
    const picker=document.getElementById('purchase-medicine-picker');
    const select=(e)=>{const btn=e.target.closest?.('[data-purchase-med-index]');if(!btn)return;e.preventDefault();e.stopPropagation();applyMedicine(medicinePickerItems[Number(btn.dataset.purchaseMedIndex)])};
    picker.addEventListener('pointerdown',select,true);
    picker.addEventListener('click',select,true);
  }
  async function loadLiveInventory(force=false){
    if(!force&&liveInventoryLoadedAt&&Date.now()-liveInventoryLoadedAt<10000&&liveInventory.length)return liveInventory;
    if(liveInventoryPromise)return liveInventoryPromise;
    liveInventoryPromise=api('/api/inventory/medicines?search=&category=&status=&page=1&limit=5000')
      .then(d=>{liveInventory=Array.isArray(d.records)?d.records:[];liveInventoryLoadedAt=Date.now();return liveInventory})
      .catch(()=>{liveInventory=[];liveInventoryLoadedAt=0;return liveInventory})
      .finally(()=>{liveInventoryPromise=null});
    return liveInventoryPromise;
  }
  async function ensureLiveInventory(){
    if(liveInventory.length)return liveInventory;
    return loadLiveInventory(true);
  }
  function supplierDetailsFromStore(name){
    const q=String(name||'').trim().toLowerCase();
    return (liveSuppliers.find(x=>String(x.name||'').trim().toLowerCase()===q)||
      (storeData().suppliers||[]).find(x=>String(x.name||'').trim().toLowerCase()===q))||null;
  }
  async function loadLiveSuppliers(){
    try{const d=await api('/api/entities?type=suppliers');liveSuppliers=Array.isArray(d.records)?d.records:[];
      if(typeof storeData==='function'){const local=storeData();local.suppliers=Array.isArray(local.suppliers)?local.suppliers:[];
        for(const row of liveSuppliers){const idx=local.suppliers.findIndex(x=>String(x.supplierId||'').toLowerCase()===String(row.supplierId||'').toLowerCase() || (String(x.name||'').trim().toLowerCase()===String(row.name||'').trim().toLowerCase() && String(x.mobile||'')===String(row.mobile||'')));
          if(idx>=0)Object.assign(local.suppliers[idx],row);else local.suppliers.push({...row});}
        if(typeof saveStore==='function')saveStore(local);}
      // Reconcile the visible Supplier ID with the authoritative live supplier record.
      // Never carry a previous supplier's ID into a newly typed supplier name.
      const currentName=String(val('purchase-supplier')||'').trim().toLowerCase();
      if(currentName){
        const exact=liveSuppliers.find(x=>String(x.name||'').trim().toLowerCase()===currentName);
        const idEl=document.getElementById('purchase-supplier-id');
        if(idEl){
          idEl.value=exact?.supplierId||'';
          if(typeof purchaseInfo!=='undefined')purchaseInfo.supplierId=exact?.supplierId||'';
        }
      }
    }catch{liveSuppliers=[]}
    bindSupplier();
  }
  function applySupplier(s){
    if(!s)return;
    const set=(id,v)=>{const e=document.getElementById(id);if(e)e.value=v??''};
    set('purchase-supplier',s.name||'');set('purchase-supplier-id',s.supplierId||'');set('purchase-mobile',s.mobile||'');set('purchase-email',s.email||'');set('purchase-address',s.address||'');set('purchase-city',s.city||'');set('purchase-state',s.state||'');set('purchase-pin',s.pin||'');set('purchase-gstin',s.gstin||'');
    savePurchaseInfoFinal();
    document.querySelector('#purchase-supplier-picker')?.remove();
    notifySafe(`Supplier selected: ${s.name||''} · ${s.supplierId||'New supplier'}`);
  }
  function drawSupplierPicker(){
    const input=document.getElementById('purchase-supplier');if(!input)return;
    const q=String(input.value||'').trim().toLowerCase();
    const source=liveSuppliers.length?liveSuppliers:(storeData().suppliers||[]);
    const items=source.filter(x=>!q || `${x.name||''} ${x.supplierId||''} ${x.mobile||''} ${x.email||''}`.toLowerCase().includes(q)).slice(0,10);
    document.querySelector('#purchase-supplier-picker')?.remove();
    if(!items.length)return;
    input.parentElement.style.position='relative';
    input.insertAdjacentHTML('afterend',`<div id="purchase-supplier-picker" style="position:absolute;left:0;top:100%;z-index:90;margin-top:3px;max-height:280px;overflow:auto;width:min(620px,calc(100vw - 48px));background:#fff;border:1px solid #cfe3df;border-radius:10px;box-shadow:0 14px 32px #1739402b">${items.map((x,i)=>`<button type="button" data-purchase-supplier-index="${i}" style="display:block;width:100%;border:0;border-bottom:1px solid #edf3f1;background:#fff;padding:11px 13px;text-align:left;cursor:pointer"><strong>${esc(x.name||'')}</strong><small style="display:block;color:#66808a;margin-top:3px">${esc(x.supplierId||'')} · ${esc(x.mobile||'No mobile')} · ${esc(x.city||'')}</small></button>`).join('')}</div>`);
    document.querySelectorAll('#purchase-supplier-picker [data-purchase-supplier-index]').forEach(btn=>btn.onmousedown=e=>{e.preventDefault();applySupplier(items[Number(btn.dataset.purchaseSupplierIndex)])});
  }
  function bindSupplier(){
    const name=document.getElementById('purchase-supplier');if(!name)return;
    name.oninput=()=>{
      clearTimeout(supplierPickerTimer);
      const exact=supplierDetailsFromStore(name.value);
      if(exact)applySupplier(exact);
      else {const id=document.getElementById('purchase-supplier-id');if(id)id.value='';savePurchaseInfoFinal();supplierPickerTimer=setTimeout(drawSupplierPicker,80)}
    };
    name.onfocus=()=>drawSupplierPicker();
    name.onchange=()=>{const s=supplierDetailsFromStore(name.value);if(s)applySupplier(s);else{const id=document.getElementById('purchase-supplier-id');if(id)id.value='';savePurchaseInfoFinal()}};
    name.onblur=()=>setTimeout(()=>document.querySelector('#purchase-supplier-picker')?.remove(),220);
  }

  function calculatePurchaseTotals(draft=[],info={}){
    const rows=Array.isArray(draft)?draft:[],grossTotal=rows.reduce((s,x)=>s+Number(x.qty||x.quantity||0)*Number(x.purchaseRate||0),0);
    const itemDiscountAmount=rows.reduce((s,x)=>{const gross=Number(x.qty||x.quantity||0)*Number(x.purchaseRate||0),pct=Math.max(0,Math.min(100,Number(x.discountReceivedPercent||0)||0));return s+gross*pct/100},0);
    const afterItemDiscount=Math.max(0,grossTotal-itemDiscountAmount);
    const gstAmount=Math.round(rows.reduce((s,x)=>{const gross=Number(x.qty||x.quantity||0)*Number(x.purchaseRate||0),pct=Math.max(0,Math.min(100,Number(x.discountReceivedPercent||0)||0)),lineNet=Math.max(0,gross-gross*pct/100),gst=Math.max(0,Math.min(100,Number(x.gstPercent||0)||0));return s+lineNet*gst/100},0)*100)/100;
    const gstInclusiveTotal=Math.max(0,afterItemDiscount+gstAmount);
    const subtotalDiscountPercent=Math.max(0,Math.min(100,Number(info.subtotalDiscount||0)||0));
    const subtotalDiscountAmount=Math.round(gstInclusiveTotal*subtotalDiscountPercent)/100;
    const afterSubtotalDiscount=Math.max(0,gstInclusiveTotal-subtotalDiscountAmount);
    const roundOff=Math.round(afterSubtotalDiscount)-afterSubtotalDiscount;
    const total=Math.round(afterSubtotalDiscount),paid=Math.min(total,Math.max(0,Number(info.paid??0)||0));
    return {grossTotal,itemDiscountAmount,afterItemDiscount,gstAmount,gstInclusiveTotal,subtotalDiscountPercent,subtotalDiscountAmount,afterSubtotalDiscount,roundOff,total,paid,balance:Math.max(0,total-paid)};
  }
function purchasePageFinal(){
    const orders=typeof storeData==='function'?(storeData().purchases||[]):[],draft=Array.isArray(purchaseDraft)?purchaseDraft:[],gross=draft.reduce((s,x)=>s+Number(x.qty||x.quantity||0)*Number(x.purchaseRate||0),0),itemDiscount=draft.reduce((s,x)=>{const g=Number(x.qty||x.quantity||0)*Number(x.purchaseRate||0);return s+g*Math.min(100,Math.max(0,Number(x.discountReceivedPercent||0)||0))/100},0),afterItem=Math.max(0,gross-itemDiscount),gstAmount=Math.round(draft.reduce((s,x)=>{const g=Number(x.qty||x.quantity||0)*Number(x.purchaseRate||0),d=Math.min(100,Math.max(0,Number(x.discountReceivedPercent||0)||0)),lineNet=Math.max(0,g-g*d/100),gst=Math.max(0,Math.min(100,Number(x.gstPercent||0)||0));return s+lineNet*gst/100},0)*100)/100,gstInclusive=afterItem+gstAmount,subRate=Math.min(100,Math.max(0,Number(purchaseInfo.subtotalDiscount||0)||0)),subDiscount=Math.round(gstInclusive*subRate)/100,afterSubtotal=Math.max(0,gstInclusive-subDiscount),roundOff=Math.round(afterSubtotal)-afterSubtotal,total=Math.round(afterSubtotal),paid=typeof purchaseInfo!=='undefined'&&purchaseInfo.paid!==''&&purchaseInfo.paid!==undefined?Math.min(total,Math.max(0,Number(purchaseInfo.paid)||0)):(purchaseInfo.payment==='Credit'?0:total);
    if(typeof purchaseInfo!=='undefined'&&String(purchaseInfo.supplier||'').trim()){const nameKey=String(purchaseInfo.supplier).trim().toLowerCase(),localSuppliers=typeof storeData==='function'&&Array.isArray(storeData().suppliers)?storeData().suppliers:[],exact=localSuppliers.find(x=>String(x.name||'').trim().toLowerCase()===nameKey&&String(x.supplierId||'').trim());if(exact)purchaseInfo.supplierId=String(exact.supplierId);else purchaseInfo.supplierId='';}
    const categoryList=cats(),unitList=units(),packList=packs(),typeList=types();
    return `<div class="page-head"><div><h2>Purchases</h2><p>Create supplier purchase orders and add received medicines directly to stock.</p></div></div><div class="bill-layout sale-layout-polished"><section class="panel sale-entry-panel"><div class="sale-section-heading"><div><span class="sale-kicker">Supplier & stock inward</span><h3>Create purchase order</h3></div><span class="sale-item-count">${draft.length} item${draft.length===1?'':'s'}</span></div><div class="form-grid sale-fields-polished"><label>Supplier name *<input id="purchase-supplier" value="${esc(purchaseInfo.supplier||'')}" placeholder="Supplier / distributor"></label><label>Supplier ID<input id="purchase-supplier-id" value="${esc(purchaseInfo.supplierId||'')}" placeholder="Auto-generated" readonly></label><label>Supplier mobile<input id="purchase-mobile" value="${esc(purchaseInfo.mobile||'')}" placeholder="Mobile number"></label><label>Supplier email<input id="purchase-email" type="email" value="${esc(purchaseInfo.email||'')}" placeholder="Email address"></label><label>Supplier address<input id="purchase-address" value="${esc(purchaseInfo.address||'')}" placeholder="Full address"></label><label>City<input id="purchase-city" value="${esc(purchaseInfo.city||'')}" placeholder="City"></label><label>State<input id="purchase-state" value="${esc(purchaseInfo.state||'')}" placeholder="State"></label><label>PIN Code<input id="purchase-pin" value="${esc(purchaseInfo.pin||'')}" placeholder="PIN Code"></label><label>GSTIN<input id="purchase-gstin" value="${esc(purchaseInfo.gstin||'')}" placeholder="GSTIN"></label><label>Supplier invoice no.<input id="purchase-invoice" value="${esc(purchaseInfo.invoice||'')}" placeholder="Optional"></label><label>Purchase date *<input id="purchase-date" type="date" value="${esc(purchaseInfo.date||new Date().toISOString().slice(0,10))}"></label><label>Payment mode<select id="purchase-payment"><option ${purchaseInfo.payment==='Cash'?'selected':''}>Cash</option><option ${purchaseInfo.payment==='UPI'?'selected':''}>UPI</option><option ${purchaseInfo.payment==='Card'?'selected':''}>Card</option><option ${purchaseInfo.payment==='Credit'?'selected':''}>Credit</option><option ${purchaseInfo.payment==='Bank'?'selected':''}>Bank</option></select></label><label>Amount paid<input id="purchase-paid" type="number" min="0" step="0.01" value="${esc(purchaseInfo.paid??'')}" placeholder="Auto-filled"></label><label>Subtotal Discount Received (%)<input id="purchase-subtotal-discount" type="number" min="0" max="100" step="0.01" value="${esc(purchaseInfo.subtotalDiscount||'')}" placeholder="0"><small>Applies after individual discounts</small></label></div><div class="purchase-item-form"><h3>Add medicine</h3><div class="form-grid sale-fields-polished"><label>Medicine Name *<input id="purchase-medicine" placeholder="e.g. Dolo 650" autocomplete="off"></label><label>Generic Name<input id="purchase-generic" placeholder="Generic name"></label><label>Brand Name<input id="purchase-brand" placeholder="Brand name"></label><label>Category *<select id="purchase-category"><option value="">Select category</option>${optionTags(categoryList)}</select></label><label>Medicine Type<select id="purchase-type"><option value="">Select medicine type</option>${optionTags(typeList)}</select></label><label>Medicine Unit *<select id="purchase-unit"><option value="">Select medicine unit</option>${optionTags(unitList)}</select></label><label>Strength<input id="purchase-strength" placeholder="e.g. 650 mg"></label><label>Packaging Size *<input id="purchase-pack" placeholder="e.g. 15"></label><label>Packaging Unit *<select id="purchase-pack-unit"><option value="">Select packaging unit</option>${optionTags(packList)}</select></label><label>Manufacturer<input id="purchase-manufacturer" placeholder="Manufacturer"></label><label>Barcode<input id="purchase-barcode" placeholder="Barcode"></label><label>HSN Code<input id="purchase-hsn" placeholder="HSN code"></label><label>GST %<input id="purchase-gst" type="number" min="0" max="100" step="0.01" placeholder="0"></label><label>Batch No.<input id="purchase-batch" placeholder="Batch number"></label><label>Opening Stock *<input id="purchase-qty" type="number" min="0" step="0.01" placeholder="Received quantity"></label><label>Purchase Rate *<input id="purchase-purchase-rate" type="number" min="0" step="0.01" placeholder="0.00"></label><label>Discount Received (%)<input id="purchase-item-discount" type="number" min="0" max="100" step="0.01" placeholder="0"><small>Individual medicine discount</small></label><label>MRP<input id="purchase-mrp" type="number" min="0" step="0.01" placeholder="0.00"></label><label>Sale Rate *<input id="purchase-sale" type="number" min="0" step="0.01" placeholder="0.00"></label><label>Manufacturing Date<input id="purchase-mfg" type="date"></label><label>Expiry Date<input id="purchase-expiry" type="date"></label><label>Medicine Location<input id="purchase-location" placeholder="Rack-1 / Shelf-2"></label><label>Prescription Required<select id="purchase-rx"><option value="0">No</option><option value="1">Yes</option></select></label><label style="grid-column:1/-1">Storage Condition<textarea id="purchase-storage" rows="2" placeholder="Storage instructions"></textarea></label><label style="grid-column:1/-1">Description<textarea id="purchase-description" rows="2" placeholder="Medicine-specific notes"></textarea></label></div><button type="button" class="secondary sale-add-button purchase-add-selected" onclick="addPurchaseItem()">+ Add selected medicine</button></div><div class="full-table bill-items">${draft.length?`<table class="table"><thead><tr><th>MEDICINE</th><th>BATCH</th><th>QTY</th><th>PURCHASE RATE</th><th>DISC. RECEIVED</th><th>AMOUNT</th><th></th></tr></thead><tbody>${draft.map((item,index)=>{const g=Number(item.qty||item.quantity||0)*Number(item.purchaseRate||0),d=Math.min(100,Math.max(0,Number(item.discountReceivedPercent||0)||0)),net=g-g*d/100;return `<tr><td><strong>${esc(item.name)}</strong><small>${esc(item.unit||'Unit')} · ${esc(item.packSize||'')} ${esc(item.packUnit||'')} · Exp: ${esc(item.expiry||item.expiryDate||'—')}</small></td><td>${esc(item.batch||item.batchNo||'—')}</td><td>${Number(item.qty||item.quantity||0)}</td><td>${money(net?Number(item.purchaseRate||0):Number(item.purchaseRate||0))}</td><td>${d}%</td><td><strong>${money(net)}</strong></td><td><button class="remove-item" onclick="removePurchaseItem(${index})">×</button></td></tr>`}).join('')}</tbody></table>`:'<div class="empty"><strong>No medicines added</strong><span>Add received medicines to create the purchase order.</span></div>'}</div></section><aside class="panel sale-summary-panel"><span class="sale-kicker">Purchase summary</span><h3>Stock inward</h3><div class="summary-line"><span>Total items</span><span>${draft.length}</span></div><div class="summary-line"><span>Total quantity</span><span>${draft.reduce((s,x)=>s+Number(x.qty||x.quantity||0),0)}</span></div><div class="summary-line"><span>Purchase subtotal</span><span>${money(gross)}</span></div><div class="summary-line"><span>Discount received</span><span>− ${money(itemDiscount)}</span></div><div class="summary-line"><span>GST</span><span>+ ${money(gstAmount)}</span></div><div class="summary-line"><span>Amount after GST</span><span>${money(gstInclusive)}</span></div><div class="summary-line"><span>Subtotal discount received (${subRate}%)</span><span>− ${money(subDiscount)}</span></div><div class="summary-line"><span>Round off</span><span>${roundOff>=0?"+ ":"− "}${money(Math.abs(roundOff))}</span></div><div class="summary-line total"><span>Net purchase total</span><span>${money(total)}</span></div><div class="summary-line"><span>Amount paid</span><span>${money(paid)}</span></div><div class="summary-line"><span>Purchase balance</span><span>${money(Math.max(0,total-paid))}</span></div><button class="primary wide" onclick="generatePurchaseOrder()">Generate purchase order</button><div class="bill-actions"><button class="secondary" onclick="purchaseOutput('preview')">Purchase preview</button><button class="secondary" onclick="purchaseOutput('print')">Print purchase order</button><button class="secondary" onclick="purchaseOutput('pdf')">Download purchase PDF</button></div><p class="sale-help">Generating the order saves the supplier, creates/updates the medicine in Inventory → Medicine List, and increases received stock.</p></aside></div><section class="panel purchase-history"><div class="panel-header"><div><h3>Purchase orders</h3><p>Only real saved purchase orders appear here.</p></div></div>${orders.length?`<table class="table"><thead><tr><th>ORDER NO.</th><th>SUPPLIER</th><th>DATE</th><th>PAYMENT</th><th>AMOUNT</th></tr></thead><tbody>${orders.map(order=>`<tr><td><strong>${esc(order.orderNo)}</strong></td><td>${esc(order.supplier)}</td><td>${esc(order.date)}</td><td>${esc(order.payment)}</td><td><strong>${money(order.total)}</strong></td></tr>`).join('')}</tbody></table>`:'<div class="empty"><strong>No purchase orders yet</strong><span>Create your first supplier purchase order above.</span></div>'}</section>`;
  }
  function addPurchaseItemFinal(){
    savePurchaseInfoFinal();
    const item={name:val('purchase-medicine').trim(),genericName:val('purchase-generic').trim(),brandName:val('purchase-brand').trim(),category:val('purchase-category'),medicineType:val('purchase-type'),unit:val('purchase-unit')||'Tablet',strength:val('purchase-strength').trim(),packSize:val('purchase-pack').trim(),packUnit:val('purchase-pack-unit'),manufacturer:val('purchase-manufacturer').trim(),barcode:val('purchase-barcode').trim(),hsnCode:val('purchase-hsn').trim(),gstPercent:num('purchase-gst'),batchNo:val('purchase-batch').trim(),qty:num('purchase-qty'),purchaseRate:num('purchase-purchase-rate'),mrp:num('purchase-mrp'),sellingRate:num('purchase-sale'),mfgDate:val('purchase-mfg'),expiryDate:val('purchase-expiry'),location:val('purchase-location').trim(),prescriptionRequired:Number(val('purchase-rx')||0),storageCondition:val('purchase-storage').trim(),description:val('purchase-description').trim(),discountReceivedPercent:num('purchase-item-discount')};
    if(!item.name)return notifySafe('Medicine name is required.');if(!item.category)return notifySafe('Category is required.');if(!item.unit)return notifySafe('Medicine unit is required.');if(!item.packSize)return notifySafe('Packaging size is required.');if(!item.packUnit)return notifySafe('Packaging unit is required.');if(item.qty<=0)return notifySafe('Opening Stock / received quantity must be greater than 0.');if(item.purchaseRate<=0)return notifySafe('Purchase rate is required.');if(item.sellingRate<=0)return notifySafe('Sale rate is required.');
    purchaseDraft.push(item);render('purchases');
  }

  async function generatePurchaseOrderFinal(){
    savePurchaseInfoFinal();
    if(!purchaseInfo.supplier.trim())return notifySafe('Enter supplier name.');
    if(!purchaseDraft.length)return notifySafe('Add at least one medicine.');
    const grossTotal=purchaseDraft.reduce((s,x)=>s+Number(x.qty||0)*Number(x.purchaseRate||0),0),itemDiscountAmount=purchaseDraft.reduce((s,x)=>{const g=Number(x.qty||0)*Number(x.purchaseRate||0);return s+g*Math.min(100,Math.max(0,Number(x.discountReceivedPercent||0)||0))/100},0),afterItemDiscount=Math.max(0,grossTotal-itemDiscountAmount),gstAmount=Math.round(purchaseDraft.reduce((s,x)=>{const g=Number(x.qty||0)*Number(x.purchaseRate||0),d=Math.min(100,Math.max(0,Number(x.discountReceivedPercent||0)||0)),lineNet=Math.max(0,g-g*d/100),r=Math.max(0,Math.min(100,Number(x.gstPercent||0)||0));return s+lineNet*r/100},0)*100)/100,gstInclusiveTotal=Math.max(0,afterItemDiscount+gstAmount),subtotalDiscountPercent=Math.min(100,Math.max(0,Number(purchaseInfo.subtotalDiscount||0)||0)),subtotalDiscountAmount=Math.round(gstInclusiveTotal*subtotalDiscountPercent)/100,afterSubtotalDiscount=Math.max(0,gstInclusiveTotal-subtotalDiscountAmount),roundOff=Math.round(afterSubtotalDiscount)-afterSubtotalDiscount,total=Math.round(afterSubtotalDiscount),paid=Math.min(total,Math.max(0,Number(purchaseInfo.paid)||0));
    try{
      const result=await api('/api/inventory/purchases/receive',{method:'POST',body:JSON.stringify({supplier:{name:purchaseInfo.supplier,supplierId:purchaseInfo.supplierId,mobile:purchaseInfo.mobile,email:purchaseInfo.email,address:purchaseInfo.address,city:purchaseInfo.city,state:purchaseInfo.state,pin:purchaseInfo.pin,gstin:purchaseInfo.gstin,invoice:purchaseInfo.invoice,paymentMode:purchaseInfo.payment},purchaseDate:purchaseInfo.date,paymentMode:purchaseInfo.payment,paidAmount:paid,itemDiscountAmount,subtotalDiscountPercent,subtotalDiscountAmount,gstAmount,roundOff,items:purchaseDraft.map(x=>({...x,quantity:Number(x.qty||x.quantity||0),discountReceivedPercent:Number(x.discountReceivedPercent||0)}))})});
      const order={orderNo:result.orderNo,supplier:purchaseInfo.supplier.trim(),supplierId:result.supplier?.supplierId||purchaseInfo.supplierId||'',mobile:purchaseInfo.mobile,email:purchaseInfo.email,address:purchaseInfo.address,city:purchaseInfo.city,state:purchaseInfo.state,pin:purchaseInfo.pin,gstin:purchaseInfo.gstin,supplierInvoice:purchaseInfo.invoice,date:purchaseInfo.date,payment:purchaseInfo.payment,total,grossTotal,amountPaid:paid,balance:Math.max(0,total-paid),itemDiscountAmount,subtotalDiscountPercent,subtotalDiscountAmount,gstAmount,roundOff,items:purchaseDraft.map(x=>({...x,qty:Number(x.qty),price:Number(x.sellingRate),saleRate:Number(x.sellingRate),mrp:Number(x.mrp)}))};
      const d=storeData();d.purchases=Array.isArray(d.purchases)?d.purchases:[];d.medicines=Array.isArray(d.medicines)?d.medicines:[];d.suppliers=Array.isArray(d.suppliers)?d.suppliers:[];
      let sup=d.suppliers.find(x=>String(x.name||'').toLowerCase()===order.supplier.toLowerCase()&&(!order.mobile||String(x.mobile||'')===order.mobile));
      if(!sup){sup={id:Date.now()+Math.floor(Math.random()*100000)};d.suppliers.unshift(sup)}
      Object.assign(sup,{name:order.supplier,supplierId:order.supplierId,mobile:order.mobile,email:order.email,address:order.address,city:order.city,state:order.state,pin:order.pin,gstin:order.gstin,supplierInvoice:order.supplierInvoice,paymentMode:order.payment});
      for(const line of purchaseDraft){const keyName=line.name.toLowerCase(),keyBatch=(line.batchNo||'').toLowerCase(),m=d.medicines.find(x=>String(x.name||'').toLowerCase()===keyName&&String(x.batch||'').toLowerCase()===keyBatch);if(m){m.qty=Number(m.qty||0)+Number(line.qty);m.quantity=m.qty;m.price=line.sellingRate;m.saleRate=line.sellingRate;m.mrp=line.mrp;m.unit=line.unit;m.category=line.category;m.packaging=line.packSize;m.packagingUnit=line.packUnit;m.expiry=line.expiryDate||m.expiry;m.mfg=line.mfgDate||m.mfg}else d.medicines.unshift({id:Date.now()+Math.floor(Math.random()*100000),name:line.name,qty:Number(line.qty),quantity:Number(line.qty),price:Number(line.sellingRate),saleRate:Number(line.sellingRate),mrp:Number(line.mrp),batch:line.batchNo,unit:line.unit,category:line.category,packaging:line.packSize,packagingUnit:line.packUnit,genericName:line.genericName,brandName:line.brandName,medicineType:line.medicineType,strength:line.strength,manufacturer:line.manufacturer,barcode:line.barcode,hsnCode:line.hsnCode,gst:Number(line.gstPercent),purchaseRate:Number(line.purchaseRate),mfg:line.mfgDate,expiry:line.expiryDate,location:line.location,prescriptionRequired:Number(line.prescriptionRequired),storageCondition:line.storageCondition,description:line.description})}
      d.purchases.unshift(order);saveStore(d);latestPurchase=order;purchaseDraft=[];purchaseInfo={supplier:'',supplierId:'',mobile:'',email:'',address:'',city:'',state:'',pin:'',gstin:'',invoice:'',date:new Date().toISOString().slice(0,10),payment:'Cash',paid:'',subtotalDiscount:''};
      liveInventory=[];notifySafe(`${order.orderNo} saved. Medicine stock updated in Inventory and supplier saved.`);render('purchases');
      if(typeof updateInventoryBadge==='function')updateInventoryBadge();
    }catch(e){notifySafe(e.message||'Purchase could not be saved.')}
  }

  window.calculatePurchaseTotals=calculatePurchaseTotals;
  window.addPurchaseItem=addPurchaseItemFinal;
  window.generatePurchaseOrder=generatePurchaseOrderFinal;
  window.purchasePage=purchasePageFinal;
  window.bindSupplier=bindSupplier;
  window.bindMedicinePicker=bindMedicinePicker;
  window.drawMedicinePicker=drawMedicinePicker;
  window.loadLiveSuppliers=loadLiveSuppliers;
  window.loadLiveInventory=loadLiveInventory;
  /* Purchases are dispatched by the single final authority loaded after this module.
     Do not wrap render here; input changes must never schedule a full-page render. */
})();
