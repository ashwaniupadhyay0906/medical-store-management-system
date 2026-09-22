/* MSMS public-page protected-request guard
   Prevent protected API calls from firing while the visitor is on public/auth screens.
   This avoids noisy 401/404 console errors without changing authenticated behavior. */
(function(){
  'use strict';
  if(window.__MSMS_PUBLIC_NETWORK_GUARD__) return;
  window.__MSMS_PUBLIC_NETWORK_GUARD__ = true;

  const nativeFetch = window.fetch.bind(window);
  const token = () => localStorage.getItem('pragatiAuthToken') || sessionStorage.getItem('pragatiCloudSession') || '';
  const protectedPaths = [
    /^\/api\/profile(?:\?|$)/,
    /^\/api\/profile-photo(?:\?|$)/,
    /^\/api\/notifications(?:\/|\?|$)/,
    /^\/api\/dashboard-summary(?:\?|$)/,
    /^\/api\/inventory(?:\/|\?|$)/,
    /^\/api\/staff(?:\/|\?|$)/,
    /^\/api\/auth\/sessions(?:\/|\?|$)/,
    /^\/api\/auth\/security(?:\/|\?|$)/
  ];

  function isProtected(input){
    let raw='';
    try{ raw = typeof input === 'string' ? input : (input && input.url) || ''; }catch{}
    let path='';
    try{ path = new URL(raw, location.origin).pathname + (new URL(raw, location.origin).search || ''); }
    catch{ path=String(raw||''); }
    return protectedPaths.some(re=>re.test(path));
  }

  function isPublicOrAuth(){
    const app=document.getElementById('app');
    const publicHome=document.getElementById('public-home');
    const auth=document.getElementById('auth');
    const appVisible=!!app && !app.classList.contains('hidden');
    const publicVisible=!!publicHome && !publicHome.classList.contains('hidden');
    const authVisible=!!auth && !auth.classList.contains('hidden');
    return !appVisible || publicVisible || authVisible;
  }

  function emptyResponse(path){
    let body={};
    if(/\/notifications(?:\/|\?|$)/.test(path)) body={notifications:[]};
    else if(/\/inventory(?:\/|\?|$)/.test(path)) body={summary:{},medicines:[],records:[]};
    else if(/dashboard-summary/.test(path)) body={cards:{},salesOverview:[],stockAlerts:[],expiryAlerts:[],recentTransactions:[]};
    else if(/\/profile(?:\?|$)/.test(path)) body={user:null};
    return new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}});
  }

  window.fetch = function(input, init){
    if(!token() && isProtected(input) && isPublicOrAuth()){
      let raw=''; try{raw=typeof input==='string'?input:(input&&input.url)||'';}catch{}
      return Promise.resolve(emptyResponse(raw));
    }
    return nativeFetch(input, init);
  };
})();
