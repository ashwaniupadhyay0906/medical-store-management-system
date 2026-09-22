/* Persistent login + restore the authenticated dashboard after tab/browser reopen. */
(function(){
  const tokenKey='pragatiAuthToken';
  async function restore(){
    const token=localStorage.getItem(tokenKey);
    if(!token)return;
    try{
      const response=await fetch('/api/auth/me',{headers:{Authorization:`Bearer ${token}`}});
      if(!response.ok){
        if(response.status===401){
          localStorage.removeItem(tokenKey);
          localStorage.removeItem('pragatiMedicalAccount');
        }
        return;
      }
      const data=await response.json();
      const user=data.user||{};
      const account=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');
      localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...account,...user,cloudAccount:true}));
      if(typeof startApp==='function') startApp(user.name||account.name||'');
      setTimeout(()=>window.loadPersistentProfileAssets?.(),50);
    }catch(e){
      // Keep the local persistent token while the server is temporarily unavailable.
    }
  }
  document.addEventListener('DOMContentLoaded',()=>setTimeout(restore,120));
})();
