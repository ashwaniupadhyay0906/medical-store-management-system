/* MSMS FINAL EXACT RESPONSIVE DASHBOARD
   Desktop (>=1025px) keeps the original dashboard. Tablet/phone use the requested
   compact side-by-side layout without hiding dashboard information. */
(function(){
  const desktopDashboard = window.dashboard;
  const esc = v => typeof escapeHtml === 'function' ? escapeHtml(String(v ?? '')) : String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const moneySafe = v => typeof money === 'function' ? money(v) : `₹${Number(v||0).toLocaleString('en-IN')}`;
  const userSafe = () => { try { return currentUser; } catch(e) { return window.currentUser || {}; } };
  const dataSafe = () => { try { return storeData(); } catch(e) { return {medicines:[],sales:[],purchases:[],returns:[],outstanding:0}; } };

  function profileImage(){
    const p=String(userSafe().photo||'').trim();
    if(p && !/default-profile-avatar|ashwani-profile\.jpg/i.test(p)) return `<img src="${esc(p)}" alt="Profile photo">`;
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="64" fill="#eef4f7"/><circle cx="64" cy="64" r="52" fill="#d8e7ec"/><circle cx="64" cy="47" r="20" fill="#6f8790"/><path d="M30 103c5-25 18-38 34-38s29 13 34 38" fill="#6f8790"/></svg>';
    return `<img src="data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}" alt="Default profile icon">`;
  }

  function quick(label,icon,handler){return `<button class="dashboard-quick-action" type="button" onclick="${handler}"><span>${icon}</span><strong>${label}</strong></button>`;}

  function customDashboard(){
    const d=dataSafe();
    const sales=Array.isArray(d.sales)?d.sales:[];
    const returns=Array.isArray(d.returns)?d.returns:[];
    const purchases=Array.isArray(d.purchases)?d.purchases:[];
    const meds=Array.isArray(d.medicines)?d.medicines:[];
    const today=new Date().toLocaleDateString('en-CA');
    const todaySales=sales.filter(x=>!x.date || String(x.date).slice(0,10)===today);
    const todayReturns=returns.filter(x=>String(x.date||'').slice(0,10)===today);
    const gross=todaySales.reduce((s,x)=>s+Number(x.amount||x.total||0),0);
    const returned=todayReturns.reduce((s,x)=>s+Number(x.amount||x.total||0),0);
    const net=Math.max(0,gross-returned);
    const stockValue=meds.reduce((s,x)=>s+Number(x.qty||0)*Number(x.price||0),0);
    const saleReturns=returns.filter(r=>String(r.type||'').toLowerCase().includes('sale'));
    const purchaseReturns=returns.filter(r=>String(r.type||'').toLowerCase().includes('purchase'));
    const salesDue=sales.reduce((sum,x)=>{
      const base=Math.max(0,Number(x.amount||x.total||0)-Number(x.amountPaid||x.paid||0));
      const returned=saleReturns.filter(r=>String(r.reference||r.invoiceNo||'').trim().toLowerCase()===String(x.invoice||x.invoiceNo||'').trim().toLowerCase()).reduce((a,r)=>a+Number(r.amount||r.returnAmount||0),0);
      return sum+Math.max(0,base-returned);
    },0);
    const purchaseDue=purchases.filter(x=>String(x.payment||'').trim().toLowerCase()==='credit').reduce((sum,x)=>{
      const base=Math.max(0,Number(x.total||0)-Number(x.amountPaid||x.paid||0));
      const returned=purchaseReturns.filter(r=>String(r.reference||r.orderNo||'').trim().toLowerCase()===String(x.orderNo||'').trim().toLowerCase()).reduce((a,r)=>a+Number(r.amount||r.returnAmount||0),0);
      return sum+Math.max(0,base-returned);
    },0);
    const name=esc(userSafe().name||'Administrator');
    const shop=esc(userSafe().shop||'Pragati Medical Store');
    const medicines=meds.length?meds.slice(0,4).map(m=>`<div class="dashboard-stock-row"><span class="dashboard-stock-icon">✚</span><span><strong>${esc(m.name||'Medicine')}</strong><small>${Number(m.qty||0).toLocaleString('en-IN')} units available</small></span><b><span class="status ${Number(m.qty||0)<=Number(userSafe().lowStock||100)?'danger':'okay'}">${Number(m.qty||0)<=Number(userSafe().lowStock||100)?'Low stock':'Healthy'}</span></b></div>`).join(''):`<div class="dashboard-empty-alert"><span class="dashboard-stock-icon">▣</span><span>No medicine stock available.</span></div>`;
    const recent=sales.slice(-4).reverse().map(s=>`<div class="dashboard-recent-row"><span><strong>${esc(s.invoice||s.id||'#PM')}</strong><small>${esc(s.customer||'Walk-in Customer')}</small></span><b>${moneySafe(s.amount||0)}</b></div>`).join('') || `<div class="dashboard-empty">No recent transaction</div>`;
    const graph=sales.length?`<svg viewBox="0 0 700 180" preserveAspectRatio="none" aria-label="Sales graph"><polyline points="0,145 100,120 200,132 300,88 400,105 500,62 600,78 700,35" fill="none" stroke="#0a9a85" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`:`<div class="dashboard-empty graph-empty">Sales graph will appear after your first bill.</div>`;

    return `<div class="dashboard-page msms-exact-dashboard">
      <div class="dashboard-welcome msms-store-welcome"><div><strong>Welcome to ${shop}</strong><small>Live sales, returns and stock records from your medical store.</small></div><button type="button" aria-label="Open shop profile" onclick="completeProfile()">▣</button></div>
      <div class="overview-head dashboard-overview-head"><div><h2>Today’s overview</h2><p>Live sales, returns and stock records from your medical store.</p></div></div>
      <div class="dashboard-stat-cards cards">
        <div class="card"><div class="card-top"><span>Today's sales</span><span class="card-icon">₹</span></div><div class="amount">${moneySafe(gross)}</div><div class="trend">${todaySales.length} bills today</div></div>
        <div class="card"><div class="card-top"><span>Sales returns today</span><span class="card-icon red">↩</span></div><div class="amount">− ${moneySafe(returned)}</div><div class="trend">${todayReturns.length} returns recorded</div></div>
        <div class="card"><div class="card-top"><span>Net sales today</span><span class="card-icon blue">▣</span></div><div class="amount">${moneySafe(net)}</div><div class="trend">Sales minus returned amount</div></div>
        <div class="card"><div class="card-top"><span>Stock value</span><span class="card-icon orange">▧</span></div><div class="amount">${moneySafe(stockValue)}</div><div class="trend">${meds.length} medicine batches</div></div>
      </div>
      <section class="dashboard-outstanding panel"><div><h3>Outstanding dues</h3><p>Pending customer and supplier amounts.</p></div><div class="dashboard-dues"><div><span>Sales dues</span><strong>${moneySafe(salesDue)}</strong></div><div><span>Purchase dues</span><strong>${moneySafe(purchaseDue)}</strong></div></div></section>
      <section class="dashboard-actions-section"><h3>Quick actions</h3><div class="dashboard-quick-actions">${quick('View invoice bills','▧','invoiceHistory()')}${quick('Delete all transactions','▥','deleteAllTransactions()')}${quick('View purchase orders','▤','purchaseHistory()')}${quick('Export report','⇩','exportLiveReport()')}</div><button class="primary dashboard-new-sale" type="button" onclick="openPage('billing')">+ New sale <span>→</span></button></section>
      <section class="dashboard-wide-grid">
        <article class="panel dashboard-sales-overview"><div class="panel-header"><div><h3>Sales overview</h3><div class="sales-total">${moneySafe(gross)} <small>Net sales after returns</small></div></div><select aria-label="Sales period"><option>This week</option><option>This month</option></select></div><div class="chart">${graph}</div><div class="chart-labels"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div></article>
        <article class="panel dashboard-recent"><div class="panel-header"><div><h3>Recent transactions</h3><p>Latest customer invoices.</p></div><button class="more" type="button" onclick="openPage('billing')">See all →</button></div>${recent}</article>
        <article class="panel dashboard-stock"><div class="panel-header"><div><h3>Stock alerts</h3><p>Quantity for every medicine</p></div><button class="more" type="button" onclick="openPage('inventory')">View all →</button></div>${medicines}</article>
      </section>
    </div>`;
  }

  window.dashboard=function(){
    if(window.innerWidth>=1025 && typeof desktopDashboard==='function') return desktopDashboard();
    return customDashboard();
  };

  window.msmsRefreshExactDashboard=function(){
    if(document.getElementById('app') && !document.getElementById('app').classList.contains('hidden')) render('dashboard');
  };

  const oldStart=window.startApp;
  if(typeof oldStart==='function' && !oldStart.__msmsExactWrapped){
    const wrapped=function(){ oldStart.apply(this,arguments); setTimeout(window.msmsRefreshExactDashboard,0); };
    wrapped.__msmsExactWrapped=true;
    window.startApp=wrapped;
  }

  document.addEventListener('DOMContentLoaded',()=>setTimeout(window.msmsRefreshExactDashboard,30));
})();
