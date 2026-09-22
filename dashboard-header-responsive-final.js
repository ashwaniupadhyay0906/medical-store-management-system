/* Final dashboard header synchronization. Presentation only; existing actions remain intact. */
(function(){
  function sync(){
    try{
      if(!window.currentUser)return;
      const title=document.getElementById('page-title');
      const name=String(currentUser.name||'Administrator').trim();
      if(title && (document.getElementById('content')?.dataset.page==='dashboard' || document.getElementById('app') && !document.getElementById('app').classList.contains('hidden'))){
        title.textContent=`${typeof timeGreeting==='function'?timeGreeting():'Welcome'}, ${name} 👋`;
      }
      const shop=String(currentUser.shop||'Pragati Medical Store').trim();
      const welcome=document.querySelector('.dashboard-welcome strong');
      if(welcome) welcome.textContent=`Welcome to ${shop}`;
    }catch(e){}
  }
  document.addEventListener('DOMContentLoaded',()=>setTimeout(sync,80));
  window.addEventListener('resize',()=>setTimeout(sync,0),{passive:true});
  setInterval(sync,1500);
})();
