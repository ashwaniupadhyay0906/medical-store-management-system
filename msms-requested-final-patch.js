/* MSMS requested final patch - only requested fixes; preserve existing layout/features. */
(function(){
'use strict';
const $=s=>document.querySelector(s);
const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DOC_TYPES={
  'Drug Licence':'DRUG_LICENSE',
  'GST Certificate':'GSTIN',
  'Pharmacy Registration':'PHARMACY_REGISTRATION',
  'PAN':'OWNER_ID',
  'Other Business Documents':'OTHER'
};
const DOC_MIN=100*1024,DOC_MAX=1024*1024;
const dkey=s=>String(s).replace(/\W/g,'');
function abs(url){return String(url||'').startsWith('/')?location.origin+url:String(url||'')}
function apiHeaders(){const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';return {'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})}}
async function apiCall(url,options={}){const r=await fetch(url,{...options,headers:{...apiHeaders(),...(options.headers||{})}});let out={};try{out=await r.json()}catch{}if(!r.ok)throw new Error(out.error||`Request failed (${r.status})`);return out}
function fileData(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(new Error('Could not read file'));r.onload=()=>resolve(r.result);r.readAsDataURL(file)})}
async function uploadDocumentFile(file){const data=await fileData(file);return apiCall('/api/uploads',{method:'POST',body:JSON.stringify({fileName:file.name,mimeType:file.type,data})})}
function docMeta(){currentUser.documentsMeta=currentUser.documentsMeta||{};return currentUser.documentsMeta}
function downloadDoc(meta){if(!meta?.url)return notify('Document file is not available');const a=document.createElement('a');a.href=abs(meta.url);a.download=meta.name||'document';document.body.appendChild(a);a.click();a.remove()}
function viewDoc(meta){
  if(!meta?.url)return notify('Document file is not available');
  const src=abs(meta.url),pdf=(meta.mime||'').toLowerCase()==='application/pdf'||/\.pdf($|\?)/i.test(meta.name||'');
  const body=pdf
    ? `<iframe src="${esc(src)}" title="${esc(meta.name||'Document')}" style="width:100%;height:60vh;border:1px solid #dce7e7;border-radius:8px;background:#f5f7f7"></iframe>`
    : `<div style="min-height:340px;max-height:60vh;background:#f5f7f7;border:1px solid #dce7e7;border-radius:8px;display:grid;place-items:center;overflow:auto;padding:12px"><img src="${esc(src)}" alt="${esc(meta.name||'Document')}" style="max-width:100%;max-height:56vh;object-fit:contain"></div>`;
  modal('View Document',meta.name||'Uploaded document',`${body}<div style="display:flex;justify-content:flex-end;margin-top:12px"><button id="view-document-download" class="secondary" type="button">Download attachment</button></div>`,'Close');
  $('#view-document-download').onclick=()=>downloadDoc(meta);
  /* Close means go back to Documents & Verification; Cancel keeps its normal modal behavior. */
  $('#modal-save').onclick=()=>window.documentsModal?.();
}
window.documentsModal=function(){
  const meta=docMeta();
  const rows=Object.keys(DOC_TYPES).map(name=>{
    const m=meta[dkey(name)],verified=!!m?.verified;
    const status=!m?'Not uploaded':verified?'Verified':'Uploaded — verification required';
    const actions=m
      ? `<button class="more msms-doc-view" data-doc="${esc(name)}" type="button">View</button><button class="more msms-doc-download" data-doc="${esc(name)}" type="button">Download</button>${verified?'<span class="status okay">Verified</span>':'<button class="primary msms-doc-verify" data-doc="'+esc(name)+'" type="button">Verify</button>'}`
      : '';
    return `<div class="option-row"><span><strong>${esc(name)}</strong><small class="${verified?'document-status-verified':''}">${esc(status)}${m?.name?' · '+esc(m.name):''}</small></span><span style="display:flex;gap:7px;align-items:center;flex-wrap:wrap"><label class="upload-label">Upload<input class="msms-doc-upload" data-doc="${esc(name)}" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label>${actions}</span></div>`;
  }).join('');
  modal('Documents & Verification','Upload statutory/business documents and verify them before logout.',`<div class="document-notice msms-document-notice"><strong>Upload instructions</strong><br>Accepted formats: JPG / JPEG / PNG / WEBP / PDF.<br>Minimum size: <strong>100 KB</strong>.<br>Maximum size: <strong>1 MB</strong> per document.<br><strong>Verify is required after upload.</strong><br>Unverified documents are removed on logout. Verified documents remain saved.</div><div class="account-section">${rows}</div>`,'Done');
  document.querySelectorAll('.msms-doc-upload').forEach(input=>input.onchange=async e=>{
    const file=e.target.files[0],name=e.target.dataset.doc;if(!file)return;
    const allowed=['image/jpeg','image/png','image/webp','application/pdf'];
    if(!allowed.includes(file.type)){notify('Only JPG, JPEG, PNG, WEBP or PDF documents are accepted');input.value='';return}
    if(file.size<DOC_MIN){notify('Document must be at least 100 KB');input.value='';return}
    if(file.size>DOC_MAX){notify('Document must be 1 MB or smaller');input.value='';return}
    try{
      notify('Uploading document...');
      const saved=await uploadDocumentFile(file);
      const next={...(docMeta()),[dkey(name)]:{id:null,name:file.name,url:saved.fileUrl,mime:file.type,verified:false,pending:true,uploadedAt:new Date().toISOString()}};
      saveUser({documentsMeta:next});
      notify(`${file.name} uploaded. Verify it to keep it after logout.`);
      window.documentsModal();
    }catch(err){notify(err.message)}
  });
  document.querySelectorAll('.msms-doc-view').forEach(b=>b.onclick=()=>viewDoc(docMeta()[dkey(b.dataset.doc)]));
  document.querySelectorAll('.msms-doc-download').forEach(b=>b.onclick=()=>downloadDoc(docMeta()[dkey(b.dataset.doc)]));
  document.querySelectorAll('.msms-doc-verify').forEach(b=>b.onclick=async()=>{
    const name=b.dataset.doc,m=docMeta()[dkey(name)];if(!m)return;
    b.disabled=true;
    try{
      let id=m.id;
      if(!id){const created=await apiCall('/api/documents',{method:'POST',body:JSON.stringify({documentType:DOC_TYPES[name],fileName:m.name,fileUrl:m.url,fileMimeType:m.mime})});id=created.id}
      await apiCall(`/api/documents/${id}`,{method:'PATCH',body:JSON.stringify({verificationStatus:'VERIFIED'})});
      docMeta()[dkey(name)]={...m,id,verified:true,pending:false,verifiedAt:new Date().toISOString()};
      saveUser({documentsMeta:currentUser.documentsMeta});
      notify('Document verified');
      window.documentsModal();
    }catch(err){b.disabled=false;notify(err.message)}
  });
  $('#modal-save').onclick=()=>{$('#account-modal').classList.add('hidden')};
};
if($('#documents'))$('#documents').onclick=window.documentsModal;

