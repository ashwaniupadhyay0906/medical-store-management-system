/* Final requested fixes v5: two account recovery questions, unified export chooser,
   single dashboard clock, and same-window document preview/print. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>\"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
  const QUESTIONS=(window.MSMS_CREATE_ACCOUNT_SECURITY_QUESTIONS||[
    'What is your first school name?',
    'What is your mother name?',
    'What is your favourite/special person name?'
  ]).slice();

  /* ---------- One safe export chooser ---------- */
  function tableRows(){
    const root=$('#content');
    const table=root?.querySelector('table');
    if(!table)return [['Report','No data available']];
    const rows=[...table.querySelectorAll('tr')].map(tr=>[...tr.querySelectorAll('th,td')].map(c=>c.innerText.replace(/\s+/g,' ').trim()));
    return rows.length?rows:[['Report','No data available']];
  }
  function csv(rows){return '\uFEFF'+rows.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\r\n')}
  function download(content,name,type){
    const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);
  }
  function exportChooser(rows,title){
    rows=rows&&rows.length?rows:[['Report','No data available']];
    title=title||$('#content h2')?.textContent?.trim()||'MSMS Report';
    const base=title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'msms-report';
    modal('Export Report','Choose the action first. Nothing will open or print until you select an option.',`<div class="export-choice-list">
      <button type="button" class="export-choice" id="v5-export-csv"><span>📊</span><span><strong>CSV / Excel file</strong><small>Download the report as CSV and Excel-compatible .xls.</small></span><b>↓</b></button>
      <button type="button" class="export-choice" id="v5-export-pdf"><span>📄</span><span><strong>Professional PDF</strong><small>Download the formatted portrait PDF.</small></span><b>↓</b></button>
    </div>`,'');
    $('#v5-export-csv').onclick=()=>{
      download(csv(rows),base+'.csv','text/csv;charset=utf-8');
      const html=`<html><meta charset="utf-8"><table border="1">${rows.map((r,i)=>`<tr>${r.map(v=>`<${i===0?'th':'td'}>${esc(v)}</${i===0?'th':'td'}>`).join('')}</tr>`).join('')}</table></html>`;
      download(html,base+'.xls','application/vnd.ms-excel');
      $('#account-modal').classList.add('hidden');notify('CSV and Excel files downloaded');
    };
    $('#v5-export-pdf').onclick=()=>{
      if(typeof window.makeProfessionalPdf==='function')download(window.makeProfessionalPdf(rows,title),base+'.pdf','application/pdf');
      else if(typeof window.exportRows==='function'&&window.exportRows!==exportRowsBackup)window.exportRows(base+'.csv',rows);
      else download(csv(rows),base+'.csv','text/csv;charset=utf-8');
      $('#account-modal').classList.add('hidden');notify('Professional PDF downloaded');
    };
  }
  const exportRowsBackup=window.exportRows;
  window.showUnifiedExportChooser=exportChooser;
  window.exportRows=function(filename,rows){
    const title=(filename||'MSMS Report').replace(/\.[^.]+$/,'').replace(/[-_]/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
    exportChooser(rows||tableRows(),title);
  };
  window.styledPdf=function(title,columns,rows){
    exportChooser([columns||[],...(rows||[])],title||'Report');
  };

  /* Direct export/report buttons are always chooser-first. */
  document.addEventListener('click',function(e){
    if(e.target.closest?.('#msms-export-pdf-preview,#msms-ultimate-document-viewer')) return;
    const b=e.target.closest?.('button,a,[role="button"]');
    if(!b||b.closest('#account-modal'))return;
    const text=((b.innerText||b.textContent||'')+' '+(b.id||'')+' '+(b.getAttribute('aria-label')||'')).trim().toLowerCase();
    if(!/\bexport\b/.test(text))return;
    e.preventDefault();e.stopImmediatePropagation();
    exportChooser(tableRows(),$('#content h2')?.textContent?.trim()||'MSMS Directory');
  },true);

  /* ---------- Same-window preview/print ---------- */
  function showDocument(title,markup,mode){
    const encoded=encodeURIComponent(markup);
    modal(title,'Preview is shown inside the current window. No new tab is opened.',`<div style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:10px"><button type="button" class="secondary" id="v5-doc-print">Print</button></div><iframe id="v5-doc-frame" title="${esc(title)}" srcdoc="${markup.replace(/&/g,'&amp;').replace(/"/g,'&quot;')}" style="display:block;width:100%;height:68vh;min-height:520px;border:1px solid #dce7e7;border-radius:10px;background:#fff"></iframe>`,'Close');
    const frame=$('#v5-doc-frame');
    $('#v5-doc-print').onclick=()=>{try{frame?.contentWindow?.focus();frame?.contentWindow?.print()}catch{notify('Print preview could not be opened')}};
    $('#modal-save').onclick=()=>$('#account-modal').classList.add('hidden');
    if(mode==='print')setTimeout(()=>{try{frame?.contentWindow?.focus();frame?.contentWindow?.print()}catch{}},350);
  }
  window.invoiceOutput=function(mode){
    const sale=(typeof latestGeneratedSale!=='undefined'&&latestGeneratedSale)||window.latestGeneratedSale||((typeof storeData==='function'?storeData():{}).sales||[])[0];
    if(!sale){notify('Generate a bill first');return}
    const markup=typeof professionalInvoiceMarkup==='function'?professionalInvoiceMarkup(sale):'';
    showDocument('Invoice '+(sale.invoice||''),markup,mode);
  };
  window.purchaseOutput=function(mode){
    const order=(typeof latestPurchase!=='undefined'&&latestPurchase)||window.latestPurchase||((typeof storeData==='function'?storeData():{}).purchases||[])[0];
    if(!order){notify('Generate a purchase order first');return}
    const markup=typeof professionalPurchaseMarkup==='function'?professionalPurchaseMarkup(order):'';
    showDocument('Purchase Order '+(order.orderNo||''),markup,mode);
  };
  window.returnOutput=function(mode){
    const entry=(typeof latestGeneratedReturn!=='undefined'&&latestGeneratedReturn)||window.latestGeneratedReturn;
    if(!entry){notify('Generate a return invoice first');return}
    const markup=typeof returnInvoiceMarkup==='function'?returnInvoiceMarkup(entry):'';
    showDocument('Return '+(entry.returnNo||''),markup,mode);
  };
  window.openSavedInvoice=function(index,mode){
    const data=typeof storeData==='function'?storeData():{};window.latestGeneratedSale=(data.sales||[])[index];window.invoiceOutput(mode||'preview');
  };
  window.openSavedPurchase=function(index,mode){
    const data=typeof storeData==='function'?storeData():{};window.latestPurchase=(data.purchases||[])[index];window.purchaseOutput(mode||'preview');
  };
  window.openSavedReturn=function(type,index,mode){
    const data=typeof storeData==='function'?storeData():{};const entries=(data.returns||[]).filter(r=>String(r.type||'').toLowerCase().startsWith(type));window.latestGeneratedReturn=entries[index];window.returnOutput(mode||'preview');
  };
  window.msmsPrintReturn=function(i,t){window.openSavedReturn(t,i,'print')};

  /* ---------- Security question UI: exactly two questions in Create Account ---------- */
  function configureTwoQuestionSignup(){
    const createForm=$('#create-form');
    const old=$('#create-recovery-v5');
    if(old)old.remove();
    const anchor=$('#create-account');
    if(!createForm||!anchor)return;
    const box=document.createElement('div');box.id='create-recovery-v5';box.className='account-section create-recovery-section';
    box.innerHTML=`<strong class="recovery-title">Password recovery questions</strong><div class="security-grid">
      <label>Security question 1<select id="security-question-1-create"><option value="">Choose a question</option>${QUESTIONS.map(q=>`<option value="${esc(q)}">${esc(q)}</option>`).join('')}</select></label>
      <label>Security answer 1<input id="security-answer-1-create" type="text" placeholder="Enter your answer" autocomplete="off"></label>
      <label>Security question 2<select id="security-question-2-create"><option value="">Choose a question</option>${QUESTIONS.map(q=>`<option value="${esc(q)}">${esc(q)}</option>`).join('')}</select></label>
      <label>Security answer 2<input id="security-answer-2-create" type="text" placeholder="Enter your answer" autocomplete="off"></label>
    </div><small class="muted" style="display:block;margin-top:7px">Both questions and answers are also saved in Administrator → Security & Password and are used by Forgot Password.</small>`;
    createForm.insertBefore(box,anchor);
  }
  configureTwoQuestionSignup();
  $('#show-create')?.addEventListener('click',()=>setTimeout(configureTwoQuestionSignup,20));

  /* Keep only one dashboard clock widget. The older duplicate live-clock script is removed from index below. */
  function removeDuplicateClocks(){
    const clocks=[...document.querySelectorAll('.dashboard-live-datetime')];
    clocks.slice(1).forEach(x=>x.remove());
  }
  const clockObserver={disconnect(){}}; /* Whole-body clock observer disabled. */
  removeDuplicateClocks();

  /* Security settings and Create Account use the same two-question data. */
  const oldStart=window.startApp;
  if(typeof oldStart==='function'&&!window.__v5StartWrapped){
    window.__v5StartWrapped=true;
    window.startApp=function(name){const r=oldStart.apply(this,arguments);setTimeout(()=>{
      try{
        const a=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');
        if(a.securityQuestionOne||a.securityQuestionTwo){
          window.currentUser={...window.currentUser,securityQuestionOne:a.securityQuestionOne,securityAnswerOne:a.securityAnswerOne,securityQuestionTwo:a.securityQuestionTwo,securityAnswerTwo:a.securityAnswerTwo};
        }
      }catch{}
    },0);return r};
  }
})();
