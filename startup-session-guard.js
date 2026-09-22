/* MSMS startup/session guard.  Kept separate from export code. */
(function(){
  'use strict';
  function account(){
    try { return JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'null'); }
    catch(e){ return null; }
  }
  function showApp(){
    var pub=document.getElementById('public-home'), auth=document.getElementById('auth'), app=document.getElementById('app');
    if(!pub||!auth||!app)return;
    pub.classList.add('hidden');
    auth.classList.add('hidden');
    app.classList.remove('hidden');
    document.documentElement.setAttribute('data-msms-auth','logged-in');
    if(typeof window.startApp==='function'){
      var a=account();
      if(!window.__msmsStartupStarted){
        window.__msmsStartupStarted=true;
        window.startApp(a&&a.name ? a.name : '');
      }
    }
  }
  function showPublic(){
    var pub=document.getElementById('public-home'), auth=document.getElementById('auth'), app=document.getElementById('app');
    if(!pub||!auth||!app)return;
    app.classList.add('hidden');
    auth.classList.add('hidden');
    pub.classList.remove('hidden');
    document.documentElement.setAttribute('data-msms-auth','logged-out');
    var chooser=document.getElementById('msmsExportChooser');
    if(chooser)chooser.remove();
  }
  function boot(){
    var token='';
    try{ token=localStorage.getItem('pragatiAuthToken')||''; }catch(e){}
    if(token){
      showApp();
    }else{
      showPublic();
    }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
