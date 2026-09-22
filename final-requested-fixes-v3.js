/* MSMS requested fixes v3 - additive only; preserves existing layout/functionality. */
(function(){
'use strict';
const $=s=>document.querySelector(s);
const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const data=()=>typeof storeData==='function'?storeData():{};
const moneySafe=v=>typeof money==='function'?money(Number(v)||0):`₹${Number(v||0).toLocaleString('en-IN')}`;
function hi(v,q){const s=String(v??'');if(!q)return esc(s);const re=new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'ig');let out='',last=0,m;while((m=re.exec(s))){out+=esc(s.slice(last,m.index))+`<mark class="msms-search-hit">${esc(m[0])}</mark>`;last=m.index+m[0].length}return out+esc(s.slice(last));}

/* ---------- Documents & Verification ---------- */
const DOC_TYPES=['Drug Licence','GST Certificate','Pharmacy Registration','PAN','Other Business Documents'];
const docKey=n=>String(n).replace(/\W/g,'');
function docSize(bytes){return `${(bytes/1024/1024).toFixed(2)} MB`}
function requestedDocumentsModal(){
  const rows=DOC_TYPES.map(name=>{
    const key=docKey(name), file=window.uploadedDocuments?.get?.(key), meta=currentUser.documentsMeta?.[key];
    const verified=!!((file&&file.verified)||(meta&&meta.verified));
    const status=file||meta?`${esc((file||meta).name)} · ${verified?'Verified':'Uploaded — pending verification'}`:'Not uploaded';
    const verifyButton=file&&!verified?`<button type="button" class="more verify-document-v3" data-document="${esc(name)}">Verify</button>`:'';
    const viewButton=file?`<button type="button" class="more view-document-v3" data-document="${esc(name)}">View</button>`:'';
    return `<div class="option-row"><span><strong>${esc(name)}</strong><small>${status}</small></span><span style="display:flex;gap:8px;flex-wrap:wrap"><label class="upload-label">Upload<input class="document-upload-v3" data-document="${esc(name)}" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label>${viewButton}${verifyButton}</span></div>`;
  }).join('');
  modal('Documents & Verification','Upload your business documents and verify every uploaded document.',`
    <div class="account-section">
      <div style="padding:12px 14px;border:1px solid #dbeee8;border-radius:10px;background:#f5fbf9;line-height:1.65">
        <strong>Document upload instructions</strong>
        <ul style="margin:8px 0 0 18px;padding:0">
          <li>Allowed formats: <strong>JPG, JPEG, PNG, WEBP and PDF</strong>.</li>
          <li>Minimum file size: <strong>100 KB</strong>.</li>
          <li>Maximum file size: <strong>1 MB</strong>.</li>
          <li>After uploading, you must click <strong>Verify</strong>.</li>
          <li>After successful verification, the button/status changes to <strong>Verified</strong>.</li>
          <li>If an uploaded document is not verified before logout, the unverified upload is removed.</li>
        </ul>
      </div>
      ${rows}
    </div>`, 'Close');
  const close=()=>requestedDocumentsModal();
  const hide=()=>$('#account-modal')?.classList.add('hidden');
  $('#modal-save').onclick=close;
  $('#modal-cancel').onclick=hide;
  document.querySelectorAll('.document-upload-v3').forEach(input=>input.onchange=e=>{
    const file=e.target.files?.[0]; if(!file)return;
    const allowed=['image/jpeg','image/png','image/webp','application/pdf'];
    if(!allowed.includes(file.type)){notify('Only JPG, JPEG, PNG, WEBP or PDF documents are accepted');return}
    if(file.size<100*1024){notify('Document must be at least 100 KB');return}
    if(file.size>1024*1024){notify('Document must be 1 MB or smaller');return}
    if(!window.uploadedDocuments)window.uploadedDocuments=new Map();
    window.uploadedDocuments.set(docKey(e.target.dataset.document),{name:file.name,file,verified:false});
    notify(`${file.name} uploaded. Click Verify to verify it.`); requestedDocumentsModal();
  });
  document.querySelectorAll('.verify-document-v3').forEach(btn=>btn.onclick=()=>{
    const key=docKey(btn.dataset.document),record=window.uploadedDocuments?.get(key);if(!record)return;
    record.verified=true;
    const metadata={...(currentUser.documentsMeta||{}),[key]:{name:record.name,verified:true,verifiedAt:new Date().toLocaleString()}};
    if(typeof saveUser==='function')saveUser({documentsMeta:metadata});
    notify(`${btn.dataset.document} verified`);requestedDocumentsModal();
  });
  document.querySelectorAll('.view-document-v3').forEach(btn=>btn.onclick=()=>{
    const record=window.uploadedDocuments?.get(docKey(btn.dataset.document));
    if(!record){notify('This document is not available in the current browser session');return}
    const url=URL.createObjectURL(record.file);
    modal('View Document','Preview the uploaded document.',`<div class="account-section"><iframe src="${url}" title="Document preview" style="width:100%;height:430px;border:1px solid #dce7e7;border-radius:10px;background:#fff"></iframe><p style="margin-top:8px">${esc(record.name)}</p></div>`,'Close');
    $('#modal-save').onclick=()=>{URL.revokeObjectURL(url);requestedDocumentsModal()};
    $('#modal-cancel').onclick=()=>{URL.revokeObjectURL(url);hide()};
  });
}
window.documentsModal=requestedDocumentsModal;
if($('#documents'))$('#documents').onclick=requestedDocumentsModal;

/* ---------- Where you are logged in: remove inactive history ---------- */
const dismissedKey=()=>`pragatiDismissedSessions:${currentUser?.email||'guest'}`;
function dismissed(){try{return JSON.parse(localStorage.getItem(dismissedKey())||'[]')}catch{return []}}
function saveDismissed(v){localStorage.setItem(dismissedKey(),JSON.stringify(v.slice(-100)))}
function sessionHtml(s){
  const id=esc(s.id||s.sessionId||'');
  const active=!!(s.active||s.current||s.status==='active');
  const device=esc(s.device||s.browser||'Unknown device');
  const location=esc(s.location||'India');
  const logged=esc(s.time||s.createdAt||'—');
  const last=esc(s.lastActive||s.lastActiveAt||s.updatedAt||logged);
  return `<article class="session-card" style="border:1px solid #d7e8e5;border-radius:14px;padding:14px;margin:10px 0;background:#fff">
    <div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><strong>${device}</strong><span class="status ${active?'okay':'warning'}">${active?'Active now':'Inactive'}</span></div>
    <small style="display:block;margin-top:5px">📍 ${location}</small><small style="display:block;margin-top:4px">🕘 Logged in: ${logged} · Last active: ${last}</small>
    ${active?`<button type="button" class="session-logout-button more" data-session-id="${id}" style="margin-top:10px">Log out this device</button>`:`<button type="button" class="session-remove-button more" data-remove-session-id="${id}" style="margin-top:10px">Remove</button>`}
  </article>`;
}
window.openWhereLoggedIn=async function(){
  modal('Where you are logged in','View current and previous login sessions for this account.',`<div class="session-list"><div class="session-loading">Loading logged-in devices…</div></div>`,'');
  const root=document.querySelector('.session-list');
  try{
    const r=await fetch('/api/auth/sessions',{headers:{Accept:'application/json'}});if(!r.ok)throw new Error('Session service unavailable');
    let sessions=(await r.json()).sessions||[];const hidden=new Set(dismissed());sessions=sessions.filter(s=>!hidden.has(String(s.id||s.sessionId)));
    root.innerHTML=sessions.length?sessions.map(sessionHtml).join(''):'<div class="session-empty">No login sessions found.</div>';
  }catch(e){
    let sessions=typeof localSessionFallback==='function'?localSessionFallback():[];const hidden=new Set(dismissed());sessions=sessions.filter(s=>!hidden.has(String(s.id||s.sessionId)));
    root.innerHTML=sessions.length?sessions.map(sessionHtml).join(''):'<div class="session-empty">No login sessions found.</div>';
  }
  root.querySelectorAll('.session-remove-button').forEach(btn=>btn.onclick=()=>{const id=String(btn.dataset.removeSessionId||'');if(!id)return;const list=dismissed();if(!list.includes(id))list.push(id);saveDismissed(list);notify('Signed-out session removed from history.');openWhereLoggedIn()});
  root.querySelectorAll('.session-logout-button').forEach(btn=>btn.onclick=async()=>{const id=btn.dataset.sessionId;btn.disabled=true;try{const r=await fetch('/api/auth/sessions/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:id})});const out=await r.json().catch(()=>({}));if(!r.ok)throw new Error(out.error||'Could not log out this device');if(out.current){localStorage.removeItem('pragatiAuthToken');sessionStorage.removeItem('pragatiCloudSession');location.reload();return}notify('That device has been logged out.');openWhereLoggedIn()}catch(e){btn.disabled=false;notify(e.message)}});
};
$('#activity-log')?.addEventListener('click',()=>setTimeout(()=>{document.getElementById('where-logged-in')?.addEventListener('click',window.openWhereLoggedIn)},0));

/* ---------- Customer ID: generate as soon as a new customer is entered ---------- */
function ensureCustomerId(){
  const name=$('#bill-customer'),idEl=$('#bill-customer-id');if(!name||!idEl)return;
  if(String(name.value||'').trim() && !/walk-in customer/i.test(name.value)){
    const existing=(data().customers||[]).find(c=>String(c.name||'').trim().toLowerCase()===String(name.value).trim().toLowerCase());
    if(existing){idEl.value=existing.customerId||existing.id||'';return}
    if(!idEl.value){idEl.value=(typeof generateConfiguredCustomerId==='function'?generateConfiguredCustomerId():`CUS-${String(Date.now()).slice(-6)}`)}
    if(typeof saveSaleDetails==='function')try{saveSaleDetails()}catch{}
  } else if(!String(name.value||'').trim()) idEl.value='';
}
function bindCustomerId(){const n=$('#bill-customer');if(!n)return;n.removeEventListener('input',ensureCustomerId);n.addEventListener('input',ensureCustomerId);n.removeEventListener('change',ensureCustomerId);n.addEventListener('change',ensureCustomerId);ensureCustomerId()}

/* ---------- Invoice / Purchase history search with instant match + highlight ---------- */
function historySearch(kind){
  const sale=kind==='sales',arr=data()[kind]||[];
  modal(sale?'Invoice bills':'Purchase orders',sale?'Search invoice, customer, mobile, email or date.':'Search order, supplier, mobile, email or date.',`<div class="account-section"><label>Search<input id="v3-history-search" type="search" autocomplete="off" placeholder="Search ${sale?'invoice or customer':'order or supplier'}"></label><div id="v3-history-results" class="full-table" style="max-height:430px;overflow:auto"></div></div>`,'');
  const input=$('#v3-history-search'),root=$('#v3-history-results');
  function draw(){const q=(input.value||'').trim().toLowerCase();const items=arr.map((r,i)=>({r,i})).filter(({r})=>`${sale?r.invoice:r.orderNo} ${sale?r.customer:r.supplier} ${r.mobile||r.customerDetails?.mobile||r.supplierDetails?.mobile||''} ${r.email||r.customerDetails?.email||r.supplierDetails?.email||''} ${r.date||''}`.toLowerCase().includes(q));
    if(!items.length){root.innerHTML='<div class="empty">No matching records found.</div>';return}
    root.innerHTML=`<table class="table"><thead><tr><th>${sale?'INVOICE':'ORDER'}</th><th>${sale?'CUSTOMER':'SUPPLIER'}</th><th>DATE</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${items.map(({r,i})=>`<tr><td><strong>${hi(sale?r.invoice:r.orderNo,q)}</strong></td><td>${hi(sale?r.customer:r.supplier,q)}</td><td>${hi(r.date||'—',q)}</td><td><strong>${moneySafe(sale?r.amount:r.total)}</strong></td><td><div class="stable-history-actions"><button type="button" class="more" onclick="openSaved${sale?'Invoice':'Purchase'}(${i},'preview')">View</button><button type="button" class="more" onclick="msmsEditHistory('${kind}',${i})">Edit</button><button type="button" class="more" onclick="openSaved${sale?'Invoice':'Purchase'}(${i},'print')">Print</button></div></td></tr>`).join('')}</tbody></table>`;
  }
  input.oninput=draw;draw();setTimeout(()=>input.focus(),0);
}
window.invoiceHistory=()=>historySearch('sales');window.purchaseHistory=()=>historySearch('purchases');

/* ---------- Sales/Purchase return search with highlight; keep View/Edit/Print ---------- */
window.viewReturns=function(type){
  const all=data().returns||[],isSale=type==='sale';
  modal(isSale?'Sales returns':'Purchase returns','Search, view, edit, print and manage return records.',`<div class="account-section"><label>Search<input id="v3-return-search" type="search" autocomplete="off" placeholder="Search return, reference or medicine"></label><div id="v3-return-results" class="full-table" style="max-height:430px;overflow:auto"></div></div>`,'');
  const input=$('#v3-return-search'),root=$('#v3-return-results');
  function draw(){const q=(input.value||'').trim().toLowerCase();const arr=all.filter(x=>String(x.type||'').toLowerCase().startsWith(type)).map((r,i)=>({r,i})).filter(({r})=>`${r.returnNo||''} ${r.reference||''} ${r.medicine||''} ${r.date||''}`.toLowerCase().includes(q));
    root.innerHTML=arr.length?`<table class="table"><thead><tr><th>RETURN NO.</th><th>REFERENCE</th><th>MEDICINE</th><th>QTY</th><th>DATE</th><th>ACTION</th></tr></thead><tbody>${arr.map(({r})=>{const original=all.indexOf(r);return `<tr><td>${hi(r.returnNo||'—',q)}</td><td>${hi(r.reference||'—',q)}</td><td>${hi(r.medicine||'—',q)}</td><td>${esc(r.qty||0)}</td><td>${hi(r.date||'—',q)}</td><td><div class="stable-history-actions"><button type="button" class="more" onclick="msmsViewReturn(${original},'${type}')">View</button><button type="button" class="more" onclick="msmsEditReturn(${original},'${type}')">Edit</button><button type="button" class="more" onclick="msmsPrintReturn(${original},'${type}')">Print</button></div></td></tr>`}).join('')}</tbody></table>`:'<div class="empty">No matching return records found.</div>';
  }
  input.oninput=draw;draw();setTimeout(()=>input.focus(),0);
};

/* ---------- Keep requested setup questions exact ---------- */
window.MSMS_CREATE_ACCOUNT_SECURITY_QUESTIONS=['What is your first school name?','What is your mother name?','What is your favourite/special person name?'];
if(typeof window.securityQuestions==='function'){
  const oldSecurityQuestions=window.securityQuestions;
  window.securityQuestions=function(){return oldSecurityQuestions.apply(this,arguments)};
}

/* Bind after every app render without replacing the existing render owner. */
function bindV3(){setTimeout(()=>{bindCustomerId();},0)}
const oldRenderV3=window.render;
if(typeof oldRenderV3==='function' && !window.__v3RenderWrapped){
  window.__v3RenderWrapped=true;
  window.render=function(){const r=oldRenderV3.apply(this,arguments);bindV3();return r};
}
bindV3();

const style=document.createElement('style');style.textContent=`.msms-search-hit{background:#fff08a;color:inherit;border-radius:3px;padding:0 2px;font-weight:800}.verify-document-v3{color:#087d70}.session-remove-button{color:#b42318;border:1px solid #f0b8b8;background:#fff}.session-card .status{padding:4px 9px;border-radius:999px;font-size:11px;font-weight:700}`;document.head.appendChild(style);
})();
