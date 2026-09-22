/* Final profile-avatar + login hardening. UI is unchanged; only runtime safety is added. */
(function(){
  'use strict';

  function safeEl(selector){
    try{return document.querySelector(selector)}catch(_){return null}
  }

  function safeStartApp(){
    const original=window.__MSMS_ORIGINAL_START_APP;
    if(typeof original!=='function')return;
    const args=arguments;
    try{ original.apply(this,args); }
    catch(error){
      console.error('MSMS startApp recovered from UI initialization error:',error);
      // A profile/avatar or optional UI enhancer must never prevent the authenticated
      // application shell from becoming visible.
      safeEl('#auth')?.classList.add('hidden');
      safeEl('#public-home')?.classList.add('hidden');
      safeEl('#app')?.classList.remove('hidden');
      try{window.MSMSProfileAvatar?.renderAll(true)}catch(_){ }
      try{window.renderAccountFooter?.()}catch(_){ }
      try{window.render?.('dashboard')}catch(_){ }
    }
  }

  // Preserve the complete existing startApp chain, but prevent an optional UI module
  // from making the real login look like a failed authentication.
  if(typeof window.startApp==='function'&&!window.startApp.__msmsLoginHardening){
    window.__MSMS_ORIGINAL_START_APP=window.startApp;
    const wrapped=function(){return safeStartApp.apply(this,arguments)};
    wrapped.__msmsLoginHardening=true;
    window.startApp=wrapped;
  }

  // Make the legacy auth error helper safe when an optional auth node is absent.
  if(typeof window.showAuthError==='function'&&!window.showAuthError.__msmsSafe){
    const old=window.showAuthError;
    const wrapped=function(id,message){
      const node=safeEl('#'+id);
      if(node){node.textContent=String(message||'');node.classList.remove('hidden');return;}
      console.error(String(message||'Authentication error'));
      return old.apply(this,arguments);
    };
    wrapped.__msmsSafe=true;
    window.showAuthError=wrapped;
  }

  // Keep the avatar authority synchronized after every successful authenticated start.
  const refresh=()=>{try{window.MSMSProfileAvatar?.renderAll(true)}catch(_){ }};
  setTimeout(refresh,0);
  setTimeout(refresh,250);
  setTimeout(refresh,1000);
})();
