/* MSMS FINAL SHELL AUTHORITY
 * Exactly one public/auth/app shell may be visible at a time.
 * Public landing is the default for unauthenticated visitors. Opening DevTools,
 * resize/focus/visibility changes must never reveal the auth shell.
 * Login/Create Account are opened only by an explicit user click.
 */
(function(){
  'use strict';
  const AUTH='#auth', PUBLIC='#public-home', APP='#app';
  let explicitUntil=0;
  let explicitMode='';

  const q=s=>document.querySelector(s);
  const hidden=el=>el && el.classList.contains('hidden');
  const token=()=>{
    try{return localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';}catch(_){return ''}
  };

  function setShell(mode){
    const auth=q(AUTH), pub=q(PUBLIC), app=q(APP);
    if(!auth||!pub||!app)return;
    if(mode==='app'){
      auth.classList.add('hidden');
      pub.classList.add('hidden');
      app.classList.remove('hidden');
      document.documentElement.setAttribute('data-msms-shell','app');
    }else if(mode==='auth'){
      app.classList.add('hidden');
      pub.classList.add('hidden');
      auth.classList.remove('hidden');
      document.documentElement.setAttribute('data-msms-shell','auth');
    }else{
      app.classList.add('hidden');
      auth.classList.add('hidden');
      pub.classList.remove('hidden');
      document.documentElement.setAttribute('data-msms-shell','public');
    }
  }

  function markExplicit(mode){
    explicitMode=mode==='create'?'create':'login';
    explicitUntil=Date.now()+30000;
    document.documentElement.setAttribute('data-msms-shell-intent',explicitMode);
  }

  function explicitActive(){return explicitMode && Date.now()<explicitUntil;}

  function enforce(){
    const auth=q(AUTH), pub=q(PUBLIC), app=q(APP);
    if(!auth||!pub||!app)return;

    // An already visible dashboard is authoritative.
    if(!hidden(app)){
      explicitMode=''; explicitUntil=0;
      setShell('app');
      return;
    }

    // An explicit click is the only reason an unauthenticated auth screen may show.
    if(explicitActive()){
      setShell('auth');
      const create=explicitMode==='create';
      q('#login-form')?.classList.toggle('hidden',create);
      q('#create-form')?.classList.toggle('hidden',!create);
      auth.classList.toggle('create-mode',create);
      return;
    }

    // If auth is visible without a live explicit click, it is a stale/legacy shell.
    // Always restore the public landing page.
    setShell('public');
  }

  function bindClicks(){
    document.addEventListener('click',function(e){
      const target=e.target?.closest?.('button,a');
      if(!target)return;
      const inline=target.getAttribute('onclick')||'';
      if(target.id==='show-login' || /showPublicAuth\(['"]login['"]\)/.test(inline)){
        markExplicit('login');
        setTimeout(enforce,0);
        return;
      }
      if(target.id==='show-create' || /showPublicAuth\(['"]create['"]\)/.test(inline)){
        markExplicit('create');
        setTimeout(enforce,0);
        return;
      }
      if(target.matches('.auth-brand-home,.create-home,[onclick*="showPublicHome"]')){
        explicitMode=''; explicitUntil=0;
        setShell('public');
      }
    },true);
  }

  function boot(){
    bindClicks();
    // Do not use the presence of a token alone here. The startup session guard is
    // responsible for restoring a valid authenticated dashboard.
    if(!q(APP) || hidden(q(APP))){
      explicitMode=''; explicitUntil=0;
      setShell('public');
    }
    enforce();
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)setTimeout(enforce,0);});
    window.addEventListener('focus',()=>setTimeout(enforce,0),{passive:true});
    window.addEventListener('resize',()=>setTimeout(enforce,0),{passive:true});
    window.addEventListener('pageshow',()=>setTimeout(enforce,0),{passive:true});
    setInterval(enforce,500);
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
