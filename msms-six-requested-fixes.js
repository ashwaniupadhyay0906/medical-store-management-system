/* MSMS - exact six requested fixes only. Loaded after the existing final patches. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,opt={})=>{const headers={...(opt.headers||{})};if(opt.body&&!headers['Content-Type'])headers['Content-Type']='application/json';if(token())headers.Authorization='Bearer '+token();const r=await fetch(url,{...opt,headers});const out=await r.json().catch(()=>({}));if(!r.ok)throw new Error(out.error||`Request failed (${r.status})`);return out};
  const notifySafe=m=>{try{window.notify?.(m)}catch{}};

  /* 1. Purchase order: use the same professional document layout as the sales invoice. */
  if(typeof window.purchaseMarkup==='function'){
    window.professionalPurchaseMarkup=function(order){
      const shop=escapeHtml(currentUser.shop||'Pragati Medical Store');
      const address=escapeHtml([currentUser.address,currentUser.city,currentUser.state,currentUser.pin].filter(Boolean).join(', ')||'Address not set');
      const phone=escapeHtml(currentUser.mobile||'Not set');
      const email=escapeHtml(currentUser.email||'Not set');
      const gstin=escapeHtml(currentUser.gstin||'Not set');
      const license=escapeHtml(currentUser.license||'Not set');
      const paid=Number(order.amountPaid??Math.max(0,Number(order.total||0)-(order.payment==='Credit'?Number(order.total||0):0)))||0;
      const balance=Math.max(0,Number(order.balance??(Number(order.total||0)-paid)));
      const status=order.paymentStatus||((balance<=0)?'Paid':paid>0?'Partially paid':'Pending');
      const items=Array.isArray(order.items)?order.items:[];
      const totalQty=items.reduce((sum,item)=>sum+(Number(item.qty)||0),0);
      const css=`<style>
      *{box-sizing:border-box}
      @page{size:A4;margin:10mm}
      body{margin:0;padding:32px;background:#edf2ef!important;font-family:Inter,Segoe UI,Arial,sans-serif!important;color:#1d3024!important;font-size:11px}
      .invoice{width:100%;max-width:1120px;margin:0 auto;border:0;border-radius:18px;overflow:hidden;box-shadow:0 18px 45px #173f4b24;background:#fff}
      .head{padding:28px 32px;border:0;background:linear-gradient(120deg,#114b43,#0a9a85);color:#fff;display:flex;justify-content:space-between;align-items:center;gap:20px}
      .head h1{margin:0;font:800 30px/1.1 Georgia,'Times New Roman',serif;letter-spacing:.2px;color:#fff}
      .head p{font-size:12px;opacity:.9;margin:9px 0 0;line-height:1.5}
      .po-badge{padding:10px 13px;border-radius:10px;background:#fff;color:#087d70;font-size:18px;font-weight:800;text-align:center;box-shadow:0 5px 14px #0002;white-space:nowrap}
      .po-badge small{display:block;font-size:9px;color:#52776f;margin-top:2px}
      .bar{padding:9px;background:#e6f7f1;color:#0b675a;text-align:center;border:0;font-size:12px;letter-spacing:.15px}
      .grid{padding:18px 22px;display:grid;grid-template-columns:1fr 1fr;gap:16px;background:#f9fcfb}
      .box{min-height:126px;padding:14px 16px;border:1px solid #dcebe5;border-radius:12px;background:#fff}
      .box h3{margin:-14px -16px 11px;padding:9px 16px;border:0;border-bottom:1px solid #dcebe5;background:#f2faf7;color:#087d70;font-size:12px;text-transform:uppercase;letter-spacing:.7px}
      .pair{display:grid;grid-template-columns:105px 1fr;gap:6px;line-height:1.45}
      .pair b{font-size:10px;text-transform:uppercase;letter-spacing:.35px;color:#698078}
      table{width:100%;font-size:10px;border-collapse:separate;border-spacing:0;margin:0;table-layout:fixed}
      th,td{padding:9px 7px;border:0;border-bottom:1px solid #e5efeb;vertical-align:top;word-break:break-word;overflow-wrap:anywhere}
      th{background:#164f46;color:#fff;font-size:9px;text-transform:uppercase;letter-spacing:.35px;text-align:left}
      tbody tr:nth-child(even){background:#f7fbf9}
      td:nth-child(1),th:nth-child(1){width:5%;text-align:center}
      td:nth-child(2),th:nth-child(2){width:24%}
      td:nth-child(3),th:nth-child(3){width:13%}
      td:nth-child(4),th:nth-child(4){width:13%}
      td:nth-child(5),th:nth-child(5){width:9%;text-align:center}
      td:nth-child(6),th:nth-child(6){width:17%;text-align:right}
      td:nth-child(7),th:nth-child(7){width:19%;text-align:right}
      .table-wrap{margin:0 22px;border:1px solid #dcebe5;border-radius:12px;overflow:hidden}
      .summary{margin:18px 22px 0;border:1px solid #dcebe5;border-radius:12px;overflow:hidden;display:grid;grid-template-columns:1fr 260px}
      .note{padding:18px;border:0;border-right:1px solid #dcebe5;background:#f7fbf9;line-height:1.6}
      .note b{display:block;color:#285338;font-size:11px}
      .note strong{display:block;margin-top:10px;color:#285338;font-size:11px}
      .totals{padding:12px 16px}
      .line{display:flex;justify-content:space-between;gap:12px;padding:5px 0;color:#4d665d}
      .line b{color:#213d33}
      .grand{margin-top:8px;padding:11px 12px;border:0;border-radius:8px;background:#e1f5ed;color:#076556;font-size:16px;font-weight:800}
      .foot{margin-top:18px;border:0;background:#f7fbf9;display:grid;grid-template-columns:1fr 1fr}
      .foot div{min-height:115px;padding:20px 24px;border:0}
      .foot div+div{border-left:1px solid #dcebe5;text-align:center}
      .signature{padding-top:42px!important;color:#0a6f60;font-weight:700}
      .bottom{padding:11px 24px;border:0;background:#164f46;color:#e8fff8;font-size:10px}
      @media(max-width:800px){
        body{padding:12px}
        .invoice{border-radius:12px}
        .head{padding:20px}
        .head h1{font-size:24px}
        .grid{grid-template-columns:1fr;padding:12px}
        .table-wrap{margin:0 12px;overflow-x:auto}
        .table-wrap table{min-width:680px}
        .summary{margin:12px;grid-template-columns:1fr}
        .note{border-right:0;border-bottom:1px solid #dcebe5}
        .foot{grid-template-columns:1fr}
        .foot div+div{border-left:0;border-top:1px solid #dcebe5}
      }
      @media print{
        body{background:#fff!important;padding:0!important}
        .invoice{max-width:none;border-radius:0;box-shadow:none}
        .head{background:#114b43!important}
        .grid{padding:12px}
        .table-wrap{margin:0;overflow:visible}
        .summary{margin:12px 0 0}
        .foot{margin-top:12px}
      }
      </style>`;
      const rows=items.map((item,index)=>`<tr>
        <td>${index+1}</td>
        <td><strong>${escapeHtml(item.name||'—')}</strong></td>
        <td>${escapeHtml(item.batch||'—')}</td>
        <td>${escapeHtml(item.expiry||'—')}</td>
        <td>${Number(item.qty)||0}</td>
        <td>${money(item.purchaseRate)}</td>
        <td>${money((Number(item.qty)||0)*(Number(item.purchaseRate)||0))}</td>
      </tr>`).join('');
      return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(order.orderNo||'Purchase Order')}</title>${css}</head><body>
      <main class="invoice">
        <header class="head">
          <div><h1>${shop}</h1><p>${address}<br>Mobile: ${phone} · Email: ${email}<br>GSTIN: ${gstin} · DL No.: ${license}</p></div>
          <div class="po-badge">PURCHASE ORDER<small>Original for supplier</small></div>
        </header>
        <div class="bar">Purchase order · Stock inward record</div>
        <section class="grid">
          <div class="box"><h3>Supplier details</h3><div class="pair">
            <b>Supplier</b><span>${escapeHtml(order.supplier||'Not provided')}</span>
            <b>Mobile</b><span>${escapeHtml(order.mobile||'Not provided')}</span>
            <b>Supplier invoice</b><span>${escapeHtml(order.supplierInvoice||'Not provided')}</span>
          </div></div>
          <div class="box"><h3>Order details</h3><div class="pair">
            <b>Order no.</b><span>${escapeHtml(order.orderNo||'—')}</span>
            <b>Order date</b><span>${escapeHtml(order.date||'—')}</span>
            <b>Payment</b><span>${escapeHtml(order.payment||'—')}</span>
            <b>Payment status</b><span>${escapeHtml(status)}</span>
          </div></div>
        </section>
        <div class="table-wrap"><table><thead><tr><th>S.No</th><th>Medicine name</th><th>Batch no.</th><th>Exp. date</th><th>Qty</th><th>Purchase rate</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table></div>
        <section class="summary">
          <div class="note"><b>Total items: ${items.length} · Total quantity: ${totalQty}</b><strong>Purchase order generated for supplier stock inward.</strong><span>All amounts are based on the purchase rate recorded for each medicine.</span></div>
          <div class="totals">
            <div class="line"><span>Purchase subtotal</span><b>${money(order.grossTotal??order.total)}</b></div>
            <div class="line"><span>Individual discount received</span><b>− ${money(order.itemDiscountAmount||0)}</b></div>
            <div class="line"><span>GST</span><b>+ ${money(order.gstAmount||0)}</b></div>
            <div class="line"><span>Amount after GST</span><b>${money(Number(order.grossTotal??order.total)-Number(order.itemDiscountAmount||0)+Number(order.gstAmount||0))}</b></div>
            <div class="line"><span>Subtotal discount received (${Number(order.subtotalDiscountPercent||0)}%)</span><b>− ${money(order.subtotalDiscountAmount||0)}</b></div>
            <div class="line"><span>Round off</span><b>${Number(order.roundOff||0)>=0?'+ ':'− '}${money(Math.abs(Number(order.roundOff||0)))}</b></div>
            <div class="line grand"><span>Grand total</span><span>${money(order.total)}</span></div>
            <div class="line"><span>Amount paid</span><b>${money(paid)}</b></div>
            <div class="line"><span>Balance due</span><b>${money(balance)}</b></div>
          </div>
        </section>
        <footer class="foot">
          <div><strong>Payment mode: ${escapeHtml(order.payment||'Not set')}</strong><br><br>Computer generated purchase order.<br>(No signature required)</div>
          <div class="signature">For ${shop}<br><br><br>Authorised Signature</div>
        </footer>
        <div class="bottom">Thank you · Please verify medicines, batch, quantity and purchase rate on receipt.</div>
      </main></body></html>`;
    };
  }

  /* 4. Closing Business Settings must never show the database-saved toast. */
  if(typeof window.notify==='function'&&!window.__msmsRequestedNotifyRepair){
    window.__msmsRequestedNotifyRepair=true;
    const originalNotify=window.notify;
    window.notify=function(message){
      const text=String(message??'').trim().toLowerCase();
      if(text==='business settings saved to database')return;
      return originalNotify.apply(this,arguments);
    };
  }

  /* 5. Active Sessions: one clean session view. Remove all deletes logged-out history only; current session stays. */
  window.activeSessions=async function(){
    modal('Active Sessions','Current devices and session activity.',`<div id="msms-six-session-root" class="account-section"><div class="empty">Loading sessions…</div></div>`,'Close');
    const root=$('#msms-six-session-root');if(!root)return;
    try{
      const result=await api('/api/auth/sessions');
      const sessions=Array.isArray(result.sessions)?result.sessions:[];
      const active=sessions.filter(s=>s.active);
      const history=sessions.filter(s=>!s.active);
      const card=s=>{
        const id=String(s.id??'');
        return `<article class="msms-six-session-card" data-id="${esc(id)}" style="border:1px solid #d7e8e5;border-radius:14px;padding:14px;margin:10px 0;background:#fff"><div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><div><strong>${esc(s.device||'Unknown device')}${s.current?' · This device':''}</strong><small style="display:block;margin-top:4px">${esc(s.browser||'Unknown browser')} · ${esc(s.os||'Unknown OS')}</small></div><span class="status ${s.active?'okay':'warning'}">${s.active?'Active now':'Logged out'}</span></div><small style="display:block;margin-top:8px">📍 ${esc(s.ip||'Unknown')}${s.timezone?' · '+esc(s.timezone):''}</small><small style="display:block;margin-top:5px">🕒 ${s.active?`Logged in: ${esc(s.startedAt||'—')} · Last active: ${esc(s.lastSeen||'—')}`:`Logged in: ${esc(s.startedAt||'—')} · Logged out: ${esc(s.endedAt||'—')}`}</small>${s.active?`<button type="button" class="more msms-six-session-logout" data-session-id="${esc(id)}" style="margin-top:10px">${s.current?'Log out current session':'Log out this device'}</button>`:`<button type="button" class="more msms-six-session-remove" data-history-id="${esc(id)}" style="margin-top:10px;color:#b42318;border-color:#efb3b3">Remove</button>`}</article>`;
      };
      root.innerHTML=`<h3 style="margin-bottom:8px">Active devices</h3>${active.length?active.map(card).join(''):'<div class="empty">No active sessions found.</div>'}<div style="display:flex;justify-content:space-between;align-items:center;margin:18px 0 10px;padding-top:14px;border-top:1px solid #e4eeeb"><strong>Session activity</strong><button type="button" id="msms-six-remove-all" class="more" style="color:#b42318;border-color:#efb3b3">Remove all</button></div>${history.length?history.map(card).join(''):'<div class="empty">No logged-out session activity.</div>'}`;
      root.querySelectorAll('.msms-six-session-remove').forEach(btn=>btn.onclick=async()=>{btn.disabled=true;try{let id=String(btn.dataset.historyId||'');if(/^\d+$/.test(id))id='h-'+id;if(!/^h-\d+$/.test(id))throw new Error('Invalid session history id.');await api('/api/auth/session-history/'+encodeURIComponent(id),{method:'DELETE'});notifySafe('Logged-out session removed');window.activeSessions()}catch(e){btn.disabled=false;notifySafe(e.message)}});
      $('#msms-six-remove-all').onclick=async()=>{const btn=$('#msms-six-remove-all');if(btn)btn.disabled=true;try{await api('/api/auth/session-history',{method:'DELETE'});notifySafe('All logged-out devices removed');window.activeSessions()}catch(e){if(btn)btn.disabled=false;notifySafe(e.message)}};
      root.querySelectorAll('.msms-six-session-logout').forEach(btn=>btn.onclick=async()=>{btn.disabled=true;try{const out=await api('/api/auth/sessions/logout',{method:'POST',body:JSON.stringify({sessionId:Number(btn.dataset.sessionId)})});if(out.current){localStorage.removeItem('pragatiAuthToken');sessionStorage.removeItem('pragatiCloudSession');location.reload();return}notifySafe('Device logged out');window.activeSessions()}catch(e){btn.disabled=false;notifySafe(e.message)}});
    }catch(e){root.innerHTML=`<div class="empty">${esc(e.message)}</div>`}
  };

  /* 6. Security Questions Save returns to Security & Password instead of dashboard. */
  const QUESTIONS=['What is your first school name?','What is your mother name?','What is your favourite/special person name?'];
  const readAccount=()=>{try{return JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')}catch{return {}}};
  const mergeAccount=patch=>{const a={...readAccount(),...patch};localStorage.setItem('pragatiMedicalAccount',JSON.stringify(a));try{Object.assign(window.currentUser||{},patch);window.updateUserUI?.()}catch{}};
  window.securityQuestions=function(){
    const a=readAccount();
    let q1=QUESTIONS.includes(a.securityQuestionOne)?a.securityQuestionOne:QUESTIONS[0];
    let q2=QUESTIONS.includes(a.securityQuestionTwo)&&a.securityQuestionTwo!==q1?a.securityQuestionTwo:QUESTIONS.find(q=>q!==q1)||QUESTIONS[1];
    modal('Security Questions','Set both recovery questions for Forgot Password.',`<div class="account-section"><label>Question 1<select id="security-question-1">${QUESTIONS.map(q=>`<option value="${esc(q)}" ${q===q1?'selected':''}>${esc(q)}</option>`).join('')}</select></label><label>Answer<input id="security-answer-1" type="text" autocomplete="off" value="${esc(a.securityAnswerOne||'')}"></label><label>Question 2<select id="security-question-2">${QUESTIONS.map(q=>`<option value="${esc(q)}" ${q===q2?'selected':''}>${esc(q)}</option>`).join('')}</select></label><label>Answer<input id="security-answer-2" type="text" autocomplete="off" value="${esc(a.securityAnswerTwo||'')}"></label></div>`,'Save security questions');
    const saveButton=$('#modal-save');
    if(!saveButton)return;
    saveButton.onclick=async function(e){e?.preventDefault?.();e?.stopPropagation?.();const one=$('#security-question-1')?.value||'',two=$('#security-question-2')?.value||'',a1=$('#security-answer-1')?.value.trim()||'',a2=$('#security-answer-2')?.value.trim()||'';if(!a1||!a2){notifySafe('Enter both security answers');return}if(one===two){notifySafe('Question 1 and Question 2 must be different');return}saveButton.disabled=true;try{await api('/api/auth/security-questions',{method:'POST',body:JSON.stringify({questionOne:one,answerOne:a1,questionTwo:two,answerTwo:a2})});mergeAccount({securityQuestionOne:one,securityAnswerOne:a1.toLowerCase(),securityQuestionTwo:two,securityAnswerTwo:a2.toLowerCase()});$('#account-modal')?.classList.add('hidden');notifySafe('Security questions saved');setTimeout(()=>{try{window.securityView?.()}catch{}},0)}catch(err){notifySafe(err.message)}finally{saveButton.disabled=false}};
  };

  /* Keep the existing Security & Password screen and wire its two buttons to the repaired views. */
  if(typeof window.securityView==='function'){
    const originalSecurityView=window.securityView;
    window.securityView=function(){
      originalSecurityView.apply(this,arguments);
      setTimeout(()=>{
        const review=$('#review-sessions-final')||$('#review-sessions');
        if(review){review.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();window.activeSessions()}}
        const questions=$('#set-security-questions-final')||$('#set-security-questions');
        if(questions){questions.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();window.securityQuestions()}}
      },0);
    };
  }

  /* Ensure the purchase viewer always uses the repaired professional markup. */
  window.__msmsSixRequestedFixesLoaded=true;
})();
