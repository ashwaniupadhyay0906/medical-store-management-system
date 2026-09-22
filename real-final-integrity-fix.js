/* Pragati Medical Store — Real integrity / UI preservation fix
 * Loaded last. Keeps the existing screenshot UI and repairs the data contracts
 * behind Returns, Sold Items, Reports, Finance and Profile.
 */
(function(){
  'use strict';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  async function api(url,options={}){const headers={Accept:'application/json',...(options.body!==undefined?{'Content-Type':'application/json'}:{}),...(options.headers||{})};const t=token();if(t)headers.Authorization='Bearer '+t;const r=await fetch(url,{...options,headers,cache:'no-store'});const out=await r.json().catch(()=>({}));if(!r.ok)throw new Error(out.error||`Request failed (${r.status})`);return out}
  const notify=m=>window.notify?.(m);

  /* ---------- Profile: one authoritative source everywhere ---------- */
  async function syncProfile(){
    try{
      const out=await api('/api/profile');
      const u=out?.user;if(!u)return;
      window.__MSMS_AUTH_USER=window.__MSMS_AUTH_USER||{};
      window.__MSMS_AUTH_USER={...window.__MSMS_AUTH_USER,...u,photo:u.profilePhoto||u.photo||''};
      if(typeof window.currentUser==='object'&&window.currentUser){
        Object.assign(window.currentUser,u,{photo:u.profilePhoto||u.photo||''});
      }
      if(typeof window.updateUserUI==='function')window.updateUserUI();
      if(typeof window.renderAccountFooter==='function')window.renderAccountFooter();
    }catch(e){console.debug('Authoritative profile refresh skipped:',e.message)}
  }

  /* ---------- Remove obsolete Language Settings forever ---------- */
  function removeLanguage(){
    document.querySelectorAll('button,a,[role="button"],li,.option-row').forEach(el=>{
      const text=(el.textContent||'').trim();
      if(/language settings/i.test(text))el.remove();
    });
  }

  /* ---------- Returns: database-backed returned/available quantities ---------- */
  let returnSyncTimer=0;
  async function syncReturnAvailability(){
    const typeEl=document.getElementById('return-type'),refEl=document.getElementById('return-reference');
    if(!typeEl||!refEl)return;
    const type=String(typeEl.value||'sale').toLowerCase();
    const reference=String(refEl.value||'').trim();
    if(!reference)return;
    try{
      const d=typeof window.storeData==='function'?window.storeData():{};
      const records=type==='sale'?(d.sales||[]):(d.purchases||[]);
      const key=type==='sale'?'invoice':'orderNo';
      const local=records.find(x=>String(x?.[key]||'')===reference);
      const refId=Number(local?.id||0);
      if(!refId)return;
      const [history,source]=await Promise.all([
        api(`/api/returns/history?type=${type==='sale'?'SALE':'PURCHASE'}`),
        type==='sale'?api(`/api/invoices/persistent?id=${refId}`):Promise.resolve(null)
      ]);
      const returns=(history.records||[]).filter(r=>Number(r.referenceId||0)===refId);
      const returned=new Map();
      for(const r of returns){
        for(const x of (r.items||[])){
          const k=`${String(x.name||'').trim().toLowerCase()}|${String(x.batch||'').trim().toLowerCase()}`;
          returned.set(k,(returned.get(k)||0)+Number(x.qty||0));
        }
      }
      const items=type==='sale'?(source?.invoices?.[0]?.items||local?.items||[]):(local?.items||[]);
      const checks=[...document.querySelectorAll('.return-line-check')];
      checks.forEach((check,index)=>{
        const row=check.closest('tr');const item=items[index];if(!row||!item)return;
        const k=`${String(item.name||item.medicineName||'').trim().toLowerCase()}|${String(item.batch||item.batchNo||'').trim().toLowerCase()}`;
        const sold=Number(item.qty??item.quantity??0),used=Number(returned.get(k)||0),available=Math.max(0,sold-used);
        const cells=row.children;
        if(cells[4])cells[4].textContent=String(used);
        if(cells[5])cells[5].textContent=String(available);
        check.disabled=available<=0;
        const input=row.querySelector('.return-line-qty');
        if(input){input.max=String(available);if(Number(input.value||0)>available)input.value=String(available);input.disabled=available<=0;}
      });
      /* Keep the summary's Previous returns amount authoritative. */
      const previousAmount=returns.reduce((sum,r)=>sum+Number(r.amount||0),0);
      document.querySelectorAll('#return-summary .summary-line').forEach(line=>{
        if(/previous returns/i.test(line.textContent||'')){
          const value=line.querySelector('span:last-child');if(value)value.textContent=`− ${money(previousAmount)}`;
        }
      });
    }catch(e){console.debug('Return availability refresh:',e.message)}
  }
  function scheduleReturnSync(){clearTimeout(returnSyncTimer);returnSyncTimer=setTimeout(syncReturnAvailability,120)}

  /* ---------- Original invoice/return viewer in the SAME WINDOW ---------- */
  function ensureViewerStyle(){
    if(document.getElementById('msms-real-viewer-style'))return;
    const s=document.createElement('style');s.id='msms-real-viewer-style';s.textContent=`
      .msms-real-viewer{position:fixed;inset:0;z-index:200000;background:rgba(12,45,40,.45);display:flex;align-items:center;justify-content:center;padding:18px}
      .msms-real-viewer-card{width:min(1180px,97vw);height:min(94vh,900px);background:#fff;border-radius:16px;box-shadow:0 24px 80px rgba(0,0,0,.25);display:flex;flex-direction:column;overflow:hidden}
      .msms-real-viewer-head{height:58px;flex:0 0 58px;border-bottom:1px solid #dce8e5;display:flex;align-items:center;justify-content:space-between;padding:0 16px 0 20px;font-weight:800;color:#173f47}
      .msms-real-viewer-actions{display:flex;gap:8px}.msms-real-viewer-actions button{border:1px solid #d5e4e0;background:#fff;border-radius:8px;padding:9px 14px;font-weight:700;cursor:pointer;color:#315d58}.msms-real-viewer-actions .primary{background:#079e8d;color:#fff;border-color:#079e8d}
      .msms-real-viewer-frame{width:100%;height:100%;border:0;background:#fff}
    `;document.head.appendChild(s);
  }
  function closeViewer(){document.querySelector('.msms-real-viewer')?.remove()}
  function printMarkup(markup){
    const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:-10000px;top:0;width:1px;height:1px;border:0;visibility:hidden';document.body.appendChild(frame);
    frame.srcdoc=String(markup).replace('</head>','<style>@page{size:A4 portrait;margin:10mm}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head>');
    frame.onload=()=>setTimeout(()=>{try{frame.contentWindow.focus();frame.contentWindow.print()}finally{setTimeout(()=>frame.remove(),1200)}},180);
  }
  function showViewer(title,markup,autoPrint){
    ensureViewerStyle();closeViewer();
    const overlay=document.createElement('div');overlay.className='msms-real-viewer';
    overlay.innerHTML=`<section class="msms-real-viewer-card"><header class="msms-real-viewer-head"><span>${esc(title)}</span><div class="msms-real-viewer-actions"><button class="primary" data-print>Print</button><button data-close>Close</button></div></header><iframe class="msms-real-viewer-frame" title="${esc(title)}"></iframe></section>`;
    document.body.appendChild(overlay);
    const frame=overlay.querySelector('iframe');frame.srcdoc=markup;
    overlay.querySelector('[data-close]').onclick=closeViewer;
    overlay.querySelector('[data-print]').onclick=()=>printMarkup(markup);
    overlay.addEventListener('click',e=>{if(e.target===overlay)closeViewer()});
    if(autoPrint)setTimeout(()=>printMarkup(markup),350);
  }
  async function liveInvoice(id,print){
    try{
      const out=await api(`/api/invoices/persistent?id=${encodeURIComponent(id)}`),sale=out.invoices?.[0];
      if(!sale)throw new Error('Original invoice was not found.');
      const markup=typeof window.professionalInvoiceMarkup==='function'?window.professionalInvoiceMarkup(sale):(typeof window.invoiceMarkup==='function'?window.invoiceMarkup(sale):'');
      if(!markup)throw new Error('Original invoice layout is unavailable.');
      showViewer(`Invoice ${sale.invoice||''}`,markup,print);
    }catch(e){notify(e.message)}
  }
  async function liveReturn(id,print){
    try{
      const out=await api(`/api/returns/invoice?id=${encodeURIComponent(id)}`),inv=out.invoice;
      if(!inv)throw new Error('Return invoice was not found.');
      const entry={returnNo:inv.returnNo,type:inv.type,reference:inv.reference,date:inv.date,time:'',reason:inv.reason,amount:inv.amount,originalAmount:inv.originalAmount,revisedAmount:inv.revisedAmount,customer:inv.type==='sale'?inv.party:'',supplier:inv.type==='purchase'?inv.party:'',items:(inv.items||[]).map(x=>({name:x.name,batch:x.batch,qty:x.qty,price:x.price,amount:x.amount}))};
      const markup=typeof window.returnInvoiceMarkup==='function'?window.returnInvoiceMarkup(entry):`<html><body><h2>${esc(inv.returnNo)}</h2></body></html>`;
      showViewer(`${inv.type==='sale'?'Sales':'Purchase'} Return ${inv.returnNo}`,markup,print);
    }catch(e){notify(e.message)}
  }
  document.addEventListener('click',e=>{
    const sv=e.target.closest('[data-sold-view]'),sp=e.target.closest('[data-sold-print]'),rv=e.target.closest('[data-return-view]'),rp=e.target.closest('[data-return-print]');
    if(sv||sp){e.preventDefault();e.stopImmediatePropagation();const id=Number((sv||sp).dataset.soldView||(sv||sp).dataset.soldPrint||0);if(id)liveInvoice(id,Boolean(sp));return}
    if(rv||rp){e.preventDefault();e.stopImmediatePropagation();const id=Number((rv||rp).dataset.returnView||(rv||rp).dataset.returnPrint||0);if(id)liveReturn(id,Boolean(rp));}
  },true);

  /* ---------- Reports: exactly one return-status panel ---------- */
  function dedupeReportReturnPanels(){
    const root=document.getElementById('reports-root');if(!root)return;
    const panels=[...root.querySelectorAll('.report-return-status-panel')];
    panels.slice(1).forEach(x=>x.remove());
  }

  /* ---------- Hook renders without replacing any page UI ---------- */
  function afterRender(page){
    removeLanguage();
    if(page==='returns')scheduleReturnSync();
    if(page==='reports')setTimeout(dedupeReportReturnPanels,50);
    if(page==='dashboard'||page==='expenses'||page==='reports'||page==='inventory')setTimeout(syncProfile,100);
  }
  const baseRender=window.render;
  if(typeof baseRender==='function'&&!window.__realFinalIntegrityRender){
    window.__realFinalIntegrityRender=true;
    window.render=function(page='dashboard'){const result=baseRender.apply(this,arguments);setTimeout(()=>afterRender(page),0);return result};
  }
  document.addEventListener('change',e=>{if(e.target?.id==='return-type'||e.target?.id==='return-reference')scheduleReturnSync()});
  document.addEventListener('input',e=>{if(e.target?.classList?.contains('return-line-qty'))scheduleReturnSync()});
  const observer=new MutationObserver(()=>{removeLanguage();dedupeReportReturnPanels();if(document.getElementById('return-type'))scheduleReturnSync()});
  observer.observe(document.documentElement,{childList:true,subtree:true});
  document.addEventListener('DOMContentLoaded',()=>{removeLanguage();syncProfile();setTimeout(syncReturnAvailability,400)});
  window.msmsRealFinalIntegrityFix={syncProfile,syncReturnAvailability,dedupeReportReturnPanels,liveInvoice,liveReturn};
})();