async function cleanupUnverifiedDocuments(){
  const meta=currentUser?.documentsMeta||{};
  for(const k of Object.keys(meta)){
    const m=meta[k];
    if(!m||m.verified)continue;
    try{if(m.id)await apiCall(`/api/documents/${m.id}`,{method:'DELETE'})}catch{}
    delete meta[k];
  }
  try{saveUser({documentsMeta:meta})}catch{}
}
window.cleanupPendingDocuments=cleanupUnverifiedDocuments;
const logout=$('#logout');
if(logout&&!logout.dataset.msmsRequestedFinalLogout){
  logout.dataset.msmsRequestedFinalLogout='1';
  logout.onclick=async e=>{
    e.preventDefault();e.stopImmediatePropagation();
    try{await cleanupUnverifiedDocuments()}catch{}
    try{await fetch('/api/auth/logout',{method:'POST',headers:apiHeaders(),body:'{}'})}catch{}
    localStorage.removeItem('pragatiAuthToken');sessionStorage.removeItem('pragatiCloudSession');localStorage.removeItem('pragatiCloudSession');
    $('#profile-menu')?.classList.add('hidden');$('#app')?.classList.add('hidden');$('#public-home')?.classList.remove('hidden');if($('#login-password'))$('#login-password').value='';
    notify('You have been logged out');
  };
}

