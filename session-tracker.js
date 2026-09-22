/* Cross-device login/session tracker for MSMS. */
(function(){
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const timezone=()=>{try{return Intl.DateTimeFormat().resolvedOptions().timeZone||''}catch{return ''}};
  let heartbeatTimer=null;
  async function heartbeat(){
    const activeToken=token();
    if(!activeToken)return;
    try{
      const response=await fetch('/api/auth/session-heartbeat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({timezone:timezone()})});
      if(response.status===401){
        localStorage.removeItem('pragatiAuthToken');
        sessionStorage.removeItem('pragatiCloudSession');
        localStorage.removeItem('pragatiMedicalAccount');
        if(location.pathname!=='/'||document.getElementById('app')&&!document.getElementById('app').classList.contains('hidden')) location.reload();
      }
    }catch(error){/* Offline/local mode: keep the local session working. */}
  }
  function startHeartbeat(){
    clearInterval(heartbeatTimer);
    heartbeat();
    heartbeatTimer=setInterval(heartbeat,30000);
  }
  window.refreshSessionHeartbeat=heartbeat;
  window.addEventListener('focus',heartbeat);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)heartbeat()});
  if(token())startHeartbeat();
  const originalStart=window.startApp;
  if(typeof originalStart==='function'){
    window.startApp=function(name){const result=originalStart.apply(this,arguments);startHeartbeat();return result};
  }
})();
