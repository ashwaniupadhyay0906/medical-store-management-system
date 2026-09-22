/* Clean authoritative dashboard/live-data bridge.
 * Reads the existing dashboard-summary backend and keeps the existing dashboard
 * markup/classes. No CSS, responsive rules, navigation or transaction UI changes.
 */
(function(){
  'use strict';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const auth=()=>{const t=token();return t?{Authorization:`Bearer ${t}`}:{}};
  const money=v=>`₹${Number(v||0).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let requestSerial=0,lastPaint='';

  async function fetchLive(){
    const r=await fetch('/api/dashboard-summary',{headers:auth(),cache:'no-store'});
    const out=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(out.error||'Dashboard data could not be loaded.');
    return out;
  }
  function graph(days){
    const rows=Array.isArray(days)?days:[],vals=rows.map(x=>Number(x.net||0)),max=Math.max(...vals.map(v=>Math.abs(v)),1),w=700,h=205;
    const points=vals.map((v,i)=>`${i*(w/Math.max(rows.length-1,1))},${185-(Math.max(0,v)/max)*150}`).join(' ');
    return `<div class="chart"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline points="${points}" fill="none" stroke="#0a9a85" stroke-width="3"></polyline></svg></div><div class="chart-labels">${rows.map(x=>`<span>${esc(x.label)}</span>`).join('')}</div>`;
  }
  function returnsPanel(rows){
    const list=Array.isArray(rows)?rows:[];
    return `<article class="panel"><div class="panel-header"><div><h3>Sales return details</h3><p>Today's returned sales.</p></div><button class="more" type="button" onclick="openPage('returns')">Manage returns</button></div>${list.length?`<table class="table"><thead><tr><th>RETURN</th><th>INVOICE</th><th>TIME</th><th>AMOUNT</th></tr></thead><tbody>${list.map(x=>`<tr><td><strong>${esc(x.returnNo)}</strong></td><td>${esc(x.invoiceNo||'')}</td><td>${esc(x.time||'')}</td><td><strong>${money(x.amount)}</strong></td></tr>`).join('')}</tbody></table>`:'<div class="empty">No sales returns today.</div>'}</article>`;
  }
  function recent(rows){
    const list=Array.isArray(rows)?rows:[];
    return `<article class="panel"><div class="panel-header"><div><h3>Recent transactions</h3><p>Latest customer invoices.</p></div><button class="more" type="button" onclick="openPage('billing')">See all →</button></div>${list.length?`<table class="table"><thead><tr><th>INVOICE</th><th>CUSTOMER</th><th>PAYMENT</th><th>AMOUNT</th></tr></thead><tbody>${list.map(x=>`<tr><td><strong>${esc(x.invoiceNo)}</strong><small>${esc(x.time||'')}</small></td><td>${esc(x.customer||'Walk-in Customer')}</td><td><span class="status ${Number(x.balance)>0?'warning':'okay'}">${esc(x.paymentMode||'Cash')}</span></td><td><strong>${money(x.amount)}</strong></td></tr>`).join('')}</tbody></table>`:'<div class="empty">No recent transaction</div>'}</article>`;
  }
  function stock(rows){
    const list=Array.isArray(rows)?rows:[],alerts=list.filter(x=>x.alert);
    return `<article class="panel"><div class="panel-header"><div><h3>Stock alerts</h3><p>Items needing your attention</p></div><button class="more" type="button" onclick="openPage('inventory')">View all →</button></div>${alerts.length?`<div class="mini-list">${alerts.slice(0,12).map(x=>`<div class="medicine-row"><span class="med-icon">✚</span><span><strong>${esc(x.name)}</strong><small>${Number(x.qty||0).toLocaleString('en-IN')} units · ${esc(x.batch||'')}</small></span><b><span class="status danger">Low stock</span></b></div>`).join('')}</div><p style="margin:14px 0 0;color:#d34e5a;font-size:11px">${alerts.length} stock alert${alerts.length===1?'':'s'}</p>`:'<div class="empty">No low stock medicines.</div>'}</article>`;
  }
  function html(d){
    const c=d.cards||{},sales=Number(c.todaySales||0),returns=Number(c.todayReturns||0),net=Number(c.netSales||0);
    return `<div class="overview-head"><div><h2 style="margin:0;font:700 21px 'Plus Jakarta Sans'">Today’s overview</h2><p>Live sales, returns and stock records from your medical store.</p></div><div class="action-group"><button class="secondary" onclick="invoiceHistory()">View invoice bills</button><button class="secondary" onclick="purchaseHistory()">View purchase orders</button><button class="secondary" onclick="exportLiveReport()">⇩ Export report</button><button class="primary" onclick="openPage('billing')">+ New sale</button></div></div><div class="cards"><div class="card"><span>Today's sales</span><div class="amount">${money(sales)}</div><small>${Number(c.todayBills||0)} bill${Number(c.todayBills||0)===1?'':'s'} today</small></div><div class="card"><span>Sales returns today</span><div class="amount">${money(returns)}</div><small>${Number(c.todayReturnCount||0)} return${Number(c.todayReturnCount||0)===1?'':'s'} recorded</small></div><div class="card"><span>Net sales today</span><div class="amount">${money(net)}</div><small>Sales minus returned amount</small></div><div class="card"><span>Stock value</span><div class="amount">${money(c.stockValue)}</div><small>${Number(c.medicineCount||0)} medicine records · ${Number(c.batchCount||0)} stock batches</small></div></div><section class="dashboard-outstanding panel" style="box-sizing:border-box;min-width:0;"><div><h3>Outstanding dues</h3><p>Pending customer and supplier amounts.</p></div><div class="dashboard-dues" style="display:grid;grid-template-columns:1fr;gap:8px;width:100%;min-width:0;"><div style="display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0;width:100%;"><span>Sales dues</span><strong style="white-space:nowrap;flex:0 0 auto;">${money(c.salesDue)}</strong></div><div style="display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0;width:100%;"><span>Purchase dues</span><strong style="white-space:nowrap;flex:0 0 auto;">${money(c.purchaseDue)}</strong></div></div></section><div class="dashboard-grid"><article class="panel"><div class="panel-header"><div><h3>Sales overview</h3><div class="sales-total">${money(net)} <small>Net sales after returns</small></div></div><select><option>This week</option><option>This month</option></select></div>${graph(d.salesOverview)}</article>${returnsPanel(d.todayReturns)}</div><div class="dashboard-grid">${recent(d.recentTransactions)}${stock(d.stockAlerts)}</div>`;
  }
  async function refresh(){
    /* The single-source controller is authoritative when present. This legacy
       bridge must not issue a second dashboard-summary request during startup
       or navigation, which made the dashboard unnecessarily slow. */
    if(window.__msmsSingleDashboardController)return;
    if(document.getElementById('app')?.classList.contains('hidden'))return;
    if(typeof currentPageName==='function'&&currentPageName()!=='dashboard')return;
    const serial=++requestSerial;
    try{
      const data=await fetchLive();
      if(serial!==requestSerial||typeof currentPageName==='function'&&currentPageName()!=='dashboard')return;
      const content=document.getElementById('content');if(!content)return;
      const signature=JSON.stringify(data);
      if(signature===lastPaint&&content.dataset.msmsDurableDashboard==='1')return;
      lastPaint=signature;
      content.innerHTML=html(data);
      content.dataset.msmsDurableDashboard='1';
    }catch(e){console.warn('Live dashboard refresh failed:',e.message)}
  }
  window.refreshDurableDashboard=refresh;
  const oldStart=window.startApp;
  if(typeof oldStart==='function'&&!window.__durableDashboardStartWrapped){
    window.__durableDashboardStartWrapped=true;
    window.startApp=function(name){const r=oldStart.apply(this,arguments);if(!window.__msmsSingleDashboardController)setTimeout(refresh,120);return r};
  }
  const oldOpen=window.openPage;
  if(typeof oldOpen==='function'&&!window.__durableDashboardOpenWrapped){
    window.__durableDashboardOpenWrapped=true;
    window.openPage=function(page){const r=oldOpen.apply(this,arguments);if(page==='dashboard'&&!window.__msmsSingleDashboardController)setTimeout(refresh,80);return r};
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
  window.__msmsDurableDashboardInterval=setInterval(()=>{if(!window.__msmsSingleDashboardController&&!document.hidden&&typeof currentPageName==='function'&&currentPageName()==='dashboard')refresh()},5000);
  document.addEventListener('DOMContentLoaded',()=>setTimeout(refresh,250));
})();
