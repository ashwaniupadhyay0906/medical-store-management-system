/* Final targeted Sales/Purchase Dues live + clear-state patch.
   Scope: dashboard Outstanding dues and dues controls only. */
(function(){
  'use strict';
  if(window.__msmsDuesLiveFinalPatch)return;
  window.__msmsDuesLiveFinalPatch=true;
  const n=v=>Math.max(0,Number(v)||0);
  const txt=v=>String(v??'').trim();
  const key=v=>txt(v).toLowerCase().replace(/\\s+/g,' ');
  const data=()=>typeof storeData==='function'?storeData():{sales:[],purchases:[],returns:[],duePayments:[],dueGeneratedInvoices:[]};
  const save=d=>typeof saveStore==='function'&&saveStore(d);

  function baseDue(record,type){
    const stored=n(record?._dueBase);
    if(stored>0)return stored;
    return n(type==='sale'?record?.amount:record?.total);
  }
  function returnedFor(d,type,record){
    const ref=key(type==='sale'?record?.invoice:record?.orderNo);
    return (d.returns||[]).filter(r=>{
      const rt=key(r.type||r.returnType);
      if(type==='sale'&&!rt.includes('sale'))return false;
      if(type==='purchase'&&!rt.includes('purchase'))return false;
      return key(r.reference||r.invoiceNo||r.orderNo)===ref;
    }).reduce((s,r)=>s+n(r.amount||r.returnAmount),0);
  }
  function invoiceDue(d,type,r){
    const base=baseDue(r,type),returned=Math.min(base,returnedFor(d,type,r)),paid=n(r.amountPaid);
    return Math.max(0,base-returned-paid);
  }
  function allCreditParties(type,d){
    const source=type==='sale'?(d.sales||[]):(d.purchases||[]),map=new Map();
    source.filter(r=>key(r.payment)==='credit').forEach(r=>{
      const party=txt(type==='sale'?r.customer:r.supplier)||'Walk-in Customer',k=key(party);
      if(!map.has(k))map.set(k,{party,records:[]});map.get(k).records.push(r);
    });
    return [...map.values()].map(g=>{
      const invoiceDueTotal=g.records.reduce((s,r)=>s+invoiceDue(d,type,r),0);
      const groupedPaid=(d.duePayments||[]).filter(p=>key(p.type)===type&&key(p.party)===key(g.party)&&key(p.reference).startsWith('group:')&&!p.appliedToInvoices).reduce((s,p)=>s+n(p.amount),0);
      const total=Math.max(0,invoiceDueTotal-groupedPaid);
      return {...g,total};
    });
  }

  /* Keep cleared customer/supplier rows in the dues page so controls become disabled
     instead of disappearing. A later credit transaction automatically makes them active. */
  function patchGroupedRows(){
    if(typeof window.refreshGroupedDues!=='function' || typeof window.render!=='function')return;
    if(window.__msmsDuesGroupedDrawPatched)return;
    window.__msmsDuesGroupedDrawPatched=true;
    const sourceDraw=window.refreshGroupedDues;
    /* The grouped module's draw is private, so re-render its result after each page render
       with a targeted DOM augmentation for zero-balance historical parties. */
    const baseRender=window.render;
    window.render=function(page='dashboard'){
      const result=baseRender.apply(this,arguments);
      if(page==='sales-dues'||page==='purchase-dues')setTimeout(()=>augmentClearedRows(page==='sales-dues'?'sale':'purchase'),0);
      return result;
    };
    function augmentClearedRows(type){
      const root=document.getElementById('grouped-due-results');if(!root)return;
      const d=data(),parties=allCreditParties(type,d),existing=new Set([...root.querySelectorAll('[data-view-party]')].map(x=>key(x.dataset.viewParty)));
      const table=root.querySelector('tbody');if(!table)return;
      const rows=parties.filter(g=>g.total<=0&&!existing.has(key(g.party)));
      if(!rows.length)return;
      rows.forEach((g,i)=>{
        const tr=document.createElement('tr');
        tr.innerHTML=`<td><strong>${escapeHtmlSafe(g.party)}</strong><small>Due cleared</small></td><td><strong>₹0</strong></td><td><button type="button" class="more" data-view-party="${attrSafe(g.party)}">View dues</button> <button type="button" class="more" data-history-party="${attrSafe(g.party)}">History</button></td><td><input type="number" min="0.01" placeholder="Enter amount" disabled style="min-width:120px;opacity:.55"></td><td><button type="button" class="primary" disabled style="opacity:.55">${type==='sale'?'Receive amount':'Pay amount'}</button> <button type="button" class="secondary" disabled style="opacity:.55">Generate new Invoice</button></td>`;
        table.appendChild(tr);
      });
      table.querySelectorAll('[data-view-party],[data-history-party]').forEach(btn=>{
        if(btn.dataset.bound==='1')return;btn.dataset.bound='1';
        if(btn.dataset.viewParty)btn.onclick=()=>window.openDues?.(type,btn.dataset.viewParty);
        if(btn.dataset.historyParty)btn.onclick=()=>window.openHistory?.(type,btn.dataset.historyParty);
      });
    }
    const escapeHtmlSafe=v=>typeof escapeHtml==='function'?escapeHtml(v):txt(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const attrSafe=v=>escapeHtmlSafe(v);
  }

  /* Ensure grouped payment success immediately updates the dashboard. */
  const oldReceive=window.receiveParty;
  if(typeof oldReceive==='function'&&!window.__msmsReceivePartyLiveWrapped){
    window.__msmsReceivePartyLiveWrapped=true;
    window.receiveParty=async function(){
      const result=await oldReceive.apply(this,arguments);
      try{if(typeof window.refreshLiveDashboard==='function')setTimeout(()=>window.refreshLiveDashboard(),120)}catch{}
      return result;
    };
  }
  const oldDuePayment=window.receiveDuePayment;
  if(typeof oldDuePayment==='function'&&!window.__msmsReceiveDueLiveWrapped){
    window.__msmsReceiveDueLiveWrapped=true;
    window.receiveDuePayment=function(){
      const result=oldDuePayment.apply(this,arguments);
      setTimeout(()=>{try{window.refreshLiveDashboard?.()}catch{}},120);
      return result;
    };
  }

  /* Dashboard Outstanding is refreshed independently every second while visible,
     using the real dashboard-summary endpoint. This updates only the two amounts. */
  async function refreshOutstandingOnly(){
    if(document.getElementById('app')?.classList.contains('hidden'))return;
    if(typeof currentPageName==='function'&&currentPageName()!=='dashboard')return;
    if(document.getElementById('content')?.dataset.msmsDurableDashboard==='1')return;
    try{
      const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
      const h=token?{Authorization:'Bearer '+token}:{};
      const r=await fetch('/api/dashboard-summary',{headers:h,cache:'no-store'});if(!r.ok)return;
      const j=await r.json(),c=j.cards||{};
      const sales=typeof money==='function'?money(n(c.salesDue)): `₹${n(c.salesDue).toLocaleString('en-IN')}`;
      const purchase=typeof money==='function'?money(n(c.purchaseDue)): `₹${n(c.purchaseDue).toLocaleString('en-IN')}`;
      const block=document.querySelector('.dashboard-outstanding');
      if(block){const vals=block.querySelectorAll('.dashboard-dues strong');if(vals[0])vals[0].textContent=sales;if(vals[1])vals[1].textContent=purchase;return;}
      const cards=document.querySelector('.cards');
      if(cards){const card=[...cards.children].find(x=>/outstanding dues/i.test(x.textContent||''));const small=card?.querySelector('small');if(small)small.textContent=`Sales dues ${sales} · Purchase dues ${purchase}`;}
    }catch(e){console.warn('Outstanding live refresh:',e.message)}
  }
  window.__msmsDuesLiveInterval=setInterval(()=>{if(!window.__msmsSingleDashboardController)refreshOutstandingOnly()},3000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshOutstandingOnly()});
  document.addEventListener('DOMContentLoaded',()=>setTimeout(refreshOutstandingOnly,500));
  patchGroupedRows();
})();