/* Activity Log: keep only activity history; session management lives under Security & Password. */
function openActivityLogWithoutSessions(){
  const entries=typeof activityEntries==='function'?activityEntries():[];
  const escA=typeof activityEsc==='function'?activityEsc:esc;
  const body=`<div class="account-section activity-list">${entries.length?entries.map(item=>`<div class="activity-item"><strong>${escA(item.name)} ${escA(item.action)}</strong><small>${escA(item.time)} · ${escA(item.device)} · ${escA(item.location)}</small></div>`).join(''):`<div class="activity-item"><strong>${escA(currentUser?.name||'User')} logged in</strong><small>${new Date().toLocaleString()} · ${escA(typeof activityBrowserDevice==='function'?activityBrowserDevice():'Current device')} · India</small></div>`}</div>`;
  modal('Activity Log','Only actions performed by this account are shown.',body,'');
}
window.openActivityLog=openActivityLogWithoutSessions;
const activityButton=$('#activity-log');
if(activityButton){activityButton.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();openActivityLogWithoutSessions()}}

/* Security & Password -> Active Sessions. */
function dismissedSessions(){try{return JSON.parse(localStorage.getItem(`pragatiDismissedSessions:${currentUser?.email||'guest'}`)||'[]')}catch{return []}}
function saveDismissedSessions(list){localStorage.setItem(`pragatiDismissedSessions:${currentUser?.email||'guest'}`,JSON.stringify(list.slice(-100)))}
function sessionHtml(s){
  const active=!!s.active,current=!!s.current,id=String(s.id??s.sessionId??'');
  const status=active?'Active now':'Logged out';
  const loc=s.ip&&s.ip!=='Unknown'?`India · IP ${esc(s.ip)}`:'India';
  const time=active?`Logged in: ${esc(s.startedAt||'—')} · Last active: ${esc(s.lastSeen||'—')}`:`Logged in: ${esc(s.startedAt||'—')} · Logged out: ${esc(s.endedAt||'—')}`;
  return `<article class="msms-session-card" style="border:1px solid #d7e8e5;border-radius:14px;padding:14px;margin:10px 0;background:#fff"><div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><div><strong>${esc(s.device||'Unknown device')}${current?' · This device':''}</strong><small style="display:block;margin-top:4px">${esc(s.browser||'Unknown browser')} · ${esc(s.os||'Unknown OS')}</small></div><span class="status ${active?'okay':'warning'}">${status}</span></div><small style="display:block;margin-top:8px">📍 ${loc}${s.timezone?' · '+esc(s.timezone):''}</small><small style="display:block;margin-top:5px">🕒 ${time}</small>${active?`<button type="button" class="more msms-session-logout" data-session-id="${esc(id)}" style="margin-top:10px">${current?'Log out current session':'Log out this device'}</button>`:`<button type="button" class="more msms-session-remove" data-session-id="${esc(id)}" style="margin-top:10px;color:#b42318;border-color:#efb3b3">Remove</button>`}</article>`;
}
window.activeSessions=async function(){
  modal('Active Sessions','All devices currently signed in to this account and recent signed-out history.',`<div id="msms-active-sessions"><div class="session-loading">Loading sessions…</div></div>`,'');
  const root=$('#msms-active-sessions');if(!root)return;
  try{
    const result=await fetch('/api/auth/sessions',{headers:{Accept:'application/json',...(localStorage.getItem('pragatiAuthToken')?{Authorization:`Bearer ${localStorage.getItem('pragatiAuthToken')}`}:{})}});
    if(!result.ok)throw new Error('Session service unavailable');
    const hidden=new Set(dismissedSessions());
    const sessions=(await result.json()).sessions||[];
    const visible=sessions.filter(s=>!hidden.has(String(s.id??s.sessionId??'')));
    root.innerHTML=visible.length?visible.map(sessionHtml).join(''):'<div class="session-empty">No active or previous sessions found.</div>';
    root.querySelectorAll('.msms-session-logout').forEach(btn=>btn.onclick=async()=>{
      btn.disabled=true;try{const r=await fetch('/api/auth/sessions/logout',{method:'POST',headers:apiHeaders(),body:JSON.stringify({sessionId:btn.dataset.sessionId})});const out=await r.json().catch(()=>({}));if(!r.ok)throw new Error(out.error||'Could not log out that device.');if(out.current){localStorage.removeItem('pragatiAuthToken');sessionStorage.removeItem('pragatiCloudSession');$('#app')?.classList.add('hidden');$('#public-home')?.classList.remove('hidden');location.reload();return}notify('That device has been logged out.');window.activeSessions()}catch(err){btn.disabled=false;notify(err.message)}});
    root.querySelectorAll('.msms-session-remove').forEach(btn=>btn.onclick=async()=>{
      const id=String(btn.dataset.sessionId||'');
      try{await fetch(`/api/auth/session-history/${encodeURIComponent(id)}`,{method:'DELETE',headers:apiHeaders()})}catch{}
      const list=dismissedSessions();if(id&&!list.includes(id))list.push(id);saveDismissedSessions(list);notify('Logged-out session removed from history.');window.activeSessions();
    });
  }catch(err){root.innerHTML='<div class="session-empty">Session information is currently unavailable.</div>';notify(err.message)}
};

