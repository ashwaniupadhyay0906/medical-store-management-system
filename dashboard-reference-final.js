/* MSMS final dashboard reference layout.
   Keeps existing dashboard workflows/data and only replaces the presentation. */
(function(){
  const legacyDashboard = typeof window.dashboard === 'function' ? window.dashboard : null;
  const esc = value => (typeof escapeHtml === 'function' ? escapeHtml(String(value ?? '')) : String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])));
  const moneySafe = value => typeof money === 'function' ? money(value) : `₹${Number(value||0).toLocaleString('en-IN')}`;
  const profilePlaceholderSvg = () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" role="img" aria-label="Default profile"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1677e8"/><stop offset="1" stop-color="#0b55bd"/></linearGradient></defs><rect width="256" height="256" rx="128" fill="#f3f8ff"/><circle cx="128" cy="128" r="108" fill="url(#g)"/><circle cx="128" cy="92" r="37" fill="#fff"/><path d="M62 198c8-38 34-59 66-59s58 21 66 59c2 10-5 17-15 17H77c-10 0-17-7-15-17Z" fill="#fff"/><path d="M64 194c12-29 34-45 64-45s52 16 64 45" fill="none" stroke="#dceaff" stroke-width="7" stroke-linecap="round"/></svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  };
  const defaultProfileData = profilePlaceholderSvg();
  window.msmsDefaultProfileData = defaultProfileData;

  function uploadedPhoto(){
    const p = String(currentUser?.photo || '');
    return p && !/default-profile-avatar|ashwani-profile\.jpg/i.test(p) ? p : '';
  }
  function profileImageHtml(cls=''){
    const photo = uploadedPhoto();
    return photo ? `<img class="${cls}" src="${esc(photo)}" alt="Profile photo">` : `<img class="${cls}" src="${defaultProfileData}" alt="Default profile icon">`;
  }
  function dashboardProfileMenu(){
    return `<div class="dashboard-profile-popover hidden" id="dashboard-profile-popover">
      <button onclick="completeProfile();closeDashboardProfileMenu()">👤 <span>Shop & User Profile</span></button>
      <button onclick="businessSettings();closeDashboardProfileMenu()">⚙ <span>Business Settings</span></button>
      <button onclick="completeSecurity();closeDashboardProfileMenu()">🔐 <span>Security & Password</span></button>
      <button onclick="activityView();closeDashboardProfileMenu()">◷ <span>Activity Log</span></button>
      <button onclick="notificationSettings();closeDashboardProfileMenu()">🔔 <span>Notifications</span></button>
      <button onclick="documentView();closeDashboardProfileMenu()">📄 <span>Documents & Verification</span></button>
      <button onclick="supportHome ? (supportHome(),closeDashboardProfileMenu()) : (supportView(),closeDashboardProfileMenu())">❓ <span>Help & Support</span></button>
    </div>`;
  }
  window.msmsLegacyDashboard = legacyDashboard;
  window.closeDashboardProfileMenu=function(){document.getElementById('dashboard-profile-popover')?.classList.add('hidden')};
  window.toggleDashboardProfileMenu=function(e){e?.stopPropagation();document.getElementById('dashboard-profile-popover')?.classList.toggle('hidden')};
  document.addEventListener('click',e=>{if(!e.target.closest('.dashboard-profile-card'))window.closeDashboardProfileMenu()});

  function dashboardReference(){
    if(window.innerWidth >= 1025 && legacyDashboard){ return legacyDashboard(); }
    const data=storeData();
    const sales=data.sales||[];
    const purchases=data.purchases||[];
    const returns=data.returns||[];
    const medicinesData=data.medicines||[];
    const todayKey=new Date().toLocaleDateString('en-CA');
    const todaySales=sales.filter(s=>String(s.date||'').slice(0,10)===todayKey || (!s.date && true));
    const todayReturns=returns.filter(r=>String(r.date||'').slice(0,10)===todayKey);
    const gross=todaySales.reduce((sum,s)=>sum+Number(s.amount||0),0);
    const returned=todayReturns.reduce((sum,r)=>sum+Number(r.amount||r.total||0),0);
    const net=Math.max(0,gross-returned);
    const stockValue=medicinesData.reduce((sum,m)=>sum+Number(m.qty||0)*Number(m.price||0),0);
    const outstanding=Number(data.outstanding||0);
    const displayName=esc(currentUser?.name||'Administrator');
    const shop=esc(currentUser?.shop||'Pragati Medical Store');
    const details=[
      ['Shop Name',shop],['Owner / Proprietor',displayName],['Drug Licence No.',esc(currentUser?.license||'Not provided')],['GSTIN',esc(currentUser?.gstin||'Not provided')],
      ['Contact Number',esc(currentUser?.mobile||'Not provided')],['Email',esc(currentUser?.email||'Not provided')],['Address',esc(currentUser?.address||'Not provided')],
      ['Opening & Closing Time',esc(currentUser?.hours||'09:00 AM - 10:00 PM')],['Weekly Holiday',esc(currentUser?.holiday||'Sunday')],['Registration No.',esc(currentUser?.pharmacyReg||'Not provided')]
    ];
    const infoTop=details.slice(0,6), infoBottom=details.slice(6);
    const stockItems=medicinesData.length?medicinesData.slice(0,4).map(m=>`<div class="dashboard-stock-row"><span class="dashboard-stock-icon">✚</span><span><strong>${esc(m.name)}</strong><small>${Number(m.qty||0).toLocaleString('en-IN')} units available</small></span><b><span class="status ${Number(m.qty||0)<=Number(currentUser?.lowStock||100)?'danger':'okay'}">${Number(m.qty||0)<=Number(currentUser?.lowStock||100)?'Low stock':'Healthy'}</span></b></div>`).join(''):`<div class="dashboard-empty-alert"><span class="dashboard-stock-icon">▣</span><span>No medicine stock available.</span></div>`;
    const quick=(label,icon,handler)=>`<button class="dashboard-quick-action" onclick="${handler}"><span>${icon}</span><strong>${label}</strong></button>`;
    return `<div class="dashboard-page">
      <div class="dashboard-welcome"><div><strong>Welcome to ${shop}</strong><small>Live sales, returns and stock records from your medical store.</small></div><button aria-label="Open shop profile" onclick="completeProfile()">▣</button></div>
      <div class="overview-head dashboard-overview-head"><div><h2>Today’s overview</h2><p>Live sales, returns and stock records from your medical store.</p></div></div>
      <div class="dashboard-stat-cards cards">
        <div class="card"><div class="card-top"><span>Today's sales</span><span class="card-icon">₹</span></div><div class="amount">${moneySafe(gross)}</div><div class="trend">${todaySales.length} bill${todaySales.length===1?'':'s'} today</div></div>
        <div class="card"><div class="card-top"><span>Sales returns today</span><span class="card-icon red">↩</span></div><div class="amount">− ${moneySafe(returned)}</div><div class="trend">${todayReturns.length} return${todayReturns.length===1?'':'s'} recorded</div></div>
        <div class="card"><div class="card-top"><span>Net sales today</span><span class="card-icon blue">▣</span></div><div class="amount">${moneySafe(net)}</div><div class="trend">Sales minus returned amount</div></div>
        <div class="card"><div class="card-top"><span>Stock value</span><span class="card-icon orange">▧</span></div><div class="amount">${moneySafe(stockValue)}</div><div class="trend">${medicinesData.length} medicine batch${medicinesData.length===1?'':'es'}</div></div>
      </div>
      <section class="dashboard-outstanding panel"><div><h3>Outstanding dues</h3><p>Pending customer and supplier amounts.</p></div><div class="dashboard-dues"><div><span>Sales dues</span><strong>${moneySafe(outstanding)}</strong></div><div><span>Purchase dues</span><strong>${moneySafe((purchases||[]).filter(p=>p.payment==='Credit').reduce((s,p)=>s+Number(p.total||0),0))}</strong></div></div></section>
      <section class="dashboard-actions-section"><h3>Quick actions</h3><div class="dashboard-quick-actions">
        ${quick('View invoice bills','▧','invoiceHistory()')}${quick('Delete all transactions','▥','deleteAllTransactions()')}${quick('View purchase orders','▤','purchaseHistory()')}${quick('Export report','⇩','exportLiveReport()')}
      </div><button class="primary dashboard-new-sale" onclick="openPage('billing')">+ New sale <span>→</span></button></section>
      <section class="dashboard-profile-card panel">
        <div class="dashboard-profile-head"><div><h3>Shop & User Profile</h3><p>Account and business information</p></div><button class="profile-card-menu" aria-label="Manage account" aria-expanded="false" onclick="toggleDashboardProfileMenu(event)">⋮</button>${dashboardProfileMenu()}</div>
        <div class="dashboard-profile-main">
          <div class="dashboard-profile-avatar" title="Upload a profile photo through Shop & User Profile">${profileImageHtml('')}</div>
          <div class="dashboard-profile-info"><small>Shop Name</small><strong>${shop}</strong><small>Owner / Proprietor</small><strong>${displayName}</strong></div>
          <div class="dashboard-profile-info"><small>Drug Licence No.</small><strong>${infoTop[2][1]}</strong><small>Contact Number</small><strong>${infoTop[4][1]}</strong></div>
          <div class="dashboard-profile-info"><small>GSTIN</small><strong>${infoTop[3][1]}</strong><small>Email</small><strong>${infoTop[5][1]}</strong></div>
        </div>
        <div class="dashboard-profile-bottom">${infoBottom.map(([label,value])=>`<div><small>${label}</small><strong>${value}</strong></div>`).join('')}</div>
      </section>
      <section class="dashboard-stock-card panel"><div class="panel-header"><div><h3>Stock alerts</h3><p>Low stock and inventory status</p></div><button class="more" onclick="openPage('inventory')">View all →</button></div><div>${stockItems}</div></section>
    </div>`;
  }

  window.dashboard = dashboardReference;

  /* The existing account footer is retained as the site footer, while the profile card above remains in the dashboard body. */
  window.renderAccountFooter=function(){
    const footer=document.querySelector('#account-footer');
    if(!footer)return;
    footer.className='msms-site-footer';
    footer.innerHTML=`<div><strong>© 2026 Medical Store Management System.</strong><span>All rights reserved.</span></div><div><span>Sales · Inventory · Billing · Reports · Security</span><b>Version 1.0.0</b></div>`;
  };

  /* Keep the header profile image professional: no supplied dummy JPG is used. */
  const oldUpdate=window.updateUserUI;
  if(typeof oldUpdate==='function'){
    window.updateUserUI=function(){
      oldUpdate();
      const photo=uploadedPhoto();
      ['profile-photo','menu-photo'].forEach(id=>{
        const el=document.getElementById(id);
        if(!el)return;
        el.src=photo||defaultProfileData;
        el.classList.remove('hidden');
      });
      renderAccountFooter();
    };
  }

  /* If a profile is uploaded after opening the dashboard, refresh only the profile visuals. */
  const oldRenderAccountFooter=window.renderAccountFooter;
  window.refreshDashboardProfile=function(){
    const card=document.querySelector('.dashboard-profile-card');
    if(card&&document.querySelector('#content')?.dataset.page==='dashboard')render('dashboard');
    oldRenderAccountFooter();
  };
  const observer={disconnect(){}}; /* Avoid global dashboard observer. */
  setTimeout(()=>renderAccountFooter(),0);
})();

/* Final wiring: keep the uploaded profile image visible immediately after save. */
(function(){
  const baseSaveUser=window.saveUser;
  if(typeof baseSaveUser==='function'){
    window.saveUser=function(data){
      baseSaveUser(data);
      const search=document.querySelector('.header-actions .icon-btn:not(.notification)');
      if(search)search.classList.add('global-search-button');
      if(!document.getElementById('app')?.classList.contains('hidden') && typeof currentPageName==='function' && currentPageName()==='dashboard'){
        setTimeout(()=>render('dashboard'),0);
      }
    };
  }
  const search=document.querySelector('.header-actions .icon-btn:not(.notification)');
  if(search)search.classList.add('global-search-button');
})();
