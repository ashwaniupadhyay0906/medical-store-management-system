/* Final scoped repair: restores dashboard presentation only and makes Customer directory durable.
   No other module/functionality is modified. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${Number(v||0).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const apiHeaders=()=>({Authorization:token()?'Bearer '+token():'','Content-Type':'application/json'});

  /* ---------- Dashboard: restore the old Outstanding block + graph styling ---------- */
  function smoothGraph(days){
    const rows=Array.isArray(days)?days:[];
    const vals=rows.map(x=>Number(x.net||0));
    const max=Math.max(...vals.map(v=>Math.abs(v)),1),w=700,h=205,padY=22;
    const points=vals.map((v,i)=>({x:rows.length<=1?0:i*(w/Math.max(rows.length-1,1)),y:180-(Math.max(0,v)/max)*150}));
    let line='';
    if(points.length){
      line=`M ${points[0].x} ${points[0].y}`;
      for(let i=1;i<points.length;i++){
        const p0=points[i-1],p1=points[i],dx=(p1.x-p0.x)/2;
        line+=` C ${p0.x+dx} ${p0.y}, ${p1.x-dx} ${p1.y}, ${p1.x} ${p1.y}`;
      }
    } else line=`M0 180 L700 180`;
    const area=`${line} V205 H0 Z`;
    const labels=rows.map(x=>`<span>${esc(x.label||'')}</span>`).join('');
    return `<div class="chart"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><defs><linearGradient id="msms-sales-area" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#0a9a85" stop-opacity=".25"/><stop offset="1" stop-color="#0a9a85" stop-opacity="0"/></linearGradient></defs><path d="${area}" fill="url(#msms-sales-area)"/><path d="${line}" fill="none" stroke="#0a9a85" stroke-width="3"/></svg></div><div class="chart-labels">${labels}</div>`;
  }

  function liveClockMarkup(){
    const n=new Date();
    const date=new Intl.DateTimeFormat('en-IN',{weekday:'long',day:'2-digit',month:'long',year:'numeric'}).format(n);
    const time=new Intl.DateTimeFormat('en-IN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true}).format(n);
    return `<div class="dashboard-live-datetime" aria-label="Current date and time"><div class="dashboard-live-date"><span class="dashboard-live-icon">▣</span><span><small>Today</small><strong data-dashboard-live-date>${date}</strong></span></div><div class="dashboard-live-divider"></div><div class="dashboard-live-time"><span class="dashboard-live-icon">◷</span><span><small>Current time</small><strong data-dashboard-live-time>${time}</strong></span></div></div>`;
  }

  function startClock(){
    const tick=()=>{
      const d=document.querySelector('[data-dashboard-live-date]'),t=document.querySelector('[data-dashboard-live-time]');
      if(!d||!t)return;
      const n=new Date();
      d.textContent=new Intl.DateTimeFormat('en-IN',{weekday:'long',day:'2-digit',month:'long',year:'numeric'}).format(n);
      t.textContent=new Intl.DateTimeFormat('en-IN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true}).format(n);
    };
    clearInterval(window.__msmsRestoredDashboardClock);
    tick();
    window.__msmsRestoredDashboardClock=setInterval(tick,1000);
  }

  function restoreDashboardPresentation(){
    const root=$('#content');
    if(!root||!document.querySelector('.overview-head'))return;
    /* The durable live renderer owns the dashboard presentation. This legacy
       presentation patch must not rewrite its authoritative Outstanding block. */
    if(root.dataset.msmsDurableDashboard==='1')return;

    /* Restore date/time block that was lost when the live backend renderer replaced the old dashboard renderer. */
    if(!root.querySelector('.dashboard-live-datetime')){
      const head=root.querySelector('.overview-head');
      if(head)head.insertAdjacentHTML('afterend',liveClockMarkup());
    }

    /* Restore Outstanding as its original standalone panel below the four stat cards. */
    const cards=root.querySelector('.cards');
    if(cards){
      const outstanding=[...cards.children].find(el=>/outstanding\s+dues/i.test(el.textContent||''));
      if(outstanding){
        const salesDue=(outstanding.querySelector('small')?.textContent||'').match(/Sales dues\s+(₹[^·]+)/i)?.[1]||'₹0';
        const purchaseDue=(outstanding.querySelector('small')?.textContent||'').match(/Purchase dues\s+(₹.+)$/i)?.[1]||'₹0';
        const amount=outstanding.querySelector('.amount')?.textContent||'₹0';
        const panel=document.createElement('section');
        panel.className='dashboard-outstanding panel';
        panel.innerHTML=`<div><h3>Outstanding dues</h3><p>Pending customer and supplier amounts.</p></div><div class="dashboard-dues"><div><span>Sales dues</span><strong>${esc(salesDue)}</strong></div><div><span>Purchase dues</span><strong>${esc(purchaseDue)}</strong></div></div>`;
        outstanding.remove();
        cards.insertAdjacentElement('afterend',panel);
        panel.dataset.restored='1';
      }
    }

    /* Restore the old smooth area graph while keeping the current live values. */
    const overview=[...root.querySelectorAll('.dashboard-grid .panel')].find(p=>/sales overview/i.test(p.querySelector('h3')?.textContent||''));
    const liveDays=Array.isArray(window.__msmsLastDashboardDays)?window.__msmsLastDashboardDays:[];
    if(overview && liveDays.length){
      const graphSignature=JSON.stringify(liveDays);
      const chart=overview.querySelector('.chart');
      const labels=chart?.nextElementSibling;
      if(chart && overview.dataset.graphSignature!==graphSignature){
        if(labels?.classList?.contains('chart-labels')) labels.remove();
        chart.outerHTML=smoothGraph(liveDays);
        const newChart=overview.querySelector('.chart');
        if(newChart)newChart.dataset.oldStyleRestored='1';
        overview.dataset.graphSignature=graphSignature;
      }
    }
    startClock();
  }

  /* The backend live renderer stores the current overview data here without changing its API. */
  const oldRefresh=window.refreshLiveDashboard;
  if(typeof oldRefresh==='function'&&!window.__msmsPresentationRefreshWrapped){
    window.__msmsPresentationRefreshWrapped=true;
    window.refreshLiveDashboard=async function(){
      const result=await oldRefresh.apply(this,arguments);
      setTimeout(restoreDashboardPresentation,0);
      setTimeout(restoreDashboardPresentation,80);
      return result;
    };
  }
  /* Capture live graph days from the backend's network response without altering that response. */
  const nativeFetch=window.fetch;
  if(nativeFetch&&!window.__msmsDashboardFetchCapture){
    window.__msmsDashboardFetchCapture=true;
    window.fetch=function(input,init){
      return nativeFetch.apply(this,arguments).then(response=>{
        try{
          const url=typeof input==='string'?input:(input&&input.url)||'';
          if(url.includes('/api/dashboard-summary')){
            response.clone().json().then(j=>{window.__msmsLastDashboardDays=Array.isArray(j.salesOverview)?j.salesOverview:[];setTimeout(restoreDashboardPresentation,0)}).catch(()=>{});
          }
        }catch{}
        return response;
      });
    };
  }
  document.addEventListener('DOMContentLoaded',()=>setTimeout(restoreDashboardPresentation,150));
  setTimeout(restoreDashboardPresentation,300);

  /* ---------- Customer directory: durable save + immediate display ---------- */
  function localData(){return typeof storeData==='function'?storeData():{};}
  function persistCustomers(d){
    if(typeof saveStore==='function')saveStore(d);
    const rows=Array.isArray(d.customers)?d.customers:[];
    if(!token()||!rows.length)return;
    fetch('/api/entities',{method:'PUT',headers:apiHeaders(),body:JSON.stringify({type:'customers',records:rows})}).catch(e=>console.warn('Customer database sync:',e.message));
  }
  function customerForm(){
    modal('Add Customer','Save complete customer details for future billing.',`
      <div class="form-grid">
        <label>Customer name *<input id="entity-name"></label>
        <label>Mobile<input id="entity-mobile"></label>
        <label>Email<input id="entity-email" type="email"></label>
        <label>Address<input id="entity-address"></label>
        <label>City<input id="entity-city"></label>
        <label>State<input id="entity-state"></label>
        <label>PIN Code<input id="entity-pin"></label>
        <label>Doctor name<input id="entity-doctor"></label>
      </div>`,'Save');
    const save=$('#modal-save');
    if(!save)return;
    save.onclick=async()=>{
      const name=$('#entity-name')?.value.trim();
      if(!name){notify('Customer name is required');return;}
      const d=localData();d.customers=Array.isArray(d.customers)?d.customers:[];
      const mobile=$('#entity-mobile')?.value.trim()||'';
      let existing=d.customers.find(x=>String(x.name||'').trim().toLowerCase()===name.toLowerCase()&&(!mobile||String(x.mobile||'')===mobile));
      if(existing){
        Object.assign(existing,{name,mobile,email:$('#entity-email')?.value.trim()||'',address:$('#entity-address')?.value.trim()||'',city:$('#entity-city')?.value.trim()||'',state:$('#entity-state')?.value.trim()||'',pin:$('#entity-pin')?.value.trim()||'',doctor:$('#entity-doctor')?.value.trim()||''});
      }else{
        const id=Date.now()+Math.floor(Math.random()*10000);
        const customerId=typeof generateConfiguredCustomerId==='function'?generateConfiguredCustomerId():`PM${String(id).slice(-6)}`;
        d.customers.unshift({id,name,customerId,mobile,email:$('#entity-email')?.value.trim()||'',address:$('#entity-address')?.value.trim()||'',city:$('#entity-city')?.value.trim()||'',state:$('#entity-state')?.value.trim()||'',pin:$('#entity-pin')?.value.trim()||'',doctor:$('#entity-doctor')?.value.trim()||''});
      }
      persistCustomers(d);
      $('#account-modal')?.classList.add('hidden');
      if(typeof render==='function')render('customers');
      notify('Customer saved');
    };
  }

  const oldOpenEntity=window.openEntityForm;
  if(!window.__msmsCustomerSaveRepair){
    window.__msmsCustomerSaveRepair=true;
    window.openEntityForm=function(kind){
      if(kind==='customers'){customerForm();return;}
      if(typeof oldOpenEntity==='function')return oldOpenEntity.apply(this,arguments);
    };
  }

  /* Refresh Customer directory from MySQL when opened, then merge it into the local cache. */
  const baseRender=window.render;
  if(typeof baseRender==='function'&&!window.__msmsCustomerRenderRepair){
    window.__msmsCustomerRenderRepair=true;
    window.render=function(page){
      const result=baseRender.apply(this,arguments);
      if(page==='customers'&&token()){
        fetch('/api/entities?type=customers',{headers:{Authorization:'Bearer '+token()},cache:'no-store'}).then(r=>r.ok?r.json():null).then(j=>{
          if(!j||!Array.isArray(j.records))return;
          const d=localData();d.customers=Array.isArray(d.customers)?d.customers:[];
          const map=new Map(d.customers.map(x=>[String(x.customerId||`${x.name||''}|${x.mobile||''}`).toLowerCase(),x]));
          let changed=false;
          j.records.forEach(row=>{
            const k=String(row.customerId||`${row.name||''}|${row.mobile||''}`).toLowerCase(),old=map.get(k);
            if(old)Object.assign(old,row);else{d.customers.push(row);changed=true;}
          });
          if(changed&&typeof saveStore==='function')saveStore(d);
          if(typeof baseRender==='function'&&document.querySelector('#customers-results')){baseRender.call(this,page);}
        }).catch(e=>console.warn('Customer directory load:',e.message));
      }
      return result;
    };
  }
})();
