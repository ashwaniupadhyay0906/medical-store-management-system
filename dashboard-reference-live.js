/* Reference-style live dashboard.
 * UI only replaces the dashboard presentation. All values come from
 * /api/dashboard-summary -> MySQL. No localStorage sales/stock data is used.
 */
(function(){
  'use strict';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const headers=()=>{const t=token();return t?{Authorization:`Bearer ${t}`}:{}};
  const money=v=>`₹${Number(v||0).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let snapshot=null, range='week', loading=false, timer=null;

  function openSafe(page){if(typeof window.openPage==='function')window.openPage(page);}
  function action(fn,fallback){try{if(typeof window[fn]==='function')return window[fn]();}catch(e){console.warn(fn,e)}openSafe(fallback);}

  function card(icon,title,value,sub,page,cls){
    return `<button type="button" class="ref-stat-card${cls ? ' ref-stat-card-' + cls : ''}" data-ref-stat="${esc(cls||'')}" onclick="${page?`openPage('${page}')`:''}" aria-label="Open ${esc(title)}"><span class="ref-stat-icon">${icon}</span><span class="ref-stat-copy"><small>${esc(title)}</small><strong>${money(value)}</strong><em>${esc(sub)}</em></span></button>`;
  }

  function graph(rows){
    const list=Array.isArray(rows)?rows:[];
    if(!list.length)return `<div class="ref-chart-empty">No sales data available for this period.</div>`;
    const values=list.map(x=>Math.max(0,Number(x.net||0))),max=Math.max(...values,1),w=900,h=280,pad=28,plotW=w-pad*2,plotH=205;
    const points=values.map((v,i)=>({x:pad+(list.length===1?plotW/2:i*plotW/(list.length-1)),y:pad+plotH-(v/max)*plotH}));
    const curve=points.map((p,i)=>{
      if(i===0)return `M ${p.x} ${p.y}`;
      const prev=points[i-1],mid=(prev.x+p.x)/2;
      return `C ${mid} ${prev.y}, ${mid} ${p.y}, ${p.x} ${p.y}`;
    }).join(' ');
    const area=`${curve} L ${points[points.length-1].x} ${h-pad} L ${points[0].x} ${h-pad} Z`;
    const labels=list.map((x,i)=>{if(list.length>7 && i%5!==0 && i!==list.length-1)return '';return `<span>${esc(x.label||'')}</span>`}).join('');
    const grid=[0,.25,.5,.75,1].map(r=>{const y=pad+plotH-r*plotH;return `<line x1="${pad}" y1="${y}" x2="${w-pad}" y2="${y}"/><text x="0" y="${y+4}">${esc(money(max*r).replace('.00',''))}</text>`}).join('');
    const dots=points.map((p,i)=>`<circle cx="${p.x}" cy="${p.y}" r="4" class="ref-chart-dot"><title>${esc(list[i].label||'')} — ${money(values[i])}</title></circle>`).join('');
    return `<div class="ref-chart-wrap"><svg class="ref-sales-chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Sales overview"><defs><linearGradient id="refChartGradient" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#0a9a85" stop-opacity=".36"/><stop offset="1" stop-color="#0a9a85" stop-opacity=".03"/></linearGradient></defs><g class="ref-chart-grid">${grid}</g><path d="${area}" class="ref-chart-area"/><path d="${curve}" class="ref-chart-line"/>${dots}</svg><div class="ref-chart-labels">${labels}</div></div>`;
  }

  function returnsPanel(rows){
    const list=Array.isArray(rows)?rows:[];
    return `<article class="ref-panel"><div class="ref-panel-head"><div><h3>Sales return details</h3><p>Today's returned sales.</p></div><button class="ref-link-btn" type="button" onclick="openPage('returns')">Manage returns</button></div>${list.length?`<div class="ref-return-list">${list.slice(0,6).map(x=>`<div class="ref-return-row"><span class="ref-mini-icon">↩</span><span><strong>${esc(x.returnNo||'Return')}</strong><small>${esc(x.invoiceNo||'')} · ${esc(x.time||'')}</small></span><b>${money(x.amount)}</b></div>`).join('')}</div>`:'<div class="ref-empty"><span>↩</span><strong>No sales returns today.</strong></div>'}</article>`;
  }

  function recent(rows){
    const list=Array.isArray(rows)?rows:[];
    return `<article class="ref-panel"><div class="ref-panel-head"><div><h3>Recent transactions</h3><p>Latest customer invoices.</p></div><button class="ref-link-btn" type="button" onclick="openPage('billing')">See all →</button></div>${list.length?`<div class="ref-table"><div class="ref-tr ref-th"><span>INVOICE</span><span>CUSTOMER</span><span>PAYMENT</span><span>AMOUNT</span></div>${list.map(x=>`<div class="ref-tr"><span><strong>${esc(x.invoiceNo)}</strong><small>${esc(x.time||'')}</small></span><span>${esc(x.customer||'Walk-in Customer')}</span><span><b class="ref-payment">${esc(x.paymentMode||'Cash')}</b></span><span><strong>${money(x.amount)}</strong></span></div>`).join('')}</div>`:'<div class="ref-empty"><span>▣</span><strong>No recent transactions.</strong></div>'}</article>`;
  }

  function stock(rows,expiryRows,settings){
    const alerts=Array.isArray(rows)?rows:[], exp=Array.isArray(expiryRows)?expiryRows:[], low=Number(settings?.lowStockLimit||10), days=Number(settings?.expiryDays||60);
    const stockHtml=alerts.length?alerts.slice(0,6).map(x=>`<div class="ref-alert-row"><span class="ref-alert-icon">+</span><span><strong>${esc(x.name)}</strong><small>Stock: ${Number(x.medicineStock??x.qty??0).toLocaleString('en-IN')} · Alert: ${low}${x.batch?` · ${esc(x.batch)}`:''}</small></span><b>Low stock</b></div>`).join(''):'<div class="ref-empty compact"><span>✓</span><strong>No low-stock medicines.</strong></div>';
    const expHtml=exp.length?exp.slice(0,5).map(x=>`<div class="ref-alert-row"><span class="ref-alert-icon expiry">◷</span><span><strong>${esc(x.name)}</strong><small>${esc(x.expiryDate||'')}</small></span><b class="expiry">${x.expired?'Expired':`In ${Math.max(0,Number(x.daysRemaining||0))} days`}</b></div>`).join(''):`<div class="ref-empty compact"><span>✓</span><strong>No expiry alerts within ${days} days.</strong></div>`;
    return `<article class="ref-panel"><div class="ref-panel-head"><div><h3>Stock alerts</h3><p>Business requires low stock ≤ ${low}</p></div><button class="ref-link-btn" type="button" onclick="openPage('inventory')">View all →</button></div><div class="ref-alert-list">${stockHtml}</div><div class="ref-subpanel-head"><strong>Expiry alerts</strong><button class="ref-link-btn" type="button" onclick="openPage('inventory')">Next ${days} days</button></div><div class="ref-alert-list">${expHtml}</div></article>`;
  }

  function html(d){
    const c=d.cards||{}, sales=Number(c.todaySales||0), returns=Number(c.todayReturns||0), net=Number(c.netSales||0);
    const period=(d.salesOverview||[]).reduce((s,x)=>s+Number(x.net||0),0);
    const now=new Date();
    const date=new Intl.DateTimeFormat('en-IN',{weekday:'long',day:'2-digit',month:'long',year:'numeric'}).format(now);
    const time=new Intl.DateTimeFormat('en-IN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true}).format(now);
    return `<div class="ref-dashboard">
      <div class="ref-head"><div><h2>Today's overview</h2><p>Live sales, returns and stock records from your medical store.</p></div><div class="ref-actions"><button type="button" onclick="if(typeof invoiceHistory==='function')invoiceHistory();else openPage('billing')">View invoice bills</button><button type="button" onclick="if(typeof purchaseHistory==='function')purchaseHistory();else openPage('purchases')">View purchase orders</button><button type="button" onclick="if(typeof exportLiveReport==='function')exportLiveReport();else openPage('reports')">⇩ Export report</button><button type="button" class="primary" onclick="openPage('billing')">＋ New sale</button></div></div>
      <div class="ref-datebar"><div><span>▣</span><small>Today</small><strong>${date}</strong></div><i></i><div><span>◷</span><small>Current time</small><strong data-ref-clock>${time}</strong></div></div>
      <div class="ref-stats">${card('▣','Today’s sales',sales,`${Number(c.todayBills||0)} bill${Number(c.todayBills||0)===1?'':'s'} today`,'billing','sales')}${card('↩','Sales returns today',returns,`${Number(c.todayReturnCount||0)} return${Number(c.todayReturnCount||0)===1?'':'s'} recorded`,'returns','returns')}${card('⌁','Net sales today',net,'Sales minus returned amount','reports','net')}${card('▣','Stock value',c.stockValue,`${Number(c.medicineCount||0)} medicine records · ${Number(c.batchCount||0)} stock batches`,'inventory','stock')}</div>
      <section class="ref-dues"><div><h3>Outstanding dues</h3><p>Pending customer and supplier amounts.</p></div><div><span>Sales dues<strong>${money(c.salesDue)}</strong></span><span>Purchase dues<strong>${money(c.purchaseDue)}</strong></span><span>Total outstanding<strong>${money(c.outstanding)}</strong></span></div></section>
      <div class="ref-main-grid"><article class="ref-panel ref-chart-panel"><div class="ref-panel-head"><div><h3>Sales overview</h3><div class="ref-period-total">${money(period)}</div><small>Net sales after returns · ${d.range==='month'?'This month':'This week'}</small></div><select id="ref-dashboard-range" aria-label="Sales overview period"><option value="week" ${d.range!=='month'?'selected':''}>This week</option><option value="month" ${d.range==='month'?'selected':''}>This month</option></select></div>${graph(d.salesOverview)}</article>${returnsPanel(d.todayReturns)}</div>
      <div class="ref-main-grid"><div>${recent(d.recentTransactions)}</div>${stock(d.stockAlerts,d.expiryAlerts,d.alertSettings)}</div>
      <div class="ref-bottom-stats"><button onclick="openPage('inventory')"><small>Total Medicines</small><strong>${Number(c.medicineCount||0).toLocaleString('en-IN')}</strong><em>Medicine records</em></button><button onclick="openPage('inventory')"><small>Total Stock Batches</small><strong>${Number(c.batchCount||0).toLocaleString('en-IN')}</strong><em>Active batches</em></button><button onclick="openPage('customers')"><small>Total Customers</small><strong>${Number(c.customerCount||0).toLocaleString('en-IN')}</strong><em>Active customers</em></button><button onclick="openPage('suppliers')"><small>Total Suppliers</small><strong>${Number(c.supplierCount||0).toLocaleString('en-IN')}</strong><em>Active suppliers</em></button></div>
    </div>`;
  }

  function paint(d){const root=document.getElementById('content');if(!root||!d)return;root.innerHTML=html(d);root.dataset.msmsDurableDashboard='1';root.dataset.msmsDashboardSource='mysql-reference';bind();clock();}
  async function load(selectedRange=range){range=selectedRange;if(loading)return;if(!token()){const root=document.getElementById('content');if(root)root.innerHTML='<div class="ref-empty-screen">Sign in to load the live dashboard.</div>';return;}loading=true;try{const r=await fetch(`/api/dashboard-summary?range=${encodeURIComponent(range)}`,{headers:headers(),cache:'no-store'});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||`Dashboard API ${r.status}`);snapshot=d;paint(d);}catch(e){console.warn('Reference dashboard:',e.message);if(!snapshot){const root=document.getElementById('content');if(root)root.innerHTML='<div class="ref-empty-screen">Unable to load live dashboard. Check the server and sign-in.</div>';}}finally{loading=false;}}
  function bind(){const select=document.getElementById('ref-dashboard-range');if(select)select.onchange=()=>load(select.value);}
  function clock(){clearInterval(timer);timer=setInterval(()=>{const el=document.querySelector('[data-ref-clock]');if(el)el.textContent=new Intl.DateTimeFormat('en-IN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true}).format(new Date());},1000);}
  const baseRender=window.render;
  if(typeof baseRender==='function'&&!window.__msmsReferenceDashboard){window.__msmsReferenceDashboard=true;window.render=function(page='dashboard'){if(page==='dashboard'){if(snapshot)paint(snapshot);else load(range);return;}return baseRender.apply(this,arguments);};}
  window.dashboard=function(){return snapshot?html(snapshot):'<div class="ref-empty-screen">Loading live dashboard…</div>';};
  window.refreshReferenceDashboard=()=>load(range);
  // Authoritative post-login hook: startApp() is the point where the authenticated
  // shell becomes visible. Force the reference dashboard to load after that point,
  // even if another enhancer wrapped render() before this file was loaded.
  const baseStartApp=window.startApp;
  if(typeof baseStartApp==='function'&&!window.__msmsReferenceStartAppWrapped){
    window.__msmsReferenceStartAppWrapped=true;
    window.startApp=function(name=''){
      const result=baseStartApp.apply(this,arguments);
      setTimeout(()=>{if(token())load(range);},0);
      return result;
    };
  }
  // Do not fetch on public-home DOMContentLoaded: that request is unauthenticated and
  // can race with login. The wrapped render() below loads after a real sign-in.
  window.setInterval(()=>{if(!document.hidden&&typeof window.currentPageName==='function'&&window.currentPageName()==='dashboard'&&!loading)load(range);},15000);
})();

/* dashboard-mobile-stability-v6 */
(function () {
  function stabilizeDashboard() {
    var host = document.querySelector('.ref-dashboard');
    if (!host) return;
    host.classList.add('dashboard-mobile-stability-v6');
    host.style.width = '100%';
    host.style.maxWidth = '100%';
    host.style.boxSizing = 'border-box';
    host.style.minWidth = '0';
  }
  function run() {
    stabilizeDashboard();
    setTimeout(stabilizeDashboard, 50);
    setTimeout(stabilizeDashboard, 250);
    setTimeout(stabilizeDashboard, 700);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run, { once: true });
  } else {
    run();
  }
  window.addEventListener('resize', stabilizeDashboard, { passive: true });
})();

/* dashboard-navigation-authority-v9 */
(function(){
  'use strict';
  var originalOpenPage=window.openPage;
  if(typeof originalOpenPage==='function' && !window.__msmsDashboardOpenPageWrappedV9){
    window.__msmsDashboardOpenPageWrappedV9=true;
    window.openPage=function(page){
      var result=originalOpenPage.apply(this,arguments);
      if(page==='dashboard'){
        setTimeout(function(){
          if(typeof window.refreshReferenceDashboard==='function'){
            window.refreshReferenceDashboard();
          }
        },0);
        setTimeout(function(){
          if(typeof window.refreshReferenceDashboard==='function'){
            window.refreshReferenceDashboard();
          }
        },250);
      }
      return result;
    };
  }
})();
