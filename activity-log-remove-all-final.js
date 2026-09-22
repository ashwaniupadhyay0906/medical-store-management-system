/* Activity Log: add ONLY the requested Remove all control. */
(function(){
  'use strict';

  function activityKey(){
    try{
      if(typeof activityStorageKey==='function') return activityStorageKey();
    }catch(e){}
    try{
      return `pragatiMedicalActivity:${window.currentUser?.email||'guest'}`;
    }catch(e){
      return 'pragatiMedicalActivity:guest';
    }
  }

  function escapeHtml(value){
    try{
      if(typeof activityEsc==='function') return activityEsc(value);
    }catch(e){}
    return String(value??'').replace(/[&<>"']/g,function(ch){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch];
    });
  }

  function getEntries(){
    try{
      const raw=localStorage.getItem(activityKey());
      const parsed=raw?JSON.parse(raw):[];
      return Array.isArray(parsed)?parsed:[];
    }catch(e){
      return [];
    }
  }

  function renderActivityLog(){
    const list=getEntries();
    const body=`
      <div class="activity-toolbar" style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px">
        <span style="font-size:12px;color:#71858c">Activity history</span>
        <button type="button" id="msms-activity-remove-all" class="danger">Remove all</button>
      </div>
      <div class="account-section activity-list">
        ${list.length
          ? list.map(item=>`<div class="activity-item"><strong>${escapeHtml(item.name)} ${escapeHtml(item.action)}</strong><small>${escapeHtml(item.time)} · ${escapeHtml(item.device)} · ${escapeHtml(item.location)}</small></div>`).join('')
          : '<div class="empty">No activity history.</div>'}
      </div>`;

    if(typeof modal==='function'){
      modal('Activity Log','Only actions performed by this account are shown.',body,'');
    }

    const removeButton=document.getElementById('msms-activity-remove-all');
    if(removeButton){
      removeButton.onclick=function(event){
        event.preventDefault();
        event.stopPropagation();
        try{ localStorage.removeItem(activityKey()); }catch(e){}
        renderActivityLog();
      };
    }
  }

  /* Override the final active Activity Log renderer only. */
  window.openActivityLog=renderActivityLog;
})();
