const searchableRecords=[
  ...medicines.map(medicine=>({type:'Medicine',title:medicine[0],detail:`Batch ${medicine[2]} · Stock ${medicine[8]} units · Expiry ${medicine[3]}`,page:'medicines'})),
  {type:'Customer',title:'Ramesh Kumar',detail:'Customer account · Recent purchase ₹1,248',page:'customers'},
  {type:'Customer',title:'Sunita Devi',detail:'Customer account · Credit balance available',page:'customers'},
  {type:'Customer',title:'Walk-in Customer',detail:'Customer billing profile',page:'customers'},
  {type:'Supplier',title:'Medico Pharma Distributors',detail:'Supplier contact · Purchase records',page:'suppliers'},
  {type:'Supplier',title:'HealthFirst Healthcare',detail:'Supplier contact · Transaction records',page:'suppliers'}
];
function renderSearchResults(query=''){const results=searchableRecords.filter(item=>`${item.type} ${item.title} ${item.detail}`.toLowerCase().includes(query.toLowerCase())).slice(0,12);const container=$('#global-search-results');container.innerHTML=results.length?results.map((item,index)=>`<button class="support-link search-result" data-index="${index}" style="text-align:left"><strong>${item.type}: ${item.title}</strong><small style="display:block;margin-top:4px">${item.detail}</small></button>`).join(''):'<p style="color:#7a9098">No medicine, customer or supplier found.</p>';document.querySelectorAll('.search-result').forEach(button=>button.onclick=()=>{const item=results[Number(button.dataset.index)];$('#account-modal').classList.add('hidden');openPage(item.page);notify(`${item.title} opened`)})}
function openGlobalSearch(){modal('Search','Search medicines, customers or suppliers.',`<div class="account-section"><label>Search<input id="global-search-input" autofocus placeholder="Type medicine, customer or supplier name"></label><div id="global-search-results" style="max-height:330px;overflow:auto"></div></div>`,'');const input=$('#global-search-input');input.oninput=()=>renderSearchResults(input.value);renderSearchResults();setTimeout(()=>input.focus(),0)}
const searchButton=document.querySelector('.header-actions .icon-btn:not(.notification)');
if(searchButton){searchButton.title='Search medicines, customers and suppliers';searchButton.onclick=openGlobalSearch}
const notificationButton=document.querySelector('.header-actions .notification');
if(notificationButton)notificationButton.title='View notifications';
function openNotificationInbox(){const alerts=notificationAlerts();modal('Notifications','New stock, expiry and business alerts.',`<div class="account-section">${alerts.length?alerts.map(alert=>`<div class="activity-item"><strong>${alert.type}</strong><small>${alert.message}</small></div>`).join(''):'<p>No new notifications.</p>'}<button id="open-notification-settings" class="secondary" style="margin-top:12px">Manage notification settings</button></div>`,'');$('#open-notification-settings').onclick=notificationCenter}
if(notificationButton)notificationButton.onclick=openNotificationInbox;
