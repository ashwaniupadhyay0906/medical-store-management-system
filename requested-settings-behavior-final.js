/* User-requested settings navigation + activity history repair.
   Only changes modal navigation/button behavior; does not alter layout. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const modalEl=()=>$('#account-modal');
  const title=()=>($('#account-modal h2')?.textContent||'').trim();
  const adminBack=()=>{
    modalEl()?.classList.add('hidden');
    $('#profile-menu')?.classList.remove('hidden');
  };
  const dashboardBack=()=>{
    modalEl()?.classList.add('hidden');
    $('#profile-menu')?.classList.add('hidden');
    try{if(typeof window.openPage==='function')window.openPage('dashboard')}catch{}
  };

  /* Run the existing save handler exactly once, then route back to Administrator.
     Capture phase prevents older competing handlers from firing a second time. */
  async function runExistingSave(button){
    const fn=button?.onclick;
    if(typeof fn!=='function')return false;
    try{
      const result=fn.call(button,{preventDefault(){},stopPropagation(){},stopImmediatePropagation(){}});
      if(result&&typeof result.then==='function')await result;
      return true;
    }catch(error){
      console.error('Settings save failed:',error);
      return false;
    }
  }

  document.addEventListener('click',async function(event){
    const button=event.target.closest?.('#modal-save');
    if(!button||!modalEl()||modalEl().classList.contains('hidden'))return;
    const current=title();
    const isProfile=current==='Shop & User Profile';
    const isBusiness=current==='Business Settings';
    const isNotifications=current==='Notifications';
    const isDocuments=current==='Documents & Verification';
    if(!(isProfile||isBusiness||isNotifications||isDocuments))return;

    event.preventDefault();
    event.stopImmediatePropagation();

    /* Profile validation must still block navigation when required owner name is empty. */
    if(isProfile&&$('#owner-full-name')&&!$('#owner-full-name').value.trim()){
      try{window.notify?.('Owner name is required')}catch{}
      return;
    }

    const handled=await runExistingSave(button);
    if(handled){
      /* Do not wait for background persistence/network queues. */
      adminBack();
    }
  },true);

  /* Cancel keeps the existing requested behavior: close and return to Dashboard. */
  document.addEventListener('click',function(event){
    const button=event.target.closest?.('#modal-cancel');
    if(!button||!modalEl()||modalEl().classList.contains('hidden'))return;
    const current=title();
    if(['Shop & User Profile','Business Settings','Notifications','Documents & Verification'].includes(current)){
      event.preventDefault();
      event.stopImmediatePropagation();
      dashboardBack();
    }
  },true);

  /* Documents & Verification has a Close button rendered as #modal-save. The rule above
     handles it; this also protects programmatic clicks that bypass the normal target. */
  window.__msmsRequestedSettingsRepair={adminBack,dashboardBack};

  /* Activity Log: authoritative Remove all control and storage cleanup. */
  function activityKey(){
    try{return typeof activityStorageKey==='function'?activityStorageKey():`pragatiMedicalActivity:${window.currentUser?.email||'guest'}`}
    catch{return `pragatiMedicalActivity:${window.currentUser?.email||'guest'}`}
  }
  function esc(value){
    try{if(typeof activityEsc==='function')return activityEsc(value)}catch{}
    return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function entries(){try{return JSON.parse(localStorage.getItem(activityKey())||'[]')}catch{return []}}
  function renderActivity(){
    const list=entries();
    const body=`<div class="activity-toolbar" style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px"><span style="font-size:12px;color:#71858c">Activity history</span><button type="button" id="msms-remove-all-activity" class="danger">Remove all</button></div><div class="account-section activity-list">${list.length?list.map(item=>`<div class="activity-item"><strong>${esc(item.name)} ${esc(item.action)}</strong><small>${esc(item.time)} · ${esc(item.device)} · ${esc(item.location)}</small></div>`).join(''):'<div class="empty">No activity history.</div>'}</div>`;
    modal('Activity Log','Only actions performed by this account are shown.',body,'');
    $('#msms-remove-all-activity').onclick=()=>{
      try{localStorage.removeItem(activityKey())}catch{}
      try{window.notify?.('All activity history removed')}catch{}
      renderActivity();
    };
  }
  window.openActivityLog=renderActivity;
  document.addEventListener('click',function(event){
    const button=event.target.closest?.('#activity-log');
    if(!button)return;
    event.preventDefault();
    event.stopImmediatePropagation();
    renderActivity();
  },true);
})();
