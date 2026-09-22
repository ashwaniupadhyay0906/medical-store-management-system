/* MSMS final v4 requested fixes. Loaded last; preserves existing layout and functionality. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const getData=()=>typeof storeData==='function'?storeData():{};
  const save=()=>typeof saveStore==='function'&&saveStore(getData());
  const safe=v=>String(v??'').trim();
  const questions=['What is your first school name?','What is your mother name?','What is your favourite/special person name?'];
  window.MSMS_CREATE_ACCOUNT_SECURITY_QUESTIONS=questions.slice();

  /* ---------- Inventory: robust bulk selection/delete ---------- */
  function inventoryVisible(){return !!$('#content #inventory-search') && !!$('#content .bulk-host');}
  function inventoryRows(){
    return [...document.querySelectorAll('#content input[data-select]')].filter(x=>x.closest('.selectable-table'));
  }
  function inventoryRecordFor(box){
    const d=getData(), arr=Array.isArray(d.medicines)?d.medicines:[];
    const val=safe(box.dataset.msmsKey||box.value), id=box.dataset.msmsRecordId||val, name=safe(box.dataset.msmsName), batch=safe(box.dataset.msmsBatch);
    let r=arr.find(x=>String(x.id??'')===id);
    if(!r && name) r=arr.find(x=>safe(x.name)===name && (!batch || safe(x.batch)===batch));
    if(!r){
      const idx=Number(box.dataset.msmsIndex); if(Number.isInteger(idx)&&idx>=0)r=arr[idx];
    }
    return r;
  }
  function prepareInventoryBoxes(){
    if(!inventoryVisible())return;
    inventoryRows().forEach((box)=>{
      const tr=box.closest('tr'),cells=tr?.querySelectorAll('td');
      box.dataset.msmsRecordId=safe(box.value); box.dataset.msmsKey=safe(box.value);
      if(cells){box.dataset.msmsName=safe(cells[1]?.textContent);box.dataset.msmsBatch=safe(cells[3]?.textContent)}
      const all=[...document.querySelectorAll('#content .selectable-table tbody tr')];box.dataset.msmsIndex=String(all.indexOf(tr));
    });
  }
  function moveInventory(records){
    const d=getData(),arr=Array.isArray(d.medicines)?d.medicines:[];
    if(!records.length){notify('No records selected');return false;}
    if(!confirm(`Move ${records.length} selected inventory record(s) to Trash?`))return false;
    d.trash=Array.isArray(d.trash)?d.trash:[];
    const now=Date.now(), keys=new Set(records.map(r=>String(r.id??`${r.name}::${r.batch||''}`)));
    records.forEach((r,i)=>d.trash.unshift({id:`trash-${now}-${i}-${Math.random().toString(36).slice(2,8)}`,type:'Inventory',title:r.name||r.batch||'Inventory',record:r,deletedAt:now,expiresAt:now+30*86400000}));
    d.medicines=arr.filter(r=>!keys.has(String(r.id??`${r.name}::${r.batch||''}`)));
    saveStore(d); if(typeof render==='function')render('inventory'); notify(`${records.length} inventory record(s) moved to Trash`); return true;
  }
  document.addEventListener('click',function(e){
    const b=e.target.closest?.('#content .bulk-delete, #content .bulk-delete-all');
    if(!b || !inventoryVisible())return;
    prepareInventoryBoxes();
    e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
    const d=getData(),arr=Array.isArray(d.medicines)?d.medicines:[];
    if(b.classList.contains('bulk-delete-all')){
      if(!arr.length){notify('No inventory records available');return;}
      if(!confirm(`Move all ${arr.length} inventory records to Trash?`))return;
      d.trash=Array.isArray(d.trash)?d.trash:[];const now=Date.now();
      arr.forEach((r,i)=>d.trash.unshift({id:`trash-${now}-${i}-${Math.random().toString(36).slice(2,8)}`,type:'Inventory',title:r.name||r.batch||'Inventory',record:r,deletedAt:now,expiresAt:now+30*86400000}));
      d.medicines=[];saveStore(d);render('inventory');notify('All inventory records moved to Trash');return;
    }
    const records=inventoryRows().filter(x=>x.checked).map(inventoryRecordFor).filter(Boolean);
    moveInventory(records);
  },true);

  /* ---------- Security questions: same list for Question 1 and Question 2 ---------- */
  window.securityQuestions=function(){
    const account=(()=>{try{return JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')}catch{return {}}})();
    modal('Security Questions','Use the same questions available during Create Account. Both questions are used for password recovery.',`
      <div class="account-section">
        <label>Question 1<select id="security-question-1">${questions.map(q=>`<option value="${esc(q)}">${esc(q)}</option>`).join('')}</select></label>
        <label>Answer<input id="security-answer-1" type="text" autocomplete="off" placeholder="Enter your answer"></label>
        <label>Question 2<select id="security-question-2">${questions.map(q=>`<option value="${esc(q)}">${esc(q)}</option>`).join('')}</select></label>
        <label>Answer<input id="security-answer-2" type="text" autocomplete="off" placeholder="Enter your answer"></label>
      </div>`, 'Save security questions');
    if(questions.includes(account.securityQuestionOne))$('#security-question-1').value=account.securityQuestionOne;
    if(questions.includes(account.securityQuestionTwo))$('#security-question-2').value=account.securityQuestionTwo;
    if(account.securityAnswerOne)$('#security-answer-1').value=account.securityAnswerOne;
    if(account.securityAnswerTwo)$('#security-answer-2').value=account.securityAnswerTwo;
    $('#modal-save').onclick=async()=>{
      const q1=$('#security-question-1').value,q2=$('#security-question-2').value,a1=safe($('#security-answer-1').value),a2=safe($('#security-answer-2').value);
      if(!a1||!a2){notify('Enter answers for both security questions');return}
      if(q1===q2){notify('Please choose two different security questions');return}
      try{
        if(typeof apiCall==='function')await apiCall('/api/auth/security-questions',{method:'POST',body:JSON.stringify({questionOne:q1,answerOne:a1,questionTwo:q2,answerTwo:a2})});
        if(typeof saveUser==='function')saveUser({securityQuestionOne:q1,securityAnswerOne:a1.toLowerCase(),securityQuestionTwo:q2,securityAnswerTwo:a2.toLowerCase()});
        $('#account-modal').classList.add('hidden');notify('Security questions saved and connected to password recovery');
      }catch(err){notify(err.message||'Could not save security questions')}
    };
  };

  /* ---------- Activity Log: no Where you are logged in button ---------- */
  window.openActivityLog=function(){
    const entries=typeof activityEntries==='function'?activityEntries():[];
    const e=typeof activityEsc==='function'?activityEsc:esc;
    const body=`<div class="account-section activity-list">${entries.length?entries.map(x=>`<div class="activity-item"><strong>${e(x.name)} ${e(x.action)}</strong><small>${e(x.time)} · ${e(x.device)} · ${e(x.location)}</small></div>`).join(''):`<div class="activity-item"><strong>${e(window.currentUser?.name||'User')} logged in</strong><small>${new Date().toLocaleString()} · ${e(typeof activityBrowserDevice==='function'?activityBrowserDevice():'Current device')}</small></div>`}</div>`;
    modal('Activity Log','Only actions performed by this account are shown.',body,'');
  };
  $('#activity-log')?.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();window.openActivityLog()},true);
  const removeWhereButton=()=>document.querySelectorAll('#account-modal [id="where-logged-in"],#account-modal .activity-toolbar').forEach(x=>x.remove());

  /* ---------- Active Sessions: reliable logout/remove actions ---------- */
  function sessionToken(){return localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||''}
  function sessionHeaders(){const t=sessionToken();return {'Content-Type':'application/json',Accept:'application/json',...(t?{Authorization:`Bearer ${t}`}:{})}}
  function dismissed(){try{return JSON.parse(localStorage.getItem(`pragatiDismissedSessions:${window.currentUser?.email||'guest'}`)||'[]')}catch{return []}}
  function saveDismissed(a){localStorage.setItem(`pragatiDismissedSessions:${window.currentUser?.email||'guest'}`,JSON.stringify(a.slice(-100)))}
  function sessionCard(s){
    const active=!!s.active,current=!!s.current,id=String(s.id??s.sessionId??'');
    const location=s.ip&&s.ip!=='Unknown'?`India · IP ${esc(s.ip)}`:'India';
    const time=active?`Logged in: ${esc(s.startedAt||'—')} · Last active: ${esc(s.lastSeen||'—')}`:`Logged in: ${esc(s.startedAt||'—')} · Logged out: ${esc(s.endedAt||'—')}`;
    return `<article class="msms-session-card" style="border:1px solid #d7e8e5;border-radius:14px;padding:14px;margin:10px 0;background:#fff"><div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><div><strong>${esc(s.device||'Unknown device')}${current?' · This device':''}</strong><small style="display:block;margin-top:4px">${esc(s.browser||'Unknown browser')} · ${esc(s.os||'Unknown OS')}</small></div><span class="status ${active?'okay':'warning'}">${active?'Active now':'Logged out'}</span></div><small style="display:block;margin-top:8px">📍 ${location}${s.timezone?' · '+esc(s.timezone):''}</small><small style="display:block;margin-top:5px">🕒 ${time}</small>${active?`<button type="button" class="more v4-session-logout" data-session-id="${esc(id)}" style="margin-top:10px">${current?'Log out current session':'Log out this device'}</button>`:`<button type="button" class="more v4-session-remove" data-session-id="${esc(id)}" style="margin-top:10px;color:#b42318;border-color:#efb3b3">Remove</button>`}</article>`;
  }
  window.activeSessions=async function(){
    modal('Active Sessions','All devices currently signed in to this account and recent signed-out history.',`<div id="v4-active-sessions"><div class="session-loading">Loading sessions…</div></div>`,'');
    const root=$('#v4-active-sessions');if(!root)return;
    try{
      const r=await fetch('/api/auth/sessions',{headers:sessionHeaders()});const out=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(out.error||'Session information is currently unavailable.');
      const hidden=new Set(dismissed()),sessions=(out.sessions||[]).filter(s=>!hidden.has(String(s.id??s.sessionId??'')));
      root.innerHTML=sessions.length?sessions.map(sessionCard).join(''):'<div class="session-empty">No active or previous sessions found.</div>';
      root.querySelectorAll('.v4-session-logout').forEach(btn=>btn.onclick=async()=>{
        const id=btn.dataset.sessionId;btn.disabled=true;
        try{
          const rr=await fetch('/api/auth/sessions/logout',{method:'POST',headers:sessionHeaders(),body:JSON.stringify({sessionId:id})});
          const oo=await rr.json().catch(()=>({}));
          if(!rr.ok)throw new Error(oo.error||'Could not log out that device.');
          if(oo.current){
            localStorage.removeItem('pragatiAuthToken');sessionStorage.removeItem('pragatiCloudSession');localStorage.removeItem('pragatiMedicalAccount');
            $('#account-modal')?.classList.add('hidden');$('#app')?.classList.add('hidden');$('#public-home')?.classList.remove('hidden');return;
          }
          notify('That device has been logged out.');window.activeSessions();
        }catch(err){btn.disabled=false;notify(err.message)}
      });
      root.querySelectorAll('.v4-session-remove').forEach(btn=>btn.onclick=async()=>{
        const id=String(btn.dataset.sessionId||'');
        try{await fetch(`/api/auth/session-history/${encodeURIComponent(id)}`,{method:'DELETE',headers:sessionHeaders()})}catch{}
        const a=dismissed();if(id&&!a.includes(id))a.push(id);saveDismissed(a);notify('Logged-out session removed from history.');window.activeSessions();
      });
    }catch(err){root.innerHTML='<div class="session-empty">Session information is currently unavailable.</div>';notify(err.message)}
  };
  function bindSecurityReview(){
    const review=$('#review-sessions');
    if(review){review.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();window.activeSessions()}}
  }

  /* ---------- Customer / Supplier: save complete billing/purchase details ---------- */
  function ensureCustomerFromBill(){
    const name=safe($('#bill-customer')?.value);if(!name||/walk-in customer/i.test(name))return;
    const d=getData();d.customers=Array.isArray(d.customers)?d.customers:[];
    const fields={name,mobile:safe($('#bill-mobile')?.value),email:safe($('#bill-email')?.value),address:safe($('#bill-address')?.value),city:safe($('#bill-city')?.value),state:safe($('#bill-state')?.value),pin:safe($('#bill-pin')?.value),customerType:safe($('#bill-customer-type')?.value)||'Retail'};
    let c=d.customers.find(x=>safe(x.name).toLowerCase()===name.toLowerCase()&&(!fields.mobile||safe(x.mobile)===fields.mobile));
    if(!c){c={id:Date.now()+Math.floor(Math.random()*10000)};d.customers.unshift(c)}
    if(!c.customerId)c.customerId=typeof generateConfiguredCustomerId==='function'?generateConfiguredCustomerId():`CUS-${String(c.id).slice(-6)}`;
    Object.assign(c,fields);saveStore(d);
    const id=$('#bill-customer-id');if(id)id.value=c.customerId;
  }
  function ensureSupplierFromPurchase(){
    const name=safe($('#purchase-supplier')?.value);if(!name)return;
    const d=getData();d.suppliers=Array.isArray(d.suppliers)?d.suppliers:[];
    const fields={name,mobile:safe($('#purchase-mobile')?.value),email:safe($('#purchase-email')?.value),address:safe($('#purchase-address')?.value),city:safe($('#purchase-city')?.value),state:safe($('#purchase-state')?.value),pin:safe($('#purchase-pin')?.value)};
    let s=d.suppliers.find(x=>safe(x.name).toLowerCase()===name.toLowerCase()&&(!fields.mobile||safe(x.mobile)===fields.mobile));
    if(!s){s={id:Date.now()+Math.floor(Math.random()*10000)};d.suppliers.unshift(s)}
    s.supplierId=s.supplierId||`SUP-${String(s.id).slice(-6)}`;Object.assign(s,fields);saveStore(d);
  }
  const oldBill=window.generateLiveBill;if(typeof oldBill==='function'&&!window.__v4BillWrapped){window.__v4BillWrapped=true;window.generateLiveBill=function(){ensureCustomerFromBill();return oldBill.apply(this,arguments)}}
  const oldPurchase=window.generatePurchaseOrder;if(typeof oldPurchase==='function'&&!window.__v4PurchaseWrapped){window.__v4PurchaseWrapped=true;window.generatePurchaseOrder=function(){ensureSupplierFromPurchase();return oldPurchase.apply(this,arguments)}}

  /* Customer/Supplier bulk controls remain functional even after the table is refreshed. */
  function entityRows(){return [...document.querySelectorAll('#content input[data-select]')].filter(x=>x.closest('.selectable-table'));}
  document.addEventListener('change',function(e){
    const all=e.target.closest?.('#content .bulk-host [data-select-all]');
    if(!all)return;
    const page=$('#content #customers-search')?'customers':($('#content #suppliers-search')?'suppliers':'');
    if(!page)return;
    const boxes=entityRows();boxes.forEach(x=>x.checked=all.checked);
    const host=all.closest('.bulk-host');const count=host?.querySelector('.bulk-count');if(count)count.textContent=`${boxes.filter(x=>x.checked).length} selected`;
  },true);
  document.addEventListener('change',function(e){
    const box=e.target.closest?.('#content .selectable-table input[data-select]');
    if(!box)return;
    const page=$('#content #customers-search')?'customers':($('#content #suppliers-search')?'suppliers':'');if(!page)return;
    const host=$('#content .bulk-host');if(!host)return;const boxes=entityRows(),all=host.querySelector('[data-select-all]'),count=host.querySelector('.bulk-count'),del=host.querySelector('.bulk-delete');
    if(all){all.checked=boxes.length>0&&boxes.every(x=>x.checked);all.indeterminate=boxes.some(x=>x.checked)&&!all.checked}
    if(count)count.textContent=`${boxes.filter(x=>x.checked).length} selected`;if(del)del.disabled=!boxes.some(x=>x.checked);
  },true);
  document.addEventListener('click',function(e){
    const b=e.target.closest?.('#content .bulk-delete, #content .bulk-delete-all');
    if(!b)return;
    const page=$('#content #customers-search')?'customers':($('#content #suppliers-search')?'suppliers':'');if(!page)return;
    e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
    const d=getData(),arr=Array.isArray(d[page])?d[page]:[];
    const selected=entityRows().filter(x=>x.checked);
    if(b.classList.contains('bulk-delete-all')){
      if(!arr.length){notify(`No ${page==='customers'?'customer':'supplier'} records available`);return;}
      if(!confirm(`Move all ${arr.length} ${page==='customers'?'customer':'supplier'} records to Trash?`))return;
      d.trash=Array.isArray(d.trash)?d.trash:[];const now=Date.now();
      arr.forEach((r,i)=>d.trash.unshift({id:`trash-${now}-${i}-${Math.random().toString(36).slice(2,8)}`,type:page==='customers'?'Customer':'Supplier',title:r.name||page,record:r,deletedAt:now,expiresAt:now+30*86400000}));
      d[page]=[];saveStore(d);render(page);notify(`All ${page==='customers'?'customer':'supplier'} records moved to Trash`);return;
    }
    const chosen=selected.map(box=>{
      const k=safe(box.dataset.msmsKey||box.value);
      let r=arr.find(x=>String(x.id??'')===k || (x.customerId||x.supplierId||'')===k || ((x.name||'')+'::'+(x.batch||''))===k);
      if(!r){const i=Number(box.dataset.msmsIndex);if(Number.isInteger(i)&&i>=0)r=arr[i];}
      return r;
    }).filter(Boolean).filter((r,i,a)=>a.indexOf(r)===i);
    if(!chosen.length){notify('No records selected');return;}
    if(!confirm(`Move ${chosen.length} selected ${page==='customers'?'customer':'supplier'} record(s) to Trash?`))return;
    d.trash=Array.isArray(d.trash)?d.trash:[];const now=Date.now();
    chosen.forEach((r,i)=>d.trash.unshift({id:`trash-${now}-${i}-${Math.random().toString(36).slice(2,8)}`,type:page==='customers'?'Customer':'Supplier',title:r.name||page,record:r,deletedAt:now,expiresAt:now+30*86400000}));
    const chosenIds=new Set(chosen.map(r=>safe(r.id)));d[page]=arr.filter(r=>!chosenIds.has(safe(r.id)));saveStore(d);render(page);notify(`${chosen.length} ${page==='customers'?'customer':'supplier'} record(s) moved to Trash`);
  },true);

  /* Show all saved customer/supplier fields, including generated IDs, without changing the page shell. */
  function refreshEntityTable(page){
    if(page!=='customers'&&page!=='suppliers')return;
    const table=$('#content .selectable-table');if(!table)return;
    const d=getData(),kind=page,items=Array.isArray(d[kind])?d[kind]:[], q=safe($('#'+kind+'-search')?.value).toLowerCase();
    const filtered=items.filter(x=>`${x.name||''} ${x.customerId||''} ${x.supplierId||''} ${x.mobile||''} ${x.email||''} ${x.address||''} ${x.city||''} ${x.state||''} ${x.pin||''}`.toLowerCase().includes(q));
    const customer=kind==='customers';
    const head=customer?['','CUSTOMER ID','CUSTOMER NAME','CUSTOMER TYPE','MOBILE','EMAIL','ADDRESS','CITY','STATE','PIN CODE','ACTION']:['','SUPPLIER ID','SUPPLIER NAME','MOBILE','EMAIL','ADDRESS','CITY','STATE','PIN CODE','ACTION'];
    table.querySelector('thead').innerHTML='<tr>'+head.map(h=>`<th>${h}</th>`).join('')+'</tr>';
    table.querySelector('tbody').innerHTML=filtered.map(item=>{
      const id=customer?(item.customerId||'—'):(item.supplierId||'—');
      const details=customer?[id,item.name,item.customerType||'Retail',item.mobile,item.email,item.address,item.city,item.state,item.pin]:[id,item.name,item.mobile,item.email,item.address,item.city,item.state,item.pin];
      const cells=details.map(v=>`<td>${esc(v||'—')}</td>`).join('');
      return `<tr><td><input type="checkbox" data-select data-msms-key="${esc(String(item.id??((item.name||'')+'::'+(item.mobile||''))))}" data-msms-index="${items.indexOf(item)}" value="${esc(String(item.id??((item.name||'')+'::'+(item.mobile||''))))}"></td>${cells}<td><button type="button" class="more" onclick="openEntityDetails('${kind}','${esc(item.id)}')">View</button> <button type="button" class="more" onclick="editEntityRecord('${kind}','${esc(item.id)}')">Edit</button></td></tr>`;
    }).join('')||`<tr><td colspan="${head.length}"><div class="empty"><strong>No ${customer?'customer':'supplier'} record</strong></div></td></tr>`;
  }

  /* Rebind after every render. */
  const oldRender=window.render;
  if(typeof oldRender==='function'&&!window.__v4RenderWrapped){
    window.__v4RenderWrapped=true;
    window.render=function(page){const result=oldRender.apply(this,arguments);setTimeout(()=>{prepareInventoryBoxes();refreshEntityTable(page);removeWhereButton();bindSecurityReview();},30);return result};
  }
  setTimeout(()=>{prepareInventoryBoxes();removeWhereButton();bindSecurityReview()},50);

  const style=document.createElement('style');style.textContent=`.msms-session-card .status{padding:4px 9px;border-radius:999px;font-size:11px;font-weight:700}.msms-session-card button{cursor:pointer}.msms-session-card button:disabled{opacity:.55}.activity-toolbar{display:none!important}`;document.head.appendChild(style);
})();
