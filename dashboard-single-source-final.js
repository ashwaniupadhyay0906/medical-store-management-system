/* Single-source dashboard controller.
 * The dashboard is rendered from one database-backed snapshot on first load,
 * navigation, refresh and live updates. Other pages keep their existing renderers.
 * No layout/responsive rules are changed here.
 */
(function(){
  'use strict';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const auth=()=>{const t=token();return t?{Authorization:`Bearer ${t}`}:{}};
  const money=v=>`₹${Number(v||0).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let snapshot=null;
  let serial=0;
  let loading=false;
  window.__msmsSingleDashboardController=true;
  let clockTimer=null;

  /* Shared Sales Overview chart. Dashboard keeps its exact existing markup/visuals;
     Reports reuses the same curve, gradient, stroke and sizing primitives with a
     second database-backed comparison series and reporting-only interaction layer. */
  const MSMSCharts=window.MSMSCharts=window.MSMSCharts||{};
  MSMSCharts.salesOverview=MSMSCharts.salesOverview||{};
  const chartCurve=(points)=>points.map((p,i)=>{
    if(i===0)return `M ${p.x} ${p.y}`;
    const prev=points[i-1],mid=(prev.x+p.x)/2;
    return `C ${mid} ${prev.y}, ${mid} ${p.y}, ${p.x} ${p.y}`;
  }).join(' ');
  const chartPoints=(values,w,top,bottom,max)=>values.map((value,i)=>({x:values.length===1?w/2:i*w/Math.max(values.length-1,1),y:bottom-(Math.max(0,Number(value||0))/max)*(bottom-top)}));
  MSMSCharts.salesOverview.renderDashboard=function(days){
    const rows=Array.isArray(days)?days:[],values=rows.map(x=>Math.max(0,Number(x.net||0))),w=700,h=205,top=24,bottom=193;
    if(!values.length)return `<div class="chart"><div class="empty graph-empty">Sales graph will appear after your first bill.</div></div><div class="chart-labels"></div>`;
    const max=Math.max(...values,1),points=chartPoints(values,w,top,bottom,max),curve=chartCurve(points),area=`${curve} L ${points[points.length-1].x} ${bottom+12} L ${points[0].x} ${bottom+12} Z`,id=`sales-overview-fill-dashboard`;
    return `<div class="chart"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-label="Sales overview graph"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#0a9a85" stop-opacity=".34"/><stop offset="1" stop-color="#0a9a85" stop-opacity=".035"/></linearGradient></defs><path d="${area}" fill="url(#${id})"/><path d="${curve}" fill="none" stroke="#0a9a85" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></div><div class="chart-labels">${rows.map(x=>`<span>${esc(x.label||'')}</span>`).join('')}</div>`;
  };
  MSMSCharts.salesOverview.renderReport=function(currentRows,previousRows){
    const current=Array.isArray(currentRows)?currentRows:[],previous=Array.isArray(previousRows)?previousRows:[];
    if(!current.length)return '<div class="report-chart-empty">No data available for this period.</div>';
    const values=current.map(x=>Math.max(0,Number(x.sales??x.netSales??0))),prevValues=current.map((_,i)=>Math.max(0,Number(previous[i]?.sales??previous[i]?.netSales??0))),w=700,h=205,top=20,bottom=176,max=Math.max(...values,...prevValues,1),cp=chartPoints(values,w,top,bottom,max),pp=chartPoints(prevValues,w,top,bottom,max),cc=chartCurve(cp),pc=chartCurve(pp),area=`${cc} L ${cp[cp.length-1].x} ${bottom+14} L ${cp[0].x} ${bottom+14} Z`,id=`sales-overview-fill-report-${MSMSCharts.salesOverview.__reportId=(MSMSCharts.salesOverview.__reportId||0)+1}`;
    const labelIndexes=current.length<=7?current.map((_,i)=>i):current.length<=14?current.map((_,i)=>i).filter(i=>i%2===0||i===current.length-1):[0,...current.map((_,i)=>i).filter(i=>i>0&&i<current.length-1&&i%Math.ceil(current.length/5)===0),current.length-1].filter((v,i,a)=>a.indexOf(v)===i);
    const labels=labelIndexes.map(i=>`<span>${esc(current[i].label||current[i].dateLabel||'')}</span>`).join('');
    const axis=[0,.25,.5,.75,1].map(r=>`<span>${money(max*r).replace('.00','')}</span>`).reverse().join('');
    const points=cp.map((p,i)=>`<circle class="report-chart-dot" cx="${p.x}" cy="${p.y}" r="4.2" fill="#0a9a85" stroke="#fff" stroke-width="2"/><circle class="report-chart-hit report-chart-hit-current" data-chart-series="current" data-chart-index="${i}" cx="${p.x}" cy="${p.y}" r="8" fill="transparent" stroke="transparent"/>`).join('');
    return `<div class="report-chart-shell"><div class="report-chart-axis">${axis}</div><div class="report-chart" data-report-chart><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-label="Sales Overview report graph"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#0a9a85" stop-opacity=".34"/><stop offset="1" stop-color="#0a9a85" stop-opacity=".035"/></linearGradient></defs><line x1="0" y1="20" x2="700" y2="20"/><line x1="0" y1="59" x2="700" y2="59"/><line x1="0" y1="98" x2="700" y2="98"/><line x1="0" y1="137" x2="700" y2="137"/><line x1="0" y1="176" x2="700" y2="176"/><path d="${area}" fill="url(#${id})"/><path d="${pc}" fill="none" stroke="#0a9a85" stroke-opacity=".35" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="6 5"/><path d="${cc}" fill="none" stroke="#0a9a85" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${points}</svg><div class="report-chart-tooltip" hidden></div></div></div><div class="report-chart-labels">${labels}</div>`;
  };
  function graph(days){return MSMSCharts.salesOverview.renderDashboard(days)}
  function returnsPanel(rows){
    const list=Array.isArray(rows)?rows:[];
    return `<article class="panel"><div class="panel-header"><div><h3>Sales return details</h3><p>Recent returned sales and status.</p></div><button class="more" type="button" onclick="openPage('returns')">Manage returns</button></div>${list.length?`<table class="table"><thead><tr><th>RETURN</th><th>INVOICE</th><th>CUSTOMER</th><th>AMOUNT</th><th>STATUS</th></tr></thead><tbody>${list.map(x=>`<tr><td><strong>${esc(x.returnNo)}</strong></td><td>${esc(x.invoiceNo||'')}</td><td>${esc(x.customer||'Walk-in Customer')}</td><td><strong>${money(x.amount)}</strong></td><td><span class="status ${String(x.status||'').toLowerCase().includes('fully')?'okay':'warning'}">${esc(x.status||'Partially Returned')}</span></td></tr>`).join('')}</tbody></table>`:'<div class="empty">No sales returns recorded.</div>'}</article>`;
  }
  function recent(rows){
    const list=Array.isArray(rows)?rows:[];
    return `<article class="panel"><div class="panel-header"><div><h3>Recent transactions</h3><p>Latest customer invoices.</p></div><button class="more" type="button" onclick="openPage('billing')">See all →</button></div>${list.length?`<table class="table"><thead><tr><th>INVOICE</th><th>CUSTOMER</th><th>PAYMENT</th><th>AMOUNT</th></tr></thead><tbody>${list.map(x=>`<tr><td><strong>${esc(x.invoiceNo)}</strong><small>${esc(x.time||'')}</small></td><td>${esc(x.customer||'Walk-in Customer')}</td><td><span class="status ${Number(x.balance)>0?'warning':'okay'}">${esc(x.paymentMode||'Cash')}</span></td><td><strong>${money(x.amount)}</strong></td></tr>`).join('')}</tbody></table>`:'<div class="empty">No recent transaction</div>'}</article>`;
  }
  function stock(rows,expiryRows,settings){
    const alerts=Array.isArray(rows)?rows:[],exp=Array.isArray(expiryRows)?expiryRows:[],low=Number(settings?.lowStockLimit||10),days=Number(settings?.expiryDays||60);
    const stockItems=alerts.slice(0,12).map(x=>{
      const label=x.outOfStock?'Out of stock':'Low stock';
      const detail=x.outOfStock?'Stock: 0':`Stock: ${Number(x.medicineStock??x.qty??0).toLocaleString('en-IN')} · Alert ≤ ${low}`;
      const batch=x.batch?` · ${esc(x.batch)}`:'';
      return `<div class="medicine-row"><span class="med-icon">✚</span><span><strong>${esc(x.name)}</strong><small>${esc(detail)}${batch}</small></span><b><span class="status danger">${label}</span></b></div>`;
    }).join('');
    const stockHtml=alerts.length?`<div class="mini-list">${stockItems}</div><p style="margin:14px 0 0;color:#d34e5a;font-size:11px">${alerts.length} stock alert${alerts.length===1?'':'s'}</p>`:'<div class="empty">No low stock medicines.</div>';
    const expiryItems=exp.slice(0,8).map(x=>{
      const label=x.expired?'Expired':`Expires in ${Math.max(0,Number(x.daysRemaining||0))} days`;
      return `<div class="medicine-row"><span class="med-icon">◷</span><span><strong>${esc(x.name)}</strong><small>${esc(x.expiryDate||'')}</small></span><b><span class="status ${x.expired?'danger':'warning'}">${label}</span></b></div>`;
    }).join('');
    const expiryHtml=exp.length?`<div class="mini-list" style="margin-top:12px">${expiryItems}</div>`:`<div class="empty">No expiry alerts within ${days} days.</div>`;
    return `<article class="panel"><div class="panel-header"><div><h3>Stock alerts</h3><p>Business Settings: low stock ≤ ${low}</p></div><button class="more" type="button" onclick="openPage('inventory')">View all →</button></div>${stockHtml}<div style="margin-top:18px;padding-top:14px;border-top:1px solid #e5efec"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px"><strong style="font-size:13px">Expiry alerts</strong><small style="color:#718880">Next ${days} days</small></div>${expiryHtml}</div></article>`;
  }
  function html(d){
    const c=d.cards||{},sales=Number(c.todaySales||0),returns=Number(c.todayReturns||0),net=Number(c.netSales||0),periodNet=Array.isArray(d.salesOverview)?d.salesOverview.reduce((sum,x)=>sum+Number(x.net||x.netSales||0),0):net;
    const now=new Date();
    const today=new Intl.DateTimeFormat('en-IN',{weekday:'long',day:'2-digit',month:'long',year:'numeric'}).format(now);
    const time=new Intl.DateTimeFormat('en-IN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true}).format(now);
    return `<div class="overview-head"><div><h2 style="margin:0;font:700 21px 'Plus Jakarta Sans'">Today’s overview</h2><p>Live sales, returns and stock records from your medical store.</p></div><div class="action-group"><button class="secondary" onclick="invoiceHistory()">View invoice bills</button><button class="secondary" onclick="purchaseHistory()">View purchase orders</button><button class="secondary" onclick="exportLiveReport()">⇩ Export report</button><button class="primary" onclick="openPage('billing')">+ New sale</button></div></div><div class="dashboard-live-datetime" aria-label="Current date and time"><div class="dashboard-live-date"><span class="dashboard-live-icon">▣</span><span><small>Today</small><strong data-dashboard-live-date>${today}</strong></span></div><div class="dashboard-live-divider"></div><div class="dashboard-live-time"><span class="dashboard-live-icon">◷</span><span><small>Current time</small><strong data-dashboard-live-time>${time}</strong></span></div></div><div class="cards"><div class="card"><span>Today's sales</span><div class="amount">${money(sales)}</div><small>${Number(c.todayBills||0)} bill${Number(c.todayBills||0)===1?'':'s'} today</small></div><div class="card"><span>Sales returns today</span><div class="amount">${money(returns)}</div><small>${Number(c.todayReturnCount||0)} return${Number(c.todayReturnCount||0)===1?'':'s'} recorded</small></div><div class="card"><span>Net sales today</span><div class="amount">${money(net)}</div><small>Sales minus returned amount</small></div><div class="card"><span>Stock value</span><div class="amount">${money(c.stockValue)}</div><small>${Number(c.medicineCount||0)} medicine records · ${Number(c.batchCount||0)} stock batches</small></div></div><section class="dashboard-outstanding panel" style="box-sizing:border-box;min-width:0;"><div><h3>Outstanding dues</h3><p>Pending customer and supplier amounts.</p></div><div class="dashboard-dues" style="display:grid;grid-template-columns:1fr;gap:8px;width:100%;min-width:0;"><div style="display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0;width:100%;"><span>Sales dues</span><strong style="white-space:nowrap;flex:0 0 auto;">${money(c.salesDue)}</strong></div><div style="display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0;width:100%;"><span>Purchase dues</span><strong style="white-space:nowrap;flex:0 0 auto;">${money(c.purchaseDue)}</strong></div></div></section><div class="dashboard-grid"><article class="panel"><div class="panel-header"><div><h3>Sales overview</h3><div class="sales-total">${money(periodNet)} <small>Net sales after returns · selected period</small></div></div><select><option>This week</option><option>This month</option></select></div>${graph(d.salesOverview)}</article>${returnsPanel(d.returnStatuses||d.todayReturns)}</div><div class="dashboard-grid">${recent(d.recentTransactions)}${stock(d.stockAlerts,d.expiryAlerts,d.alertSettings)}</div>`;
  }
  function startClock(){
    clearInterval(clockTimer);
    const tick=()=>{const d=document.querySelector('[data-dashboard-live-date]'),t=document.querySelector('[data-dashboard-live-time]');if(!d||!t)return;const n=new Date();d.textContent=new Intl.DateTimeFormat('en-IN',{weekday:'long',day:'2-digit',month:'long',year:'numeric'}).format(n);t.textContent=new Intl.DateTimeFormat('en-IN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true}).format(n)};
    tick();clockTimer=setInterval(tick,1000);
  }
  function paint(data){
    const content=document.getElementById('content');
    if(!content)return;
    snapshot=data||snapshot;
    if(!snapshot)return;
    content.innerHTML=html(snapshot);
    content.dataset.msmsDurableDashboard='1';
    content.dataset.msmsDashboardSource='database';
    startClock();
  }
  async function fetchSummary(){
    const response=await fetch('/api/dashboard-summary',{headers:auth(),cache:'no-store'});
    const out=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(out.error||`Dashboard request failed (${response.status})`);
    return out;
  }
  async function refresh(forcePaint){
    /* The reference dashboard is the authoritative dashboard renderer.
       Once it is loaded, this legacy single-source refresher must not repaint
       the old compact dashboard every 5 seconds / navigation cycle. */
    if(window.__msmsReferenceDashboard){
      if(typeof window.refreshReferenceDashboard==='function') return window.refreshReferenceDashboard();
      return;
    }
    if(document.getElementById('app')?.classList.contains('hidden'))return;
    if(typeof window.currentPageName==='function'&&window.currentPageName()!=='dashboard')return;
    if(loading)return;
    const mine=++serial;
    if(snapshot&&forcePaint)paint(snapshot);
    try{
      loading=true;
      const data=await fetchSummary();
      if(mine!==serial||typeof window.currentPageName==='function'&&window.currentPageName()!=='dashboard')return;
      snapshot=data;
      paint(data);
    }catch(error){
      console.warn('Single-source dashboard:',error.message);
      if(!snapshot){
        const content=document.getElementById('content');
        if(content&&!content.dataset.msmsDurableDashboard)content.innerHTML='<div class="panel" style="padding:24px">Unable to load live dashboard data. Please retry.</div>';
      }
    }finally{loading=false;}
  }

  /* Capture every dashboard-summary response so navigation can immediately reuse
     the same authoritative snapshot instead of falling back to local calculations. */
  const nativeFetch=window.fetch;
  if(nativeFetch&&!window.__msmsSingleDashboardFetchWrapped){
    window.__msmsSingleDashboardFetchWrapped=true;
    window.fetch=function(input,init){
      return nativeFetch.apply(this,arguments).then(response=>{
        try{
          const url=typeof input==='string'?input:(input&&input.url)||'';
          if(url.includes('/api/dashboard-summary'))response.clone().json().then(data=>{if(data&&data.cards)snapshot=data}).catch(()=>{});
        }catch{}
        return response;
      });
    };
  }

  /* Capture the renderer chain only once, then make dashboard the sole page whose
     HTML is owned here. Every other page continues through the existing renderer. */
  const baseRender=window.render;
  if(typeof baseRender==='function'&&!window.__msmsSingleDashboardRenderWrapped){
    window.__msmsSingleDashboardRenderWrapped=true;
    window.render=function(page='dashboard'){
      if(page==='dashboard'){
        const result=paint(snapshot);
        setTimeout(()=>refresh(false),0);
        return result;
      }
      return baseRender.apply(this,arguments);
    };
  }
  window.dashboard=function(){
    return snapshot?html(snapshot):`<div class="dashboard-live-bootstrap" aria-live="polite"></div>`;
  };
  window.refreshSingleSourceDashboard=()=>refresh(true);
  window.refreshDurableDashboard=window.refreshSingleSourceDashboard;

  /* Prevent legacy dashboard refreshers from rebuilding the dashboard. They may
     still be called by transaction modules, but the single source renderer owns
     the actual dashboard DOM. */
  const oldOpen=window.openPage;
  if(typeof oldOpen==='function'&&!window.__msmsSingleDashboardOpenWrapped){
    window.__msmsSingleDashboardOpenWrapped=true;
    window.openPage=function(page){
      const result=oldOpen.apply(this,arguments);
      if(page==='dashboard')setTimeout(()=>refresh(false),0);
      return result;
    };
  }

  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&typeof window.currentPageName==='function'&&window.currentPageName()==='dashboard')refresh(true)});
  window.setInterval(()=>{if(!document.hidden&&typeof window.currentPageName==='function'&&window.currentPageName()==='dashboard'&&!loading)refresh(false)},5000);
  document.addEventListener('DOMContentLoaded',()=>setTimeout(()=>refresh(false),0));
})();
