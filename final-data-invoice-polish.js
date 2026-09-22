/* Final data/entity/invoice polish: units, customers/suppliers, live purchase balance, professional documents. */
(function(){
  const units=Array.isArray(window.medicineUnits)?window.medicineUnits:['Tablet','Capsule','Strip','Bottle','Box','Vial','Ampoule','Injection','Syrup','Suspension','Drops','Cream','Ointment','Gel','Tube','Powder','Sachet','Packet','Piece','Pack','Spray','Inhaler','Patch','Suppository','Kit'];
  const packUnits=Array.isArray(window.packingUnits)?window.packingUnits:['Tablet','Capsule','ml','mg','g','kg','Strip','Bottle','Box','Tube','Sachet','Packet','Piece','Pack','Vial','Ampoule','Unit'];
  const safe=v=>escapeHtml(v==null?'':String(v));
  const opts=(list,selected)=>list.map(v=>`<option value="${safe(v)}"${String(v)===String(selected||'')?' selected':''}>${safe(v)}</option>`).join('');
  const amount=v=>Math.max(0,Number(v)||0);

  window.editMedicineRecord=function(id){
    const data=storeData(), item=(data.medicines||[]).find(x=>String(x.id)===String(id)); if(!item)return;
    modal(`Edit ${safe(item.name)}`,'Update the medicine record and save the changes to live stock.',
      `<div class="form-grid">
        <label>Medicine name *<input id="edit-med-name" value="${safe(item.name)}"></label>
        <label>Batch no.<input id="edit-med-batch" value="${safe(item.batch)}"></label>
        <label>Category *<select id="edit-med-category">${(typeof medicineCategories!=='undefined'?medicineCategories:[]).map(v=>`<option value="${safe(v)}"${v===item.category?' selected':''}>${safe(v)}</option>`).join('')}</select></label>
        <label>Unit *<select id="edit-med-unit">${opts(units,item.unit||'Unit')}</select></label>
        <label>Packaging size<input id="edit-med-packaging" value="${safe(item.packaging)}" placeholder="Example: 10 × 5"></label>
        <label>Packaging unit *<select id="edit-med-packaging-unit">${opts(packUnits,item.packagingUnit||'Unit')}</select></label>
        <label>Quantity *<input id="edit-med-qty" type="number" min="0" value="${safe(item.qty)}"></label>
        <label>MRP<input id="edit-med-mrp" type="number" min="0" step="0.01" value="${safe(item.mrp||item.price)}"></label>
        <label>Selling rate *<input id="edit-med-price" type="number" min="0" step="0.01" value="${safe(item.price)}"></label>
        <label>MFG date<input id="edit-med-mfg" type="date" value="${safe(item.mfg)}"></label>
        <label>Expiry date<input id="edit-med-expiry" type="date" value="${safe(item.expiry)}"></label>
      </div>`,'Save changes');
    $('#modal-save').onclick=()=>{
      const name=$('#edit-med-name').value.trim(),price=amount($('#edit-med-price').value),qty=amount($('#edit-med-qty').value);
      if(!name||price<0||qty<0){notify('Enter a medicine name, quantity and selling rate');return}
      Object.assign(item,{name,batch:$('#edit-med-batch').value.trim(),category:$('#edit-med-category').value,unit:$('#edit-med-unit').value||'Unit',packaging:$('#edit-med-packaging').value.trim(),packagingUnit:$('#edit-med-packaging-unit').value||'Unit',qty,mrp:amount($('#edit-med-mrp').value)||price,price,mfg:$('#edit-med-mfg').value,expiry:$('#edit-med-expiry').value});
      saveStore(data);$('#account-modal').classList.add('hidden');render(window.activeStockPage||'medicines');notify('Medicine updated successfully');
    };
  };

  function updateEntity(kind,id,fields){
    const data=storeData(), list=data[kind]||[], item=list.find(x=>String(x.id)===String(id)); if(!item)return;
    Object.assign(item,fields); saveStore(data); return item;
  }
  function entityExtraFields(kind,item){
    return kind==='customers'
      ? `<label>Doctor name<input id="edit-entity-extra" value="${safe(item.doctor||'')}"></label><label>Prescription no.<input id="edit-entity-prescription" value="${safe(item.prescription||'')}"></label>`
      : `<label>GSTIN<input id="edit-entity-extra" value="${safe(item.gstin||'')}"></label><label>Invoice no.<input id="edit-entity-invoice" value="${safe(item.supplierInvoice||'')}"></label><label>Payment mode<input id="edit-entity-payment" value="${safe(item.payment||'')}"></label>`;
  }
  window.openEntityDetails=function(kind,id){
    const item=(storeData()[kind]||[]).find(x=>String(x.id)===String(id));if(!item)return;
    const customer=kind==='customers';
    modal(`${customer?'Customer':'Supplier'}: ${safe(item.name)}`,`Complete saved ${customer?'customer':'supplier'} details.`,
      `<div class="form-grid">
        <label>Name<input value="${safe(item.name)}" disabled></label>
        <label>Mobile<input value="${safe(item.mobile||'—')}" disabled></label>
        <label>Address<input value="${safe(item.address||'—')}" disabled></label>
        ${customer?`<label>Doctor name<input value="${safe(item.doctor||'—')}" disabled></label><label>Prescription no.<input value="${safe(item.prescription||'—')}" disabled></label>`:`<label>GSTIN<input value="${safe(item.gstin||'—')}" disabled></label><label>Supplier invoice no.<input value="${safe(item.supplierInvoice||'—')}" disabled></label><label>Payment mode<input value="${safe(item.payment||'—')}" disabled></label><label>Amount paid<input value="${money(item.amountPaid||0)}" disabled></label><label>Purchase balance<input value="${money(item.balance||0)}" disabled></label>`}
      </div>`,'');
  };
  window.editEntityRecord=function(kind,id){
    const item=(storeData()[kind]||[]).find(x=>String(x.id)===String(id));if(!item)return;const label=kind==='customers'?'Customer':'Supplier';
    modal(`Edit ${label}`,'Update the saved record.',`<div class="form-grid"><label>${label} name *<input id="edit-entity-name" value="${safe(item.name)}"></label><label>Mobile<input id="edit-entity-mobile" value="${safe(item.mobile||'')}"></label><label>Address<input id="edit-entity-address" value="${safe(item.address||'')}"></label>${entityExtraFields(kind,item)}</div>`,'Save changes');
    $('#modal-save').onclick=()=>{const name=$('#edit-entity-name').value.trim();if(!name){notify(`${label} name is required`);return}const fields={name,mobile:$('#edit-entity-mobile').value.trim(),address:$('#edit-entity-address').value.trim()};if(kind==='customers'){fields.doctor=$('#edit-entity-extra').value.trim();fields.prescription=$('#edit-entity-prescription').value.trim()}else{fields.gstin=$('#edit-entity-extra').value.trim();fields.supplierInvoice=$('#edit-entity-invoice').value.trim();fields.payment=$('#edit-entity-payment').value.trim()}updateEntity(kind,id,fields);$('#account-modal').classList.add('hidden');render(kind);notify(`${label} updated successfully`)};
  };
  window.renderEntities=function(kind){
    const customer=kind==='customers',label=customer?'Customer':'Supplier',items=storeData()[kind]||[],query=($('#'+kind+'-search')?.value||'').toLowerCase(),filtered=items.filter(x=>`${x.name} ${x.mobile||''} ${x.address||''} ${x.gstin||''} ${x.doctor||''}`.toLowerCase().includes(query)),root=$('#'+kind+'-results');if(!root)return;
    root.innerHTML=filtered.length?`<div class="full-table"><table class="table"><thead><tr><th>${label}</th><th>MOBILE</th><th>ADDRESS</th><th>${customer?'DOCTOR / PRESCRIPTION':'GSTIN / INVOICE'}</th><th>${customer?'PAYMENT':'BALANCE'}</th><th>ACTION</th></tr></thead><tbody>${filtered.map(item=>`<tr><td><strong>${safe(item.name)}</strong><small>${customer?safe(item.prescription||'No prescription'):safe(item.payment||'No payment mode')}</small></td><td>${safe(item.mobile||'—')}</td><td>${safe(item.address||'—')}</td><td>${customer?`${safe(item.doctor||'—')}<small>${safe(item.prescription||'—')}</small>`:`${safe(item.gstin||'—')}<small>${safe(item.supplierInvoice||'—')}</small>`}</td><td>${customer?safe(item.lastPayment||'—'):money(item.balance||0)}</td><td><button class="more" onclick="openEntityDetails('${kind}','${item.id}')">View</button> <button class="more" onclick="editEntityRecord('${kind}','${item.id}')">Edit</button> <button class="danger" onclick="deleteEntity('${kind}','${item.id}')">Delete</button></td></tr>`).join('')}</tbody></table></div>`:`<div class="empty"><strong>No ${label.toLowerCase()} record</strong><span>Add a ${label.toLowerCase()} to create a live record.</span></div>`;
  };

  // Preserve all fields entered in sales billing when a customer is created/updated.
  const previousGenerateSale=window.generateLiveBill;
  window.generateLiveBill=function(){
    if(typeof storeInvoiceDetails==='function')storeInvoiceDetails();
    previousGenerateSale();
    setTimeout(()=>{const data=storeData(),sale=data.sales?.[0];if(!sale||sale.customer==='Walk-in Customer')return;let item=(data.customers||[]).find(x=>x.name.toLowerCase()===sale.customer.toLowerCase());if(!item){item={id:Date.now()+1,name:sale.customer};data.customers=data.customers||[];data.customers.unshift(item)}Object.assign(item,{name:sale.customer,mobile:sale.mobile||'',address:sale.address||'',doctor:sale.doctor||'',prescription:sale.prescription||'',lastPayment:sale.payment||''});saveStore(data)},0);
  };

  // Add full supplier fields to purchase entry and make saved supplier records complete.
  const previousSavePurchaseInfo=window.savePurchaseInfo;
  window.savePurchaseInfo=function(){if(previousSavePurchaseInfo)previousSavePurchaseInfo();purchaseInfo.address=$('#purchase-address')?.value??purchaseInfo.address??'';purchaseInfo.gstin=$('#purchase-gstin')?.value??purchaseInfo.gstin??'';};
  const previousPurchasePage=window.purchasePage;
  window.purchasePage=function(){
    let html=previousPurchasePage();
    html=html.replace('</label><label>Supplier invoice no.', '</label><label>Supplier address<input id="purchase-address" value="'+safe(purchaseInfo.address||'')+'" placeholder="Supplier address"></label><label>Supplier GSTIN<input id="purchase-gstin" value="'+safe(purchaseInfo.gstin||'')+'" placeholder="GSTIN (optional)"></label><label>Supplier invoice no.');
    html=html.replace('</select></label></div><div class="purchase-item-form">','</select></label><label>Amount paid<input id="purchase-paid" type="number" min="0" step="0.01" value="'+safe(purchaseInfo.paid??'')+'" placeholder="Auto-filled on order"></label></div><div class="purchase-item-form">');
    const total=typeof purchaseTotal==='function'?purchaseTotal():0,paid=amount(purchaseInfo.paid),balance=Math.max(0,total-paid);
    html=html.replace(`<div class="summary-line total"><span>Purchase total</span><span>${money(total)}</span></div>`,`<div class="summary-line"><span>Purchase total</span><span>${money(total)}</span></div><div class="summary-line"><span>Amount paid</span><span>${money(paid)}</span></div><div class="summary-line total"><span>Purchase balance</span><span>${money(balance)}</span></div>`);
    return html;
  };
  const previousGeneratePurchase=window.generatePurchaseOrder;
  window.generatePurchaseOrder=function(){
    if(typeof savePurchaseInfo==='function')savePurchaseInfo();
    const supplierAddress=purchaseInfo.address||'',supplierGstin=purchaseInfo.gstin||'';
    previousGeneratePurchase();
    setTimeout(()=>{const data=storeData(),order=data.purchases?.[0];if(!order)return;order.supplierAddress=supplierAddress;order.gstin=supplierGstin;let item=(data.suppliers||[]).find(x=>x.name.toLowerCase()===order.supplier.toLowerCase());if(!item){item={id:Date.now()+2,name:order.supplier};data.suppliers=data.suppliers||[];data.suppliers.unshift(item)}Object.assign(item,{name:order.supplier,mobile:order.mobile||'',address:supplierAddress||'',gstin:supplierGstin||'',supplierInvoice:order.supplierInvoice||'',payment:order.payment||'',amountPaid:order.amountPaid||0,balance:order.balance||0});saveStore(data);render('purchases')},0);
  };

  function setupEntityAutofill(){
    const c=$('#bill-customer'); if(c){c.setAttribute('list','saved-customers-list');let dl=$('#saved-customers-list');if(!dl){c.insertAdjacentHTML('afterend',`<datalist id="saved-customers-list"></datalist>`);dl=$('#saved-customers-list')}dl.innerHTML=(storeData().customers||[]).map(x=>`<option value="${safe(x.name)}">${safe(x.mobile||'')}</option>`).join('');c.onchange=()=>{const x=(storeData().customers||[]).find(v=>v.name.toLowerCase()===c.value.trim().toLowerCase());if(x){['mobile','address','doctor','prescription'].forEach(k=>{const el=$('#bill-'+k);if(el)el.value=x[k]||''});storeInvoiceDetails()}}}
    const s=$('#purchase-supplier');if(s){s.setAttribute('list','saved-suppliers-list');let dl=$('#saved-suppliers-list');if(!dl){s.insertAdjacentHTML('afterend',`<datalist id="saved-suppliers-list"></datalist>`);dl=$('#saved-suppliers-list')}dl.innerHTML=(storeData().suppliers||[]).map(x=>`<option value="${safe(x.name)}">${safe(x.mobile||'')}</option>`).join('');s.onchange=()=>{const x=(storeData().suppliers||[]).find(v=>v.name.toLowerCase()===s.value.trim().toLowerCase());if(x){if($('#purchase-mobile'))$('#purchase-mobile').value=x.mobile||'';if($('#purchase-address'))$('#purchase-address').value=x.address||'';if($('#purchase-gstin'))$('#purchase-gstin').value=x.gstin||'';savePurchaseInfo()}}}
  }

  function updatePurchaseBalance(){
    if(!$('#purchase-paid'))return;const total=typeof purchaseTotal==='function'?purchaseTotal():0,paid=amount($('#purchase-paid').value),balance=Math.max(0,total-paid);purchaseInfo.paid=paid;
    const lines=[...document.querySelectorAll('.sale-summary-panel .summary-line')];const find=t=>lines.find(x=>x.firstElementChild?.textContent.trim().toLowerCase()===t);const paidLine=find('Amount paid'),balanceLine=find('Purchase balance');if(paidLine)paidLine.lastElementChild.textContent=money(paid);if(balanceLine)balanceLine.lastElementChild.textContent=money(balance);
  }
  const previousRender=window.render;
  window.render=function(page='dashboard'){
    previousRender(page);
    if(page==='purchases'){$('#content').innerHTML=window.purchasePage();}
    setTimeout(()=>{if(page==='billing'||page==='purchases')setupEntityAutofill();if(page==='purchases'){const paid=$('#purchase-paid');if(paid)paid.oninput=()=>{savePurchaseInfo();updatePurchaseBalance()};const payment=$('#purchase-payment');if(payment)payment.onchange=()=>{savePurchaseInfo()};updatePurchaseBalance()}},0);
  };

  // Consistent professional document styling for sales, purchases and both return types.
  function docCss(){return `@page{size:A4;margin:12mm}*{box-sizing:border-box}body{margin:0;background:#fff;font:12px Arial,sans-serif;color:#173940}.sheet{border:1px solid #b8d9d2;border-radius:10px;overflow:hidden}.head{padding:22px 24px;background:#0b7469;color:#fff;display:flex;justify-content:space-between;gap:20px}.head h1{margin:0 0 5px;font-size:24px}.head p{margin:0;line-height:1.6}.title{text-align:right;font-size:17px;font-weight:800}.meta{padding:14px 24px;background:#f1faf7;display:grid;grid-template-columns:1fr 1fr;gap:18px}.meta>div{padding:10px 0}.meta b{display:block;color:#0b7469;font-size:10px;text-transform:uppercase;letter-spacing:.6px;margin-bottom:4px}.items{width:100%;border-collapse:collapse}.items th{background:#e5f5f1;color:#075b52;text-transform:uppercase;font-size:10px}.items th,.items td{padding:10px 12px;border-bottom:1px solid #d8e9e5;text-align:left}.right{text-align:right!important}.summary{width:310px;margin-left:auto;padding:16px 24px}.line{display:flex;justify-content:space-between;padding:5px 0}.grand{margin-top:6px;padding-top:9px;border-top:2px solid #0b7469;font-size:16px;font-weight:800;color:#075b52}.foot{padding:15px 24px;background:#fbfefd;border-top:1px solid #d8e9e5;color:#617b78;line-height:1.5}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.sheet{border-radius:0}}`}
  function entityInfo(kind,name){const list=storeData()[kind]||[];return list.find(x=>String(x.name||'').toLowerCase()===String(name||'').toLowerCase())||{};}
  window.invoiceMarkup=function(sale){const shop=safe(currentUser.shop||'Pragati Medical Store'),address=safe([currentUser.address,currentUser.city,currentUser.state,currentUser.pin].filter(Boolean).join(', ')||'Address not set'),phone=safe(currentUser.mobile||'Not set'),customer=entityInfo('customers',sale.customer),t=sale.totals||{subtotal:sale.amount,discount:0,cgst:0,sgst:0,roundOff:0,grandTotal:sale.amount,totalItems:sale.items.length,totalQty:sale.items.reduce((s,i)=>s+i.qty,0)};return `<!doctype html><html><head><meta charset="utf-8"><title>${safe(sale.invoice)}</title><style>${docCss()}</style></head><body><main class="sheet"><header class="head"><div><h1>${shop}</h1><p>${address}<br>Mobile: ${phone}</p></div><div class="title">TAX INVOICE<br><small>${safe(sale.invoice)}</small></div></header><section class="meta"><div><b>Bill To</b>${safe(sale.customer)}<br>${safe(customer.address||sale.address||'Address not provided')}<br>Mobile: ${safe(customer.mobile||sale.mobile||'—')}</div><div><b>Invoice Details</b>Date: ${safe(sale.date)} · ${safe(sale.time||'')}<br>Payment: ${safe(sale.payment)} · ${safe(sale.paymentStatus||'')}</div></section><table class="items"><thead><tr><th>#</th><th>Medicine</th><th>Batch</th><th>Qty</th><th>Rate</th><th class="right">Amount</th></tr></thead><tbody>${sale.items.map((x,i)=>`<tr><td>${i+1}</td><td><b>${safe(x.name)}</b><br><small>${safe(x.unit||'Unit')}</small></td><td>${safe(x.batch||'—')}<br><small>Exp: ${safe(x.expiry||'—')}</small></td><td>${x.qty}</td><td>${money(x.price)}</td><td class="right">${money(x.qty*x.price)}</td></tr>`).join('')}</tbody></table><section class="summary"><div class="line"><span>Subtotal</span><b>${money(t.subtotal)}</b></div><div class="line"><span>Discount</span><b>− ${money(t.discount||0)}</b></div><div class="line"><span>CGST</span><b>${money(t.cgst||0)}</b></div><div class="line"><span>SGST</span><b>${money(t.sgst||0)}</b></div><div class="line grand"><span>Grand total</span><span>${money(t.grandTotal??sale.amount)}</span></div><div class="line"><span>Amount paid</span><b>${money(sale.amountPaid||0)}</b></div><div class="line"><span>Balance due</span><b>${money(sale.balance||0)}</b></div></section><footer class="foot">Doctor: ${safe(sale.doctor||'—')} · Prescription: ${safe(sale.prescription||'—')}<br>Computer generated invoice · Thank you for your business.</footer></main></body></html>`}
  window.purchaseMarkup=function(order){const shop=safe(currentUser.shop||'Pragati Medical Store'),address=safe([currentUser.address,currentUser.city,currentUser.state,currentUser.pin].filter(Boolean).join(', ')||'Address not set'),supplier=entityInfo('suppliers',order.supplier),balance=amount(order.balance),paid=amount(order.amountPaid);return `<!doctype html><html><head><meta charset="utf-8"><title>${safe(order.orderNo)}</title><style>${docCss()}</style></head><body><main class="sheet"><header class="head"><div><h1>${shop}</h1><p>${address}<br>Mobile: ${safe(currentUser.mobile||'Not set')}</p></div><div class="title">PURCHASE ORDER<br><small>${safe(order.orderNo)}</small></div></header><section class="meta"><div><b>Supplier</b>${safe(order.supplier)}<br>${safe(supplier.address||order.supplierAddress||'Address not provided')}<br>Mobile: ${safe(supplier.mobile||order.mobile||'—')}<br>GSTIN: ${safe(supplier.gstin||order.gstin||'—')}</div><div><b>Order Details</b>Date: ${safe(order.date)}<br>Supplier invoice: ${safe(order.supplierInvoice||'—')}<br>Payment: ${safe(order.payment)} · ${safe(order.paymentStatus||'')}</div></section><table class="items"><thead><tr><th>#</th><th>Medicine</th><th>Batch</th><th>Qty</th><th>Purchase rate</th><th class="right">Amount</th></tr></thead><tbody>${order.items.map((x,i)=>`<tr><td>${i+1}</td><td><b>${safe(x.name)}</b><br><small>${safe(x.unit||'Unit')} · ${safe(x.packaging||'')} ${safe(x.packagingUnit||'')}</small></td><td>${safe(x.batch||'—')}</td><td>${x.qty}</td><td>${money(x.purchaseRate)}</td><td class="right">${money(x.qty*x.purchaseRate)}</td></tr>`).join('')}</tbody></table><section class="summary"><div class="line"><span>Purchase total</span><b>${money(order.total)}</b></div><div class="line"><span>Amount paid</span><b>${money(paid)}</b></div><div class="line grand"><span>Balance due</span><span>${money(balance)}</span></div></section><footer class="foot">Computer generated purchase order · Stock inward reference: ${safe(order.orderNo)}</footer></main></body></html>`}
  window.returnInvoiceMarkup=function(entry){const sale=entry.type==='sale',party=sale?entry.customer:entry.supplier,entity=entityInfo(sale?'customers':'suppliers',party),label=sale?'SALES RETURN INVOICE':'PURCHASE RETURN INVOICE';return `<!doctype html><html><head><meta charset="utf-8"><title>${safe(entry.returnNo)}</title><style>${docCss()}</style></head><body><main class="sheet"><header class="head"><div><h1>${safe(currentUser.shop||'Pragati Medical Store')}</h1><p>${safe(currentUser.address||'Store address not set')}<br>Mobile: ${safe(currentUser.mobile||'Not set')}</p></div><div class="title">${label}<br><small>${safe(entry.returnNo)}</small></div></header><section class="meta"><div><b>${sale?'Customer':'Supplier'}</b>${safe(party||'Not set')}<br>${safe(entity.address||'Address not provided')}<br>Mobile: ${safe(entity.mobile||'—')}${!sale&&entity.gstin?`<br>GSTIN: ${safe(entity.gstin)}`:''}</div><div><b>Reference</b>${safe(entry.reference)}<br>Date: ${safe(entry.date)} · ${safe(entry.time||'')}</div></section><table class="items"><thead><tr><th>#</th><th>Medicine</th><th>Batch</th><th>Qty returned</th><th>Rate</th><th class="right">Amount</th></tr></thead><tbody>${entry.items.map((x,i)=>`<tr><td>${i+1}</td><td><b>${safe(x.name)}</b></td><td>${safe(x.batch||'—')}</td><td>${x.qty}</td><td>${money(x.price||x.purchaseRate||0)}</td><td class="right">${money(x.amount)}</td></tr>`).join('')}</tbody></table><section class="summary"><div class="line"><span>Original amount</span><b>${money(entry.originalAmount)}</b></div><div class="line"><span>Return amount</span><b>− ${money(entry.amount)}</b></div><div class="line grand"><span>Revised amount</span><span>${money(entry.revisedAmount)}</span></div></section><footer class="foot">Reason: ${safe(entry.reason||'Not provided')}<br>Computer generated return invoice · No signature required.</footer></main></body></html>`}
})();
