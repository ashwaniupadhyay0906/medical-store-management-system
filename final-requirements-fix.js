
/* MSMS final data, selection, directory, export and responsive workflow fixes. */
(function(){
  'use strict';
  const esc=v=>escapeHtml(v==null?'':String(v));
  const num=v=>Math.max(0,Number(v)||0);
  const moneySafe=v=>typeof money==='function'?money(v):`₹${num(v).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
  const days30=30*24*60*60*1000;

  /* ---------- Shared entity data ---------- */
  function upsertEntity(kind, details){
    const data=storeData();
    data[kind]=Array.isArray(data[kind])?data[kind]:[];
    const name=String(details.name||'').trim();
    if(!name || /walk-in customer/i.test(name)) return null;
    const mobile=String(details.mobile||'').trim();
    let item=data[kind].find(x=>String(x.name||'').trim().toLowerCase()===name.toLowerCase() &&
      (!mobile || String(x.mobile||'').trim()===mobile));
    if(!item) item={id:Date.now()+Math.floor(Math.random()*10000),name};
    Object.assign(item,details);
    if(!data[kind].includes(item)) data[kind].unshift(item);
    saveStore(data);
    return item;
  }

  /* ---------- Edit medicine: same Unit / Packaging Unit lists as Add Medicine ---------- */
  window.editMedicineRecord=function(id){
    const data=storeData(), item=(data.medicines||[]).find(x=>String(x.id)===String(id));
    if(!item)return;
    const units=(typeof medicineUnits!=='undefined'&&Array.isArray(medicineUnits)?medicineUnits:
      ['Tablet','Capsule','Strip','Bottle','Box','Vial','Ampoule','Injection','Syrup','Suspension','Drops','Cream','Ointment','Gel','Tube','Powder','Sachet','Packet','Piece','Pack','Spray','Inhaler','Patch','Suppository','Kit']);
    const packs=(typeof packingUnits!=='undefined'&&Array.isArray(packingUnits)?packingUnits:
      ['Tablet','Capsule','ml','mg','g','kg','Strip','Bottle','Box','Tube','Sachet','Packet','Piece','Pack','Vial','Ampoule','Unit']);
    const opts=(arr,selected)=>arr.map(v=>`<option value="${esc(v)}"${String(v)===String(selected)?' selected':''}>${esc(v)}</option>`).join('');
    modal(`Edit ${item.name}`,'Update the medicine record. Unit and packaging lists match Add medicine stock.',`
      <div class="form-grid">
        <label>Medicine name *<input id="edit-med-name" value="${esc(item.name)}"></label>
        <label>Batch no.<input id="edit-med-batch" value="${esc(item.batch||'')}"></label>
        <label>Category *<select id="edit-med-category">${(typeof medicineCategories!=='undefined'?medicineCategories:['Miscellaneous']).map(v=>`<option value="${esc(v)}"${v===item.category?' selected':''}>${esc(v)}</option>`).join('')}</select></label>
        <label>Unit *<select id="edit-med-unit">${opts(units,item.unit||'Unit')}</select></label>
        <label>Packaging size<input id="edit-med-packaging" value="${esc(item.packaging||'')}"></label>
        <label>Packaging unit *<select id="edit-med-packaging-unit">${opts(packs,item.packagingUnit||'Unit')}</select></label>
        <label>Quantity *<input id="edit-med-qty" type="number" min="0" value="${esc(item.qty||0)}"></label>
        <label>MRP<input id="edit-med-mrp" type="number" min="0" step="0.01" value="${esc(item.mrp||item.price||0)}"></label>
        <label>Selling rate *<input id="edit-med-price" type="number" min="0" step="0.01" value="${esc(item.price||0)}"></label>
        <label>MFG date<input id="edit-med-mfg" type="date" value="${esc(item.mfg||'')}"></label>
        <label>Expiry date<input id="edit-med-expiry" type="date" value="${esc(item.expiry||'')}"></label>
      </div>`,'Save changes');
    $('#modal-save').onclick=()=>{
      const name=$('#edit-med-name').value.trim(), price=num($('#edit-med-price').value), qty=num($('#edit-med-qty').value);
      if(!name){notify('Medicine name is required');return}
      Object.assign(item,{
        name,batch:$('#edit-med-batch').value.trim(),category:$('#edit-med-category').value,
        unit:$('#edit-med-unit').value,packaging:$('#edit-med-packaging').value.trim(),
        packagingUnit:$('#edit-med-packaging-unit').value,qty,
        mrp:num($('#edit-med-mrp').value)||price,price,mfg:$('#edit-med-mfg').value,expiry:$('#edit-med-expiry').value
      });
      saveStore(data); $('#account-modal').classList.add('hidden'); render(window.activeStockPage||'medicines'); notify('Medicine updated');
    };
  };

  /* ---------- Customer / supplier details ---------- */
  function entityForm(kind){
    const customer=kind==='customers', label=customer?'Customer':'Supplier';
    modal(`Add ${label}`,`Save complete ${label.toLowerCase()} details for future ${customer?'billing':'purchases'}.`,`
      <div class="form-grid">
        <label>${label} name *<input id="entity-name"></label>
        <label>Mobile<input id="entity-mobile"></label>
        <label>Email<input id="entity-email" type="email"></label>
        <label>Address<input id="entity-address"></label>
        <label>City<input id="entity-city"></label>
        <label>State<input id="entity-state"></label>
        <label>PIN Code<input id="entity-pin"></label>
        ${customer?'<label>Doctor name<input id="entity-doctor"></label>':'<label>GSTIN<input id="entity-gstin"></label>'}
      </div>`,'Save');
    $('#modal-save').onclick=()=>{
      const name=$('#entity-name').value.trim();
      if(!name){notify(`${label} name is required`);return}
      const obj={
        id:Date.now()+Math.floor(Math.random()*10000),name,
        mobile:$('#entity-mobile').value.trim(),email:$('#entity-email').value.trim(),
        address:$('#entity-address').value.trim(),city:$('#entity-city').value.trim(),
        state:$('#entity-state').value.trim(),pin:$('#entity-pin').value.trim()
      };
      if(customer)obj.doctor=$('#entity-doctor').value.trim();else obj.gstin=$('#entity-gstin').value.trim();
      const data=storeData(); data[kind]=data[kind]||[]; data[kind].unshift(obj); saveStore(data);
      $('#account-modal').classList.add('hidden'); render(kind); notify(`${label} saved`);
    };
  }
  window.openEntityForm=entityForm;

  window.openEntityDetails=function(kind,id){
    const item=(storeData()[kind]||[]).find(x=>String(x.id)===String(id)); if(!item)return;
    const customer=kind==='customers', label=customer?'Customer':'Supplier';
    const rows=[
      ['Name',item.name],['Mobile',item.mobile],['Email',item.email],['Address',item.address],
      ['City',item.city],['State',item.state],['PIN Code',item.pin],
      [customer?'Doctor name':'GSTIN',customer?item.doctor:item.gstin]
    ];
    modal(`${label}: ${item.name}`,`${label} complete details.`,`<div class="account-section">${rows.map(r=>`<div class="option-row"><span><strong>${esc(r[0])}</strong></span><span>${esc(r[1]||'—')}</span></div>`).join('')}</div>`,'');
  };

  window.editEntityRecord=function(kind,id){
    const item=(storeData()[kind]||[]).find(x=>String(x.id)===String(id)); if(!item)return;
    const customer=kind==='customers', label=customer?'Customer':'Supplier';
    modal(`Edit ${label}`,'Update all saved details.',`
      <div class="form-grid">
        <label>${label} name *<input id="edit-entity-name" value="${esc(item.name)}"></label>
        <label>Mobile<input id="edit-entity-mobile" value="${esc(item.mobile||'')}"></label>
        <label>Email<input id="edit-entity-email" value="${esc(item.email||'')}"></label>
        <label>Address<input id="edit-entity-address" value="${esc(item.address||'')}"></label>
        <label>City<input id="edit-entity-city" value="${esc(item.city||'')}"></label>
        <label>State<input id="edit-entity-state" value="${esc(item.state||'')}"></label>
        <label>PIN Code<input id="edit-entity-pin" value="${esc(item.pin||'')}"></label>
        <label>${customer?'Doctor name':'GSTIN'}<input id="edit-entity-extra" value="${esc(customer?item.doctor:item.gstin||'')}"></label>
      </div>`,'Save changes');
    $('#modal-save').onclick=()=>{
      const name=$('#edit-entity-name').value.trim(); if(!name){notify(`${label} name is required`);return}
      Object.assign(item,{name,mobile:$('#edit-entity-mobile').value.trim(),email:$('#edit-entity-email').value.trim(),
        address:$('#edit-entity-address').value.trim(),city:$('#edit-entity-city').value.trim(),
        state:$('#edit-entity-state').value.trim(),pin:$('#edit-entity-pin').value.trim()});
      item[customer?'doctor':'gstin']=$('#edit-entity-extra').value.trim();
      saveStore(storeData());$('#account-modal').classList.add('hidden');render(kind);notify(`${label} updated`);
    };
  };

  /* ---------- Billing: full customer information ---------- */
  const originalSaveSaleDetails=window.saveSaleDetails;
  window.saveSaleDetails=function(){
    const base=typeof originalSaveSaleDetails==='function'?originalSaveSaleDetails():null;
    if(typeof saleDetails!=='undefined'){
      saleDetails.address=$('#bill-address')?.value||saleDetails.address||'';
      saleDetails.email=$('#bill-email')?.value||saleDetails.email||'';
      saleDetails.city=$('#bill-city')?.value||saleDetails.city||'';
      saleDetails.state=$('#bill-state')?.value||saleDetails.state||'';
      saleDetails.pin=$('#bill-pin')?.value||saleDetails.pin||'';
    }
    return base;
  };
  const originalGenerateBill=window.generateLiveBill;
  window.generateLiveBill=function(){
    if(typeof saveSaleDetails==='function')saveSaleDetails();
    const details=(typeof saleDetails!=='undefined')?{...saleDetails}:{};
    const name=String(details.customer||'').trim();
    if(name && !/walk-in customer/i.test(name)){
      upsertEntity('customers',{name,mobile:details.mobile||'',email:details.email||'',address:details.address||'',city:details.city||'',state:details.state||'',pin:details.pin||''});
    }
    if(typeof originalGenerateBill==='function')originalGenerateBill();
    const data=storeData();
    if(data.sales?.[0] && name && !/walk-in customer/i.test(name)){
      data.sales[0].customerDetails={name,mobile:details.mobile||'',email:details.email||'',address:details.address||'',city:details.city||'',state:details.state||'',pin:details.pin||''};
      data.sales[0].customerAddress=details.address||'';
      saveStore(data);
    }
  };

  function injectBillingCustomerFields(){
    if(!$('#bill-customer') || $('#bill-address'))return;
    const anchor=$('#bill-mobile')?.parentElement;
    if(!anchor)return;
    const html=`
      <label>Customer email<input id="bill-email" type="email" placeholder="Email address" value="${esc(typeof saleDetails!=='undefined'?saleDetails.email||'':'')}"></label>
      <label>Customer address<input id="bill-address" placeholder="Full address" value="${esc(typeof saleDetails!=='undefined'?saleDetails.address||'':'')}"></label>
      <label>City<input id="bill-city" value="${esc(typeof saleDetails!=='undefined'?saleDetails.city||'':'')}"></label>
      <label>State<input id="bill-state" value="${esc(typeof saleDetails!=='undefined'?saleDetails.state||'':'')}"></label>
      <label>PIN Code<input id="bill-pin" value="${esc(typeof saleDetails!=='undefined'?saleDetails.pin||'':'')}"></label>`;
    anchor.insertAdjacentHTML('afterend',html);
    const savedCustomers=storeData().customers||[];
    if(savedCustomers.length){
      $('#bill-customer')?.setAttribute('list','msms-customer-list');
      $('#bill-customer')?.insertAdjacentHTML('afterend',`<datalist id="msms-customer-list">${savedCustomers.map(c=>`<option value="${esc(c.name)}">${esc(c.mobile||'')}</option>`).join('')}</datalist>`);
      $('#bill-customer')?.addEventListener('change',()=>{
        const c=(storeData().customers||[]).find(x=>String(x.name).toLowerCase()===String($('#bill-customer').value).toLowerCase());
        if(!c)return;
        ['mobile','email','address','city','state','pin'].forEach(k=>{const el=$('#bill-'+k);if(el)el.value=c[k]||''});
        saveSaleDetails();
      });
    }
    ['bill-email','bill-address','bill-city','bill-state','bill-pin'].forEach(id=>$('#'+id)?.addEventListener('input',saveSaleDetails));
  }

  /* ---------- Purchases: complete supplier data + live balance ---------- */
  const originalSavePurchaseInfo=window.savePurchaseInfo;
  window.savePurchaseInfo=function(){
    const result=typeof originalSavePurchaseInfo==='function'?originalSavePurchaseInfo():null;
    if(typeof purchaseInfo!=='undefined'){
      purchaseInfo.email=$('#purchase-email')?.value||purchaseInfo.email||'';
      purchaseInfo.address=$('#purchase-address')?.value||purchaseInfo.address||'';
      purchaseInfo.city=$('#purchase-city')?.value||purchaseInfo.city||'';
      purchaseInfo.state=$('#purchase-state')?.value||purchaseInfo.state||'';
      purchaseInfo.pin=$('#purchase-pin')?.value||purchaseInfo.pin||'';
    }
    return result;
  };
  const originalGeneratePurchase=window.generatePurchaseOrder;
  window.generatePurchaseOrder=function(){
    if(typeof savePurchaseInfo==='function')savePurchaseInfo();
    const info=typeof purchaseInfo!=='undefined'?{...purchaseInfo}:{};
    if(info.supplier)upsertEntity('suppliers',{name:info.supplier,mobile:info.mobile||'',email:info.email||'',address:info.address||'',city:info.city||'',state:info.state||'',pin:info.pin||'',gstin:info.gstin||''});
    if(typeof originalGeneratePurchase==='function')originalGeneratePurchase();
    const data=storeData();
    if(data.purchases?.[0]){
      data.purchases[0].supplierDetails={name:info.supplier,mobile:info.mobile||'',email:info.email||'',address:info.address||'',city:info.city||'',state:info.state||'',pin:info.pin||'',gstin:info.gstin||''};
      saveStore(data);
    }
  };

  function injectPurchaseSupplierFields(){
    if(!$('#purchase-supplier') || $('#purchase-email'))return;
    const anchor=$('#purchase-mobile')?.parentElement; if(!anchor)return;
    anchor.insertAdjacentHTML('afterend',`
      <label>Supplier email<input id="purchase-email" type="email" placeholder="Email address" value="${esc(typeof purchaseInfo!=='undefined'?purchaseInfo.email||'':'')}"></label>
      <label>Supplier address<input id="purchase-address" placeholder="Full address" value="${esc(typeof purchaseInfo!=='undefined'?purchaseInfo.address||'':'')}"></label>
      <label>City<input id="purchase-city" value="${esc(typeof purchaseInfo!=='undefined'?purchaseInfo.city||'':'')}"></label>
      <label>State<input id="purchase-state" value="${esc(typeof purchaseInfo!=='undefined'?purchaseInfo.state||'':'')}"></label>
      <label>PIN Code<input id="purchase-pin" value="${esc(typeof purchaseInfo!=='undefined'?purchaseInfo.pin||'':'')}"></label>`);
    const savedSuppliers=storeData().suppliers||[];
    if(savedSuppliers.length){
      $('#purchase-supplier')?.setAttribute('list','msms-supplier-list');
      $('#purchase-supplier')?.insertAdjacentHTML('afterend',`<datalist id="msms-supplier-list">${savedSuppliers.map(c=>`<option value="${esc(c.name)}">${esc(c.mobile||'')}</option>`).join('')}</datalist>`);
      $('#purchase-supplier')?.addEventListener('change',()=>{
        const c=(storeData().suppliers||[]).find(x=>String(x.name).toLowerCase()===String($('#purchase-supplier').value).toLowerCase());
        if(!c)return;
        ['mobile','email','address','city','state','pin'].forEach(k=>{const el=$('#purchase-'+k);if(el)el.value=c[k]||''});
        savePurchaseInfo();
      });
    }
    ['purchase-email','purchase-address','purchase-city','purchase-state','purchase-pin'].forEach(id=>$('#'+id)?.addEventListener('input',savePurchaseInfo));
  }
  function updatePurchaseBalance(){
    const total=typeof purchaseTotal==='function'?purchaseTotal():0;
    const paid=typeof paidForPurchase==='function'?paidForPurchase(total):((typeof purchaseInfo!=='undefined'&&purchaseInfo.payment==='Credit')?0:total);
    const balance=Math.max(0,total-paid);
    const lines=[...document.querySelectorAll('.sale-summary-panel .summary-line')];
    lines.forEach(line=>{
      const text=line.firstElementChild?.textContent?.trim();
      if(text==='Purchase total')line.lastElementChild.textContent=moneySafe(total);
      if(text==='Amount paid')line.lastElementChild.textContent=moneySafe(paid);
      if(text==='Purchase balance')line.lastElementChild.textContent=moneySafe(balance);
    });
  }

  /* ---------- Selection helpers / Trash ---------- */
  function addTrashEntry(data,type,record,title){
    const now=Date.now();
    data.trash=data.trash||[];
    data.trash.unshift({id:`trash-${now}-${Math.random().toString(36).slice(2,9)}`,type,title:title||record.name||record.invoice||record.orderNo||type,record,deletedAt:now,expiresAt:now+days30});
  }
  function moveRecordsToTrash(kind,records,type){
    if(!records.length)return;
    const data=storeData(); data.trash=data.trash||[];
    records.forEach(r=>addTrashEntry(data,type||kind,r,r.name||r.invoice||r.orderNo||type||kind));
    data[kind]=(data[kind]||[]).filter(r=>!records.includes(r) && !records.some(x=>x.id!=null && r.id!=null && String(x.id)===String(r.id)));
    saveStore(data);
  }
  function selectedIds(container){
    return [...container.querySelectorAll('input[data-select]:checked')].map(x=>String(x.value));
  }
  function selectionBar(prefix,onChange){
    return `<div class="bulk-toolbar" data-bulk="${prefix}">
      <label class="bulk-select-all"><input type="checkbox" data-select-all> <span>Select all</span></label>
      <span class="bulk-count">0 selected</span>
      <button type="button" class="danger bulk-delete" disabled>Delete selected</button>
      <button type="button" class="danger bulk-delete-all">Delete all</button>
    </div>`;
  }
  function bindSelection(root,onDeleteAll,onDeleteSelected){
    const all=root.querySelector('[data-select-all]'), boxes=[...root.querySelectorAll('input[data-select]')], count=root.querySelector('.bulk-count'), del=root.querySelector('.bulk-delete');
    const update=()=>{
      const checked=boxes.filter(x=>x.checked);
      if(all)all.checked=boxes.length>0&&checked.length===boxes.length;
      if(count)count.textContent=`${checked.length} selected`;
      if(del){del.disabled=!checked.length;del.classList.toggle('bulk-enabled',!!checked.length)}
    };
    boxes.forEach(x=>x.addEventListener('change',update));
    all?.addEventListener('change',()=>{boxes.forEach(x=>x.checked=all.checked);update()});
    root.querySelector('.bulk-delete-all')?.addEventListener('click',onDeleteAll);
    del?.addEventListener('click',()=>onDeleteSelected(selectedIds(root)));
    update();
  }

  function medicineTable(type){
    const data=storeData(), items=data.medicines||[], title=type==='inventory'?'Inventory & Stock':'Medicines';
    const query=($('#'+(type==='inventory'?'inventory-search':'medicine-search'))?.value||'').toLowerCase();
    const filtered=items.filter(x=>`${x.name} ${x.batch||''} ${x.category||''}`.toLowerCase().includes(query));
    return `<div class="page-head"><div><h2>${title}</h2><p>Live medicine stock records with complete batch, unit and packaging details.</p></div><div class="action-group"><button class="secondary" onclick="addMedicineRecord()">+ Add medicine stock</button></div></div>
      <div class="toolbar"><input class="search" id="${type==='inventory'?'inventory-search':'medicine-search'}" value="${esc(query)}" placeholder="Search medicine name or batch"><button class="secondary" onclick="render('${type}')">Refresh</button><button class="secondary" data-export-current>⇩ Export</button></div>
      <div class="panel"><div class="bulk-host">${selectionBar(type)}</div>
      ${filtered.length?`<div class="full-table"><table class="table selectable-table"><thead><tr><th></th><th>MEDICINE</th><th>CATEGORY</th><th>BATCH</th><th>MFG / EXPIRY</th><th>UNIT / PACKING</th><th>STOCK</th><th>MRP / SELL</th><th>ACTION</th></tr></thead><tbody>
      ${filtered.map(item=>`<tr><td><input type="checkbox" data-select value="${esc(item.id)}"></td><td><strong>${esc(item.name)}</strong></td><td>${esc(item.category||'Other')}</td><td>${esc(item.batch||'—')}</td><td>${esc(item.mfg||'—')}<small>Exp: ${esc(item.expiry||'—')}</small></td><td>${esc(item.unit||'Unit')}<small>${esc(item.packaging||'—')} ${esc(item.packagingUnit||'')}</small></td><td><strong>${num(item.qty)}</strong></td><td>${moneySafe(item.mrp||item.price)}<small>Sell: ${moneySafe(item.price)}</small></td><td><button class="more" onclick="openMedicineDetails('${esc(item.id)}')">View</button> <button class="more" onclick="editMedicineRecord('${esc(item.id)}')">Edit</button></td></tr>`).join('')}
      </tbody></table></div>`:'<div class="empty"><strong>No medicine record</strong><span>Add stock or change the search.</span></div>'}</div>`;
  }
  window.tablePage=function(type){window.activeStockPage=type;return medicineTable(type)};

  function entityTable(kind){
    const customer=kind==='customers',label=customer?'Customer':'Supplier',data=storeData(),items=data[kind]||[];
    const q=($('#'+kind+'-search')?.value||'').toLowerCase();
    const filtered=items.filter(x=>`${x.name} ${x.mobile||''} ${x.email||''} ${x.address||''}`.toLowerCase().includes(q));
    return `<div class="page-head"><div><h2>${label}s</h2><p>Complete saved ${label.toLowerCase()} details.</p></div><button class="primary" onclick="openEntityForm('${kind}')">+ Add ${label}</button></div>
      <div class="toolbar"><input class="search" id="${kind}-search" value="${esc(q)}" placeholder="Search ${label.toLowerCase()} name, mobile or email"><button class="secondary" data-export-current>⇩ Export</button></div>
      <div class="panel"><div class="bulk-host">${selectionBar(kind)}</div>
      ${filtered.length?`<div class="full-table"><table class="table selectable-table"><thead><tr><th></th><th>NAME</th><th>MOBILE</th><th>EMAIL</th><th>ADDRESS</th><th>CITY / STATE</th><th>DETAILS</th><th>ACTION</th></tr></thead><tbody>
      ${filtered.map(item=>`<tr><td><input type="checkbox" data-select value="${esc(item.id)}"></td><td><strong>${esc(item.name)}</strong></td><td>${esc(item.mobile||'—')}</td><td>${esc(item.email||'—')}</td><td>${esc(item.address||'—')}</td><td>${esc([item.city,item.state,item.pin].filter(Boolean).join(', ')||'—')}</td><td>${esc(customer?item.doctor||'—':item.gstin||'—')}</td><td><button class="more" onclick="openEntityDetails('${kind}','${esc(item.id)}')">View</button> <button class="more" onclick="editEntityRecord('${kind}','${esc(item.id)}')">Edit</button></td></tr>`).join('')}
      </tbody></table></div>`:'<div class="empty"><strong>No ${label.toLowerCase()} record</strong><span>Add a ${label.toLowerCase()} to create a live record.</span></div>'}</div>`;
  }
  window.renderEntities=function(kind){const root=$('#'+kind+'-results');if(!root)return;root.innerHTML=entityTable(kind).replace(/^.*?<div class="panel">/s,'<div class="panel">');};
  window.entityPage=function(kind){return entityTable(kind)};

  function historyModal(kind){
    const isSale=kind==='Invoice', data=storeData(), key=isSale?'sales':'purchases', items=data[key]||[];
    const label=isSale?'Invoice bill':'Purchase order';
    const title=isSale?'Invoice bills':'Purchase orders';
    modal(title,`Select one or more records or delete all. Deleted records move to Trash.`,`
      <div class="toolbar"><input class="search" id="history-search" placeholder="Search ${isSale?'invoice or customer':'order or supplier'}"></div>
      <div class="bulk-host">${selectionBar('history')}</div>
      <div id="history-results" class="full-table" style="margin-top:10px"></div>`,'');
    const draw=()=>{
      const q=($('#history-search')?.value||'').toLowerCase(), arr=items.filter(x=>`${isSale?x.invoice:x.orderNo} ${isSale?x.customer:x.supplier}`.toLowerCase().includes(q));
      $('#history-results').innerHTML=arr.length?`<table class="table selectable-table"><thead><tr><th></th><th>${isSale?'INVOICE':'ORDER'}</th><th>${isSale?'CUSTOMER':'SUPPLIER'}</th><th>DATE</th><th>PAYMENT</th><th>AMOUNT</th></tr></thead><tbody>${arr.map(x=>`<tr><td><input type="checkbox" data-select value="${esc(x.id||x.invoice||x.orderNo)}"></td><td>${esc(isSale?x.invoice:x.orderNo)}</td><td>${esc(isSale?x.customer:x.supplier)}</td><td>${esc(x.date)}</td><td>${esc(x.payment)}</td><td>${moneySafe(x.amount??x.total)}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">No record found.</div>';
      const root=$('.bulk-host'); if(root)bindSelection(root,
        ()=>{if(!items.length)return;if(!confirm(`Move all ${items.length} ${label.toLowerCase()} records to Trash?`))return;moveRecordsToTrash(key,items,label==='Invoice bill'?'Invoice':'Purchase order');document.getElementById('account-modal').classList.add('hidden');notify('All records moved to Trash')},
        ids=>{const chosen=items.filter(x=>ids.includes(String(x.id||x.invoice||x.orderNo)));if(!chosen.length)return;if(!confirm(`Move ${chosen.length} selected record(s) to Trash?`))return;moveRecordsToTrash(key,chosen,label==='Invoice bill'?'Invoice':'Purchase order');draw();notify('Selected records moved to Trash')});
    };
    $('#history-search').oninput=draw; draw();
  }
  window.invoiceHistory=()=>historyModal('Invoice');
  window.purchaseHistory=()=>historyModal('Purchase order');

  function returnHistory(type){
    const data=storeData(), all=(data.returns||[]).filter(x=>x.type===type), label=type==='sale'?'Sales return':'Purchase return';
    modal(`${label}s`,`Select records, delete selected, or delete all.`,`
      <div class="toolbar"><input class="search" id="return-history-search" placeholder="Search return number or reference"></div>
      <div class="bulk-host">${selectionBar('returns')}</div><div id="return-history-results" class="full-table"></div>`,'');
    const draw=()=>{
      const q=($('#return-history-search')?.value||'').toLowerCase(), arr=all.filter(x=>`${x.returnNo||''} ${x.reference||''} ${x.medicine||''}`.toLowerCase().includes(q));
      $('#return-history-results').innerHTML=arr.length?`<table class="table selectable-table"><thead><tr><th></th><th>RETURN NO.</th><th>REFERENCE</th><th>MEDICINE</th><th>QTY</th><th>AMOUNT</th><th>DATE</th></tr></thead><tbody>${arr.map(x=>`<tr><td><input type="checkbox" data-select value="${esc(x.id||x.returnNo)}"></td><td>${esc(x.returnNo||'—')}</td><td>${esc(x.reference||'—')}</td><td>${esc(x.medicine||'—')}</td><td>${esc(x.qty||0)}</td><td>${moneySafe(x.amount||0)}</td><td>${esc(x.date||'—')}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">No return record found.</div>';
      const root=$('.bulk-host'); if(root)bindSelection(root,
        ()=>{if(!all.length)return;if(!confirm(`Move all ${all.length} ${label.toLowerCase()} records to Trash?`))return;const d=storeData();d.returns=d.returns.filter(x=>!all.some(y=>y===x));all.forEach(x=>addTrashEntry(d,'Return invoice',x,x.returnNo||label));saveStore(d);document.getElementById('account-modal').classList.add('hidden');notify('All returns moved to Trash')},
        ids=>{const chosen=all.filter(x=>ids.includes(String(x.id||x.returnNo)));if(!chosen.length)return;if(!confirm(`Move ${chosen.length} selected return(s) to Trash?`))return;const d=storeData();d.returns=d.returns.filter(x=>!chosen.includes(x));chosen.forEach(x=>addTrashEntry(d,'Return invoice',x,x.returnNo||label));saveStore(d);draw();notify('Selected returns moved to Trash')});
    };
    $('#return-history-search').oninput=draw;draw();
  }
  window.viewMultiReturns=returnHistory;

  /* ---------- Trash: select all + bulk restore / permanent delete ---------- */
  function bulkTrashAction(mode,ids){
    const data=trashData(), chosen=(data.trash||[]).filter(x=>ids.includes(String(x.id))); if(!chosen.length)return;
    if(mode==='restore'){
      chosen.forEach(entry=>{
        const target={Medicine:'medicines',Customer:'customers',Supplier:'suppliers',Invoice:'sales','Purchase order':'purchases','Return invoice':'returns',Expense:'expenses'}[entry.type];
        if(target){data[target]=data[target]||[];data[target].unshift(entry.record)}
      });
    }
    data.trash=(data.trash||[]).filter(x=>!ids.includes(String(x.id)));
    saveStore(data); render('trash'); notify(`${chosen.length} record${chosen.length===1?'':'s'} ${mode==='restore'?'restored':'permanently deleted'}`);
  }
  window.renderTrash=function(){
    const data=purgeExpiredTrash(), q=($('#trash-search')?.value||'').toLowerCase();
    const items=(data.trash||[]).filter(x=>`${x.type} ${x.title}`.toLowerCase().includes(q)),root=$('#trash-results'); if(!root)return;
    root.innerHTML=items.length?`<div class="bulk-host">${selectionBar('trash')}</div><div class="full-table"><table class="table selectable-table"><thead><tr><th></th><th>TYPE</th><th>DELETED RECORD</th><th>DELETED ON</th><th>REMAINING</th><th>ACTION</th></tr></thead><tbody>${items.map(x=>`<tr><td><input type="checkbox" data-select value="${esc(x.id)}"></td><td>${esc(x.type)}</td><td><strong>${esc(x.title)}</strong></td><td>${new Date(x.deletedAt).toLocaleString()}</td><td>${trashDaysLeft(x)} days</td><td><button class="secondary" onclick="restoreTrash('${esc(x.id)}')">Restore</button> <button class="danger" onclick="permanentDeleteTrash('${esc(x.id)}')">Permanent delete</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty"><strong>Trash is empty</strong><span>Deleted records appear here for 30 days.</span></div>';
    const host=root.querySelector('.bulk-host');
    if(host)bindSelection(host,
      ()=>{if(!items.length)return;if(!confirm(`Permanently delete all ${items.length} trash records? This cannot be undone.`))return;bulkTrashAction('permanent',items.map(x=>String(x.id)) )},
      ids=>{if(!confirm(`Permanently delete ${ids.length} selected trash record(s)?`))return;bulkTrashAction('permanent',ids)});
    if(host){
      const del=host.querySelector('.bulk-delete');
      const all=host.querySelector('.bulk-delete-all');
      if(all){all.textContent='Permanent delete all';all.className='danger bulk-delete-all';}
      const restore=document.createElement('button');restore.type='button';restore.className='secondary bulk-restore';restore.textContent='Restore selected';restore.disabled=true;
      host.insertBefore(restore,all);
      const boxes=[...root.querySelectorAll('input[data-select]')], selectAll=host.querySelector('[data-select-all]');
      const sync=()=>{restore.disabled=!boxes.some(x=>x.checked);restore.classList.toggle('bulk-enabled',!restore.disabled)};
      boxes.forEach(x=>x.addEventListener('change',sync));selectAll?.addEventListener('change',sync);
      restore.onclick=()=>{const ids=selectedIds(root);if(!ids.length)return;if(!confirm(`Restore ${ids.length} selected record(s)?`))return;bulkTrashAction('restore',ids)};
    }
  };
  window.trashPage=function(){return `<div class="page-head"><div><h2>Trash</h2><p>Deleted records remain here for 30 days. Select records to restore or permanently delete.</p></div></div><div class="toolbar"><input class="search" id="trash-search" placeholder="Search deleted records"></div><div id="trash-results" class="panel"></div>`};

  /* ---------- Render wrappers: preserve existing pages and inject responsive fields ---------- */
  const baseRender=window.render;
  window.render=function(page='dashboard'){
    baseRender(page);
    if(page==='billing')setTimeout(injectBillingCustomerFields,0);
    if(page==='purchases')setTimeout(()=>{injectPurchaseSupplierFields();updatePurchaseBalance();['purchase-qty','purchase-rate','purchase-paid'].forEach(id=>$('#'+id)?.addEventListener('input',updatePurchaseBalance))},0);
    if(page==='customers'||page==='suppliers'){
      const root=$('#content');
      if(root){
        const old=root.querySelector('#'+page+'-results');
        if(old){
          old.innerHTML=entityTable(page).replace(/^.*?<div class="panel">/s,'<div class="panel">');
          const input=$('#'+page+'-search'); input?.addEventListener('input',()=>{const r=$('#'+page+'-results');if(r){r.innerHTML=entityTable(page).replace(/^.*?<div class="panel">/s,'<div class="panel">')}});
        } else {
          root.innerHTML=entityTable(page);
        }
      }
    }
    if(page==='medicines'||page==='inventory'){
      const root=$('#content'); if(root){root.innerHTML=medicineTable(page)}
      const input=$('#'+(page==='inventory'?'inventory-search':'medicine-search'));input?.addEventListener('input',()=>{root.innerHTML=medicineTable(page)});
    }
    if(page==='trash')setTimeout(()=>{const i=$('#trash-search');i?.addEventListener('input',renderTrash);renderTrash()},0);
  };

  /* ---------- Fix action buttons / exports ---------- */
  function collectRows(){
    const rows=[];
    document.querySelectorAll('#content table').forEach(t=>t.querySelectorAll('tr').forEach(tr=>{
      const cells=[...tr.querySelectorAll('th,td')].map(c=>c.innerText.replace(/\s+/g,' ').trim()).filter((_,i)=>i!==0 && i!==-1);
      if(cells.length)rows.push(cells);
    }));
    if(!rows.length)rows.push(['Report','No data available']);
    return rows;
  }
  function csvText(rows){return '\uFEFF'+rows.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\r\n')}
  function download(content,name,type){const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}

  /* Professional table PDF. Uses store header + section directory title and repeating rows. */
  function pdfSafe(v){return String(v??'').replace(/₹/g,'Rs.').replace(/[^\x20-\x7E]/g,' ').replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)')}
  function makeProfessionalPdf(rows,title){
    const shop=currentUser.shop||'Pragati Medical Store';
    const address=[currentUser.address,currentUser.city,currentUser.state,currentUser.pin].filter(Boolean).join(', ')||'Medical Store';
    const map={Medicines:'Medicines Directory','Inventory & Stock':'Inventory Directory','Customers':'Customers Directory','Suppliers':'Suppliers Directory','Invoice bills':'Invoice Bills','Purchase orders':'Purchase Orders','Sales returns':'Sales Returns','Purchase returns':'Purchase Returns'};
    const report=map[title]||title||'MSMS Directory';
    const clean=rows.map(r=>r.map(v=>String(v??'')));
    const maxCols=Math.max(1,...clean.map(r=>r.length));
    const widths=[];
    for(let c=0;c<maxCols;c++){let m=0;clean.forEach(r=>{m=Math.max(m,(r[c]||'').length)});widths[c]=Math.max(65,Math.min(145,m*4.2+18))}
    const total=widths.reduce((a,b)=>a+b,0), scale=Math.min(1,515/total);
    const w=widths.map(x=>x*scale), pageW=595,pageH=842,left=40,right=40,top=45,bottom=45;
    const rowsPerPage=34, pages=[];
    for(let i=1;i<clean.length;i+=rowsPerPage)pages.push(clean.slice(i,i+rowsPerPage));
    if(!pages.length)pages.push([]);
    const objects=[];
    objects[1]='<< /Type /Catalog /Pages 2 0 R >>';
    objects[3]='<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
    const pageRefs=[];
    let obj=5;
    pages.forEach((page,pi)=>{
      const pageObj=obj++,contentObj=obj++; pageRefs.push(pageObj);
      let y=pageH-top;
      const cmds=['BT','/F1 16 Tf',`${left} ${y} Td`,`(${pdfSafe(shop)}) Tj`,'/F1 9 Tf','0 -15 Td',`(${pdfSafe(address)}) Tj`,'/F1 12 Tf','0 -20 Td',`(${pdfSafe(report)}) Tj`,'/F1 8 Tf','0 -15 Td',`(Generated: ${pdfSafe(new Date().toLocaleString())}) Tj`,'ET'];
      y-=78;
      const header=clean[0]||[];
      let x=left;
      cmds.push('q');
      cmds.push('0.93 g');
      cmds.push(`${left} ${y-18} ${w.reduce((a,b)=>a+b,0)} 20 re f`);
      cmds.push('Q');
      cmds.push('BT','/F1 8 Tf');
      x=left;
      header.forEach((cell,c)=>{cmds.push(`${x+4} ${y-13} Td`,`(${pdfSafe(cell).slice(0,35)}) Tj`);cmds.push(`${-(x+4)} 0 Td`);x+=w[c]||80});
      cmds.push('ET');
      y-=20;
      page.forEach((row,ri)=>{
        const rowH=18;
        cmds.push('q','0.82 G','0.5 w',`${left} ${y-rowH} ${w.reduce((a,b)=>a+b,0)} ${rowH} re S`,'Q');
        x=left;
        cmds.push('BT','/F1 7 Tf');
        row.forEach((cell,c)=>{cmds.push(`${x+4} ${y-12} Td`,`(${pdfSafe(cell).slice(0,35)}) Tj`);cmds.push(`${-(x+4)} 0 Td`);x+=w[c]||80});
        cmds.push('ET'); y-=rowH;
      });
      const stream=cmds.join('\n');
      objects[contentObj]=`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
      objects[pageObj]=`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObj} 0 R >>`;
    });
    objects[2]=`<< /Type /Pages /Kids [${pageRefs.map(x=>x+' 0 R').join(' ')}] /Count ${pageRefs.length} >>`;
    let pdf='%PDF-1.4\n',offs=[0];
    for(let i=1;i<objects.length;i++){if(!objects[i])continue;offs[i]=pdf.length;pdf+=`${i} 0 obj\n${objects[i]}\nendobj\n`}
    const xref=pdf.length;pdf+=`xref\n0 ${objects.length}\n0000000000 65535 f \n`;
    for(let i=1;i<objects.length;i++)pdf+=offs[i]!==undefined?String(offs[i]).padStart(10,'0')+' 00000 n \n':'0000000000 00000 f \n';
    pdf+=`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return pdf;
  }

  function exportDialog(rows,title){
    modal('Export Report','Choose the format. The PDF uses the medical store header and a professional row/column layout.',`
      <div class="export-choice-list">
        <button type="button" class="export-choice" id="final-export-csv"><span>📊</span><span><strong>CSV / Excel file</strong><small>Downloads CSV and Excel-compatible .xls</small></span><b>↓</b></button>
        <button type="button" class="export-choice" id="final-export-pdf"><span>📄</span><span><strong>Professional PDF</strong><small>Store name, address, directory title and table rows</small></span><b>↓</b></button>
      </div>`, '');
    const base=(title||'MSMS Report').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'msms-report';
    $('#final-export-csv').onclick=()=>{download(csvText(rows),base+'.csv','text/csv;charset=utf-8');download(`<html><meta charset="utf-8"><table border="1">${rows.map(r=>`<tr>${r.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</table></html>`,base+'.xls','application/vnd.ms-excel');$('#account-modal').classList.add('hidden');notify('CSV and Excel files downloaded')};
    $('#final-export-pdf').onclick=()=>{download(makeProfessionalPdf(rows,title),base+'.pdf','application/pdf');$('#account-modal').classList.add('hidden');notify('Professional PDF downloaded')};
  }
  window.exportRows=function(filename,rows){
    const title=(filename||'MSMS Report').replace(/\.[^.]+$/,'').replace(/[-_]/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
    exportDialog(rows||collectRows(),title);
  };
  document.addEventListener('click',function(e){
    const b=e.target.closest?.('[data-export-current]');
    if(!b)return;
    e.preventDefault();e.stopPropagation();
    exportDialog(collectRows(),document.querySelector('#content h2')?.textContent?.trim()||'MSMS Directory');
  });

  /* ---------- Modal export button style ---------- */
  const style=document.createElement('style');
  style.textContent=`
    .bulk-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 0;margin-bottom:8px;border-bottom:1px solid #e6efed}
    .bulk-toolbar label{font-size:12px;font-weight:700;color:#39545d;display:flex;align-items:center;gap:6px}
    .bulk-count{font-size:11px;color:#7a9098;margin-right:auto}
    .bulk-toolbar button[disabled]{opacity:.45;cursor:not-allowed;filter:grayscale(.2)}
    .bulk-toolbar .bulk-enabled{box-shadow:0 5px 14px #d34e5a22}
    .selectable-table th:first-child,.selectable-table td:first-child{width:32px;text-align:center}
    .selectable-table input[type=checkbox]{width:16px;height:16px;accent-color:#0a9a85}
    .export-choice-list{display:grid;gap:10px}
    .export-choice{width:100%;display:flex;align-items:center;gap:12px;padding:15px;border:1px solid #dce9e6;border-radius:10px;background:#fff;text-align:left;cursor:pointer}
    .export-choice:hover{border-color:#0a9a85;background:#f5fbf9}
    .export-choice span:nth-child(2){flex:1}.export-choice strong{display:block;font-size:13px;color:#173940}.export-choice small{display:block;color:#7a9098;margin-top:3px;font-size:11px}.export-choice>b{color:#0a9a85}
    @media(max-width:700px){.bulk-toolbar{gap:7px}.bulk-count{width:100%;order:2}.bulk-toolbar .bulk-delete,.bulk-toolbar .bulk-delete-all,.bulk-toolbar .bulk-restore{font-size:11px;padding:8px 9px}.selectable-table{min-width:760px}.full-table{overflow-x:auto}.account-card{width:min(96vw,460px);padding:17px}.form-grid{grid-template-columns:1fr}.page-head{gap:10px}.toolbar{flex-wrap:wrap}}
  `;
  document.head.appendChild(style);

  /* Patch dashboard/profile footer title if this project exposes it elsewhere. */
  window.__msmsFinalFixLoaded=true;
})();
