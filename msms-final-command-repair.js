/* MSMS final command repair: preserve existing features while fixing document views,
   QR invoices, modal close/cancel, exports, session history and print orientation. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeNotify=m=>{try{if(typeof notify==='function')notify(m)}catch{}};
  const getData=()=>typeof storeData==='function'?storeData():{};

  /* ---------- Modal close/cancel must never save Business Settings ---------- */
  function wireModalClose(){
    const close=$('#close-account');
    if(close && close.dataset.finalClose!=='1'){
      close.dataset.finalClose='1';
      close.onclick=function(e){e.preventDefault();e.stopImmediatePropagation();$('#account-modal')?.classList.add('hidden');};
    }
    const cancel=$('#modal-cancel');
    if(cancel && cancel.dataset.finalCancel!=='1'){
      cancel.dataset.finalCancel='1';
      cancel.onclick=function(e){e.preventDefault();e.stopImmediatePropagation();$('#account-modal')?.classList.add('hidden');try{if(typeof openPage==='function')openPage('dashboard')}catch{}};
    }
  }
  document.addEventListener('click',e=>{
    if(e.target.closest?.('#msms-export-pdf-preview,#msms-ultimate-document-viewer')) return;
    const b=e.target.closest?.('#close-account,#modal-cancel');
    if(!b)return;
    e.preventDefault();e.stopImmediatePropagation();
    $('#account-modal')?.classList.add('hidden');
    if(b.id==='modal-cancel'){try{if(typeof openPage==='function')openPage('dashboard')}catch{}}
  },true);
  wireModalClose();

  /* ---------- Full-size same-tab document viewer ---------- */
  let viewerState=null;
  function printDocument(markup,title,orientation){
    const html=String(markup||'').replace('</head>',`<style>@page{size:A4 ${orientation};margin:8mm}html,body{margin:0!important;background:#fff!important} @media print{body{padding:0!important}.invoice{box-shadow:none!important;max-width:none!important}}</style></head>`);
    const w=window.open('','_blank');
    if(w){w.document.open();w.document.write(html);w.document.close();setTimeout(()=>{try{w.focus();w.print()}catch{}},300);return;}
    /* Popup blocked: print an offscreen iframe in the current tab without changing the viewer. */
    const frame=document.createElement('iframe');frame.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';document.body.appendChild(frame);
    frame.srcdoc=html;frame.onload=()=>{try{frame.contentWindow.focus();frame.contentWindow.print()}finally{setTimeout(()=>frame.remove(),1200)}};
  }
  function fullDocumentView(title,markup){
    if(!markup){safeNotify('Document format is not available');return}
    if(!viewerState){
      viewerState={app:$('#app'),html:$('#app')?.innerHTML||'',scroll:window.scrollY};
    }
    const app=viewerState.app;
    if(!app)return;
    app.classList.remove('hidden');
    app.innerHTML=`<div id="msms-full-document" style="min-height:100vh;background:#eef3f1;padding:18px 24px;box-sizing:border-box">
      <div style="position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;margin-bottom:14px;background:#fff;border:1px solid #d6e4df;border-radius:10px;box-shadow:0 5px 18px rgba(0,0,0,.06)">
        <div style="font-weight:800;color:#163e45">${esc(title)}</div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <label style="font-size:12px;font-weight:700;color:#526b68">Orientation <select id="msms-full-orientation" style="margin-left:5px;padding:8px 10px;border:1px solid #ccdcd7;border-radius:7px"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
          <button type="button" id="msms-full-print" class="primary">Print</button>
          <button type="button" id="msms-full-back" class="secondary">Back</button>
        </div>
      </div>
      <div id="msms-full-doc-content" style="width:100%;overflow:auto">${markup}</div>
    </div>`;
    $('#msms-full-back').onclick=restoreViewer;
    $('#msms-full-print').onclick=()=>printDocument(markup,title,$('#msms-full-orientation')?.value||'portrait');
    history.pushState({msmsDocument:true},'',location.href);
  }
  function restoreViewer(){
    if(!viewerState)return;
    const state=viewerState;viewerState=null;
    if(state.app)state.app.innerHTML=state.html;
    window.scrollTo(0,state.scroll||0);
    try{if(history.state?.msmsDocument)history.back()}catch{}
    setTimeout(()=>{try{if(typeof window.updateUserUI==='function')window.updateUserUI()}catch{}},0);
  }
  window.addEventListener('popstate',()=>{if(viewerState)restoreViewer()});

  function currentSale(){const d=getData();return window.latestGeneratedSale||d.sales?.[0]}
  function currentPurchase(){const d=getData();return window.latestPurchase||d.purchases?.[0]}
  function currentReturn(){return window.latestGeneratedReturn}
  function invoiceMarkupFinal(sale){
    let markup=typeof professionalInvoiceMarkup==='function'?professionalInvoiceMarkup(sale):(typeof invoiceMarkup==='function'?invoiceMarkup(sale):'');
    /* Restore UPI QR on the professional invoice if the formatter does not already include it. */
    if(markup && !/upi-payment/i.test(markup)){
      const u=window.currentUser||{};const upi=String(u.upiId||'').trim();const amount=Math.max(0,Number(sale?.balance)>0?Number(sale.balance):Number(sale?.amount||0));
      if(upi&&amount>0){
        const uri=`upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(u.shop||'Pragati Medical Store')}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(sale.invoice||'Invoice')}`;
        const qr=`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(uri)}`;
        const block=`<section class="upi-payment" style="margin:18px 22px;padding:14px 18px;border:1px solid #cfe4dd;border-radius:12px;background:#f4fbf8;display:flex;align-items:center;justify-content:space-between;gap:18px"><div><strong style="display:block;color:#087565;font-size:14px">UPI payment</strong><small style="display:block;margin-top:5px;color:#5e7770">UPI ID: ${esc(upi)}<br>Payable amount: ${typeof money==='function'?money(amount):'₹'+amount.toFixed(2)}</small></div><img src="${qr}" alt="UPI QR code" style="width:120px;height:120px;background:#fff;padding:5px;border-radius:8px"></section>`;
        markup=markup.replace('</footer>',block+'</footer>');
        if(markup===markup.replace(block,'')) markup=markup.replace('</body>',block+'</body>');
      }
    }
    return markup;
  }
  window.invoiceOutput=function(mode){const sale=currentSale();if(!sale){safeNotify('Invoice not found');return}const markup=invoiceMarkupFinal(sale);if(!markup){safeNotify('Invoice format is not available');return}if(mode==='print')printDocument(markup,'Invoice '+(sale.invoice||''),'portrait');else fullDocumentView('Invoice '+(sale.invoice||''),markup)};
  window.purchaseOutput=function(mode){const o=currentPurchase();if(!o){safeNotify('Purchase order not found');return}const markup=typeof professionalPurchaseMarkup==='function'?professionalPurchaseMarkup(o):(typeof purchaseMarkup==='function'?purchaseMarkup(o):'');if(!markup){safeNotify('Purchase order format is not available');return}if(mode==='print')printDocument(markup,'Purchase Order '+(o.orderNo||''),'portrait');else fullDocumentView('Purchase Order '+(o.orderNo||''),markup)};
  window.returnOutput=function(mode){const r=currentReturn();if(!r){safeNotify('Return invoice not found');return}const markup=typeof returnInvoiceMarkup==='function'?returnInvoiceMarkup(r):'';if(!markup){safeNotify('Return invoice format is not available');return}const title=(String(r.type||'').toLowerCase().startsWith('purchase')?'Purchase Return ':'Sales Return ')+(r.returnNo||'');if(mode==='print')printDocument(markup,title,'portrait');else fullDocumentView(title,markup)};
  window.openSavedInvoice=function(i,mode){const d=getData();window.latestGeneratedSale=(d.sales||[])[Number(i)];window.invoiceOutput(mode||'preview')};
  window.openSavedPurchase=function(i,mode){const d=getData();window.latestPurchase=(d.purchases||[])[Number(i)];window.purchaseOutput(mode||'preview')};
  window.openSavedReturn=function(type,i,mode){const d=getData();const want=String(type||'').toLowerCase();const entries=(d.returns||[]).filter(r=>String(r.type||'').toLowerCase().startsWith(want));window.latestGeneratedReturn=entries[Number(i)];window.returnOutput(mode||'preview')};
  window.msmsPrintReturn=function(i,t){window.openSavedReturn(t,i,'print')};

  /* ---------- Session history: tolerate numeric/legacy IDs and preserve Remove all ---------- */
  window.activeSessions=function(){
    modal('Active Sessions','All devices currently signed in to this account and recent signed-out history.',`<div id="msms-active-sessions-final"><div class="session-loading">Loading sessions…</div></div>`,'');
    const root=$('#msms-active-sessions-final');if(!root)return;
    api('/api/auth/sessions').then(r=>{
      const list=Array.isArray(r.sessions)?r.sessions:[], active=list.filter(s=>s.active), inactive=list.filter(s=>!s.active);
      const card=s=>{const id=String(s.id||''),hid=s.history?(id.startsWith('h-')?id:'h-'+id):id;return `<article style="border:1px solid #d7e8e5;border-radius:14px;padding:14px;margin:10px 0;background:#fff"><div style="display:flex;justify-content:space-between;gap:10px"><div><strong>${esc(s.device||'Windows PC')}${s.current?' · This device':''}</strong><small style="display:block;margin-top:4px">${esc(s.browser||'Unknown browser')} · ${esc(s.os||'Unknown OS')}</small></div><span class="status ${s.active?'okay':'warning'}">${s.active?'Active now':'Logged out'}</span></div><small style="display:block;margin-top:8px">📍 IP: ${esc(s.ip||'Unknown')}</small><small style="display:block;margin-top:5px">🕒 Logged in: ${esc(s.startedAt||'—')}${s.active?` · Last active: ${esc(s.lastSeen||'—')}`:` · Logged out: ${esc(s.endedAt||'—')}`}</small>${s.active?`<button type="button" class="more msms-session-logout" data-session-id="${esc(id)}" style="margin-top:10px">${s.current?'Log out current session':'Log out this device'}</button>`:`<button type="button" class="more msms-session-remove" data-history-id="${esc(hid)}" style="margin-top:10px;color:#b42318;border-color:#efb3b3">Remove</button>`}</article>`};
      root.innerHTML=(active.length?active.map(card).join(''):'')+`<div style="display:flex;justify-content:flex-start;margin:8px 0 12px"><button id="msms-remove-all-inactive" class="more" type="button" style="color:#b42318;border-color:#efb3b3">Remove all</button></div>`+(inactive.length?inactive.map(card).join(''):'<div class="empty">No logged-out sessions found.</div>');
      root.querySelectorAll('.msms-session-remove').forEach(b=>b.onclick=async()=>{b.disabled=true;try{let id=String(b.dataset.historyId||'');if(/^\d+$/.test(id))id='h-'+id;if(!/^h-\d+$/.test(id))throw new Error('Invalid session history id.');await api('/api/auth/session-history/'+encodeURIComponent(id),{method:'DELETE'});safeNotify('Logged-out session removed');window.activeSessions()}catch(e){b.disabled=false;safeNotify(e.message)}});
      root.querySelector('#msms-remove-all-inactive').onclick=async()=>{try{await api('/api/auth/session-history',{method:'DELETE'});safeNotify('All logged-out sessions removed');window.activeSessions()}catch(e){safeNotify(e.message)}};
      root.querySelectorAll('.msms-session-logout').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const out=await api('/api/auth/sessions/logout',{method:'POST',body:JSON.stringify({sessionId:Number(b.dataset.sessionId)})});if(out.current){localStorage.removeItem('pragatiAuthToken');sessionStorage.removeItem('pragatiCloudSession');location.reload();return}safeNotify('Device logged out');window.activeSessions()}catch(e){b.disabled=false;safeNotify(e.message)}});
    }).catch(e=>root.innerHTML=`<div class="empty">${esc(e.message)}</div>`);
  };

  /* ---------- Export chooser: Excel (.xls) and PDF download, then print orientation ---------- */
  function rows(){const table=$('#content table')||document.querySelector('#app table');if(!table)return [['Report','No data available']];return [...table.querySelectorAll('tr')].map(tr=>[...tr.querySelectorAll('th,td')].map(c=>(c.innerText||'').replace(/\s+/g,' ').trim()));}
  function dl(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1200)}
  function exportChooser(){
    const rs=rows(),title=($('#content h2')?.innerText||'MSMS Report').trim();
    modal('Export report','Choose the format you want to download.',`<div style="display:grid;gap:12px"><button id="msms-export-excel" class="secondary" type="button"><strong>Excel file</strong><small style="display:block;margin-top:4px">Download formatted Excel (.xls)</small></button><button id="msms-export-pdf" class="primary" type="button"><strong>PDF download</strong><small style="display:block;margin-top:4px">Generate the professional PDF</small></button></div>`,'');
    $('#msms-export-excel').onclick=()=>{
      const safe=title.replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'').toLowerCase()||'msms-report';
      const html=`<html><head><meta charset="UTF-8"><style>table{border-collapse:collapse;font-family:Arial,sans-serif;font-size:12px}th{background:#ffff00;font-weight:700;font-size:14px;text-align:center;padding:9px;border:1px solid #777}td{padding:7px 9px;border:1px solid #aaa;vertical-align:top}tr:nth-child(even) td{background:#f8f8f8}</style></head><body><table>${rs.map((r,i)=>`<tr>${r.map(v=>i===0?`<th>${esc(v)}</th>`:`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</table></body></html>`;
      dl(new Blob([html],{type:'application/vnd.ms-excel'}),safe+'.xls');$('#account-modal')?.classList.add('hidden');safeNotify('Excel file downloaded');
    };
    $('#msms-export-pdf').onclick=()=>{
      const markup=typeof window.makeProfessionalPdf==='function'?window.makeProfessionalPdf(rs,title):`<html><head><style>@page{size:A4 portrait;margin:8mm}table{width:100%;border-collapse:collapse}th{background:#ffff00}th,td{border:1px solid #999;padding:6px}</style></head><body><h2>${esc(title)}</h2><table>${rs.map((r,i)=>`<tr>${r.map(v=>i===0?`<th>${esc(v)}</th>`:`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</table></body></html>`;
      $('#account-modal')?.classList.add('hidden');fullDocumentView(title,markup);
    };
  }
  document.addEventListener('click',e=>{
    if(e.target.closest?.('#msms-export-pdf-preview,#msms-ultimate-document-viewer')) return;
    const b=e.target.closest?.('button,a,[role="button"]');if(!b)return;
    const text=((b.innerText||b.textContent||'')+' '+(b.id||'')).toLowerCase();
    if(!/\bexport\b/.test(text)||b.closest('#account-modal'))return;
    e.preventDefault();e.stopImmediatePropagation();exportChooser();
  },true);

  /* Keep close/cancel and document controls repaired after every render without observing the whole body. */
  const oldRender=window.render;
  if(typeof oldRender==='function'&&!window.__msmsFinalCommandRenderWrap){
    window.__msmsFinalCommandRenderWrap=true;
    window.render=function(){const r=oldRender.apply(this,arguments);setTimeout(()=>{wireModalClose();},0);return r};
  }
  setInterval(()=>{wireModalClose()},1200);
})();
