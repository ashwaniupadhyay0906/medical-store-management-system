/* Authoritative Sales/Purchase Dues controller.
 * The existing HTML/CSS classes are reused. Data and payment state come from DB APIs.
 */
(function(){
  'use strict';
  if(window.__PRAGATI_AUTHORITATIVE_DUES__)return;
  window.__PRAGATI_AUTHORITATIVE_DUES__=true;

  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const auth=()=>{const t=token();return t?{Authorization:`Bearer ${t}`}:{}};
  const n=v=>Math.max(0,Number(v)||0);
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(String(v??'')):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cash=v=>typeof window.money==='function'?window.money(n(v)):`₹${n(v).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
  const note=m=>window.notify?.(m);

  function paymentOptions(){
    const u=window.currentUser||{};
    return [
      u.cashEnabled!==false?['CASH','Cash']:null,
      u.upiEnabled!==false?['UPI','UPI']:null,
      u.cardEnabled!==false?['CARD','Card']:null,
      u.bankEnabled===true?['BANK','Bank Transfer']:null,
      u.creditEnabled!==false?['CREDIT','Credit']:null
    ].filter(Boolean);
  }

  async function api(url,options={}){
    const headers={'Accept':'application/json',...(options.body?{'Content-Type':'application/json'}:{}),...auth(),...(options.headers||{})};
    const r=await fetch(url,{...options,headers,cache:'no-store'});
    const out=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(out.error||`Request failed (${r.status})`);
    return out;
  }

  async function load(type){return api(`/api/due-summary?type=${type}`)}

  function duePage(type){
    const sale=type==='sale';
    return `<div class="page-head"><div><h2>${sale?'Sales dues payment':'Purchase dues payment'}</h2><p>${sale?'Customer invoice balances from saved sales.':'Supplier balances from saved purchase orders.'}</p></div></div><div class="toolbar"><input class="search" id="grouped-due-search" placeholder="Search ${sale?'invoice or customer':'order or supplier'}" data-due-type="${type}"></div><div id="grouped-due-results" class="panel" data-due-type="${type}"></div>`;
  }

  function draw(type,payload){
    const root=document.getElementById('grouped-due-results');if(!root)return;
    const input=document.getElementById('grouped-due-search');
    const q=String(input?.value||'').trim().toLowerCase();
    const groups=(Array.isArray(payload.groups)?payload.groups:[]).filter(g=>!q||String(g.party||'').toLowerCase().includes(q)||(g.records||[]).some(r=>String(r.reference||'').toLowerCase().includes(q)));
    const sale=type==='sale',head=sale?'CUSTOMER':'SUPPLIER',label=sale?'RECEIVE MONEY':'PAY MONEY';
    const options=paymentOptions().map(x=>`<option value="${x[0]}">${x[1]}</option>`).join('');
    root.innerHTML=groups.length?`<div class="full-table"><table class="table"><thead><tr><th>${head}</th><th>PAYABLE AMOUNT</th><th>VIEW DUES / HISTORY</th><th>${label}</th><th>ACTION</th></tr></thead><tbody>${groups.map((g,i)=>`<tr data-due-group-index="${i}"><td><strong>${esc(g.party||'Walk-in Customer')}</strong><small>${g.records.length} ${sale?'credit invoice':'credit order'}${g.records.length===1?'':'s'}</small></td><td><strong>${cash(g.total)}</strong></td><td><button type="button" class="more" data-view-party="${esc(g.party||'')}">View dues</button> <button type="button" class="more" data-history-party="${esc(g.party||'')}">History</button></td><td><input id="group-pay-${type}-${i}" data-due-type="${type}" type="number" min="0.01" max="${n(g.total)}" step="0.01" placeholder="Enter amount" style="min-width:120px"><select id="group-pay-mode-${type}-${i}" data-due-type="${type}" data-due-payment-mode aria-label="Payment method" style="margin-left:6px;min-width:110px"><option value="">Payment method</option>${options}</select></td><td><button type="button" class="primary" data-pay-party="${esc(g.party||'')}" data-due-type="${type}" data-party-index="${i}">${sale?'Receive amount':'Pay amount'}</button> ${sale?`<button type="button" class="secondary" data-send-reminder-index="${i}">Send Reminder</button>`:''} <button type="button" class="secondary" data-generate-party="${esc(g.party||'')}">Generate new Invoice</button></td></tr>`).join('')}</tbody></table></div>`:`<div class="empty">No pending ${sale?'sales':'purchase'} dues found.</div>`;
    root.querySelectorAll('[data-view-party]').forEach(b=>b.onclick=()=>window.openDues?.(type,b.dataset.viewParty));
    root.querySelectorAll('[data-history-party]').forEach(b=>b.onclick=()=>window.openHistory?.(type,b.dataset.historyParty));
    root.querySelectorAll('[data-generate-party]').forEach(b=>b.onclick=()=>window.generateDueInvoice?.(type,b.dataset.generateParty));
  }

  async function refresh(type){
    const payload=await load(type);draw(type,payload);return payload;
  }

  async function payGroup(button){
    const dueType=String(button.dataset.dueType||'').toLowerCase();
    if(dueType!=='sale'&&dueType!=='purchase')return note('Invalid due type.');
    const index=Number(button.dataset.partyIndex);
    if(!Number.isInteger(index)||index<0)return note('Invalid due record.');
    const root=document.getElementById('grouped-due-results');
    const row=button.closest('tr');
    const amount=n(row?.querySelector(`#group-pay-${dueType}-${index}`)?.value);
    const paymentMode=String(row?.querySelector(`#group-pay-mode-${dueType}-${index}`)?.value||'').toUpperCase();
    if(amount<=0)return note(`Enter the ${dueType==='sale'?'receive':'pay'} amount.`);
    if(!paymentOptions().some(x=>x[0]===paymentMode))return note('Select a valid payment method.');
    const payload=await load(dueType);
    const q=String(document.getElementById('grouped-due-search')?.value||'').trim().toLowerCase();
    const groups=(payload.groups||[]).filter(g=>!q||String(g.party||'').toLowerCase().includes(q)||(g.records||[]).some(r=>String(r.reference||'').toLowerCase().includes(q)));
    const group=groups[index];
    if(!group)return note('Due record is no longer available. Please refresh.');
    if(amount>n(group.total)+0.0001)return note('Payment exceeds outstanding balance.');
    button.disabled=true;
    try{
      await api('/api/due-payments-group',{method:'POST',body:JSON.stringify({recordType:dueType==='sale'?'SALE':'PURCHASE',party:String(group.party||''),amount,paymentMode})});
      await refresh(dueType);
      if(typeof window.refreshSingleSourceDashboard==='function')window.refreshSingleSourceDashboard();
      else if(typeof window.refreshDurableDashboard==='function')window.refreshDurableDashboard();
      note(`${cash(amount)} ${dueType==='sale'?'received':'paid'} successfully.`);
    }catch(e){note(`Payment failed: ${e.message}`);button.disabled=false}
  }

  async function sendSalesDueReminder(index){
    try{
      const payload=await load('sale');
      const input=document.getElementById('grouped-due-search');
      const q=String(input?.value||'').trim().toLowerCase();
      const groups=(payload.groups||[]).filter(g=>!q||String(g.party||'').toLowerCase().includes(q)||(g.records||[]).some(r=>String(r.reference||'').toLowerCase().includes(q)));
      const g=groups[Number(index)];
      if(!g)return note('Due record is no longer available. Please refresh.');
      if(!Number(g.customerId||0))return note('इस ग्राहक का database customer record नहीं मिला। पहले Customer profile में mobile number save करें।');
      if(!String(g.mobile||'').trim())return note('इस ग्राहक का mobile number saved नहीं है। Customer profile में mobile number save करें।');
      const invoice=g.records?.length===1?String(g.records[0].reference||''):'सभी बकाया बिल';
      const amount=cash(g.total);
      const preview=`नमस्कार ${g.party||'ग्राहक'} जी,\nआपके Medical Store Management System के बिल ${invoice} का ${amount} भुगतान बकाया है। कृपया सुविधानुसार भुगतान कर दें। भुगतान के बाद हमें सूचित करें।\nधन्यवाद।`;
      const html=`<div class=\"account-section\"><p><strong>ग्राहक:</strong> ${esc(g.party||'—')}</p><p><strong>मोबाइल:</strong> ${esc(g.mobile||'—')}</p><p><strong>बकाया:</strong> ${amount}</p><label style=\"display:block;margin:12px 0 6px\"><strong>Reminder channel</strong></label><div style=\"display:flex;gap:18px;flex-wrap:wrap\"><label><input type=\"radio\" name=\"due-reminder-channel\" value=\"SMS\" checked> SMS</label><label><input type=\"radio\" name=\"due-reminder-channel\" value=\"WHATSAPP\"> WhatsApp</label></div><label style=\"display:block;margin-top:14px\"><strong>Hindi message preview</strong><textarea readonly rows=\"7\" style=\"width:100%;margin-top:6px;padding:10px;border:1px solid #dce7e7;border-radius:8px;box-sizing:border-box\">${esc(preview.replace(/\\n/g,'\\n'))}</textarea></label><small style=\"display:block;margin-top:8px;color:#667\">SMS/WhatsApp provider configuration और approved template के बिना external message send नहीं होगा।</small></div>`;
      if(typeof window.modal!=='function')return note('Reminder window could not be opened.');
      modal('Send Due Reminder','ग्राहक को बकाया भुगतान का हिंदी reminder भेजें।',html,'Send Reminder');
      const save=document.getElementById('modal-save');
      if(!save)return;
      save.onclick=async()=>{
        const channel=document.querySelector('input[name="due-reminder-channel"]:checked')?.value||'SMS';
        save.disabled=true;
        try{
          const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
          const r=await fetch('/api/sales-dues/reminder',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify({channel,customerId:Number(g.customerId),reference:invoice==='सभी बकाया बिल'?'':invoice})});
          const out=await r.json().catch(()=>({}));
          if(!r.ok)throw new Error(out.error||'Reminder could not be sent.');
          document.getElementById('account-modal')?.classList.add('hidden');
          note(channel==='SMS'?'हिंदी SMS reminder सफलतापूर्वक भेज दिया गया।':'हिंदी WhatsApp reminder सफलतापूर्वक भेज दिया गया।');
        }catch(e){save.disabled=false;note(`Reminder failed: ${e.message}`)}
      };
    }catch(e){note(`Reminder could not be prepared: ${e.message}`)}
  }

  document.addEventListener('click',e=>{
    const r=e.target?.closest?.('[data-send-reminder-index]');
    if(r && !window.__MSMS_SALES_DUES_ACTIONS_V6__){e.preventDefault();e.stopImmediatePropagation();void sendSalesDueReminder(Number(r.dataset.sendReminderIndex));return;}
    const b=e.target?.closest?.('[data-pay-party]');if(!b)return;
    e.preventDefault();e.stopImmediatePropagation();void payGroup(b);
  },true);

  const baseGeneric=window.generic;
  if(typeof baseGeneric==='function'&&!window.__PRAGATI_AUTHORITATIVE_DUE_GENERIC__){
    window.__PRAGATI_AUTHORITATIVE_DUE_GENERIC__=true;
    window.generic=function(page){
      if(page==='sales-dues')return duePage('sale');
      if(page==='purchase-dues')return duePage('purchase');
      return baseGeneric.apply(this,arguments);
    };
  }

  const baseRender=window.render;
  if(typeof baseRender==='function'&&!window.__PRAGATI_AUTHORITATIVE_DUE_RENDER__){
    window.__PRAGATI_AUTHORITATIVE_DUE_RENDER__=true;
    window.render=function(page='dashboard'){
      const result=baseRender.apply(this,arguments);
      if(page==='sales-dues'||page==='purchase-dues'){
        const type=page==='sales-dues'?'sale':'purchase';
        setTimeout(()=>refresh(type).catch(e=>note(`Could not load dues: ${e.message}`)),0);
      }
      return result;
    };
  }

  window.refreshAuthoritativeDues=refresh;
})();
