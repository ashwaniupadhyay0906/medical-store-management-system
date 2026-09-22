/* Durable profile-photo guard: database is the source of truth for the uploaded photo. */
(function(){
  'use strict';
  const accountKey='pragatiMedicalAccount';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const headers=()=>{const t=token();return t?{Authorization:`Bearer ${t}`}:{} };
  const read=()=>{try{return JSON.parse(localStorage.getItem(accountKey)||'{}')}catch{return {}}};
  const write=a=>{try{localStorage.setItem(accountKey,JSON.stringify(a))}catch{}};
  async function restore(){
    const app=document.getElementById('app');
    if(location.protocol==='file:'||!app||app.classList.contains('hidden')||!token()||typeof currentUser==='undefined')return;
    try{
      const r=await fetch('/api/profile',{headers:headers()});
      if(!r.ok)return;
      const user=(await r.json()).user;
      if(!user)return;
      const dbPhoto=String(user.profilePhoto||'').trim();
      const account=read();
      const merged={...account,...user};
      if(dbPhoto) merged.photo=dbPhoto;
      else merged.photo='';
      currentUser={...currentUser,...merged};
      write(currentUser);
      if(typeof updateUserUI==='function')updateUserUI();
      if(typeof renderAccountFooter==='function')renderAccountFooter();
    }catch(error){console.warn('Durable profile restore skipped:',error.message)}
  }
  function schedule(){setTimeout(restore,80);setTimeout(restore,700);setTimeout(restore,1800)}
  const oldStart=window.startApp;
  if(typeof oldStart==='function'&&!window.__durableProfileStartWrapped){
    window.__durableProfileStartWrapped=true;
    window.startApp=function(){const result=oldStart.apply(this,arguments);schedule();return result};
  }else schedule();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)restore()});
  window.restoreDurableProfilePhoto=restore;
})();
