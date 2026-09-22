/* MSMS public landing shell guard - final.
 * Opening DevTools, resizing the viewport, focus/blur and browser UI changes
 * must never switch an unauthenticated visitor to the login screen.
 * Authentication is opened only through an explicit showPublicAuth() call.
 */
(function(){
  'use strict';
  const PUBLIC='#public-home', AUTH='#auth', APP='#app';
  const INTENT='__MSMS_PUBLIC_AUTH_INTENT__';
  let explicitAuthUntil=0;
  let booting=true;

  const el=s=>document.querySelector(s);
  const authenticatedShell=()=>{
    const app=el(APP);
    return !!(app && !app.classList.contains('hidden'));
  };

  function showPublic(){
    const pub=el(PUBLIC), auth=el(AUTH), app=el(APP);
    if(!pub||!auth||!app)return;
    app.classList.add('hidden');
    auth.classList.add('hidden');
    auth.classList.remove('create-mode');
    pub.classList.remove('hidden');
    document.documentElement.setAttribute('data-msms-public-shell','public');
  }

  function clearIntent(){
    window[INTENT]='';
    explicitAuthUntil=0;
  }

  function markAuthIntent(mode){
    window[INTENT]=mode==='create'?'create':'login';
    explicitAuthUntil=Date.now()+15000;
    document.documentElement.setAttribute('data-msms-public-shell','auth-intent');
  }

  function authIntentActive(){
    return !!window[INTENT] && Date.now()<explicitAuthUntil;
  }

  function wrapAuthFunctions(){
    const originalAuth=window.showPublicAuth;
    if(typeof originalAuth==='function' && !originalAuth.__msmsFinalStableWrapped){
      const wrapped=function(mode){
        markAuthIntent(mode);
        return originalAuth.apply(this,arguments);
      };
      wrapped.__msmsFinalStableWrapped=true;
      window.showPublicAuth=wrapped;
    }

    const originalHome=window.showPublicHome;
    if(typeof originalHome==='function' && !originalHome.__msmsFinalStableWrapped){
      const wrapped=function(){
        clearIntent();
        const result=originalHome.apply(this,arguments);
        setTimeout(showPublic,0);
        return result;
      };
      wrapped.__msmsFinalStableWrapped=true;
      window.showPublicHome=wrapped;
    }
  }

  function enforce(){
    wrapAuthFunctions();
    // A stored token alone is not permission to replace the public landing page.
    // Only an already-visible authenticated app shell is treated as logged in.
    if(authenticatedShell()){
      booting=false;
      return;
    }
    if(authIntentActive()){
      booting=false;
      return;
    }
    // No authenticated session and no explicit auth action: public landing is
    // the only valid shell. This deliberately runs on focus/resize/visibility
    // changes because DevTools changes the viewport/focus.
    showPublic();
    booting=false;
  }

  function installExplicitClickGuard(){
    document.addEventListener('click',event=>{
      const button=event.target.closest?.('[onclick*="showPublicAuth"], #show-login, #show-create');
      if(!button)return;
      if(button.matches('#show-login')) markAuthIntent('login');
      else if(button.matches('#show-create')) markAuthIntent('create');
      else {
        const raw=button.getAttribute('onclick')||'';
        markAuthIntent(/showPublicAuth\(['"]create['"]\)/.test(raw)?'create':'login');
      }
    },true);
  }

  function boot(){
    // A reload is a new navigation context. Never inherit a previous auth-intent
    // from another page. The actual click handler below creates a fresh intent.
    window[INTENT]='';
    explicitAuthUntil=0;
    installExplicitClickGuard();
    wrapAuthFunctions();
    enforce();

    window.addEventListener('focus',()=>setTimeout(enforce,0),{passive:true});
    window.addEventListener('resize',()=>setTimeout(enforce,0),{passive:true});
    window.addEventListener('pageshow',()=>setTimeout(enforce,0),{passive:true});
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden)setTimeout(enforce,0);
    });

    // Do not depend on MutationObserver: the project has a global observer
    // compatibility layer which intentionally strips attribute observation.
    setInterval(()=>{
      if(!document.hidden)enforce();
    },350);
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
