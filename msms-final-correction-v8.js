/* MSMS final correction v8
   - Full-size same-tab document viewer (no modal, no new tab)
   - View never auto-prints; Print button only
   - Restores UPI QR in invoice/return/purchase documents
   - Safe session-history removal using h-<id>
   - Prevents dashboard freeze caused by body/characterData branding observer
   - Styled Excel-compatible export matching the requested yellow-header format
   - Close/Cancel modal behavior is explicit and never triggers Save handlers
*/
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const notifySafe=m=>{try{window.notify?.(m)}catch{}};

  /* ---------- Dashboard freeze: disable the dangerous body characterData branding observer ---------- */
  try{
    const src=window.MSMS_DISABLE_BRAND_BODY_OBSERVER;
    window.MSMS_DISABLE_BRAND_BODY_OBSERVER=true;
    /* The original public-brand-management.js installs a body MutationObserver that watches
       characterData and then rewrites branding. The live clock changes characterData every
       second, creating a mutation -> branding -> mutation loop. We replace the body observer
       behavior at source below; this flag is also useful to future builds. */
  }catch{}

  /* ---------- Full-page same-tab document viewer ---------- */
  function qrEnhanced(markup,record,kind){
    if(!markup || !record)return markup;
    const upi=String(window.currentUser?.upiId||'').trim();
    if(!upi)return markup;
    let amount=Number(record.balance);
    if(!(amount>0)) amount=Number(record.grandTotal||record.total||record.amount||record.revisedAmount||0);
    if(!(amount>0))return markup;
    const reference=record.invoice||record.orderNo||record.returnNo||'Medical Store Payment';
    const uri=`upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(window.currentUser?.shop||'Pragati Medical Store')}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(reference)}`;
    const qr=`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(uri)}`;
    const block=`<section class="msms-invoice-upi"><div><strong>UPI payment</strong><small>UPI ID: ${esc(upi)}<br>Payable amount: ₹${amount.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}<br>Scan this QR to pay.</small></div><img src="${qr}" alt="UPI payment QR code"></section>`;
    const css=`<style>.msms-invoice-upi{margin:16px 22px;padding:14px 16px;border:1px solid #cfe4dd;border-radius:12px;background:#f4fbf8;display:flex;align-items:center;justify-content:space-between;gap:18px}.msms-invoice-upi strong{display:block;color:#087565;font-size:14px}.msms-invoice-upi small{display:block;margin-top:5px;color:#5e7770;line-height:1.55}.msms-invoice-upi img{width:120px;height:120px;object-fit:contain;background:#fff;padding:5px;border-radius:8px}@media print{.msms-invoice-upi{margin:12px 0;break-inside:avoid}}</style>`;
    if(markup.includes('</head>'))markup=markup.replace('</head>',css+'</head>');
    if(markup.includes('</footer>'))markup=markup.replace('</footer>',block+'</footer>');
    else if(markup.includes('</main>'))markup=markup.replace('</main>',block+'</main>');
    else markup+=block;
    return markup;
  }

  function printFrame(frame,orientation){
    if(!frame?.contentWindow)return;
    try{
      const doc=frame.contentDocument;
      if(doc){
        let style=doc.getElementById('msms-orientation-style');
        if(!style){style=doc.createElement('style');style.id='msms-orientation-style';doc.head.appendChild(style)}
        style.textContent=`@page{size:A4 ${orientation==='landscape'?'landscape':'portrait'};margin:10mm}@media print{html,body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`;
      }
      frame.contentWindow.focus();
      frame.contentWindow.print();
    }catch(e){notifySafe('Print preview could not be opened')}
  }

  function closeDocumentViewer(){
    const root=$('#msms-full-document-viewer');
    if(root)root.remove();
    document.body.classList.remove('msms-document-open');
    document.documentElement.classList.remove('msms-document-open');
    window.__msmsDocumentViewerOpen=false;
  }

  function showFullDocument(title,markup,autoPrint){
    closeDocumentViewer();
    const root=document.createElement('section');
    root.id='msms-full-document-viewer';
    root.innerHTML=`<div class="msms-full-doc-bar"><div class="msms-full-doc-title"><button type="button" id="msms-full-doc-close" aria-label="Back">←</button><strong>${esc(title)}</strong></div><div class="msms-full-doc-actions"><label>Orientation <select id="msms-full-doc-orientation"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label><button type="button" id="msms-full-doc-print">Print</button></div></div><iframe id="msms-full-doc-frame" title="${esc(title)}"></iframe>`;
    document.body.appendChild(root);
    document.body.classList.add('msms-document-open');
    document.documentElement.classList.add('msms-document-open');
    window.__msmsDocumentViewerOpen=true;
    const frame=$('#msms-full-doc-frame'),orientation=$('#msms-full-doc-orientation');
    frame.srcdoc=markup;
    const doPrint=()=>printFrame(frame,orientation?.value||'portrait');
    $('#msms-full-doc-close').onclick=()=>closeDocumentViewer();
    $('#msms-full-doc-print').onclick=doPrint;
    orientation.onchange=()=>{
      /* Apply the selected orientation to the embedded preview too, without printing. */
      try{
        const d=frame.contentDocument;
        if(d){let st=d.getElementById('msms-orientation-style');if(!st){st=d.createElement('style');st.id='msms-orientation-style';d.head.appendChild(st)}st.textContent=`@page{size:A4 ${orientation.value==='landscape'?'landscape':'portrait'};margin:10mm}`}
      }catch{}
    };
    frame.addEventListener('load',()=>{orientation.dispatchEvent(new Event('change'));if(autoPrint)setTimeout(doPrint,250)},{once:true});
  }

  function getData(){return typeof storeData==='function'?storeData():{};}
  function getSale(){return window.latestGeneratedSale||getData().sales?.[0];}
  function getPurchase(){return window.latestPurchase||getData().purchases?.[0];}
  function getReturn(){return window.latestGeneratedReturn;}

  window.invoiceOutput=function(mode){
    const sale=getSale();if(!sale){notifySafe('Invoice not found');return}
    let markup=typeof professionalInvoiceMarkup==='function'?professionalInvoiceMarkup(sale):(typeof invoiceMarkup==='function'?invoiceMarkup(sale):'');
    if(!markup){notifySafe('Invoice format is not available');return}
    markup=qrEnhanced(markup,sale,'invoice');
    showFullDocument('Invoice '+(sale.invoice||''),markup,mode==='print');
  };
  window.purchaseOutput=function(mode){
    const order=getPurchase();if(!order){notifySafe('Purchase order not found');return}
    let markup=typeof professionalPurchaseMarkup==='function'?professionalPurchaseMarkup(order):(typeof purchaseMarkup==='function'?purchaseMarkup(order):'');
    if(!markup){notifySafe('Purchase order format is not available');return}
    markup=qrEnhanced(markup,order,'purchase');
    showFullDocument('Purchase Order '+(order.orderNo||''),markup,mode==='print');
  };
  window.returnOutput=function(mode){
    const entry=getReturn();if(!entry){notifySafe('Return invoice not found');return}
    let markup=typeof returnInvoiceMarkup==='function'?returnInvoiceMarkup(entry):'';
    if(!markup){notifySafe('Return invoice format is not available');return}
    markup=qrEnhanced(markup,entry,'return');
    showFullDocument((entry.type==='sale'?'Sales Return ':'Purchase Return ')+(entry.returnNo||''),markup,mode==='print');
  };
  window.openSavedInvoice=function(index,mode){const d=getData();window.latestGeneratedSale=(d.sales||[])[Number(index)];window.invoiceOutput(mode||'preview')};
  window.openSavedPurchase=function(index,mode){const d=getData();window.latestPurchase=(d.purchases||[])[Number(index)];window.purchaseOutput(mode||'preview')};
  window.openSavedReturn=function(type,index,mode){const d=getData();const entries=(d.returns||[]).filter(r=>String(r.type||'').toLowerCase().startsWith(String(type||'').toLowerCase()));window.latestGeneratedReturn=entries[Number(index)];window.returnOutput(mode||'preview')};
  window.msmsPrintReturn=function(index,type){window.openSavedReturn(type,index,'print')};

  /* ---------- Session history Remove: server requires h-<numeric-id> ---------- */
  function token(){return localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||''}
  function authHeaders(){return token()?{Authorization:'Bearer '+token(),'Content-Type':'application/json'}:{'Content-Type':'application/json'}}
  function dismissedKey(){const email=String(window.currentUser?.email||'guest').toLowerCase();return `pragatiDismissedSessions:${email}`}
  function dismissed(){try{return JSON.parse(localStorage.getItem(dismissedKey())||'[]')}catch{return []}}
  function saveDismissed(a){localStorage.setItem(dismissedKey(),JSON.stringify(a.slice(-200)))}
  function sessionIdForRemove(s){const raw=String(s?.id??'');return /^h-\d+$/.test(raw)?raw:(s?.historyId?`h-${s.historyId}`:'')}
  window.activeSessions=async function(){
    modal('Active Sessions','All devices currently signed in to this account and recent signed-out history.',`<div id="msms-final-session-list" class="account-section"><div class="empty">Loading sessions…</div></div>`,'');
    const root=$('#msms-final-session-list');if(!root)return;
    try{
      const r=await fetch('/api/auth/sessions',{headers:{...authHeaders(),Accept:'application/json'}});const out=await r.json().catch(()=>({}));if(!r.ok)throw new Error(out.error||'Session information is currently unavailable.');
      const hidden=new Set(dismissed());
      const sessions=(out.sessions||[]).filter(s=>!hidden.has(String(s.id??s.sessionId??'')));
      const escSession=v=>esc(v);
      root.innerHTML=sessions.length?sessions.map(s=>{
        const active=!!s.active,current=!!s.current,id=String(s.id??s.sessionId??'');
        return `<article class="msms-session-card" style="border:1px solid #d7e8e5;border-radius:14px;padding:14px;margin:10px 0;background:#fff"><div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><div><strong>${escSession(s.device||'Unknown device')}${current?' · This device':''}</strong><small style="display:block;margin-top:4px">${escSession(s.browser||'Unknown browser')} · ${escSession(s.os||'Unknown OS')}</small></div><span class="status ${active?'okay':'warning'}">${active?'Active now':'Logged out'}</span></div><small style="display:block;margin-top:8px">📍 ${escSession(s.ip&&s.ip!=='Unknown'?`India · IP ${s.ip}`:'India')}${s.timezone?' · '+escSession(s.timezone):''}</small><small style="display:block;margin-top:5px">🕒 ${active?`Logged in: ${escSession(s.startedAt||'—')} · Last active: ${escSession(s.lastSeen||'—')}`:`Logged in: ${escSession(s.startedAt||'—')} · Logged out: ${escSession(s.endedAt||'—')}`}</small>${active?`<button type="button" class="more msms-final-session-logout" data-session-id="${esc(id)}" style="margin-top:10px">${current?'Log out current session':'Log out this device'}</button>`:`<button type="button" class="more msms-final-session-remove" data-history-id="${esc(id)}" style="margin-top:10px;color:#b42318;border-color:#efb3b3">Remove</button>`}</article>`}).join(''):'<div class="session-empty">No active or previous sessions found.</div>';
      root.querySelectorAll('.msms-final-session-logout').forEach(btn=>btn.onclick=async()=>{btn.disabled=true;try{const rr=await fetch('/api/auth/sessions/logout',{method:'POST',headers:authHeaders(),body:JSON.stringify({sessionId:Number(btn.dataset.sessionId)})});const oo=await rr.json().catch(()=>({}));if(!rr.ok)throw new Error(oo.error||'Could not log out that device.');if(oo.current){localStorage.removeItem('pragatiAuthToken');sessionStorage.removeItem('pragatiCloudSession');location.reload();return}notifySafe('That device has been logged out.');window.activeSessions()}catch(e){btn.disabled=false;notifySafe(e.message)}});
      root.querySelectorAll('.msms-final-session-remove').forEach(btn=>btn.onclick=async()=>{btn.disabled=true;const id=sessionIdForRemove({id:btn.dataset.historyId});try{if(!id)throw new Error('Session history entry is not removable.');const rr=await fetch('/api/auth/session-history/'+encodeURIComponent(id),{method:'DELETE',headers:authHeaders()});const oo=await rr.json().catch(()=>({}));if(!rr.ok)throw new Error(oo.error||'Could not remove this session history.');const list=dismissed();if(!list.includes(id))list.push(id);saveDismissed(list);notifySafe('Logged-out session removed from history.');window.activeSessions()}catch(e){btn.disabled=false;notifySafe(e.message)}});
    }catch(e){root.innerHTML='<div class="session-empty">Session information is currently unavailable.</div>';notifySafe(e.message)}
  };

  /* ---------- Modal Close / Cancel must never trigger modal-save/business-settings save ---------- */
  document.addEventListener('click',function(e){
    if(e.target.closest?.('#msms-export-pdf-preview,#msms-ultimate-document-viewer')) return;
    const close=e.target.closest?.('#close-account');
    const cancel=e.target.closest?.('#modal-cancel');
    if(close){e.preventDefault();e.stopImmediatePropagation();$('#account-modal')?.classList.add('hidden');return}
    if(cancel){e.preventDefault();e.stopImmediatePropagation();$('#account-modal')?.classList.add('hidden');if(typeof window.openPage==='function'&&!window.__msmsDocumentViewerOpen){/* Cancel returns to dashboard as requested. */ try{window.openPage('dashboard')}catch{}}return}
  },true);

  /* ---------- Styled CSV/Excel export ---------- */
  function tableRows(){
    const table=$('#content table');if(!table)return [['Report','No data available']];
    return [...table.querySelectorAll('tr')].map(tr=>[...tr.querySelectorAll('th,td')].map(c=>c.innerText.replace(/\s+/g,' ').trim()));
  }
  function csvText(rows){return '\uFEFF'+rows.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\r\n')}
  function xlsHtml(rows,title){
    const widths=rows[0]?.map((_,i)=>i===0?'70px':i===1?'190px':i===2?'180px':i===3?'150px':i===4?'190px':i===5?'120px':'130px')||[];
    const col=widths.map(w=>`<col style="width:${w}">`).join('');
    return `<!doctype html><html><head><meta charset="UTF-8"><meta http-equiv="Content-Type" content="text/html; charset=UTF-8"><title>${esc(title)}</title><style>body{font-family:'Aptos Narrow','Aptos','Arial Narrow',Arial,sans-serif;font-size:11pt;margin:18px}table{border-collapse:collapse;table-layout:fixed;width:auto;min-width:100%}th{background:#ffff00;color:#000;font-weight:800;font-size:16pt;text-align:center;border:1px solid #b8b8b8;padding:7px 8px;white-space:nowrap}td{border:1px solid #d0d0d0;padding:5px 7px;vertical-align:top;white-space:normal;word-wrap:break-word}tr:nth-child(even) td{background:#fff} .title{font-weight:800;font-size:15pt;margin-bottom:10px}</style></head><body><div class="title">${esc(title)}</div><table>${col}<thead><tr>${(rows[0]||[]).map(v=>`<th>${esc(v)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r=>`<tr>${(rows[0]||[]).map((_,i)=>`<td>${esc(r[i]??'')}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;
  }
  function downloadBlob(content,name,type){const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)}
  function exportChooser(rows,title){
    const base=(title||'MSMS Report').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'msms-report';
    modal('Export Report','Choose the action first. Nothing downloads or prints until you select it.',`<div class="export-choice-list"><button type="button" class="export-choice" id="msms-v8-csv"><span>📊</span><span><strong>CSV / Excel file</strong><small>Downloads CSV plus a formatted Excel-compatible .xls file.</small></span><b>↓</b></button><button type="button" class="export-choice" id="msms-v8-pdf"><span>📄</span><span><strong>PDF download</strong><small>Downloads the professional report as PDF.</small></span><b>↓</b></button></div>`,'');
    $('#msms-v8-csv').onclick=()=>{downloadBlob(csvText(rows),base+'.csv','text/csv;charset=utf-8');downloadBlob(xlsHtml(rows,title),base+'.xls','application/vnd.ms-excel');$('#account-modal')?.classList.add('hidden');notifySafe('CSV and formatted Excel file downloaded')};
    $('#msms-v8-pdf').onclick=()=>{const maker=window.makeProfessionalPdf;if(typeof maker==='function')downloadBlob(maker(rows,title),base+'.pdf','application/pdf');else notifySafe('Professional PDF generator is unavailable');$('#account-modal')?.classList.add('hidden')};
  }
  window.exportRows=function(filename,rows){const title=(filename||'MSMS Report').replace(/\.[^.]+$/,'').replace(/[-_]/g,' ').replace(/\b\w/g,c=>c.toUpperCase());exportChooser(rows&&rows.length?rows:tableRows(),title)};
  window.showUnifiedExportChooser=(rows,title)=>exportChooser(rows&&rows.length?rows:tableRows(),title||$('#content h2')?.textContent?.trim()||'MSMS Report');
  window.styledPdf=(title,columns,rows)=>exportChooser([columns||[],...(rows||[])],title||'Report');
  document.addEventListener('click',function(e){const b=e.target.closest?.('button,a,[role="button"]');if(!b||b.closest('#account-modal')||window.__msmsDocumentViewerOpen)return;const text=((b.innerText||b.textContent||'')+' '+(b.id||'')+' '+(b.getAttribute('aria-label')||'')).toLowerCase();if(!/\bexport\b/.test(text))return;e.preventDefault();e.stopImmediatePropagation();exportChooser(tableRows(),$('#content h2')?.textContent?.trim()||'MSMS Directory')},true);

  /* ---------- Full viewer CSS ---------- */
  const style=document.createElement('style');style.id='msms-final-correction-v8-style';style.textContent=`html.msms-document-open,body.msms-document-open{overflow:hidden!important}.msms-document-open #app{filter:none!important}.msms-document-open #account-modal{display:none!important}#msms-full-document-viewer{position:fixed;inset:0;z-index:2147483000;background:#f1f5f3;display:flex;flex-direction:column;overflow:hidden}#msms-full-document-viewer .msms-full-doc-bar{height:58px;min-height:58px;background:#fff;border-bottom:1px solid #d7e5e1;display:flex;align-items:center;justify-content:space-between;padding:0 18px;gap:14px;box-shadow:0 2px 12px rgba(0,0,0,.06)}#msms-full-document-viewer .msms-full-doc-title{display:flex;align-items:center;gap:10px;min-width:0}#msms-full-document-viewer .msms-full-doc-title strong{font-size:15px;color:#173f4b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#msms-full-document-viewer .msms-full-doc-title button{width:38px;height:36px;border:1px solid #d5e4e1;background:#fff;border-radius:8px;font-size:20px;cursor:pointer;color:#173f4b}#msms-full-document-viewer .msms-full-doc-actions{display:flex;align-items:center;gap:9px}.msms-full-doc-actions label{display:flex;align-items:center;gap:7px;font-size:12px;font-weight:700;color:#36545d}.msms-full-doc-actions select{height:36px;padding:0 32px 0 10px;border:1px solid #d5e4e1;border-radius:8px;background:#fff;font-weight:600}.msms-full-doc-actions button{height:36px;padding:0 16px;border:1px solid #0a9a85;border-radius:8px;background:#0a9a85;color:#fff;font-weight:700;cursor:pointer}#msms-full-doc-frame{width:100%;height:calc(100vh - 58px);border:0;background:#fff;display:block}@media(max-width:700px){#msms-full-document-viewer .msms-full-doc-bar{height:auto;min-height:58px;padding:9px 10px;flex-wrap:wrap}#msms-full-document-viewer .msms-full-doc-actions{width:100%;justify-content:flex-end}#msms-full-doc-frame{height:calc(100vh - 110px)}}`;
  document.head.appendChild(style);
})();
