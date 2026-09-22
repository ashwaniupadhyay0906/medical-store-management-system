/* Live stock movement and return-aware dashboard overrides. */
(function(){
  function text(value){return String(value||'').trim().toLowerCase()}
  function number(value){return Number(value)||0}
  function todayKey(value){
    const now=new Date();
    if(!value)return '';
    const raw=String(value).trim();
    if(raw===now.toLocaleDateString()||raw===now.toLocaleDateString('en-GB')||raw===now.toISOString().slice(0,10))return 'today';
    const parsed=new Date(raw);
    return !Number.isNaN(parsed.valueOf())&&parsed.toDateString()===now.toDateString()?'today':'';
  }
  function medicineFor(data,line){
    const medicineId=line.medicineId||line.medicineID;
    if(medicineId){
      const idMatch=(data.medicines||[]).find(item=>String(item.id)===String(medicineId));
      if(idMatch)return idMatch;
    }
    const idMatch=(data.medicines||[]).find(item=>String(item.id)===String(line.id));
    if(idMatch)return idMatch;
    return (data.medicines||[]).find(item=>text(item.name)===text(line.name)&&text(item.batch)===text(line.batch));
  }
  function movement(data,type,line,quantity,reference){
    data.stockMovements=data.stockMovements||[];
    data.stockMovements.unshift({id:`STM-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,type,medicineId:line.id||null,name:line.name,batch:line.batch||'',quantity:Number(quantity),reference,date:new Date().toISOString()});
  }
  function itemMeta(data,line){
    const medicine=medicineFor(data,line)||{};
    return {...line,id:medicine.id||line.id,medicineId:medicine.id||line.medicineId||line.id,batchId:line.batchId||medicine.batchId||line.id,stockAddition:Number(line.stockAddition??((typeof saleFactor==='function'&&line.saleUnit)?saleFactor(medicine,line.saleUnit)*Number(line.qty||0):Number(line.qty||0))),batch:medicine.batch||line.batch||'',unit:medicine.unit||line.unit||'Unit',mfg:medicine.mfg||line.mfg||'',expiry:medicine.expiry||line.expiry||'',category:medicine.category||line.category||'',packaging:medicine.packaging||line.packaging||''};
  }
  window.generateLiveBill=function(){
    saveSaleDetails();
    if(!saleDraft.length){notify('Add medicines to the bill first');return}
    const data=storeData(),customer=saleDetails.customer.trim()||'Walk-in Customer',mobile=saleDetails.mobile.trim(),payment=saleDetails.payment,total=saleTotal(),invoice=`#${currentUser.invoicePrefix||'PM'}-${String((data.sales||[]).length+1).padStart(4,'0')}`;
    for(const line of saleDraft){
      const medicine=medicineFor(data,line);
      if(!medicine||number(medicine.qty)<number(line.qty)){notify(`Insufficient stock for ${line.name}`);return}
    }
    const items=saleDraft.map(line=>itemMeta(data,line));
    items.forEach(line=>{const medicine=medicineFor(data,line);medicine.qty=Math.max(0,number(medicine.qty)-number(line.qty));movement(data,'sale',line,-number(line.qty),invoice)});
    latestGeneratedSale={invoice,amount:total,payment,time:new Date().toLocaleTimeString(),date:new Date().toLocaleDateString(),customer,mobile,items:items.map(item=>({id:item.id,name:item.name,batch:item.batch,unit:item.unit,mfg:item.mfg,expiry:item.expiry,category:item.category,packaging:item.packaging,qty:number(item.qty),price:number(item.price)}))};
    data.sales=data.sales||[];data.sales.unshift(latestGeneratedSale);
    if(payment==='Credit')data.outstanding=number(data.outstanding)+total;
    saveStore(data);saleDraft=[];saleDetails={customer:'',mobile:'',payment:'Cash'};render('billing');notify(`Invoice ${invoice} generated and stock reduced`);
  };
  window.generateMultiReturn=async function(){
    const selection=returnSelection();
    if(!selection.record){notify('Select a saved invoice or purchase order');return}
    if(!selection.items.length){notify('Select medicines and valid return quantities');return}
    const data=storeData(),isSale=selection.type==='sale',record=isSale?(data.sales||[]).find(item=>item.invoice===selection.reference):(data.purchases||[]).find(item=>item.orderNo===selection.reference);
    if(!record)return;
    for(const line of selection.items){
      let stock=medicineFor(data,line);
      if(isSale&&!stock){
        stock={id:Date.now()+Math.floor(Math.random()*10000),name:line.name,batch:line.batch||'',qty:0,price:number(line.price),mrp:number(line.mrp||line.price),unit:line.unit||'Unit',mfg:line.mfg||'',expiry:line.expiry||'',category:line.category||'',packaging:line.packaging||''};
        data.medicines.unshift(stock);
      }
      if(!isSale&&(!stock||number(stock.qty)<number(line.qty))){notify(`Insufficient stock for ${line.name} (${line.batch||'no batch'})`);return}
    }
    const returnNo=returnNumber(selection.type);
    const items=selection.items.map(line=>itemMeta(data,line));
    items.forEach(line=>{const stock=medicineFor(data,line);const quantity=number(line.qty),factor=(typeof saleFactor==='function'&&line.saleUnit)?saleFactor(stock,line.saleUnit):1,baseQuantity=quantity*factor;stock.qty=isSale?number(stock.qty)+baseQuantity:Math.max(0,number(stock.qty)-baseQuantity);movement(data,isSale?'sale-return':'purchase-return',line,isSale?baseQuantity:-baseQuantity,returnNo)});
    const original=number(record.originalAmount??record.amount??record.total),previous=number(record.returnedAmount),revised=Math.max(0,original-previous-selection.amount),previousDue=record.balance===undefined?(String(record.payment||'').toLowerCase()==='credit'?Math.max(0,original-number(record.amountPaid)):0):number(record.balance),revisedDue=Math.max(0,previousDue-selection.amount);
    record.originalAmount=original;record.returnedAmount=previous+selection.amount;
    if(isSale){record.balance=revisedDue;record.netAmount=revised;record.paymentStatus=record.balance?'Partially paid':'Settled / returned'}else{record.total=revised;record.netAmount=revised;record.balance=revisedDue;record.paymentStatus=record.balance?'Partially paid':'Paid'}
    const entry={returnNo,type:selection.type,reference:selection.reference,date:new Date().toLocaleDateString('en-GB'),time:new Date().toLocaleTimeString(),reason:$('#return-reason')?.value.trim()||'',items,amount:selection.amount,originalAmount:original,revisedAmount:revised,originalDue:previousDue,revisedDue,customer:isSale?record.customer:'',supplier:isSale?'':record.supplier};
    data.outstanding=(data.sales||[]).reduce((sum,sale)=>sum+number(sale.balance),0);
    data.returns=data.returns||[];data.returns.unshift(entry);saveStore(data);latestGeneratedReturn=entry;render('returns');notify(`${isSale?'Sales':'Purchase'} return saved and stock updated`);
  };
  window.salesOverview=function(sales){
    const data=storeData(),returns=data.returns||[],days=Array.from({length:7},(_,index)=>{const date=new Date();date.setDate(date.getDate()-6+index);return date});
    const daily=days.map(date=>{const same=value=>{const raw=String(value||'');return raw===date.toLocaleDateString()||raw===date.toLocaleDateString('en-GB')||raw===date.toISOString().slice(0,10)||(!Number.isNaN(new Date(raw).valueOf())&&new Date(raw).toDateString()===date.toDateString())};const sold=(sales||[]).filter(item=>same(item.date)).reduce((sum,item)=>sum+number(item.amount),0);const returned=returns.filter(item=>item.type==='sale'&&same(item.date)).reduce((sum,item)=>sum+number(item.amount),0);return {label:date.toLocaleDateString('en-GB',{weekday:'short'}),value:sold-returned}});
    let running=0;const values=daily.map(item=>(running+=item.value)),max=Math.max(...values,1),width=700,height=220,points=values.map((value,index)=>({x:18+index*((width-36)/6),y:height-28-(Math.max(0,value)/max)*145})),curve=points.map((point,index)=>index?`C ${(points[index-1].x+point.x)/2} ${points[index-1].y}, ${(points[index-1].x+point.x)/2} ${point.y}, ${point.x} ${point.y}`:`M ${point.x} ${point.y}`).join(' '),area=`${curve} L ${points.at(-1).x} ${height-12} L ${points[0].x} ${height-12} Z`,net=values.at(-1)||0;
    return `<article class="panel"><div class="panel-header"><div><h3>Sales overview</h3><div class="sales-total">${money(net)} <small>Net sales after returns</small></div></div><select><option>This week</option></select></div><div class="chart"><svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><defs><linearGradient id="sales-fill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#0a9a85" stop-opacity=".32"/><stop offset="1" stop-color="#0a9a85" stop-opacity=".02"/></linearGradient></defs><path d="${area}" fill="url(#sales-fill)"/><path d="${curve}" fill="none" stroke="#079b86" stroke-width="4" stroke-linecap="round"/></svg></div><div class="chart-labels">${daily.map(day=>`<span>${day.label}</span>`).join('')}</div></article>`;
  };
  const baseDashboard=window.dashboard;
  window.dashboard=function(){
    const data=storeData(),sales=data.sales||[],returns=(data.returns||[]).filter(item=>item.type==='sale'),todaySales=sales.filter(item=>todayKey(item.date)==='today'),todayReturns=returns.filter(item=>todayKey(item.date)==='today'),gross=todaySales.reduce((sum,item)=>sum+number(item.amount),0),returned=todayReturns.reduce((sum,item)=>sum+number(item.amount),0),net=Math.max(0,gross-returned),stockValue=(data.medicines||[]).reduce((sum,item)=>sum+number(item.qty)*number(item.price),0),outstanding=number(data.outstanding);
    const returnRows=todayReturns.length?todayReturns.slice(0,5).map(item=>`<div class="activity-item"><b>${escapeHtml(item.returnNo)}</b><small>${escapeHtml(item.reference)} · ${money(item.amount)}</small></div>`).join(''):'<div class="empty">No sales returns today.</div>';
    return `<div class="page-head"><div><h2>Today’s overview</h2><p>Live sales, returns and stock records from your medical store.</p></div><div class="action-group"><button class="secondary" onclick="invoiceHistory()">View invoice bills</button><button class="secondary" onclick="deleteAllTransactions()">Delete all transactions</button><button class="secondary" onclick="purchaseHistory()">View purchase orders</button><button class="secondary" onclick="exportLiveReport()">⇩ Export report</button><button class="primary" onclick="render('billing')">+ New sale</button></div></div><div class="cards"><article class="card"><span>Today's sales</span><div class="amount">${money(gross)}</div><small>${todaySales.length} bill${todaySales.length===1?'':'s'} today</small></article><article class="card"><span>Sales returns today</span><div class="amount">− ${money(returned)}</div><small>${todayReturns.length} return${todayReturns.length===1?'':'s'} recorded</small></article><article class="card"><span>Net sales today</span><div class="amount">${money(net)}</div><small>Sales minus returned amount</small></article><article class="card"><span>Stock value</span><div class="amount">${money(stockValue)}</div><small>${(data.medicines||[]).length} medicine batches</small></article><article class="card"><span>Outstanding</span><div class="amount">${money(outstanding)}</div><small>Pending customer amount</small></article></div><div class="dashboard-grid">${window.salesOverview(sales)}<article class="panel"><div class="panel-header"><div><h3>Sales return details</h3><p>Today's returned medicines and amount.</p></div><button class="more" onclick="render('returns')">Manage returns</button></div>${returnRows}</article></div><div class="dashboard-grid"><article class="panel"><div class="panel-header"><div><h3>Recent transactions</h3><p>Latest customer invoices.</p></div></div>${typeof recentSales==='function'?recentSales(sales):''}</article>${typeof stockPanel==='function'?stockPanel(data.medicines||[]):'<article class="panel"><h3>Stock alerts</h3><p>Stock details update after every purchase, sale and return.</p></article>'}</div>`;
  };
})();
