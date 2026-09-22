/* Return reporting consistency layer.
 * Keeps existing UI components but makes dashboard/reports/finance use the same
 * return-aware numbers and status semantics. */
(function(){
  'use strict';
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${Number(v||0).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(String(v??'')):String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const statusClass=s=>String(s||'').toLowerCase().includes('fully')?'okay':'warning';

  /* Fix the legacy salesOverview renderer used by older dashboard fallbacks.
     It must plot daily net sales, not a running cumulative value. */
  window.salesOverview=function(sales){
    const data=typeof window.storeData==='function'?window.storeData():{sales:[],returns:[]};
    const source=Array.isArray(sales)?sales:[];
    const returns=(data.returns||[]).filter(r=>String(r.type||r.returnType||'').toLowerCase()==='sale');
    const days=Array.from({length:7},(_,i)=>{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-6+i);return d;});
    const same=(v,d)=>{const raw=String(v||'').trim();if(!raw)return false;if(/^\d{2}\/\d{2}\/\d{4}/.test(raw)){const [dd,mm,yyyy]=raw.slice(0,10).split('/');return `${yyyy}-${mm}-${dd}`===d.toISOString().slice(0,10)}const parsed=new Date(raw);return !Number.isNaN(parsed.valueOf())&&parsed.toDateString()===d.toDateString()||raw.slice(0,10)===d.toISOString().slice(0,10)};
    const daily=days.map(d=>{const sold=source.filter(x=>same(x.date,d)).reduce((a,x)=>a+Number(x.amount||0),0);const returned=returns.filter(x=>same(x.date,d)).reduce((a,x)=>a+Number(x.amount||0),0);return {label:d.toLocaleDateString('en-IN',{weekday:'short'}),value:Math.max(0,sold-returned)};});
    const values=daily.map(x=>x.value),total=values.reduce((a,b)=>a+b,0),max=Math.max(...values,1),width=700,height=220,points=values.map((v,i)=>({x:18+i*((width-36)/6),y:height-28-(v/max)*145}));
    const curve=points.map((p,i)=>i?`C ${(points[i-1].x+p.x)/2} ${points[i-1].y}, ${(points[i-1].x+p.x)/2} ${p.y}, ${p.x} ${p.y}`:`M ${p.x} ${p.y}`).join(' '),area=`${curve} L ${points.at(-1).x} ${height-12} L ${points[0].x} ${height-12} Z`;
    return `<article class="panel"><div class="panel-header"><div><h3>Sales overview</h3><div class="sales-total">${money(total)} <small>Net sales after returns</small></div></div><select><option>This week</option></select></div><div class="chart"><svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><defs><linearGradient id="sales-fill-return-aware" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#0a9a85" stop-opacity=".32"/><stop offset="1" stop-color="#0a9a85" stop-opacity=".02"/></linearGradient></defs><path d="${area}" fill="url(#sales-fill-return-aware)"/><path d="${curve}" fill="none" stroke="#079b86" stroke-width="4" stroke-linecap="round"/></svg></div><div class="chart-labels">${daily.map(x=>`<span>${x.label}</span>`).join('')}</div></article>`;
  };

  /* Make the shared dashboard chart explicitly use netSales. */
  if(window.MSMSCharts?.salesOverview){
    const shared=window.MSMSCharts.salesOverview.renderDashboard;
    if(typeof shared==='function')window.MSMSCharts.salesOverview.renderDashboard=function(rows){
      return shared(Array.isArray(rows)?rows.map(x=>({...x,net:Number(x.netSales??x.net??0)})):rows);
    };
  }

  /* Dashboard: show the selected period's net total and latest return statuses. */
  if(typeof window.refreshSingleSourceDashboard==='function'&&!window.__returnReportingDashboardWrapped){
    window.__returnReportingDashboardWrapped=true;
    const originalRefresh=window.refreshSingleSourceDashboard;
    window.refreshSingleSourceDashboard=function(){return originalRefresh.apply(this,arguments)};
  }

  /* Patch the already-rendered dashboard return panel after every live refresh. */
  const patchDashboard=()=>{
    const content=document.getElementById('content');
    if(!content||typeof window.currentPageName!=='function'||window.currentPageName()!=='dashboard')return;
    fetch('/api/dashboard-summary',{cache:'no-store',headers:(()=>{const h={};const t=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession');if(t)h.Authorization=`Bearer ${t}`;return h})()}).then(r=>r.ok?r.json():null).then(d=>{
      if(!d)return;
      const rows=Array.isArray(d.returnStatuses)?d.returnStatuses:[];
      const period=Array.isArray(d.salesOverview)?d.salesOverview.reduce((a,x)=>a+Number(x.net||x.netSales||0),0):Number(d.cards?.netSales||0);
      const title=[...content.querySelectorAll('.panel')].find(p=>p.textContent.includes('Sales overview'))?.querySelector('.sales-total');
      if(title)title.innerHTML=`${money(period)} <small>Net sales after returns</small>`;
      const panels=[...content.querySelectorAll('.panel')];
      const panel=panels.find(p=>p.textContent.includes('Sales return details'));
      if(panel){const body=rows.length?`<table class="table"><thead><tr><th>RETURN</th><th>INVOICE</th><th>CUSTOMER</th><th>AMOUNT</th><th>STATUS</th></tr></thead><tbody>${rows.slice(0,8).map(x=>`<tr><td><strong>${esc(x.returnNo)}</strong></td><td>${esc(x.invoiceNo||'')}</td><td>${esc(x.customer||'Walk-in Customer')}</td><td><strong>${money(x.amount)}</strong></td><td><span class="status ${statusClass(x.status)}">${esc(x.status)}</span></td></tr>`).join('')}</tbody></table>`:'<div class="empty">No sales returns recorded.</div>';const target=[...panel.children].find(x=>x.tagName==='TABLE'||x.classList?.contains('empty')||x.classList?.contains('activity-list'));if(target)target.outerHTML=body;else panel.insertAdjacentHTML('beforeend',body);}
    }).catch(()=>{});
  };
  document.addEventListener('DOMContentLoaded',()=>setTimeout(patchDashboard,350));
  window.addEventListener('pageshow',()=>setTimeout(patchDashboard,350));
  const nativeFetch=window.fetch.bind(window);
  if(!window.__returnReportingFetchWrapped){window.__returnReportingFetchWrapped=true;window.fetch=async function(resource,options){const response=await nativeFetch(resource,options);try{const url=typeof resource==='string'?resource:(resource?.url||'');if(url.includes('/api/dashboard-summary')&&response.ok)setTimeout(patchDashboard,120)}catch{}return response}}

  /* Reports: add return status table without replacing the existing report layout. */
  const patchReport=()=>{
    const root=document.getElementById('reports-root');if(!root)return;
    const d=window.__msmsReportData||null;
    if(!d)return;
  };
  /* Wrap the report renderer so return status is appended to the Sales tab. */
  if(window.__msmsReportReturnStatusWrapped!==true){
    window.__msmsReportReturnStatusWrapped=true;
    const wait=()=>{
      const root=document.getElementById('reports-root');if(!root)return;
      if(root.querySelector('.report-return-status-panel')||window.__msmsReturnStatusFetchPending)return;
      const salesGrid=root.querySelector('.report-sales-grid');
      if(!salesGrid)return;
      window.__msmsReturnStatusFetchPending=true;
      const url='/api/reports/summary?from='+encodeURIComponent(document.getElementById('report-from')?.value||'')+'&to='+encodeURIComponent(document.getElementById('report-to')?.value||'');
      const t=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession');const headers=t?{Authorization:`Bearer ${t}`}:{ };
      fetch(url,{headers,cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>{
        if(!d||!Array.isArray(d.returnStatuses)||!d.returnStatuses.length)return;
        if(root.querySelector('.report-return-status-panel'))return;
        const seen=new Set(),rows=d.returnStatuses.filter(x=>{const k=String(x.id||x.returnNo||'');if(seen.has(k))return false;seen.add(k);return true}).slice(0,50);
        const section=document.createElement('section');section.className='report-panel report-wide report-return-status-panel';section.innerHTML=`<div class="report-panel-head"><h3>Sales Return Status</h3><span>Actual return transactions</span></div><div class="report-table-wrap"><table class="report-table"><thead><tr><th>Return Invoice</th><th>Original Invoice</th><th>Customer</th><th>Returned Amount</th><th>Status</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.returnNo)}</td><td>${esc(x.invoiceNo||'—')}</td><td>${esc(x.customer||'Walk-in Customer')}</td><td>${money(x.amount)}</td><td><span class="status ${statusClass(x.status)}">${esc(x.status)}</span></td></tr>`).join('')}</tbody></table></div>`;salesGrid.appendChild(section);
      }).catch(()=>{}).finally(()=>{window.__msmsReturnStatusFetchPending=false});
    };
    document.addEventListener('DOMContentLoaded',()=>setTimeout(wait,500));
    const obs=new MutationObserver(()=>setTimeout(wait,100));obs.observe(document.documentElement,{childList:true,subtree:true});
  }
})();
