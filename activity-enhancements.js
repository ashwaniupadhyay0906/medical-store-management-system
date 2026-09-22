function activityStorageKey(){return `pragatiMedicalActivity:${currentUser?.email||'guest'}`}
function activityEntries(){try{return JSON.parse(localStorage.getItem(activityStorageKey())||'[]')}catch{return []}}
function saveActivity(entries){localStorage.setItem(activityStorageKey(),JSON.stringify(entries.slice(0,50)))}
function logActivity(action){
  if(!currentUser||!currentUser.name)return;
  const entries=activityEntries();
  entries.unshift({name:currentUser.name,action,time:new Date().toLocaleString(),device:activityBrowserDevice(),location:'India'});
  saveActivity(entries);
}
function activityBrowserDevice(){
  const ua=navigator.userAgent||'';
  if(/iPhone/i.test(ua))return 'iPhone · '+activityBrowser();
  if(/iPad/i.test(ua))return 'iPad · '+activityBrowser();
  if(/Android/i.test(ua)&&/Mobile/i.test(ua))return 'Android phone · '+activityBrowser();
  if(/Android/i.test(ua))return 'Android tablet · '+activityBrowser();
  if(/Windows/i.test(ua))return 'Windows PC · '+activityBrowser();
  if(/Macintosh/i.test(ua))return 'Mac · '+activityBrowser();
  return 'Desktop · '+activityBrowser();
}
function activityBrowser(){
  const ua=navigator.userAgent||'';
  if(/Edg\//i.test(ua))return 'Edge';
  if(/OPR\//i.test(ua))return 'Opera';
  if(/Chrome\//i.test(ua)&&!/Edg\//i.test(ua))return 'Chrome';
  if(/Firefox\//i.test(ua))return 'Firefox';
  if(/Safari\//i.test(ua)&&!/Chrome\//i.test(ua))return 'Safari';
  return 'Browser';
}
function activityEsc(value){
  return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
function activityFormatDate(value){
  if(!value)return 'Unknown time';
  const d=new Date(String(value).replace(' ','T'));
  return Number.isNaN(d.getTime())?activityEsc(value):d.toLocaleString();
}
function activitySessionMarkup(session){
  const status=session.active?'Active now':(session.history?'Signed out':'Inactive');
  const statusClass=session.active?'okay':(session.history?'':'warning');
  const location=session.ip&&session.ip!=='Unknown'?`India · IP ${activityEsc(session.ip)}`:'India';
  const zone=session.timezone?` · ${activityEsc(session.timezone)}`:'';
  const timing=session.history
    ? `Logged in ${activityFormatDate(session.startedAt)} · Signed out ${activityFormatDate(session.endedAt)}`
    : `Logged in ${activityFormatDate(session.startedAt)} · Last active ${activityFormatDate(session.lastSeen)}`;
  const current=session.current?' · This device':'';
  const button=session.active?`<button type="button" class="session-logout-button" data-session-id="${activityEsc(session.id)}">${session.current?'Log out this device':'Log out from this device'}</button>`:(!session.active?`<button type="button" class="session-remove-button" data-remove-session-id="${activityEsc(session.id)}">Remove</button>`:'');
  return `<article class="session-card ${session.current?'current':''}">
    <div class="session-card-top"><div><strong>${activityEsc(session.device)}${current}</strong><small>${activityEsc(session.browser)} · ${activityEsc(session.os)}</small></div><span class="session-status ${statusClass}">${status}</span></div>
    <div class="session-card-meta"><span>📍 ${location}${zone}</span><span>🕒 ${timing}</span></div>${button}
  </article>`;
}
async function fetchAccountSessions(){
  const response=await fetch('/api/auth/sessions',{headers:{'Accept':'application/json'}});
  if(!response.ok)throw new Error('Session information is not available.');
  return (await response.json()).sessions||[];
}
function localSessionFallback(){
  return [{id:'local-current',name:currentUser?.name||'Current user',email:currentUser?.email||'',device:activityBrowserDevice(),browser:activityBrowser(),os:navigator.platform||'Unknown OS',ip:'Unknown',timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'',startedAt:new Date().toISOString(),lastSeen:new Date().toISOString(),active:true,current:true,history:false}];
}
async function openWhereLoggedIn(){
  modal('Where you are logged in','View current and previous login sessions for this account.',`<div class="session-list"><div class="session-loading">Loading logged-in devices…</div></div>`,'');
  const container=document.querySelector('.session-list');
  try{
    const dismissed=JSON.parse(localStorage.getItem(`pragatiDismissedSessions:${currentUser?.email||'guest'}`)||'[]');
    const sessions=(await fetchAccountSessions()).filter(s=>!dismissed.includes(String(s.id)));
    container.innerHTML=sessions.length?sessions.map(activitySessionMarkup).join(''):`<div class="session-empty">No login sessions found.</div>`;
  }catch(error){
    container.innerHTML=localSessionFallback().map(activitySessionMarkup).join('')+`<p class="session-note">Live multi-device tracking requires the MSMS database session service. This device is shown from the local session.</p>`;
  }
  container.querySelectorAll('.session-logout-button').forEach(button=>{
    button.onclick=async()=>{
      const sessionId=button.dataset.sessionId;
      button.disabled=true;
      try{
        const response=await fetch('/api/auth/sessions/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId})});
        const data=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(data.error||'Could not log out that device.');
        if(data.current){
          localStorage.removeItem('pragatiAuthToken');
          sessionStorage.removeItem('pragatiCloudSession');
          localStorage.removeItem('pragatiMedicalAccount');
          location.reload();
          return;
        }
        notify('That device has been logged out.');
        openWhereLoggedIn();
      }catch(error){button.disabled=false;notify(error.message)}
    };
  });
  container.querySelectorAll('.session-remove-button').forEach(button=>{
    button.onclick=async()=>{
      const id=String(button.dataset.removeSessionId||'');
      const key=`pragatiDismissedSessions:${currentUser?.email||'guest'}`;
      const list=JSON.parse(localStorage.getItem(key)||'[]');
      if(id&&!list.includes(id))list.push(id);
      localStorage.setItem(key,JSON.stringify(list.slice(-100)));
      notify('Signed-out session removed from history.');
      openWhereLoggedIn();
    };
  });
}
function openActivityLog(){
  const entries=activityEntries();
  const body=`<div class="activity-toolbar"><button id="where-logged-in" type="button" class="session-primary-button">Where you are logged in</button><span>See current devices and previous login sessions.</span></div>
  <div class="account-section activity-list">${entries.length?entries.map(item=>`<div class="activity-item"><strong>${activityEsc(item.name)} ${activityEsc(item.action)}</strong><small>${activityEsc(item.time)} · ${activityEsc(item.device)} · ${activityEsc(item.location)}</small></div>`).join(''):`<div class="activity-item"><strong>${activityEsc(currentUser?.name||'User')} logged in</strong><small>${new Date().toLocaleString()} · ${activityEsc(activityBrowserDevice())} · India</small></div>`}</div>`;
  modal('Activity Log','Only actions performed by this account are shown.',body,'');
  document.getElementById('where-logged-in').onclick=openWhereLoggedIn;
}
const originalActivityStart=startApp;
startApp=function(name){originalActivityStart(name);const entries=activityEntries();const latest=entries[0];if(!latest||latest.name!==currentUser.name||!latest.action.includes('logged in'))logActivity('logged in')};
const originalNotify=notify;
notify=function(message){if(currentUser&&currentUser.name&&!/^(Support option opened|Recovery options opened|Document list updated|Password mismatch|Current password|New password|Email or password|Please |Two-factor verification failed)/.test(message))logActivity(message.charAt(0).toLowerCase()+message.slice(1));originalNotify(message)};
$('#activity-log').onclick=openActivityLog;
