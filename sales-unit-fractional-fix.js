/* Sales medicine flow: stock-linked selection, sale unit, fractional pack sales and per-medicine GST. */
(function(){
  'use strict';
  const $q=s=>document.querySelector(s);
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const num=v=>Math.max(0,Number(v)||0);
  const data=()=>typeof storeData==='function'?storeData():{medicines:[],sales:[]};
  let liveMedicines=[];
  let liveInventoryLoading=false;
  let liveInventoryLoaded=false;
  async function loadLiveInventory(){
    if(liveInventoryLoading)return liveMedicines;
    liveInventoryLoading=true;
    try{
      const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
      const headers={Accept:'application/json'};
      if(token)headers.Authorization=`Bearer ${token}`;
      const all=[];let page=1;
      while(page<=20){
        const r=await fetch(`/api/inventory/medicines?search=&category=&status=&page=${page}&limit=5000`,{headers});
        const out=await r.json().catch(()=>({}));
        if(!r.ok)throw new Error(out.error||`Inventory request failed (${r.status})`);
        const rows=Array.isArray(out.records)?out.records:[];all.push(...rows);
        if(rows.length<5000)break;
        page++;
      }
      /* Keep every stock batch as a selectable medicine record. This prevents the
         picker from collapsing a real inventory list down to one medicine/batch. */
      const seen=new Set();
      liveMedicines=all.filter(m=>num(m.stock??m.qty??m.quantity)>0).map(normalizeLiveMedicine).filter(m=>{
        const key=String(m.medicineId||m.id)+'|'+String(m.batchId||m.id);
        if(seen.has(key))return false;seen.add(key);return true;
      });
      liveInventoryLoaded=true;
      return liveMedicines;
    }catch(e){
      liveInventoryLoaded=false;
      liveMedicines=[];
      try{notify(`Could not load live medicine stock: ${e.message}`)}catch{}
      return [];
    }finally{liveInventoryLoading=false}
  }
  function normalizeLiveMedicine(m){
    return {...m,id:m.id??m.batchId,medicineId:m.medicineId??m.id,name:m.name||'',batch:m.batch||m.batchNo||'',expiry:m.expiry||m.expiryDate||'',qty:num(m.qty??m.quantity??m.stock),quantity:num(m.quantity??m.qty??m.stock),price:num(m.price??m.saleRate??m.sellingRate),sellingRate:num(m.sellingRate??m.saleRate??m.price),mrp:num(m.mrp??m.price??m.saleRate),unit:m.unit||m.baseUnit||'Unit',packaging:m.packaging??m.packSize??m.packagingSize??'',packagingUnit:m.packagingUnit??m.packUnit??m.packUnitName??m.packUnit??'',gstPercent:m.gstPercent??m.gst??m.gstRate??0,locations:Array.isArray(m.locations)?m.locations:[],location:m.location||'Main Store',batchId:m.batchId??m.id};
  }
  function medicineList(){
    const source=liveInventoryLoaded?liveMedicines:(data().medicines||[]).filter(m=>num(m.qty??m.quantity)>0);
    const map=new Map();source.map(normalizeLiveMedicine).forEach(m=>{const key=String(m.id||m.medicineId);if(!map.has(key))map.set(key,m)});return [...map.values()];
  }
  const moneySafe=v=>typeof money==='function'?money(num(v)):`₹${num(v).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}`;

  function packCount(m){
    const raw=String(m?.packaging??m?.packSize??m?.packagingSize??'').trim();
    const nums=(raw.match(/\d+(?:\.\d+)?/g)||[]).map(Number).filter(n=>n>0);
    if(!nums.length)return 1;
    if(/[x×*]/i.test(raw)&&nums.length>1)return nums.reduce((a,b)=>a*b,1);
    return nums[0];
  }
  function baseUnit(m){return String(m?.unit||'Unit').trim()||'Unit'}
  function packUnit(m){return String(m?.packagingUnit||m?.packUnit||'').trim()}
  function stockBase(m){
    const q=num(m?.qty??m?.quantity);
    const unit=baseUnit(m).toLowerCase(), punit=packUnit(m).toLowerCase();
    const pc=packCount(m);
    return q;
  }
  function saleUnits(m){
    const base=baseUnit(m), pack=packUnit(m), pc=packCount(m);
    const units=[base];
    if(pack && pack.toLowerCase()!==base.toLowerCase() && pc>1)units.push(pack);
    return units;
  }
  function saleFactor(m,unit){
    const base=baseUnit(m),pack=packUnit(m),pc=packCount(m);
    if(!unit)return 1;
    if(pack && base.toLowerCase()!==pack.toLowerCase()){
      if(unit.toLowerCase()===base.toLowerCase())return 1;
      if(unit.toLowerCase()===pack.toLowerCase())return pc;
    }
    return 1;
  }
  function availableForUnit(m,unit){
    const raw=num(m?.qty??m?.quantity),base=baseUnit(m),pack=packUnit(m),pc=packCount(m);
    if(!unit)return raw;
    if(pack && base.toLowerCase()!==pack.toLowerCase()){
      if(unit.toLowerCase()===base.toLowerCase())return raw;
      if(unit.toLowerCase()===pack.toLowerCase())return Math.floor(raw*pc);
    }
    return raw;
  }
  function roundMoney(v){return Math.round((num(v)+Number.EPSILON)*100)/100}
  function unitRate(m,unit){
    const factor=saleFactor(m,unit);
    return roundMoney(num(m?.price??m?.sellingRate)*factor);
  }
  function unitMrp(m,unit){
    const factor=saleFactor(m,unit);
    return roundMoney(num(m?.mrp||m?.price||m?.sellingRate)*factor);
  }
  function reservedBaseForMedicine(id){
    return saleDraft.filter(x=>String(x.id)===String(id)).reduce((sum,x)=>sum+num(x.stockDeduction),0);
  }
  function medicineGst(m){return num(m?.gstPercent??m?.gstRate??m?.gst??0)}
  function stockDisplay(m){const base=baseUnit(m),pack=packUnit(m),raw=num(m?.qty??m?.quantity),pc=packCount(m);if(pack&&base.toLowerCase()!==pack.toLowerCase()&&pc>1)return `${raw} ${base} (${Math.floor(raw*pc)} ${pack})`;return `${raw} ${base}`}
  function selectedMedicine(){const id=String($q('#sale-medicine-select')?.value||'');return medicineList().find(m=>String(m.id)===id)||null}
  function selectedUnit(){return String($q('#bill-sale-unit')?.value||'')}
  function syncMedicineFields(){
    const m=selectedMedicine(), unitField=$q('#bill-sale-unit'), qty=$q('#bill-qty'), rate=$q('#bill-unit-price'), mrp=$q('#bill-mrp'), gst=$q('#bill-gst'), estimate=$q('#sale-estimate');
    if(!m){
      if(unitField)unitField.innerHTML='<option value="">Select sale unit</option>';
      if(rate)rate.value=''; if(mrp)mrp.value=''; if(gst)gst.value='';
      if(qty){qty.max='';qty.value=1}
      if(estimate)estimate.textContent='Select a medicine from stock to see its details.';
      return;
    }
    const units=saleUnits(m), old=selectedUnit(), chosen=units.includes(old)?old:units[0];
    if(unitField)unitField.innerHTML=units.map(u=>`<option value="${esc(u)}" ${u===chosen?'selected':''}>${esc(u)}</option>`).join('');
    const factor=saleFactor(m,chosen), reserved=reservedBaseForMedicine(m.id), raw=num(m?.qty??m?.quantity), available=Math.max(0,Math.floor(availableForUnit(m,chosen)-(chosen.toLowerCase()===baseUnit(m).toLowerCase()?reserved:reserved*packCount(m)))), saleRate=unitRate(m,chosen), saleMrp=unitMrp(m,chosen);
    if(qty){qty.min='1';qty.max=String(available);if(num(qty.value)<1)qty.value=1;if(num(qty.value)>available)qty.value=available||1}
    if(rate)rate.value=moneySafe(saleRate);
    if(mrp)mrp.value=moneySafe(saleMrp);
    if(gst)gst.value=medicineGst(m);
    if(estimate)estimate.innerHTML=`<span>Available stock</span><strong>${esc(m.name)} · ${available} ${esc(chosen)} available · ${moneySafe(saleRate)} / ${esc(chosen)}</strong>`;
  }
  function selectedIds(){const id=selectedMedicine()?.id;return id?[Number(id)]:[]}
  function renderBilling(){
    const available=medicineList(),totals=saleTotals(),paid=invoiceDraft.paid===''?(invoiceDraft.payment==='Credit'?0:totals.grandTotal):num(invoiceDraft.paid),balance=Math.max(0,totals.grandTotal-paid);
    return `<div class="page-head"><div><h2>New sale</h2><p>Complete customer, medicine and payment details for a professional medical invoice.</p></div><button class="secondary" onclick="addMedicineRecord()">+ Add medicine stock</button></div><div class="bill-layout sale-layout-polished"><section class="panel sale-entry-panel"><div class="sale-section-heading"><div><span class="sale-kicker">Customer & medicines</span><h3>Create customer bill</h3></div><span class="sale-item-count">${saleDraft.length} item${saleDraft.length===1?'':'s'}</span></div><div class="form-grid sale-fields-polished detailed-fields"><label>Customer name<input id="bill-customer" value="${esc(invoiceDraft.customer)}" placeholder="Walk-in Customer"></label><label>Customer mobile<input id="bill-mobile" value="${esc(invoiceDraft.mobile)}" placeholder="Mobile number"></label><label>Customer ID<input id="bill-customer-id" value="${esc(invoiceDraft.customerId||'')}" placeholder="Auto-generated" readonly></label><label>Customer Type<select id="bill-customer-type"><option value="Retail" ${invoiceDraft.customerType==='Retail'?'selected':''}>Retail</option><option value="Wholesale" ${invoiceDraft.customerType==='Wholesale'?'selected':''}>Wholesale</option><option value="Credit Customer" ${invoiceDraft.customerType==='Credit Customer'?'selected':''}>Credit Customer</option></select></label><label>Customer email<input id="bill-email" type="email" value="${esc(invoiceDraft.email||'')}" placeholder="Email address"></label><label>Customer address<input id="bill-address" value="${esc(invoiceDraft.address)}" placeholder="Full address"></label><label>City<input id="bill-city" value="${esc(invoiceDraft.city||'')}" placeholder="City"></label><label>State<input id="bill-state" value="${esc(invoiceDraft.state||'')}" placeholder="State"></label><label>PIN Code<input id="bill-pin" value="${esc(invoiceDraft.pin||'')}" placeholder="PIN Code" inputmode="numeric"></label><label>Doctor name<input id="bill-doctor" value="${esc(invoiceDraft.doctor)}" placeholder="Optional"></label><label>Prescription no.<input id="bill-prescription" value="${esc(invoiceDraft.prescription)}" placeholder="Optional"></label><label>GSTIN<input id="bill-gstin" value="${esc(invoiceDraft.gstin||'')}" placeholder="Customer GSTIN (if applicable)"></label><div class="sales-section-title sales-medicine-title" style="grid-column:1/-1">3. Medicine details <small>Select medicine from live inventory stock, set quantity, sale unit and individual discount, then add it to the bill.</small></div><label style="grid-column:1/-1;position:relative">Select medicine from stock<div class="sale-medicine-combobox"><input id="sale-medicine-search" type="text" autocomplete="off" placeholder="Select or type medicine name..."><input id="sale-medicine-select" type="hidden"><div id="sale-medicine-options" class="sale-medicine-options hidden">${available.map(m=>`<button type="button" class="sale-medicine-option" data-medicine-id="${esc(m.id)}"><strong>${esc(m.name)}</strong><small>Batch: ${esc(m.batch||m.batchNo||'—')} · Stock: ${esc(stockDisplay(m))} · Unit: ${esc(baseUnit(m))} / ${esc(packUnit(m)||baseUnit(m))} · Location: ${esc(m.location||'Main Store')} · GST: ${medicineGst(m)}%</small></button>`).join('')}</div></div></label><label>Quantity for selected medicines<input id="bill-qty" type="number" min="1" value="1"></label><label>Sale Unit<select id="bill-sale-unit"><option value="">Select sale unit</option></select></label><label>Discount (%)<input id="bill-discount" type="number" min="0" max="100" step="0.01" value="${num(invoiceDraft.itemDiscount??0)}"><small>Individual medicine discount</small></label><label>GST (%)<input id="bill-gst" type="number" min="0" max="100" step="0.01" value="0"></label><label>Selected rate<input id="bill-unit-price" readonly placeholder="Auto-filled"></label><label>Selected MRP<input id="bill-mrp" readonly placeholder="Auto-filled"></label><label>Payment mode<select id="bill-payment"><option ${invoiceDraft.payment==='Cash'?'selected':''}>Cash</option><option ${invoiceDraft.payment==='UPI'?'selected':''}>UPI</option><option ${invoiceDraft.payment==='Card'?'selected':''}>Card</option><option ${invoiceDraft.payment==='Credit'?'selected':''}>Credit</option></select></label><label>Amount paid<input id="bill-paid" type="number" min="0" step="0.01" value="${esc(invoiceDraft.paid)}" placeholder="Auto-filled on bill"></label><label>Subtotal Discount (%)<input id="bill-subtotal-discount" type="number" min="0" max="100" step="0.01" value="${num(invoiceDraft.subtotalDiscount||0)}" oninput="window.__MSMS_SALE_SUBTOTAL_CHANGED?.()" onchange="window.__MSMS_SALE_SUBTOTAL_CHANGED?.()"><small>Applies after GST to the GST-inclusive subtotal</small></label></div><div class="sale-estimate-polished" id="sale-estimate">Select a medicine from stock to see its details.</div><button class="secondary sale-add-button" onclick="addBillItems()">+ Add selected medicine to bill</button><div class="full-table bill-items">${saleDraft.length?`<table class="table"><thead><tr><th>MEDICINE</th><th>BATCH / EXPIRY</th><th>QTY</th><th>UNIT</th><th>RATE</th><th>DISC.</th><th>GST</th><th>AMOUNT</th><th></th></tr></thead><tbody>${saleDraft.map(item=>`<tr><td><strong>${esc(item.name)}</strong><small>MRP ${moneySafe(item.mrp||item.price)}</small></td><td>${esc(item.batch||'—')}<small>Exp: ${esc(item.expiry||'—')}</small></td><td><input class="cart-qty" type="number" min="1" max="${item.maxQty||item.stockQty}" value="${item.qty}" onchange="updateBillItem(${item.id},this.value)"></td><td>${esc(item.saleUnit||item.unit||'Unit')}</td><td>${moneySafe(item.price)}</td><td>${num(item.discountPercent)}%</td><td>${num(item.gstRate)}%</td><td><strong>${moneySafe(num(item.qty)*num(item.price)*(1-num(item.discountPercent||0)/100))}</strong></td><td><button class="remove-item" onclick="removeBillItem(${item.id})">×</button></td></tr>`).join('')}</tbody></table>`:'<div class="empty"><strong>Your bill is empty</strong><span>Select a medicine from stock, enter quantity and sale unit, then add it to the bill.</span></div>'}</div></section><aside class="panel sale-summary-panel"><span class="sale-kicker">Bill summary</span><h3>Payment details</h3><div class="summary-line"><span>Total items</span><span>${totals.totalItems}</span></div><div class="summary-line"><span>Total quantity</span><span>${totals.totalQty}</span></div><div class="summary-line"><span>Sub total</span><span>${moneySafe(totals.subtotal)}</span></div><div class="summary-line"><span>Individual discount</span><span>− ${moneySafe(totals.itemDiscountAmount)}</span></div><div class="summary-line"><span>Subtotal discount (${num(totals.subtotalDiscountRate)}%)</span><span>− ${moneySafe(totals.subtotalDiscountAmount)}</span></div><div class="summary-line"><span>CGST</span><span>${moneySafe(totals.cgst)}</span></div><div class="summary-line"><span>SGST</span><span>${moneySafe(totals.sgst)}</span></div><div class="summary-line"><span>Round off</span><span>${moneySafe(totals.roundOff)}</span></div><div class="summary-line total"><span>Grand total</span><span>${moneySafe(totals.grandTotal)}</span></div><div class="summary-line"><span>Balance</span><span>${moneySafe(balance)}</span></div><button class="primary wide" onclick="generateLiveBill()">Generate bill</button><div class="bill-actions"><button class="secondary" onclick="invoiceOutput('preview')">Print preview</button><button class="secondary" onclick="invoiceOutput('print')">Print bill</button><button class="secondary" onclick="invoiceOutput('pdf')">Download bill in PDF</button></div><p class="sale-help">Generate bill first. Print and PDF use the latest generated customer invoice.</p></aside></div>`;
  }
  function saleTotals(){
    const subtotal=saleDraft.reduce((sum,item)=>sum+num(item.qty)*num(item.price),0);
    const itemDiscountAmount=saleDraft.reduce((sum,item)=>{const gross=num(item.qty)*num(item.price);return sum+gross*Math.min(100,num(item.discountPercent||0))/100},0);
    const afterItemDiscount=Math.max(0,subtotal-itemDiscountAmount);
    const domSubtotalDiscount=$q('#bill-subtotal-discount')?.value; const subtotalDiscountRate=Math.min(100,num(domSubtotalDiscount!==undefined&&domSubtotalDiscount!==''?domSubtotalDiscount:(invoiceDraft.subtotalDiscount??0)));
    /* GST is calculated on the medicine subtotal after individual medicine
       discounts. The requested subtotal discount is then applied to the
       GST-inclusive amount. This keeps the displayed total consistent with
       the bill: subtotal + GST = taxable-inclusive total, then subtotal
       discount reduces that final amount. */
    const gst=saleDraft.reduce((sum,item)=>{
      const gross=num(item.qty)*num(item.price);
      const itemDisc=Math.min(100,num(item.discountPercent||0));
      const itemNet=Math.max(0,gross-gross*itemDisc/100);
      return sum+itemNet*medicineGst(item)/100;
    },0);
    const gstInclusiveSubtotal=roundMoney(afterItemDiscount+gst);
    const subtotalDiscountAmount=roundMoney(gstInclusiveSubtotal*subtotalDiscountRate/100);
    const taxable=Math.max(0,afterItemDiscount-subtotalDiscountAmount);
    const total=Math.round((gstInclusiveSubtotal-subtotalDiscountAmount)*100)/100;
    const roundOff=Math.round(total)-total,grandTotal=Math.round(total);
    return {subtotal,itemDiscountAmount,discount:itemDiscountAmount,discountRate:0,subtotalDiscountRate,subtotalDiscountAmount,taxable,gstRate:0,gst,cgst:gst/2,sgst:gst/2,roundOff,grandTotal,totalItems:saleDraft.length,totalQty:saleDraft.reduce((sum,item)=>sum+num(item.qty),0)};
  }
  function saveDetails(){
    invoiceDraft={...invoiceDraft,customer:$q('#bill-customer')?.value??invoiceDraft.customer,mobile:$q('#bill-mobile')?.value??invoiceDraft.mobile,customerId:$q('#bill-customer-id')?.value??invoiceDraft.customerId,email:$q('#bill-email')?.value??invoiceDraft.email,address:$q('#bill-address')?.value??invoiceDraft.address,city:$q('#bill-city')?.value??invoiceDraft.city,state:$q('#bill-state')?.value??invoiceDraft.state,pin:$q('#bill-pin')?.value??invoiceDraft.pin,customerType:$q('#bill-customer-type')?.value??invoiceDraft.customerType,gstin:$q('#bill-gstin')?.value??invoiceDraft.gstin,doctor:$q('#bill-doctor')?.value??invoiceDraft.doctor,prescription:$q('#bill-prescription')?.value??invoiceDraft.prescription,payment:$q('#bill-payment')?.value??invoiceDraft.payment,paid:$q('#bill-paid')?.value??invoiceDraft.paid,itemDiscount:$q('#bill-discount')?.value??invoiceDraft.itemDiscount,discount:$q('#bill-discount')?.value??invoiceDraft.discount,subtotalDiscount:$q('#bill-subtotal-discount')?.value??invoiceDraft.subtotalDiscount,gst:$q('#bill-gst')?.value??invoiceDraft.gst};
  }
  function addBillItems(){
    saveDetails(); const m=selectedMedicine(),qty=Math.floor(num($q('#bill-qty')?.value)),unit=selectedUnit();
    if(!m||!qty||!unit){notify('Select medicine, enter quantity and choose sale unit');return}
    const factor=saleFactor(m,unit),reserved=reservedBaseForMedicine(m.id),rawAvailable=availableForUnit(m,unit),available=Math.max(0,Math.floor(rawAvailable-(unit.toLowerCase()===baseUnit(m).toLowerCase()?reserved:reserved*packCount(m)))); if(qty>available){notify(`Only ${available} ${unit} available for ${m.name}`);return}
    const unitRateValue=unitRate(m,unit), unitMrpValue=unitMrp(m,unit), gstRate=num($q('#bill-gst')?.value||medicineGst(m)),stockDeduction=factor*qty;
    const existing=saleDraft.find(x=>String(x.id)===String(m.id)&&String(x.saleUnit).toLowerCase()===unit.toLowerCase());
    if(existing){if(existing.qty+qty>existing.maxQty){notify(`Only ${existing.maxQty} ${unit} available for ${m.name}`);return}existing.qty+=qty;existing.stockDeduction+=stockDeduction}
    else saleDraft.push({id:m.id,medicineId:m.medicineId||m.id,batchId:m.batchId||null,name:m.name,price:unitRateValue,mrp:unitMrpValue,qty,stockQty:num(m.qty??m.quantity),maxQty:available,batch:m.batch||m.batchNo||'—',expiry:m.expiry||m.expiryDate||'—',location:m.location||'Main Store',locationId:Number(m.locations?.[0]?.id||0)||0,unit:baseUnit(m),packaging:m.packaging,packagingUnit:packUnit(m),saleUnit:unit,gstRate,discountPercent:Math.min(100,num($q('#bill-discount')?.value||0)),stockDeduction});
    render('billing');
  }
  function updateBillItem(id,value){const item=saleDraft.find(x=>String(x.id)===String(id));if(!item)return;const qty=Math.floor(num(value));if(!qty||qty>item.maxQty){notify(`Only ${item.maxQty} ${item.saleUnit} available`);render('billing');return}item.qty=qty;item.stockDeduction=saleFactor(item,item.saleUnit)*qty;saveDetails();render('billing')}
  function removeBillItem(id){saveDetails();saleDraft=saleDraft.filter(x=>String(x.id)!==String(id));render('billing')}
  async function generateLiveBill(){
    saveDetails(); if(!saleDraft.length){notify('Add medicines to the bill first');return}
    const d=data(),totals=saleTotals(),paidRaw=invoiceDraft.paid===''?(invoiceDraft.payment==='Credit'?0:totals.grandTotal):num(invoiceDraft.paid),paid=Math.min(totals.grandTotal,paidRaw),sale={invoice:billNumber(),date:new Date().toLocaleDateString('en-GB'),time:new Date().toLocaleTimeString(),customer:invoiceDraft.customer.trim()||'Walk-in Customer',mobile:invoiceDraft.mobile.trim(),customerId:String(invoiceDraft.customerId||'').trim(),customerType:String(invoiceDraft.customerType||'Retail').trim(),email:String(invoiceDraft.email||'').trim(),address:invoiceDraft.address.trim(),city:String(invoiceDraft.city||'').trim(),state:String(invoiceDraft.state||'').trim(),pin:String(invoiceDraft.pin||'').trim(),gstin:String(invoiceDraft.gstin||'').trim(),doctor:invoiceDraft.doctor.trim(),prescription:invoiceDraft.prescription.trim(),payment:invoiceDraft.payment,paymentStatus:paid>=totals.grandTotal?'Paid':paid?'Partially paid':'Pending',amount:totals.grandTotal,amountPaid:paid,balance:Math.max(0,totals.grandTotal-paid),totals,items:saleDraft.map(x=>({...x}))};
    try{const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'',headers={'Content-Type':'application/json'};if(token)headers.Authorization='Bearer '+token;const r=await fetch('/api/inventory/sale',{method:'POST',headers,body:JSON.stringify({invoice:sale.invoice,invoiceData:{invoiceNo:sale.invoice,invoiceDate:new Date().toLocaleString('sv-SE',{timeZone:'Asia/Kolkata'}),paymentMode:sale.payment,paymentStatus:sale.paymentStatus,subtotal:totals.subtotal,itemDiscountAmount:totals.itemDiscountAmount,discountAmount:totals.itemDiscountAmount,subtotalDiscountPercent:totals.subtotalDiscountRate,subtotalDiscountAmount:totals.subtotalDiscountAmount,cgstAmount:totals.cgst,sgstAmount:totals.sgst,igstAmount:0,roundOff:totals.roundOff,grandTotal:totals.grandTotal,paidAmount:sale.amountPaid,balanceAmount:sale.balance,prescriptionNo:sale.prescription,doctorName:sale.doctor,customerId:sale.customerId,customerName:sale.customer,customerMobile:sale.mobile,customerEmail:sale.email,customerAddress:sale.address,customerCity:sale.city,customerState:sale.state,customerPin:sale.pin,customerType:sale.customerType,items:sale.items.map(line=>{const gross=num(line.qty)*num(line.price),disc=Math.min(100,num(line.discountPercent||0)),discAmt=gross*disc/100;return {medicineId:line.medicineId||line.id,medicineName:line.name,batchNo:line.batch||'',expiryDate:line.expiry,quantity:Number(line.qty||0),unit:line.saleUnit||line.unit||'Unit',mrp:Number(line.mrp||0),rate:Number(line.price||0),discountPercent:disc,gstPercent:Number(line.gstRate||0),amount:Math.max(0,gross-discAmt)}})},items:saleDraft.map(line=>({medicineId:line.medicineId||line.id,batchId:line.batchId||line.id,locationId:Number(line.locationId||0),stockDeduction:Number(line.stockDeduction||line.qty),saleUnit:line.saleUnit,unit:line.unit,name:line.name}))})});const out=await r.json().catch(()=>({}));if(!r.ok)throw new Error(out.error||'Database stock could not be updated.');}catch(e){notify(e.message);return}
    saleDraft.forEach(line=>{const medicine=d.medicines.find(m=>String(m.id)===String(line.medicineId));if(medicine){const deduction=num(line.stockDeduction??line.qty);medicine.qty=Math.max(0,num(medicine.qty??medicine.quantity)-deduction);medicine.quantity=medicine.qty}});
    if(sale.customer&&!/walk-in customer/i.test(sale.customer)){d.customers=Array.isArray(d.customers)?d.customers:[];let c=d.customers.find(x=>String(x.customerId||'')===String(sale.customerId||'')||(String(x.name||'').trim().toLowerCase()===sale.customer.trim().toLowerCase()&&(!sale.mobile||String(x.mobile||'')===sale.mobile)));if(!c)c={id:Date.now()+Math.floor(Math.random()*100000)};Object.assign(c,{name:sale.customer,mobile:sale.mobile,email:sale.email,address:sale.address,city:sale.city,state:sale.state,pin:sale.pin,customerType:sale.customerType,customerId:sale.customerId||c.customerId||''});if(!c.customerId)c.customerId=typeof generateConfiguredCustomerId==='function'?generateConfiguredCustomerId():`CUS-${String(c.id).slice(-6)}`;sale.customerId=c.customerId;sale.customerDetails={...sale.customerDetails,customerId:c.customerId};if(!d.customers.includes(c))d.customers.unshift(c)}
    d.sales=Array.isArray(d.sales)?d.sales:[];d.sales.unshift(sale);if(sale.balance)d.outstanding=num(d.outstanding)+sale.balance;saveStore(d);latestGeneratedSale=sale;saleDraft=[];liveInventoryLoaded=false;liveMedicines=[];invoiceDraft={customer:'',mobile:'',customerId:'',customerType:'Retail',email:'',address:'',city:'',state:'',pin:'',gstin:'',doctor:'',prescription:'',payment:'Cash',paid:'',itemDiscount:0,discount:0,subtotalDiscount:0,gst:0};render('billing');notify(`Invoice ${sale.invoice} generated successfully`);
  }
  function highlightText(text,query){const raw=String(text||'');const q=String(query||'').trim();if(!q)return esc(raw);const re=new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'ig');let out='',last=0;raw.replace(re,(match,offset)=>{out+=esc(raw.slice(last,offset))+`<mark>${esc(match)}</mark>`;last=offset+match.length;return match});return out+esc(raw.slice(last))}
  function filterMedicineOptions(query=''){const box=$q('#sale-medicine-options');if(!box)return;const q=String(query||'').trim().toLowerCase();let count=0;box.querySelectorAll('.sale-medicine-option').forEach(btn=>{const m=medicineList().find(x=>String(x.id)===String(btn.dataset.medicineId));const hit=!q||String(m?.name||'').toLowerCase().includes(q)||String(m?.genericName||'').toLowerCase().includes(q)||String(m?.batch||m?.batchNo||'').toLowerCase().includes(q);btn.classList.toggle('hidden',!hit);if(hit){count++;const strong=btn.querySelector('strong');if(strong)strong.innerHTML=highlightText(m?.name||'',query)}});let empty=box.querySelector('.sale-medicine-no-result');if(!empty){empty=document.createElement('div');empty.className='sale-medicine-no-result';empty.textContent='No medicine found in available stock.';box.appendChild(empty)}empty.classList.toggle('hidden',count>0);box.classList.toggle('hidden',false)}
  function selectMedicineById(id){const hidden=$q('#sale-medicine-select'),input=$q('#sale-medicine-search'),box=$q('#sale-medicine-options');const m=medicineList().find(x=>String(x.id)===String(id));if(!m)return;if(hidden)hidden.value=String(m.id);if(input)input.value=m.name||'';if(box)box.classList.add('hidden');syncMedicineFields();saveDetails()}
  function wireMedicinePicker(){const input=$q('#sale-medicine-search'),box=$q('#sale-medicine-options');if(!input||!box)return;input.onfocus=()=>filterMedicineOptions(input.value);input.onclick=()=>filterMedicineOptions(input.value);input.oninput=()=>{const typed=input.value.trim().toLowerCase();if(!typed){if($q('#sale-medicine-select'))$q('#sale-medicine-select').value='';syncMedicineFields()}filterMedicineOptions(input.value)};box.querySelectorAll('.sale-medicine-option').forEach(btn=>btn.onclick=()=>selectMedicineById(btn.dataset.medicineId));document.addEventListener('click',e=>{if(!e.target.closest('.sale-medicine-combobox'))box.classList.add('hidden')},{once:true});}
  function wire(){
    const medicine=$q('#sale-medicine-select'),qty=$q('#bill-qty'),unit=$q('#bill-sale-unit');
    wireMedicinePicker();
    if(medicine)medicine.onchange=()=>{syncMedicineFields();saveDetails()};
    if(unit)unit.onchange=()=>{syncMedicineFields();saveDetails()};
    if(qty)qty.oninput=()=>{const m=selectedMedicine(),u=selectedUnit(),est=$q('#sale-estimate');if(m&&u&&est)est.innerHTML=`<span>Live calculation</span><strong>${esc(m.name)} · ${num(qty.value)} ${esc(u)} · ${moneySafe(num(qty.value)*num(m.price)*saleFactor(m,u))}</strong>`};
    ['bill-customer','bill-mobile','bill-email','bill-address','bill-city','bill-state','bill-pin','bill-doctor','bill-prescription','bill-gstin','bill-paid','bill-discount','bill-subtotal-discount'].forEach(id=>{const f=$q('#'+id);if(f)f.oninput=saveDetails});
    ['bill-customer-type','bill-payment','bill-subtotal-discount'].forEach(id=>{const f=$q('#'+id);if(f)f.onchange=saveDetails});
    const customer=$q('#bill-customer'); if(customer) customer.onchange=()=>{ saveDetails(); const name=String(customer.value||'').trim().toLowerCase(); const c=(data().customers||[]).find(x=>String(x.name||'').trim().toLowerCase()===name); if(c){ invoiceDraft={...invoiceDraft,customerId:c.customerId||c.id||'',mobile:c.mobile||invoiceDraft.mobile,email:c.email||invoiceDraft.email,address:c.address||invoiceDraft.address,city:c.city||invoiceDraft.city,state:c.state||invoiceDraft.state,pin:c.pin||invoiceDraft.pin,customerType:c.customerType||'Retail'}; render('billing'); } else if(name && !/walk-in customer/i.test(name)){ const id=typeof generateConfiguredCustomerId==='function'?generateConfiguredCustomerId():`CUS-${String(Date.now()).slice(-6)}`; invoiceDraft.customerId=String(id); if($q('#bill-customer-id'))$q('#bill-customer-id').value=String(id); saveDetails(); }};
    const pay=$q('#bill-payment');if(pay)pay.onchange=saveDetails;
    syncMedicineFields();
  }
  function paintBilling(){const root=$q('#content');if(!root)return;root.innerHTML=renderBilling();wire()}
  async function refreshBillingInventory(){
    /* Capture the refresh generation before awaiting the live-stock request.
       A request that started before a manual Sales refresh must never repaint
       the form after that refresh has cleared the draft. */
    const refreshGeneration=Number(window.__msmsSaleRefreshGeneration||0);
    await loadLiveInventory();
    if(refreshGeneration!==Number(window.__msmsSaleRefreshGeneration||0)||window.__msmsSaleRefreshLock){
      if(typeof invoiceDraft!=='undefined'){
        invoiceDraft={customer:'',mobile:'',customerId:'',customerType:'Retail',email:'',address:'',city:'',state:'',pin:'',doctor:'',prescription:'',gstin:'',payment:'Cash',paid:'',discount:undefined,gst:undefined};
      }
      if(typeof saleDraft!=='undefined')saleDraft=[];
      return;
    }
    if($q('#sale-medicine-select'))paintBilling();
  }
  const originalRender=window.render;
  window.render=function(page='dashboard'){
    if(page==='billing'){
      paintBilling();
      refreshBillingInventory();
      return;
    }
    return originalRender.apply(this,arguments);
  };
  window.selectedSaleMedicines=selectedIds;
  window.updateSaleEstimate=syncMedicineFields;
  window.addBillItems=addBillItems;
  window.updateBillItem=updateBillItem;
  window.removeBillItem=removeBillItem;
  window.generateLiveBill=generateLiveBill;
  window.saleTotals=saleTotals;
  window.__MSMS_SALE_PAINT_BILLING__=paintBilling;
  window.__MSMS_SALE_REFRESH_BILLING__=refreshBillingInventory;
})();
