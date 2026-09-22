
/* MSMS requested refinements: dashboard-style history search, exact create-account
   security questions, and removable signed-out session history. */
(function(){
  const CREATE_ACCOUNT_SECURITY_QUESTIONS = [
    'What is your first school name?',
    'What is your mother name?',
    'What is your favourite/special person name?'
  ];
  window.MSMS_CREATE_ACCOUNT_SECURITY_QUESTIONS = CREATE_ACCOUNT_SECURITY_QUESTIONS.slice();

  function esc(v){
    return String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function highlight(text,q){
    const raw=String(text??'');
    if(!q) return esc(raw);
    const safeQ=q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    return esc(raw).replace(new RegExp('('+safeQ+')','ig'),'<mark>$1</mark>');
  }

  // Replace Security & Password's setup dialog with the exact Create Account questions.
  window.securityQuestions = function(){
    const questions=CREATE_ACCOUNT_SECURITY_QUESTIONS;
    modal('Security Questions','Set answers to recover your account if you forget the password.',
      `<div class="account-section">
        <label>Question 1<select id="security-question-1">
          ${questions.map(q=>`<option value="${esc(q)}">${esc(q)}</option>`).join('')}
        </select></label>
        <label>Answer<input id="security-answer-1" type="text" autocomplete="off" placeholder="Enter your answer"></label>
        <label>Question 2<select id="security-question-2">
          ${questions.map(q=>`<option value="${esc(q)}">${esc(q)}</option>`).join('')}
        </select></label>
        <label>Answer<input id="security-answer-2" type="text" autocomplete="off" placeholder="Enter your answer"></label>
      </div>`,'Save security questions');
    const saved1=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}').securityQuestionOne;
    const saved2=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}').securityQuestionTwo;
    if(saved1 && questions.includes(saved1)) $('#security-question-1').value=saved1;
    if(saved2 && questions.includes(saved2)) $('#security-question-2').value=saved2;
    $('#modal-save').onclick=()=>{
      const q1=$('#security-question-1').value,q2=$('#security-question-2').value;
      const a1=$('#security-answer-1').value.trim().toLowerCase(),a2=$('#security-answer-2').value.trim().toLowerCase();
      if(!a1||!a2){notify('Enter both security question answers');return}
      if(q1===q2){notify('Please choose two different security questions');return}
      saveUser({securityQuestionOne:q1,securityAnswerOne:a1,securityQuestionTwo:q2,securityAnswerTwo:a2});
      $('#account-modal').classList.add('hidden');
      notify('Security questions saved');
    };
  };

  // Searchable invoice/purchase history. Search starts matching from the first character
  // and highlights the matched text.
  function searchableHistory(kind){
    const isInvoice=kind==='invoice';
    const records=isInvoice?(storeData().sales||[]):(storeData().purchases||[]);
    const title=isInvoice?'Invoice bills':'Purchase orders';
    modal(title,`Search ${isInvoice?'invoice, customer, date or payment':'order, supplier, date or payment'}.`,
      `<div class="account-section">
        <label>Search<input id="history-search" type="search" autofocus placeholder="${isInvoice?'Search invoice or customer':'Search order or supplier'}"></label>
        <div id="history-results" class="full-table" style="max-height:430px;overflow:auto"></div>
      </div>`,'');
    const input=$('#history-search'),root=$('#history-results');
    function render(){
      const q=(input.value||'').trim();
      const rows=records.map((r,i)=>{
        const fields=isInvoice
          ? [r.invoice,r.customer,r.date,r.payment,r.amount]
          : [r.orderNo,r.supplier,r.date,r.payment,r.total];
        const hay=fields.join(' ').toLowerCase();
        return {r,i,fields,match:!q||hay.includes(q.toLowerCase())};
      }).filter(x=>x.match);
      if(!rows.length){root.innerHTML='<div class="empty">No matching records found.</div>';return}
      if(isInvoice){
        root.innerHTML=`<table class="table"><thead><tr><th>INVOICE</th><th>CUSTOMER</th><th>DATE</th><th>PAYMENT</th><th>AMOUNT</th></tr></thead><tbody>${
          rows.map(({r})=>`<tr><td><strong>${highlight(r.invoice,q)}</strong></td><td>${highlight(r.customer,q)}</td><td>${highlight(r.date,q)}</td><td>${highlight(r.payment,q)}</td><td><strong>${money(r.amount)}</strong></td></tr>`).join('')
        }</tbody></table>`;
      }else{
        root.innerHTML=`<table class="table"><thead><tr><th>ORDER</th><th>SUPPLIER</th><th>DATE</th><th>PAYMENT</th><th>AMOUNT</th></tr></thead><tbody>${
          rows.map(({r})=>`<tr><td><strong>${highlight(r.orderNo,q)}</strong></td><td>${highlight(r.supplier,q)}</td><td>${highlight(r.date,q)}</td><td>${highlight(r.payment,q)}</td><td><strong>${money(r.total)}</strong></td></tr>`).join('')
        }</tbody></table>`;
      }
    }
    input.oninput=render;
    render();
    setTimeout(()=>input.focus(),0);
  }
  window.invoiceHistory=()=>searchableHistory('invoice');
  window.purchaseHistory=()=>searchableHistory('purchase');

  // Keep the signed-out history visible, but allow it to be removed from the
  // "Where you are logged in" history list. Removal is local to this account/browser.
  const dismissedKey=()=>`pragatiDismissedSessions:${currentUser?.email||'guest'}`;
  function dismissed(){
    try{return JSON.parse(localStorage.getItem(dismissedKey())||'[]')}catch{return []}
  }
  function saveDismissed(list){localStorage.setItem(dismissedKey(),JSON.stringify(list.slice(-100)))}

  const oldSessionMarkup=window.activitySessionMarkup;
  function sessionMarkupWithRemove(session){
    let html=oldSessionMarkup?oldSessionMarkup(session):'';
    if(session && !session.active){
      const id=String(session.id||'');
      html=html.replace('</article>',`<button type="button" class="session-remove-button" data-remove-session-id="${esc(id)}">Remove</button></article>`);
    }
    return html;
  }

  // Rebuild Where You Are Logged In with remove support for signed-out history.
  window.openWhereLoggedIn=async function(){
    modal('Where you are logged in','View current and previous login sessions for this account.',
      `<div class="session-list"><div class="session-loading">Loading logged-in devices…</div></div>`,'');
    const container=document.querySelector('.session-list');
    try{
      const response=await fetch('/api/auth/sessions',{headers:{'Accept':'application/json'}});
      if(!response.ok) throw new Error('Session information is not available.');
      let sessions=(await response.json()).sessions||[];
      const hidden=new Set(dismissed());
      sessions=sessions.filter(s=>!hidden.has(String(s.id)));
      container.innerHTML=sessions.length?sessions.map(sessionMarkupWithRemove).join(''):'<div class="session-empty">No login sessions found.</div>';
    }catch(error){
      let sessions=typeof localSessionFallback==='function'?localSessionFallback():[];
      const hidden=new Set(dismissed());
      sessions=sessions.filter(s=>!hidden.has(String(s.id)));
      container.innerHTML=sessions.map(sessionMarkupWithRemove).join('')||'<div class="session-empty">No login sessions found.</div>';
      container.insertAdjacentHTML('beforeend','<p class="session-note">Live multi-device tracking requires the MSMS database session service.</p>');
    }

    container.querySelectorAll('.session-logout-button').forEach(button=>{
      button.onclick=async()=>{
        const sessionId=button.dataset.sessionId;
        button.disabled=true;
        try{
          const response=await fetch('/api/auth/sessions/logout',{
            method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({sessionId})
          });
          const data=await response.json().catch(()=>({}));
          if(!response.ok)throw new Error(data.error||'Could not log out that device.');
          if(data.current){
            localStorage.removeItem('pragatiAuthToken');
            sessionStorage.removeItem('pragatiCloudSession');
            location.reload();
            return;
          }
          notify('That device has been logged out.');
          openWhereLoggedIn();
        }catch(error){button.disabled=false;notify(error.message)}
      };
    });

    container.querySelectorAll('.session-remove-button').forEach(button=>{
      button.onclick=()=>{
        const id=String(button.dataset.removeSessionId||'');
        const list=dismissed();
        if(id && !list.includes(id)) list.push(id);
        saveDismissed(list);
        notify('Signed-out session removed from history.');
        openWhereLoggedIn();
      };
    });
  };
})();
