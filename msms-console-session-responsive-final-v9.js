/* MSMS V9 — protected-request preflight + mobile card authority.
   Prevents stale-session 401s from reaching protected GET endpoints and keeps
   the authenticated shell/data calls synchronized without changing UI logic. */
(function(){
  'use strict';
  if(window.__MSMS_V9_SESSION_RESPONSIVE__) return;
  window.__MSMS_V9_SESSION_RESPONSIVE__=true;

  const rawToken=()=>{
    try{return localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';}catch{return '';}
  };
  const protectedGet=/^\/api\/(?!auth\/(?:login|register|session-status|me|reset-password|recovery-question|reset-with-security-answer)|database-health|email-otp\/|phone-otp\/)/i;
  let validToken='';
  let validUntil=0;
  let checking=null;

  function emptyFor(path){
    let body={};
    if(/dashboard-summary/i.test(path)) body={cards:{},salesOverview:[],todayReturns:[],recentTransactions:[],stockAlerts:[],expiryAlerts:[],range:'week'};
    else if(/inventory/i.test(path)) body={summary:{},medicines:[],records:[]};
    else if(/notifications/i.test(path)) body={notifications:[],unreadCount:0,readIds:[]};
    else if(/profile(?:$|\?)/i.test(path)) body={user:null};
    else if(/staff/i.test(path)) body={staff:[]};
    return new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json','X-MSМS-Session-Guard':'invalid-session'}});
  }

  function showPublic(){
    try{
      localStorage.removeItem('pragatiAuthToken');
      sessionStorage.removeItem('pragatiCloudSession');
      localStorage.removeItem('pragatiMedicalAccount');
    }catch{}
    try{
      document.documentElement.setAttribute('data-msms-auth','logged-out');
      document.getElementById('app')?.classList.add('hidden');
      document.getElementById('auth')?.classList.add('hidden');
      document.getElementById('public-home')?.classList.remove('hidden');
    }catch{}
    validToken='';validUntil=0;
  }

  async function validateToken(token){
    if(!token) return false;
    const now=Date.now();
    if(token===validToken && now<validUntil) return true;
    if(checking) return checking;
    checking=(async()=>{
      try{
        const response=await window.fetch('/api/auth/session-status',{
          method:'GET',
          headers:{Authorization:`Bearer ${token}`,Accept:'application/json'},
          cache:'no-store'
        });
        const data=await response.json().catch(()=>({}));
        if(response.ok && data.authenticated===true){
          validToken=token;
          validUntil=Date.now()+30000;
          return true;
        }
        showPublic();
        return false;
      }catch{
        // If the server is temporarily unavailable, do not create a second
        // misleading auth error. Let the original request decide its outcome.
        return null;
      }finally{checking=null;}
    })();
    return checking;
  }

  const native=window.fetch.bind(window);
  window.fetch=async function(input,init){
    let url='',method='GET';
    try{
      url=typeof input==='string'?input:(input&&input.url)||'';
      method=String(init?.method||(input&&input.method)||'GET').toUpperCase();
    }catch{}
    let path='';
    try{const u=new URL(url,location.origin);path=u.pathname+u.search;}catch{path=String(url||'');}
    if(method==='GET' && protectedGet.test(path)){
      const token=rawToken();
      if(!token){
        // Public/auth screens must not issue protected GET requests.
        const app=document.getElementById('app');
        const publicHome=document.getElementById('public-home');
        if(app?.classList.contains('hidden') || !publicHome || !publicHome.classList.contains('hidden')) return emptyFor(path);
      }else{
        const ok=await validateToken(token);
        if(ok===false) return emptyFor(path);
      }
    }
    const response=await native(input,init);
    if(response.status===401 && method==='GET' && protectedGet.test(path)){
      validToken='';validUntil=0;
      showPublic();
      return emptyFor(path);
    }
    return response;
  };
})();
