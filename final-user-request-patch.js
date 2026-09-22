/* MSMS final user-request patch: documents, security sessions, inventory bulk actions. */
(function(){
'use strict';
const $=s=>document.querySelector(s);
const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const account=()=>{try{return JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')}catch{return {}}};
const saveAccountData=data=>{const a=account();localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...a,...data}));if(typeof currentUser==='object')Object.assign(currentUser,data)};
const notifySafe=m=>typeof notify==='function'&&notify(m);

/* Remove the old Where You Are Logged In control from Activity Log, but keep Activity Log itself. */
if(typeof window.openActivityLog==='function'){
  window.openActivityLog=function(){
    const entries=typeof activityEntries==='function'?activityEntries():[];
    const body=`<div class="account-section activity-list">${entries.length?entries.map(item=>`<div class="activity-item"><strong>${esc(item.name)} ${esc(item.action)}</strong><small>${esc(item.time)} · ${esc(item.device)} · ${esc(item.location)}</small></div>`).join(''):`<div class="activity-item"><strong>${esc(currentUser?.name||'User')} logged in</strong><small>${new Date().toLocaleString()} · ${esc(typeof activityBrowserDevice==='function'?activityBrowserDevice():'Current device')} · India</small></div>`}</div>`;
    modal('Activity Log','Recent actions performed by this account.',body,'');
  };
}
const oldActivityBtn=$('#activity-log');
if(oldActivityBtn)oldActivityBtn.onclick=window.openActivityLog;

/* Security questions: exactly the Create Account questions, available in BOTH selectors. */
window.MSMS_CREATE_ACCOUNT_SECURITY_QUESTIONS=['What is your first school name?','What is your mother name?','What is your favourite/special person name?'];
window.securityQuestions=function(){
  const questions=window.MSMS_CREATE_ACCOUNT_SECURITY_QUESTIONS, a=account();
  modal('Security Questions','Use the same questions selected during Create Account or for password recovery.',`<div class="account-section">
    <label>Question 1<select id="security-question-1">${questions.map(q=>`<option value="${esc(q)}">${esc(q)}</option>`).join('')}</select></label>
    <label>Answer 1<input id="security-answer-1" type="text" autocomplete="off" placeholder="Enter your answer"></label>
    <label>Question 2<select id="security-question-2">${questions.map(q=>`<option value="${esc(q)}">${esc(q)}</option>`).join('')}</select></label>
    <label>Answer 2<input id="security-answer-2" type="text" autocomplete="off" placeholder="Enter your answer"></label>
  </div>`,'Save security questions');
  if(a.securityQuestionOne&&questions.includes(a.securityQuestionOne))$('#security-question-1').value=a.securityQuestionOne;
  if(a.securityQuestionTwo&&questions.includes(a.securityQuestionTwo))$('#security-question-2').value=a.securityQuestionTwo;
  if(a.securityAnswerOne)$('#security-answer-1').value=a.securityAnswerOne;
  if(a.securityAnswerTwo)$('#security-answer-2').value=a.securityAnswerTwo;
  $('#modal-save').onclick=async()=>{
    const q1=$('#security-question-1').value,q2=$('#security-question-2').value,a1=$('#security-answer-1').value.trim(),a2=$('#security-answer-2').value.trim();
    if(!a1||!a2){notifySafe('Enter both security answers.');return}
    if(q1===q2){notifySafe('Please choose two different security questions.');return}
    try{await api('/api/auth/security-questions',{questionOne:q1,answerOne:a1,questionTwo:q2,answerTwo:a2});saveAccountData({securityQuestionOne:q1,securityAnswerOne:a1.toLowerCase(),securityQuestionTwo:q2,securityAnswerTwo:a2.toLowerCase()});$('#account-modal').classList.add('hidden');notifySafe('Security questions saved successfully.')}catch(e){notifySafe(e.message)}
  };
};

/* Active sessions now live inside Security & Password. */
const dismissedKey=()=>`pragatiDismissedSessions:${currentUser?.email||'guest'}`;
const dismissed=()=>{try{return JSON.parse(localStorage.getItem(dismissedKey())||'[]')}catch{return []}};
const saveDismissed=v=>localStorage.setItem(dismissedKey(),JSON.stringify(v.slice(-100)));
function sessionCard(s){
  const id=String(s.id||s.sessionId||''),active=!!(s.active||s.current), status=active?'Active now':'Logged out';
  const timing=s.history?`Logged in: ${s.startedAt||'—'} · Logged out: ${s.endedAt||'—'}`:`Logged in: ${s.startedAt||'—'} · Last active: ${s.lastSeen||'—'}`;
  return `<article class="session-card ${s.current?'current':''}" style="border:1px solid #d7e8e5;border-radius:14px;padding:14px;margin:10px 0;background:#fff"><div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><div><strong>${esc(s.device||'Unknown device')}${s.current?' · This device':''}</strong><small style="display:block;margin-top:3px">${esc(s.browser||'Unknown browser')} · ${esc(s.os||s.operating_system||'Unknown OS')}</small></div><span class="status ${active?'okay':'warning'}">${status}</span></div><small style="display:block;margin-top:7px">📍 ${esc(s.ip&&s.ip!=='Unknown'?`India · IP ${s.ip}`:'India')}${s.timezone?' · '+esc(s.timezone):''}</small><small style="display:block;margin-top:5px">🕒 ${esc(timing)}</small>${active?`<button type="button" class="more security-session-logout" data-session-id="${esc(id)}" style="margin-top:10px">${s.current?'Log out current session':'Log out this device'}</button>`:`<button type="button" class="more security-session-remove" data-session-id="${esc(id)}" style="margin-top:10px">Remove</button>`}</article>`;
}
async function renderSecuritySessions(){
  const root=$('#security-session-list');if(!root)return;
  root.innerHTML='<div class="session-loading">Loading active sessions…</div>';
  try{
    const r=await fetch('/api/auth/sessions',{headers:{Accept:'application/json'}});if(!r.ok)throw new Error('Session information is not available.');
    let sessions=(await r.json()).sessions||[];const hidden=new Set(dismissed());sessions=sessions.filter(s=>!hidden.has(String(s.id||s.sessionId)));
    root.innerHTML=sessions.length?sessions.map(sessionCard).join(''):'<div class="empty">No other login sessions.</div>';
  }catch(e){root.innerHTML='<div class="empty">Session information is temporarily unavailable.</div>';}
  root.querySelectorAll('.security-session-remove').forEach(btn=>btn.onclick=()=>{const id=String(btn.dataset.sessionId||'');if(!id)return;const d=dismissed();if(!d.includes(id))d.push(id);saveDismissed(d);notifySafe('Logged-out session removed from history.');renderSecuritySessions()});
  root.querySelectorAll('.security-session-logout').forEach(btn=>btn.onclick=async()=>{const id=btn.dataset.sessionId;btn.disabled=true;try{const r=await fetch('/api/auth/sessions/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:id})});const out=await r.json().catch(()=>({}));if(!r.ok)throw new Error(out.error||'Could not log out this session.');if(out.current){localStorage.removeItem('pragatiAuthToken');sessionStorage.removeItem('pragatiCloudSession');location.reload();return}notifySafe('That device has been logged out.');renderSecuritySessions()}catch(e){btn.disabled=false;notifySafe(e.message)}});
}
const previousOpenSecurity=window.openSecurity;
window.openSecurity=function(){
  const a=account();
  modal('Security & Password','Protect access and manage login sessions.',`<div class="account-section"><h3>Change password</h3><div class="form-grid"><label>Current password<input id="current-password" type="password"></label><label>New password<input id="new-password" type="password" placeholder="Minimum 8 characters"></label><label>Confirm password<input id="confirm-new-password" type="password" placeholder="Re-enter new password"></label></div></div><div class="account-section"><h3>Active sessions</h3><p>All devices can stay signed in at the same time. Current and other active browsers are shown below.</p><div id="security-session-list"><div class="session-loading">Loading active sessions…</div></div></div><div class="account-section"><h3>Recovery & Account</h3><div class="option-row"><span><strong>Security questions</strong><small>${a.securityAnswerOne?'Recovery questions are set':'Set recovery answers for forgotten password'}</small></span><button id="set-security-questions" class="more" type="button">Set up</button></div></div>`,'Save security settings');
  $('#set-security-questions').onclick=window.securityQuestions;
  renderSecuritySessions();
  $('#modal-save').onclick=()=>{const current=$('#current-password').value,newp=$('#new-password').value,confirm=$('#confirm-new-password').value;if(!newp&&!current){$('#account-modal').classList.add('hidden');return}if(current!==a.password){notifySafe('Current password is incorrect');return}if(newp.length<8){notifySafe('New password must be at least 8 characters');return}if(newp!==confirm){notifySafe('Password mismatch');return}saveAccountData({password:newp});$('#account-modal').classList.add('hidden');notifySafe('Security settings saved')};
};

/* Documents: persistent upload, Verify -> Verified, View Close returns to Documents & Verification. */
const DOC_TYPES2={'Drug Licence':'DRUG_LICENSE','GST Certificate':'GSTIN','Pharmacy Registration':'PHARMACY_REGISTRATION','PAN':'OWNER_ID','Other Business Documents':'OTHER'};
const dk=n=>String(n).replace(/\W/g,'');
async function uploadDocFile(file){const reader=new FileReader();const data=await new Promise((res,rej)=>{reader.onload=()=>res(reader.result);reader.onerror=()=>rej(new Error('Could not read file'));reader.readAsDataURL(file)});return api('/api/uploads',{method:'POST',body:{fileName:file.name,mimeType:file.type,data}})}
function docsMeta(){const a=account();a.documentsMeta=a.documentsMeta||{};return a.documentsMeta}
function docDownload(m){if(!m?.url)return notifySafe('Document file is not available');const a=document.createElement('a');a.href=String(m.url).startsWith('/')?location.origin+m.url:m.url;a.download=m.name||'document';document.body.appendChild(a);a.click();a.remove()}
function openDocView(name,m){const src=String(m.url||'');if(!src)return notifySafe('Document file is not available');const full=src.startsWith('/')?location.origin+src:src;const pdf=m.mime==='application/pdf'||/\.pdf($|\?)/i.test(m.name||'');modal('View Document',m.name||name,pdf?`<iframe src="${esc(full)}" style="width:100%;height:58vh;border:1px solid #dce7e7;border-radius:8px"></iframe><button id="doc-download-view" class="secondary" type="button">Download attachment</button>`:`<div style="min-height:300px;display:grid;place-items:center;background:#f6f9f9;border:1px solid #dce7e7;border-radius:8px"><img src="${esc(full)}" style="max-width:100%;max-height:56vh;object-fit:contain"></div><button id="doc-download-view" class="secondary" type="button" style="margin-top:10px">Download attachment</button>`,'Close');$('#doc-download-view').onclick=()=>docDownload(m);$('#modal-save').onclick=()=>documentsModalFixed()}
function documentsModalFixed(){
  const meta=docsMeta();
  const rows=Object.keys(DOC_TYPES2).map(name=>{const m=meta[dk(name)],v=!!m?.verified;return `<div class="option-row"><span><strong>${esc(name)}</strong><small class="${v?'document-status-verified':''}">${m?esc(m.name||'Uploaded')+' · '+(v?'Verified':'Uploaded — verification required'):'Not uploaded'}</small></span><span style="display:flex;gap:7px;align-items:center;flex-wrap:wrap"><label class="upload-label">Upload<input class="final-fixed-doc-upload" data-doc="${esc(name)}" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label>${m?`<button class="more final-fixed-doc-view" data-doc="${esc(name)}" type="button">View</button><button class="more final-fixed-doc-download" data-doc="${esc(name)}" type="button">Download</button>${v?'<span class="status okay">Verified</span>':'<button class="primary final-fixed-doc-verify" data-doc="'+esc(name)+'" type="button">Verify</button>'}`:''}</span></div>`}).join('');
  modal('Documents & Verification','Upload and verify your pharmacy/business documents.',`<div class="account-section"><div style="padding:12px 14px;border:1px solid #dbeee8;border-radius:10px;background:#f5fbf9;line-height:1.65"><strong>Document upload instructions</strong><ul style="margin:8px 0 0 18px"><li>Allowed: <strong>JPG, JPEG, PNG, WEBP, PDF</strong>.</li><li>Minimum size: <strong>100 KB</strong>.</li><li>Maximum size: <strong>1 MB</strong>.</li><li>After upload, click <strong>Verify</strong>.</li><li>After verification the status becomes <strong>Verified</strong>.</li><li>Unverified uploads are removed when you log out.</li></ul></div>${rows}</div>`,'Close');
  $('#modal-save').onclick=documentsModalFixed;
  document.querySelectorAll('.final-fixed-doc-upload').forEach(input=>input.onchange=async e=>{const file=e.target.files?.[0],name=e.target.dataset.doc;if(!file)return;const allowed=['image/jpeg','image/png','image/webp','application/pdf'];if(!allowed.includes(file.type)){notifySafe('Only JPG, JPEG, PNG, WEBP or PDF documents are accepted');return}if(file.size<100*1024){notifySafe('Document must be at least 100 KB');return}if(file.size>1024*1024){notifySafe('Document must be 1 MB or smaller');return}try{notifySafe('Uploading document…');const saved=await uploadDocFile(file);const m={id:null,name:file.name,url:saved.fileUrl,mime:file.type,verified:false,pending:true,uploadedAt:new Date().toISOString()};meta[dk(name)]=m;saveAccountData({documentsMeta:meta});notifySafe(`${file.name} uploaded. Click Verify to keep it after logout.`);documentsModalFixed()}catch(err){notifySafe(err.message)}});
  document.querySelectorAll('.final-fixed-doc-view').forEach(b=>b.onclick=()=>{const m=meta[dk(b.dataset.doc)];if(m)openDocView(b.dataset.doc,m)});
  document.querySelectorAll('.final-fixed-doc-download').forEach(b=>b.onclick=()=>docDownload(meta[dk(b.dataset.doc)]));
  document.querySelectorAll('.final-fixed-doc-verify').forEach(b=>b.onclick=async()=>{const name=b.dataset.doc,m=meta[dk(name)];if(!m)return;try{let id=m.id;if(!id){const r=await api('/api/documents',{method:'POST',body:{documentType:DOC_TYPES2[name],fileName:m.name,fileUrl:m.url,fileMimeType:m.mime}});id=r.id}await api(`/api/documents/${id}`,{method:'PATCH',body:{verificationStatus:'VERIFIED'}});meta[dk(name)]={...m,id,verified:true,pending:false,verifiedAt:new Date().toISOString()};saveAccountData({documentsMeta:meta});notifySafe('Document verified');documentsModalFixed()}catch(err){notifySafe(err.message)}});
}
window.documentsModal=documentsModalFixed;if($('#documents'))$('#documents').onclick=documentsModalFixed;

/* Inventory bulk actions: bind against the visible records after render, without changing layout. */
function fixInventoryBulk(){
  const root=$('#content');if(!root)return;const host=root.querySelector('[data-medicine-bulk]');if(!host)return;
  const boxes=[...root.querySelectorAll('[data-medicine-bulk] input[data-select]')],all=host.querySelector('[data-select-all]'),count=host.querySelector('.bulk-count'),del=host.querySelector('.bulk-delete'),delAll=host.querySelector('.bulk-delete-all');
  if(host.dataset.fixed==='1')return;host.dataset.fixed='1';
  const sync=()=>{const checked=boxes.filter(x=>x.checked);if(all){all.checked=boxes.length>0&&checked.length===boxes.length;all.indeterminate=checked.length>0&&checked.length<boxes.length}if(count)count.textContent=`${checked.length} selected`;if(del)del.disabled=!checked.length};
  boxes.forEach(x=>x.addEventListener('change',sync));
  all?.addEventListener('change',()=>{boxes.forEach(x=>x.checked=all.checked);sync()});
  del?.addEventListener('click',()=>{const ids=boxes.filter(x=>x.checked).map(x=>String(x.value));const d=typeof storeData==='function'?storeData():{},arr=d.medicines||[],chosen=arr.filter(r=>ids.includes(String(r.id)));if(!chosen.length){notifySafe('No records selected');return}if(!confirm(`Move ${chosen.length} selected inventory record(s) to Trash?`))return;const trash=d.trash||[];chosen.forEach(r=>trash.unshift({id:`trash-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,type:'Inventory',title:r.name||r.batch||'Inventory',record:r,deletedAt:Date.now(),expiresAt:Date.now()+30*86400000}));d.trash=trash;d.medicines=arr.filter(r=>!ids.includes(String(r.id)));saveStore(d);notifySafe('Selected inventory records moved to Trash');if(typeof render==='function')render('inventory')});
  delAll?.addEventListener('click',()=>{const d=typeof storeData==='function'?storeData():{},arr=d.medicines||[];if(!arr.length){notifySafe('No inventory records available');return}if(!confirm(`Move all ${arr.length} inventory records to Trash?`))return;const trash=d.trash||[];arr.forEach(r=>trash.unshift({id:`trash-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,type:'Inventory',title:r.name||r.batch||'Inventory',record:r,deletedAt:Date.now(),expiresAt:Date.now()+30*86400000}));d.trash=trash;d.medicines=[];saveStore(d);notifySafe('All inventory records moved to Trash');if(typeof render==='function')render('inventory')});
  sync();
}
const oldRender=window.render;if(typeof oldRender==='function'&&!window.__finalUserPatchRender){window.__finalUserPatchRender=true;window.render=function(){const r=oldRender.apply(this,arguments);if(arguments[0]==='inventory')setTimeout(fixInventoryBulk,0);return r}}

})();
