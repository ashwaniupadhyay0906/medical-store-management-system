/* Pragati Medical Store — authoritative backend + legacy UI preservation bridge.
 * Keeps the established screenshot-aligned UI intact while applying the new
 * database-authoritative workflows without replacing page layouts.
 */
(function(){
  'use strict';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN',{minimumFractionDigits:0,maximumFractionDigits:2})}`;
  const token=()=>typeof window.getAuthToken==='function'?String(window.getAuthToken()||''):(localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||localStorage.getItem('msmsToken')||localStorage.getItem('token')||'');
  async function api(url,options={}){const headers={'Accept':'application/json',...(options.body!==undefined?{'Content-Type':'application/json'}:{}),...(options.headers||{})};const t=token();if(t)headers.Authorization='Bearer '+t;const r=await fetch(url,{...options,headers,cache:'no-store'});const out=await r.json().catch(()=>({}));if(!r.ok)throw new Error(out.error||`Request failed (${r.status})`);return out}
  const notify=m=>window.notify?.(m);

  /* Remove only the obsolete Sold Items status option. The original UI/layout
     remains untouched. */
  function cleanSoldStatus(){
    const select=document.getElementById('sold-status');
    if(select) [...select.options].forEach(o=>{if(/^returned$/i.test(o.value||o.textContent||''))o.remove()});
  }

  function ensureStyles(){
    if(document.getElementById('msms-preserve-fix-style'))return;
    const s=document.createElement('style');s.id='msms-preserve-fix-style';s.textContent=`
      .msms-preserve-overlay{position:fixed;inset:0;z-index:100000;background:rgba(12,45,40,.42);display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box}
      .msms-preserve-dialog{width:min(1180px,96vw);max-height:94vh;overflow:auto;background:#fff;border-radius:18px;box-shadow:0 24px 70px rgba(10,50,44,.25)}
      .msms-preserve-head{position:sticky;top:0;z-index:3;background:#fff;border-bottom:1px solid #dce9e5;padding:15px 20px;display:flex;align-items:center;justify-content:space-between;gap:15px}
      .msms-preserve-head strong{font-size:18px;color:#173d45}.msms-preserve-actions{display:flex;gap:8px}.msms-preserve-actions button{border:1px solid #d6e5e1;border-radius:8px;background:#fff;padding:9px 14px;cursor:pointer;font-weight:700;color:#365e58}.msms-preserve-actions .primary{background:#0a9e8c;color:#fff;border-color:#0a9e8c}.msms-preserve-body{padding:18px;background:#eef4f2}.msms-preserve-body .invoice,.msms-preserve-body .sheet{max-width:1120px;margin:0 auto;background:#fff}.msms-return-history{margin-top:18px}.msms-return-history .panel{overflow:auto}.msms-return-history table{min-width:900px}
    `;document.head.appendChild(s);
  }

  function extractMarkup(markup){
    const raw=String(markup||'');
    const style=(raw.match(/<style[\s\S]*?<\/style>/i)||[''])[0];
    const bodyMatch=raw.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    return {style,body:bodyMatch?bodyMatch[1]:raw.replace(/<\/?(?:!doctype|html|head|body|title|meta)[^>]*>/gi,'')};
  }
  function closeOverlay(){document.querySelector('.msms-preserve-overlay')?.remove()}
  function printHtml(markup){
    const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:-10000px;top:0;width:1px;height:1px;border:0;visibility:hidden';document.body.appendChild(frame);
    frame.srcdoc=String(markup||'').replace('</head>',`<style>@page{size:A4 portrait;margin:8mm}@media print{body{padding:0!important}}</style></head>`);
    frame.onload=()=>setTimeout(()=>{try{frame.contentWindow.focus();frame.contentWindow.print()}finally{setTimeout(()=>frame.remove(),1200)}},150);
  }
  function showSameTab(title,markup,autoPrint=false){
    ensureStyles();closeOverlay();const x=extractMarkup(markup);const overlay=document.createElement('div');overlay.className='msms-preserve-overlay';overlay.innerHTML=`<div class="msms-preserve-dialog"><div class="msms-preserve-head"><strong>${esc(title)}</strong><div class="msms-preserve-actions"><button type="button" class="primary" data-preserve-print>Print</button><button type="button" data-preserve-close>Close</button></div></div><div class="msms-preserve-body">${x.style}${x.body}</div></div>`;document.body.appendChild(overlay);overlay.querySelector('[data-preserve-close]').onclick=closeOverlay;overlay.querySelector('[data-preserve-print]').onclick=()=>printHtml(markup);overlay.addEventListener('click',e=>{if(e.target===overlay)closeOverlay()});if(autoPrint)setTimeout(()=>printHtml(markup),120)}

  async function viewSaleInvoice(invoiceId,autoPrint=false){
    try{
      const out=await api('/api/invoices/persistent?id='+encodeURIComponent(invoiceId));
      const sale=out.invoices?.[0];if(!sale)throw new Error('Original invoice was not found.');
      const markup=typeof window.professionalInvoiceMarkup==='function'?window.professionalInvoiceMarkup(sale):(typeof window.invoiceMarkup==='function'?window.invoiceMarkup(sale):'');
      if(!markup)throw new Error('Original invoice layout is unavailable.');
      showSameTab(`Invoice ${sale.invoice||sale.invoiceNo||''}`,markup,autoPrint);
    }catch(e){notify(e.message)}
  }

  function interceptSoldActions(){
    document.addEventListener('click',e=>{
      const view=e.target.closest('[data-sold-view]');
      const print=e.target.closest('[data-sold-print]');
      if(!view&&!print)return;
      e.preventDefault();e.stopImmediatePropagation();
      const id=Number((view||print).dataset.soldView||(view||print).dataset.soldPrint||0);
      if(id)viewSaleInvoice(id,Boolean(print));
    },true);
  }

  async function loadReturnInvoice(id){const out=await api('/api/returns/invoice?id='+encodeURIComponent(id));if(!out.invoice)throw new Error('Return invoice was not found.');return out.invoice}
  function returnEntry(inv){
    return {returnNo:inv.returnNo,type:inv.type,reference:inv.reference,date:inv.date,time:'',reason:inv.reason,amount:inv.amount,originalAmount:inv.originalAmount,revisedAmount:inv.revisedAmount,customer:inv.type==='sale'?inv.party:'',supplier:inv.type==='purchase'?inv.party:'',items:(inv.items||[]).map(x=>({name:x.name,batch:x.batch,qty:x.qty,price:x.price,amount:x.amount}))};
  }
  async function openReturnInvoice(id,autoPrint=false){
    try{const inv=await loadReturnInvoice(id);const entry=returnEntry(inv);const markup=typeof window.returnInvoiceMarkup==='function'?window.returnInvoiceMarkup(entry):`<html><body><h2>${esc(inv.returnNo)}</h2></body></html>`;showSameTab(`${inv.type==='sale'?'Sales':'Purchase'} Return ${inv.returnNo}`,markup,autoPrint)}catch(e){notify(e.message)}
  }

  async function renderReturnHistory(type,container){
    try{
      const out=await api('/api/returns/history?type='+encodeURIComponent(type.toUpperCase()));
      const rows=out.records||[];const label=type==='SALE'?'Sales Return':'Purchase Return';
      const body=rows.length?rows.map(r=>{const item=(r.items||[])[0]||{};return `<tr><td><strong>${esc(r.returnNo)}</strong><small>${esc(r.reference||'—')}</small></td><td>${esc(r.party||'—')}<small>${esc(r.type==='sale'?r.customerId:r.supplierId||'')}</small></td><td><strong>${esc(item.name||'—')}</strong><small>${esc(item.batch||'—')}</small></td><td>${Number(item.qty||0)}</td><td>${money(r.amount)}</td><td>${esc(r.date||'—')}</td><td><button class="more" type="button" data-return-view="${r.id}">◉</button> <button class="more" type="button" data-return-print="${r.id}">⎙</button></td></tr>`}).join(''):`<tr><td colspan="7"><div class="empty">No ${label.toLowerCase()} records found.</div></td></tr>`;
      container.innerHTML=`<section class="panel msms-return-history"><div class="sale-section-heading"><div><span class="sale-kicker">Return history</span><h3>${label}</h3></div></div><div class="full-table"><table class="table"><thead><tr><th>RETURN INVOICE / REFERENCE</th><th>${type==='SALE'?'CUSTOMER':'SUPPLIER'}</th><th>RETURNED ITEM / BATCH</th><th>QTY</th><th>RETURNED AMOUNT</th><th>DATE</th><th>ACTION</th></tr></thead><tbody>${body}</tbody></table></div></section>`;
      container.querySelectorAll('[data-return-view]').forEach(b=>b.onclick=()=>openReturnInvoice(Number(b.dataset.returnView),false));
      container.querySelectorAll('[data-return-print]').forEach(b=>b.onclick=()=>openReturnInvoice(Number(b.dataset.returnPrint),true));
    }catch(e){container.innerHTML=`<section class="panel msms-return-history"><div class="empty">${esc(e.message)}</div></section>`}
  }

  function augmentReturns(){
    if(typeof window.currentPageName==='function'&&window.currentPageName()!=='returns')return;
    const root=document.getElementById('content');if(!root||!document.getElementById('return-type'))return;
    document.getElementById('msms-preserve-return-history')?.remove();
    const wrap=document.createElement('div');wrap.id='msms-preserve-return-history';root.appendChild(wrap);
    const sales=document.createElement('div');const purchases=document.createElement('div');wrap.appendChild(sales);wrap.appendChild(purchases);
    renderReturnHistory('SALE',sales);renderReturnHistory('PURCHASE',purchases);
  }

  function hookReturns(){
    const base=window.render;
    if(typeof base!=='function'||window.__preserveUiReturnHook)return;
    window.__preserveUiReturnHook=true;
    window.render=function(page='dashboard'){
      const r=base.apply(this,arguments);if(page==='returns')setTimeout(augmentReturns,80);return r;
    };
    if(typeof window.currentPageName==='function'&&window.currentPageName()==='returns')setTimeout(augmentReturns,80);
  }

  function removeLanguageSettings(){
    document.querySelectorAll('#language-settings,[data-language-settings],.language-settings-item').forEach(x=>x.remove());
    document.querySelectorAll('button,a,[role="button"]').forEach(x=>{if(/language settings/i.test(x.textContent||''))x.remove()});
  }

  function init(){
    ensureStyles();removeLanguageSettings();cleanSoldStatus();interceptSoldActions();hookReturns();
    const mo=new MutationObserver(()=>{cleanSoldStatus();removeLanguageSettings();});mo.observe(document.body,{childList:true,subtree:true});
    setTimeout(augmentReturns,250);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
