/* Final authenticated identity guard.
 * The logged-in MySQL user is the only source allowed to populate the administrator name.
 * app_state/localStorage are cache layers and may not replace name/email/role/shop.
 */
(function(){
  'use strict';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  let running=false;
  async function refreshIdentity(){
    if(running||!token())return;
    running=true;
    try{
      const r=await fetch('/api/profile',{headers:{Authorization:`Bearer ${token()}`},cache:'no-store'});
      if(!r.ok)return;
      const out=await r.json();
      const u=out&&out.user;
      if(!u||!u.name)return;
      window.__MSMS_AUTH_USER={...(window.__MSMS_AUTH_USER||{}),...u};
      if(typeof currentUser!=='undefined')Object.assign(currentUser,{...u,photo:u.profilePhoto||currentUser.photo||''});
      try{
        const a=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');
        localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...a,...u,photo:u.profilePhoto||''}));
      }catch(_){ }
      window.updateUserUI?.();
      window.MSMSProfileAvatar?.renderAll?.(true);
      window.renderAccountFooter?.();
    }catch(_){
      // Keep the already authenticated UI if the refresh is temporarily unavailable.
    }finally{running=false}
  }
  window.MSMSRefreshAuthoritativeIdentity=refreshIdentity;
  setTimeout(refreshIdentity,0);
  setTimeout(refreshIdentity,150);
  setTimeout(refreshIdentity,700);
  setTimeout(refreshIdentity,1800);
})();
