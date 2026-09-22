/* MSMS V6 — invalidate stale sessions instead of leaving the protected app shell
   visible and repeatedly generating 401 requests. */
(function(){
  'use strict';
  if(window.__MSMS_SESSION_FINAL_V6__) return;
  window.__MSMS_SESSION_FINAL_V6__=true;

  const token=()=>{
    try{return localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';}catch{return '';}
  };
  const clearSession=()=>{
    try{
      localStorage.removeItem('pragatiAuthToken');
      sessionStorage.removeItem('pragatiCloudSession');
      localStorage.removeItem('pragatiMedicalAccount');
    }catch{}
  };
  let redirecting=false;
  function returnToPublic(){
    if(redirecting)return;
    redirecting=true;
    clearSession();
    try{
      document.documentElement.setAttribute('data-msms-auth','logged-out');
      const app=document.getElementById('app');
      const auth=document.getElementById('auth');
      const pub=document.getElementById('public-home');
      if(app)app.classList.add('hidden');
      if(auth)auth.classList.add('hidden');
      if(pub)pub.classList.remove('hidden');
      window.scrollTo(0,0);
    }catch{}
    setTimeout(()=>{redirecting=false;},1000);
  }

  const protectedPath=/^\/api\/(?:profile(?:\?|$)|profile-photo(?:\/|\?|$)|notifications(?:\/|\?|$)|dashboard-summary(?:\?|$)|inventory(?:\/|\?|$)|staff(?:\/|\?|$)|auth\/sessions(?:\/|\?|$)|auth\/security(?:\/|\?|$))/;
  const native=window.fetch.bind(window);
  window.fetch=function(input,init){
    return native(input,init).then(response=>{
      try{
        const raw=typeof input==='string'?input:(input&&input.url)||'';
        const url=new URL(raw,location.origin);
        if(response.status===401 && protectedPath.test(url.pathname+url.search) && token()){
          returnToPublic();
        }
      }catch{}
      return response;
    });
  };
})();