/* Rebind Security & Password so its existing settings remain, with Review opening Active Sessions. */
if(typeof window.openSecurity==='function'){
  const originalSecurity=window.openSecurity;
  window.openSecurity=function(){originalSecurity.apply(this,arguments);setTimeout(()=>{const review=$('#review-sessions');if(review)review.onclick=window.activeSessions},0)};
}
const securityButton=$('#security-password');
if(securityButton){securityButton.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();window.openSecurity?.()}}

/* Exact recovery questions everywhere in the UI. */
window.MSMS_CREATE_ACCOUNT_SECURITY_QUESTIONS=['What is your first school name?','What is your mother name?','What is your favourite/special person name?'];
window.securityQuestions=function(){
  const questions=window.MSMS_CREATE_ACCOUNT_SECURITY_QUESTIONS.slice();
  const account=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');
  modal('Security Questions','Use only the same questions available during Create Account. Set both recovery questions and answers.',`<div class="account-section"><label>Question 1<select id="security-question-1">${questions.map(q=>`<option value="${esc(q)}">${esc(q)}</option>`).join('')}</select></label><label>Answer<input id="security-answer-1" type="text" autocomplete="off" placeholder="Enter your answer"></label><label>Question 2<select id="security-question-2">${questions.map(q=>`<option value="${esc(q)}">${esc(q)}</option>`).join('')}</select></label><label>Answer<input id="security-answer-2" type="text" autocomplete="off" placeholder="Enter your answer"></label></div>`,'Save security questions');
  if(questions.includes(account.securityQuestionOne))$('#security-question-1').value=account.securityQuestionOne;
  if(questions.includes(account.securityQuestionTwo))$('#security-question-2').value=account.securityQuestionTwo;
  if(account.securityAnswerOne)$('#security-answer-1').value=account.securityAnswerOne;
  if(account.securityAnswerTwo)$('#security-answer-2').value=account.securityAnswerTwo;
  $('#modal-save').onclick=async()=>{
    const q1=$('#security-question-1').value,q2=$('#security-question-2').value,a1=$('#security-answer-1').value.trim(),a2=$('#security-answer-2').value.trim();
    if(!a1||!a2){notify('Enter answers for both security questions');return}
    if(q1===q2){notify('Please choose two different security questions');return}
    try{await apiCall('/api/auth/security-questions',{questionOne:q1,answerOne:a1,questionTwo:q2,answerTwo:a2});saveUser({securityQuestionOne:q1,securityAnswerOne:a1.toLowerCase(),securityQuestionTwo:q2,securityAnswerTwo:a2.toLowerCase()});$('#account-modal').classList.add('hidden');notify('Security questions saved and connected to password recovery')}catch(err){notify(err.message)}};
};

/* Ensure inventory selection uses stable fallback keys when older records lack an id. */
if(window.__msmsReliableDataControlsFinal){
  /* The loaded reliable controller is already authoritative. Older records without ids are
     handled by the additive fallback below by assigning stable ids once, without changing data. */
  try{
    const store=typeof storeData==='function'?storeData():null;
    if(store&&Array.isArray(store.medicines)){
      let changed=false;
      store.medicines.forEach((r,i)=>{if(!r.id){r.id=`medicine-${Date.now()}-${i}-${Math.random().toString(36).slice(2,7)}`;changed=true}});
      if(changed&&typeof saveStore==='function')saveStore(store);
    }
  }catch{}
}

const style=document.createElement('style');style.textContent=`.msms-document-notice{padding:12px 14px;margin-bottom:12px;border:1px solid #dbe9e7;border-radius:10px;background:#f7fbfa;line-height:1.65;color:#45616a}.document-status-verified{color:#087d70!important;font-weight:700}.msms-session-card .status{padding:4px 9px;border-radius:999px;font-size:11px;font-weight:700}`;document.head.appendChild(style);
})();
