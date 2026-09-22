
(function(){
  'use strict';

  function cleanupDuplicateSecuritySessionRows(){
    try{
      const modalRoot=document.querySelector('#account-modal');
      if(!modalRoot) return;
      const rows=[...modalRoot.querySelectorAll('.option-row')].filter(row=>{
        const strong=row.querySelector('strong');
        return strong && String(strong.textContent||'').trim().toLowerCase()==='active sessions';
      });
      if(rows.length<=1) return;

      // Keep the functional row containing the Review button / review-sessions id.
      let keep=rows.find(row=>row.querySelector('#review-sessions') || row.querySelector('button.more'));
      if(!keep) keep=rows[0];
      rows.forEach(row=>{ if(row!==keep) row.remove(); });
    }catch(_){}
  }

  if(typeof window.openSecurity==='function' && !window.__msmsSecuritySessionRowFix){
    window.__msmsSecuritySessionRowFix=true;
    const originalOpenSecurity=window.openSecurity;
    window.openSecurity=function(){
      const result=originalOpenSecurity.apply(this,arguments);
      setTimeout(cleanupDuplicateSecuritySessionRows,0);
      setTimeout(cleanupDuplicateSecuritySessionRows,50);
      setTimeout(cleanupDuplicateSecuritySessionRows,200);
      return result;
    };
  }

  // If another script re-renders the security modal after openSecurity(), clean it again.
  document.addEventListener('click',function(e){
    const target=e.target.closest?.('#security-password, #security, [data-security], .security-option');
    if(target) setTimeout(cleanupDuplicateSecuritySessionRows,100);
  },true);

  // Remove-all must remove only signed-out/history sessions. Never remove active/current sessions.
  // This handler is a safety net for the existing functional Remove all button.
  document.addEventListener('click',async function(e){
    const btn=e.target.closest?.('#remove-all-inactive');
    if(!btn || btn.dataset.sessionFinalGuard==='1') return;
    btn.dataset.sessionFinalGuard='1';
    e.preventDefault();
    e.stopImmediatePropagation();
    try{
      const response=await window.api('/api/auth/session-history',{method:'DELETE'});
      try{
        const account=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');
        const key='pragatiDismissedSessionFingerprints:'+(account.email||'guest');
        localStorage.setItem(key,JSON.stringify([]));
      }catch(_){}
      if(typeof window.notifySafe==='function') window.notifySafe('All logged-out sessions removed');
      else if(typeof window.notify==='function') window.notify('All logged-out sessions removed');
      if(typeof window.activeSessions==='function') window.activeSessions();
    }catch(err){
      btn.dataset.sessionFinalGuard='';
      if(typeof window.notifySafe==='function') window.notifySafe(err.message||'Unable to remove sessions');
      else if(typeof window.notify==='function') window.notify(err.message||'Unable to remove sessions');
    }
  },true);

  setTimeout(cleanupDuplicateSecuritySessionRows,300);
})();
