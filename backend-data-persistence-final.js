/* MSMS backend persistence bridge.
 * Keeps the existing UI/local cache but makes Business Settings, Customers,
 * Suppliers and Active Sessions use the MySQL backend as the durable source.
 */
(function(){
  'use strict';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const headers=()=>token()?{Authorization:`Bearer ${token()}`}:{};
  const request=async(url,options={})=>{
    const h=new Headers(options.headers||{});h.set('Accept','application/json');if(!h.has('Content-Type')&&options.body)h.set('Content-Type','application/json');
    if(token())h.set('Authorization',`Bearer ${token()}`);
    const r=await fetch(url,{...options,headers:h});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||`Request failed (${r.status})`);return data;
  };
  const account=()=>{try{return JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')}catch{return {}}};
  const mergeAccount=patch=>{const a={...account(),...patch};localStorage.setItem('pragatiMedicalAccount',JSON.stringify(a));try{Object.assign(currentUser,patch);updateUserUI?.()}catch{}};

  const BUSINESS_FIELDS=['invoicePrefix','salesReturnPrefix','purchaseReturnPrefix','upiId','customerIdPrefix','customerIdStartNumber','customerIdNextNumber','supplierIdPrefix','supplierIdStartNumber','supplierIdNextNumber','lowStock','expiryDays','notifyLowStock','notifyExpiry'];
  const localBusiness=()=>{const a=account(),u=window.currentUser||{};const email=String(u.email||a.email||'owner').toLowerCase();let b={};try{b=JSON.parse(localStorage.getItem(`msmsBusinessSettings:${email}`)||'{}')}catch{};return {...a,...u,...b}};
  const saveLocalBusiness=patch=>{const email=String(window.currentUser?.email||account().email||'owner').toLowerCase();let old={};try{old=JSON.parse(localStorage.getItem(`msmsBusinessSettings:${email}`)||'{}')}catch{};const merged={...old,...patch};localStorage.setItem(`msmsBusinessSettings:${email}`,JSON.stringify(merged));mergeAccount(merged)};

  async function loadBusiness(){
    if(!token())return;
    try{
      const result=await request('/api/business-settings');
      const server=result.settings||{};
      if(result.configured){
        const patch={};BUSINESS_FIELDS.forEach(k=>{if(server[k]!==undefined&&server[k]!==null)patch[k]=server[k]});
        if(Object.keys(patch).length)saveLocalBusiness(patch);
      }else{
        const local=localBusiness(),patch={};BUSINESS_FIELDS.forEach(k=>{if(local[k]!==undefined)patch[k]=local[k]});
        if(Object.keys(patch).length)await request('/api/business-settings',{method:'PUT',body:JSON.stringify(patch)});
      }
    }catch(e){console.warn('Business settings backend sync:',e.message)}
  }

  async function saveBusinessFromDom(){
    const ids={invoicePrefix:'#set-sale-prefix',salesReturnPrefix:'#set-sales-return-prefix',purchaseReturnPrefix:'#set-purchase-return-prefix',upiId:'#set-upi-id',customerIdPrefix:'#set-customer-id-prefix',customerIdStartNumber:'#set-customer-id-start',supplierIdPrefix:'#set-supplier-id-prefix',supplierIdStartNumber:'#set-supplier-id-start',lowStock:'#set-low-stock',expiryDays:'#set-expiry-days'};
    const patch={};for(const [key,sel] of Object.entries(ids)){const el=document.querySelector(sel);if(!el)continue;patch[key]=el.type==='number'?Number(el.value||0):String(el.value||'').trim()}
    const low=document.querySelector('#set-notify-low'),exp=document.querySelector('#set-notify-expiry');if(low)patch.notifyLowStock=!!low.checked;if(exp)patch.notifyExpiry=!!exp.checked;
    const existing=localBusiness();if(existing.customerIdNextNumber!==undefined)patch.customerIdNextNumber=existing.customerIdNextNumber;if(existing.supplierIdNextNumber!==undefined)patch.supplierIdNextNumber=existing.supplierIdNextNumber;
    if(!patch.customerIdNextNumber&&patch.customerIdStartNumber)patch.customerIdNextNumber=patch.customerIdStartNumber;if(!patch.supplierIdNextNumber&&patch.supplierIdStartNumber)patch.supplierIdNextNumber=patch.supplierIdStartNumber;
    if(!Object.keys(patch).length)return;
    saveLocalBusiness(patch);
    try{await request('/api/business-settings',{method:'PUT',body:JSON.stringify(patch)});window.notify?.('Business settings saved to database');}catch(e){console.warn('Business settings save:',e.message);window.notify?.('Saved locally; database sync pending')}
  }

  /* Capture the final Business Settings save without replacing the existing UI handler. */
  document.addEventListener('click',e=>{
    if(!e.target.closest?.('#modal-save'))return;
    /* Capture values during the click itself because the existing handler may hide/re-render the modal immediately. */
    const ids={invoicePrefix:'#set-sale-prefix',salesReturnPrefix:'#set-sales-return-prefix',purchaseReturnPrefix:'#set-purchase-return-prefix',upiId:'#set-upi-id',customerIdPrefix:'#set-customer-id-prefix',customerIdStartNumber:'#set-customer-id-start',supplierIdPrefix:'#set-supplier-id-prefix',supplierIdStartNumber:'#set-supplier-id-start',lowStock:'#set-low-stock',expiryDays:'#set-expiry-days'};
    const captured={};for(const [key,sel] of Object.entries(ids)){const el=document.querySelector(sel);if(!el)continue;captured[key]=el.type==='number'?Number(el.value||0):String(el.value||'').trim()}
    const low=document.querySelector('#set-notify-low'),exp=document.querySelector('#set-notify-expiry');if(low)captured.notifyLowStock=!!low.checked;if(exp)captured.notifyExpiry=!!exp.checked;
    if(!Object.keys(captured).length)return;
    const existing=localBusiness();if(existing.customerIdNextNumber!==undefined)captured.customerIdNextNumber=existing.customerIdNextNumber;if(existing.supplierIdNextNumber!==undefined)captured.supplierIdNextNumber=existing.supplierIdNextNumber;
    if(!captured.customerIdNextNumber&&captured.customerIdStartNumber)captured.customerIdNextNumber=captured.customerIdStartNumber;if(!captured.supplierIdNextNumber&&captured.supplierIdStartNumber)captured.supplierIdNextNumber=captured.supplierIdStartNumber;
    saveLocalBusiness(captured);
    request('/api/business-settings',{method:'PUT',body:JSON.stringify(captured)}).then(()=>window.notify?.('Business settings saved to database')).catch(err=>console.warn('Business settings save:',err.message));
  },true);

  async function syncEntities(data){
    if(!token()||!data)return;
    for(const type of ['customers','suppliers']){
      const records=Array.isArray(data[type])?data[type]:[];if(!records.length)continue;
      try{await request('/api/entities',{method:'PUT',body:JSON.stringify({type,records})})}catch(e){console.warn(`${type} backend sync:`,e.message)}
    }
  }
  async function loadEntities(){
    if(!token()||typeof storeData!=='function'||typeof saveStore!=='function')return;
    try{
      const [customers,suppliers]=await Promise.all([request('/api/entities?type=customers'),request('/api/entities?type=suppliers')]);
      const d=storeData();let changed=false;
      const merge=(key,incoming,idKey)=>{
        const local=Array.isArray(d[key])?d[key]:[];const map=new Map(local.map(x=>[String(x[idKey]||`${x.name||''}|${x.mobile||''}`).toLowerCase(),x]));
        for(const row of incoming.records||[]){const k=String(row[idKey]||`${row.name||''}|${row.mobile||''}`).toLowerCase();const old=map.get(k);if(old){for(const [field,val] of Object.entries(row)){if(val!==undefined&&val!==null&&String(val)!=='')old[field]=val}changed=true}else{local.push(row);changed=true}}
        d[key]=local;
      };
      merge('customers',customers,'customerId');merge('suppliers',suppliers,'supplierId');
      if(changed)saveStore(d);else syncEntities(d);
    }catch(e){console.warn('Entity backend load:',e.message)}
  }

  const oldSaveStore=window.saveStore;
  if(typeof oldSaveStore==='function'&&!window.__msmsBackendEntitySaveWrapped){
    window.__msmsBackendEntitySaveWrapped=true;
    window.saveStore=function(data){const result=oldSaveStore.apply(this,arguments);setTimeout(()=>syncEntities(data),20);return result};
  }

  /* Active Sessions: backend is authoritative; logged-out history Remove and logout are real actions. */
  function esc(v){return typeof escapeHtml==='function'?escapeHtml(v??''):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
  window.activeSessions=async function(){
    modal('Active Sessions','All devices currently signed in to this account and recent signed-out history.',`<div id="msms-backend-sessions" class="account-section"><div class="empty">Loading sessions…</div></div>`,'');
    const root=document.querySelector('#msms-backend-sessions');if(!root)return;
    try{
      const result=await request('/api/auth/sessions');const sessions=result.sessions||[];
      root.innerHTML=sessions.length?sessions.map(s=>{
        const active=!!s.active,current=!!s.current,id=String(s.id??'');
        const location=s.ip&&s.ip!=='Unknown'?`India · IP ${esc(s.ip)}`:'India';
        const time=active?`Logged in: ${esc(s.startedAt||'—')} · Last active: ${esc(s.lastSeen||'—')}`:`Logged in: ${esc(s.startedAt||'—')} · Logged out: ${esc(s.endedAt||'—')}`;
        return `<article class="msms-session-card" style="border:1px solid #d7e8e5;border-radius:14px;padding:14px;margin:10px 0;background:#fff"><div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><div><strong>${esc(s.device||'Unknown device')}${current?' · This device':''}</strong><small style="display:block;margin-top:4px">${esc(s.browser||'Unknown browser')} · ${esc(s.os||'Unknown OS')}</small></div><span class="status ${active?'okay':'warning'}">${active?'Active now':'Logged out'}</span></div><small style="display:block;margin-top:8px">📍 ${location}${s.timezone?' · '+esc(s.timezone):''}</small><small style="display:block;margin-top:5px">🕒 ${time}</small>${active?`<button type="button" class="more msms-backend-logout" data-id="${esc(id)}" style="margin-top:10px">${current?'Log out current session':'Log out this device'}</button>`:`<button type="button" class="more msms-backend-remove" data-id="${esc(id)}" style="margin-top:10px;color:#b42318;border-color:#efb3b3">Remove</button>`}</article>`;
      }).join(''):'<div class="empty">No active or previous sessions found.</div>';
      root.querySelectorAll('.msms-backend-logout').forEach(btn=>btn.onclick=async()=>{
        btn.disabled=true;try{const out=await request('/api/auth/sessions/logout',{method:'POST',body:JSON.stringify({sessionId:Number(btn.dataset.id)})});if(out.current){localStorage.removeItem('pragatiAuthToken');sessionStorage.removeItem('pragatiCloudSession');location.reload();return}window.notify?.('Device logged out');window.activeSessions()}catch(e){btn.disabled=false;window.notify?.(e.message)}});
      root.querySelectorAll('.msms-backend-remove').forEach(btn=>btn.onclick=async()=>{
        btn.disabled=true;try{await request(`/api/auth/session-history/${encodeURIComponent(btn.dataset.id)}`,{method:'DELETE'});window.notify?.('Logged-out session removed');window.activeSessions()}catch(e){btn.disabled=false;window.notify?.(e.message)}});
    }catch(e){root.innerHTML=`<div class="empty">${esc(e.message)}</div>`}
  };

  /* Security Questions: exact Create Account list, with backend recovery values restored. */
  const QUESTIONS=['What is your first school name?','What is your mother name?','What is your favourite/special person name?'];
  window.MSMS_CREATE_ACCOUNT_SECURITY_QUESTIONS=QUESTIONS.slice();
  window.securityQuestions=function(){
    const a=account(),q1=QUESTIONS.includes(a.securityQuestionOne)?a.securityQuestionOne:QUESTIONS[0],q2=QUESTIONS.includes(a.securityQuestionTwo)&&a.securityQuestionTwo!==q1?a.securityQuestionTwo:QUESTIONS[1];
    modal('Security Questions','Use the same three questions available during Create Account. Both saved answers are used for password recovery.',`<div class="account-section"><label>Question 1<select id="security-question-1">${QUESTIONS.map(q=>`<option value="${esc(q)}" ${q===q1?'selected':''}>${esc(q)}</option>`).join('')}</select></label><label>Answer<input id="security-answer-1" type="text" autocomplete="off" value="${esc(a.securityAnswerOne||'')}"></label><label>Question 2<select id="security-question-2">${QUESTIONS.map(q=>`<option value="${esc(q)}" ${q===q2?'selected':''}>${esc(q)}</option>`).join('')}</select></label><label>Answer<input id="security-answer-2" type="text" autocomplete="off" value="${esc(a.securityAnswerTwo||'')}"></label></div>`,'Save security questions');
    document.querySelector('#modal-save').onclick=async()=>{const one=document.querySelector('#security-question-1').value,two=document.querySelector('#security-question-2').value,a1=document.querySelector('#security-answer-1').value.trim(),a2=document.querySelector('#security-answer-2').value.trim();if(!a1||!a2){window.notify?.('Enter answers for both security questions');return}if(one===two){window.notify?.('Question 1 and Question 2 must be different');return}try{await request('/api/auth/security-questions',{method:'POST',body:JSON.stringify({questionOne:one,answerOne:a1,questionTwo:two,answerTwo:a2})});mergeAccount({securityQuestionOne:one,securityAnswerOne:a1.toLowerCase(),securityQuestionTwo:two,securityAnswerTwo:a2.toLowerCase()});document.querySelector('#account-modal').classList.add('hidden');window.notify?.('Security questions saved and connected to Forgot Password')}catch(e){window.notify?.(e.message)}};
  };

  /* Load durable data after authentication has been restored. */
  const oldStart=window.startApp;
  if(typeof oldStart==='function'&&!window.__msmsBackendStartWrapped){
    window.__msmsBackendStartWrapped=true;
    window.startApp=function(){const result=oldStart.apply(this,arguments);setTimeout(loadBusiness,250);setTimeout(loadEntities,450);return result};
  }
  setTimeout(loadBusiness,1000);setTimeout(loadEntities,1200);
})();
