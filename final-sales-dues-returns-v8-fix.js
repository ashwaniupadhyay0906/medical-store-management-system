/* V8 FINAL: Sales Dues delivery + same-tab invoice + authoritative Returns selector.
 * This is intentionally loaded last so older UI-only handlers cannot override it.
 */
(function(){
  'use strict';
  if(window.__MSMS_V8_FINAL_DUES_RETURNS__) return;
  window.__MSMS_V8_FINAL_DUES_RETURNS__=true;

  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const auth=()=>token()?{Authorization:'Bearer '+token()}:{};
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(String(v??'')):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN',{minimumFractionDigits:0,maximumFractionDigits:2})}`;
  const notify=m=>window.notify?.(m);
  async function api(url,options={}){
    const r=await fetch(url,{...options,cache:'no-store',headers:{Accept:'application/json',...(options.body?{'Content-Type':'application/json'}:{}),...auth(),...(options.headers||{})}});
    const out=await r.json().catch(()=>({}));
    if(!r.ok){const e=new Error(out.error||`Request failed (${r.status})`);e.status=r.status;e.payload=out;throw e;}
    return out;
  }

  /* ---------- Sales dues: message editor ---------- */
  function editorStyles(){
    if(document.getElementById('msms-v8-reminder-style'))return;
    const s=document.createElement('style');s.id='msms-v8-reminder-style';s.textContent=`
      .msms-v8-editor{border:1px solid #d6e3e2;border-radius:12px;overflow:hidden;background:#fff}
      .msms-v8-tools{display:flex;flex-wrap:wrap;gap:5px;padding:8px;background:#f4faf8;border-bottom:1px solid #d6e3e2;align-items:center}
      .msms-v8-tools button,.msms-v8-tools select,.msms-v8-tools input{height:32px;border:1px solid #cfdcdc;border-radius:7px;background:#fff;padding:0 8px;cursor:pointer}
      .msms-v8-area{min-height:220px;max-height:360px;overflow:auto;padding:12px;outline:none;line-height:1.55;font-size:15px;white-space:normal}
      .msms-v8-area:focus{box-shadow:inset 0 0 0 2px rgba(12,166,145,.12)}
      .msms-v8-note{display:block;margin-top:8px;color:#667;font-size:12px}
      .msms-v8-invoice-frame{width:100%;height:72vh;min-height:560px;border:1px solid #d7e4e2;border-radius:10px;background:#fff}
      .msms-v8-return-table input[type=number]{width:90px;min-width:90px}
    `;document.head.appendChild(s);
  }
  const textToHtml=txt=>String(txt||'').split('\n').map(x=>x?`<div>${esc(x)}</div>`:'<div><br></div>').join('');
  function buildEditor(message){
    editorStyles();
    return `<div class="msms-v8-editor"><div class="msms-v8-tools" role="toolbar">
      <button type="button" data-v8-cmd="bold"><b>B</b></button><button type="button" data-v8-cmd="italic"><i>I</i></button><button type="button" data-v8-cmd="underline"><u>U</u></button><button type="button" data-v8-cmd="strikeThrough"><s>S</s></button>
      <button type="button" data-v8-cmd="undo">↶</button><button type="button" data-v8-cmd="redo">↷</button><button type="button" data-v8-cmd="removeFormat">Clear</button>
      <button type="button" data-v8-cmd="insertUnorderedList">• List</button><button type="button" data-v8-cmd="insertOrderedList">1. List</button><button type="button" data-v8-cmd="formatBlock" data-v8-value="blockquote">Quote</button>
      <button type="button" data-v8-cmd="justifyLeft">Left</button><button type="button" data-v8-cmd="justifyCenter">Center</button><button type="button" data-v8-cmd="justifyRight">Right</button>
      <select data-v8-size><option value="3">Normal</option><option value="2">Small</option><option value="4">Large</option><option value="5">XL</option></select>
      <input type="color" data-v8-fg value="#222222" title="Text color"><input type="color" data-v8-bg value="#fff3a6" title="Highlight color">
      <button type="button" data-v8-link>Link</button><button type="button" data-v8-cmd="removeFormat">Clear</button><button type="button" data-v8-emoji="🙏">🙏</button><button type="button" data-v8-emoji="🧾">🧾</button><button type="button" data-v8-emoji="💰">💰</button>
    </div><div id="msms-v8-reminder-area" class="msms-v8-area" contenteditable="true" spellcheck="true">${textToHtml(message)}</div></div>
    <small class="msms-v8-note">Message पूरा edit/modify कर सकते हैं। SMS plain text में जाएगा; WhatsApp में basic formatting भेजी जाएगी जहाँ provider इसे स्वीकार करता है।</small>`;
  }
  function bindEditor(){
    const root=document.querySelector('.msms-v8-editor'),area=document.getElementById('msms-v8-reminder-area');if(!root||!area)return;
    root.querySelectorAll('[data-v8-cmd]').forEach(b=>{b.onmousedown=e=>e.preventDefault();b.onclick=()=>{area.focus();document.execCommand(b.dataset.v8Cmd,false,b.dataset.v8Value||null)}});
    root.querySelector('[data-v8-link]')?.addEventListener('click',()=>{area.focus();const url=prompt('Enter URL');if(url)document.execCommand('createLink',false,url)});
    root.querySelector('[data-v8-size]')?.addEventListener('change',e=>{area.focus();document.execCommand('fontSize',false,e.target.value)});
    root.querySelector('[data-v8-fg]')?.addEventListener('input',e=>{area.focus();document.execCommand('foreColor',false,e.target.value)});
    root.querySelector('[data-v8-bg]')?.addEventListener('input',e=>{area.focus();document.execCommand('hiliteColor',false,e.target.value)});
    root.querySelectorAll('[data-v8-emoji]').forEach(b=>b.onclick=()=>{area.focus();document.execCommand('insertText',false,b.dataset.v8Emoji)});
  }
  function editorText(channel){
    const area=document.getElementById('msms-v8-reminder-area');if(!area)return '';
    const clone=area.cloneNode(true);
    clone.querySelectorAll('br').forEach(x=>x.replaceWith(document.createTextNode('\n')));
    clone.querySelectorAll('div,p').forEach(x=>x.insertAdjacentText('afterend','\n'));
    if(channel==='WHATSAPP'){
      clone.querySelectorAll('strong,b').forEach(x=>x.replaceWith(document.createTextNode('*'+x.textContent+'*')));
      clone.querySelectorAll('em,i').forEach(x=>x.replaceWith(document.createTextNode('_'+x.textContent+'_')));
      clone.querySelectorAll('s,strike').forEach(x=>x.replaceWith(document.createTextNode('~'+x.textContent+'~')));
      clone.querySelectorAll('li').forEach(x=>x.insertBefore(document.createTextNode('• '),x.firstChild));
    }
    return String(clone.innerText||clone.textContent||'').replace(/\u00a0/g,' ').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  }

  async function dueRecord(ref){
    const out=await api('/api/due-summary?type=sale');
    return (out.records||[]).find(x=>String(x.reference||x.invoice||'').replace(/^#+/,'')===String(ref||'').replace(/^#+/,''))||null;
  }
  async function shopProfile(){
    try{
      const r=await api('/api/profile');
      if(r?.profile)return r.profile;
    }catch{}
    return window.currentUser||{};
  }
  async function showReminder(ref){
    try{
      const r=await dueRecord(ref);if(!r)throw new Error('Due invoice could not be found.');
      const customerId=Number(r.partyId||r.customerId||0),mobile=String(r.mobile||'').trim();
      if(!customerId)throw new Error('इस ग्राहक का database customer record नहीं मिला।');
      if(!mobile)throw new Error('इस ग्राहक का mobile number saved नहीं है। Customer profile में mobile number save करें।');
      const profile=await shopProfile();
      const shopName=String(profile.shop||profile.shopName||'Medical Store').trim()||'Medical Store';
      const owner=String(profile.owner||profile.ownerName||profile.name||'Registered Owner').trim()||'Registered Owner';
      const name=String(r.party||r.customer||'ग्राहक').trim(),invoice=String(r.reference||r.invoice||'').trim(),due=Number(r.balance||0);
      const preview=`🙏 नमस्कार ${name} जी,\nआपके बिल की भुगतान राशि अभी बकाया है।\n🧾 बिल नंबर: ${invoice}\n💰 बकाया राशि: ${money(due)}\nकृपया सुविधानुसार अपना बकाया भुगतान कर दें।\nआपके सहयोग के लिए धन्यवाद। 🙏\n${shopName}\nस्वामी: ${owner}`;
      const html=`<div class="account-section"><p><strong>ग्राहक:</strong> ${esc(name)}</p><p><strong>मोबाइल:</strong> ${esc(mobile)}</p><p><strong>बकाया:</strong> ${money(due)}</p><label style="display:block;margin:12px 0 6px"><strong>Reminder channel</strong></label><div style="display:flex;gap:18px;flex-wrap:wrap"><label><input type="radio" name="msms-v8-channel" value="SMS" checked> SMS</label><label><input type="radio" name="msms-v8-channel" value="WHATSAPP"> WhatsApp</label></div><label style="display:block;margin-top:14px"><strong>Hindi message</strong></label>${buildEditor(preview)}</div>`;
      if(typeof window.modal!=='function')throw new Error('Reminder window is unavailable.');
      modal('Send Due Reminder','ग्राहक को बकाया भुगतान का हिंदी reminder भेजें।',html,'Send Reminder');
      setTimeout(bindEditor,0);
      const save=document.getElementById('modal-save');if(!save)return;
      save.onclick=async()=>{
        const channel=document.querySelector('input[name="msms-v8-channel"]:checked')?.value||'SMS',message=editorText(channel);if(!message)return notify('Reminder message खाली नहीं हो सकता।');
        save.disabled=true;
        save.disabled=false;
        const digits=mobile.replace(/\D/g,'');const normalized=digits.length===10?'91'+digits:digits;
        if(!/^91\d{10}$/.test(normalized)){notify('Customer mobile number is not valid.');return;}
        if(channel==='WHATSAPP'){
          const url=`https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
          document.getElementById('account-modal')?.classList.add('hidden');
          window.location.href=url;
          return;
        }
        /* SMS uses the configured provider when available. If the provider is not
           configured, hand the same invoice-specific text to the device SMS composer. */
        try{
          await api('/api/sales-dues/reminder',{method:'POST',body:JSON.stringify({channel:'SMS',customerId,reference,message})});
          document.getElementById('account-modal')?.classList.add('hidden');
          notify('SMS reminder sent successfully.');
        }catch(e){notify('SMS reminder failed: '+e.message);return;}
      };
    }catch(e){notify('Reminder could not be prepared: '+e.message)}
  }

  /* ---------- Same-tab original invoice preview ---------- */
  async function showInvoice(ref){
    try{
      const r=await dueRecord(ref);if(!r)throw new Error('Original invoice could not be found.');
      const id=Number(r.id||0);if(!id)throw new Error('Invoice database ID is missing.');
      const out=await api(`/api/invoices/persistent?id=${id}`),inv=(out.invoices||[])[0];if(!inv)throw new Error('Original invoice could not be found.');
      const builder=window.professionalInvoiceMarkup||window.invoiceMarkup;if(typeof builder!=='function')throw new Error('Original billing invoice template is unavailable.');
      let markup=builder(inv);if(typeof window.withInvoiceQr==='function')markup=window.withInvoiceQr(markup,Number(inv.balance||inv.amount||0),String(inv.invoice||ref));
      modal('Invoice Preview',`Original invoice ${esc(String(inv.invoice||ref))} · वही Billing invoice layout`,`<iframe class="msms-v8-invoice-frame" id="msms-v8-invoice-frame" title="Invoice preview"></iframe>`,'Close');
      const frame=document.getElementById('msms-v8-invoice-frame');if(!frame)throw new Error('Invoice preview could not be created.');
      frame.srcdoc=markup;
      const box=document.querySelector('#account-modal .modal-content');if(box){box.style.width='min(1120px,96vw)';box.style.maxWidth='1120px'}
    }catch(e){notify('Invoice could not be opened: '+e.message)}
  }

  /* ---------- Returns: one authoritative selectable UI ---------- */
  let returnBusy=false,returnLoadSequence=0;
  function returnNodes(){
    const type=document.getElementById('return-type'),ref=document.getElementById('return-reference');
    if(!type||!ref)return null;
    let preview=document.getElementById('return-medicine-preview');
    if(!preview){const label=ref.closest('label');if(label){label.insertAdjacentHTML('afterend','<div id="return-medicine-preview" class="return-medicine-preview"></div>');preview=document.getElementById('return-medicine-preview')}}
    return {type,ref,reason:document.getElementById('return-reason'),preview,legacy:document.getElementById('multi-return-lines'),summary:document.getElementById('return-summary')};
  }
  function hideLegacy(n){if(n?.legacy){n.legacy.style.display='none';n.legacy.dataset.v8Disabled='1'}}
  async function loadReturn(){
    const n=returnNodes();if(!n||!n.preview)return;
    hideLegacy(n);const requestId=++returnLoadSequence;const kind=String(n.type.value||'sale').toUpperCase()==='PURCHASE'?'PURCHASE':'SALE',reference=String(n.ref.value||'').trim();
    if(!reference){n.preview.innerHTML='<div class="empty">Select an invoice or purchase order to see its medicine details.</div>';n.preview.dataset.items='[]';n.preview.dataset.meta='{}';syncReturn();return}
    n.preview.innerHTML='<div class="empty">Loading medicine return details…</div>';
    try{
      const out=await api(`/api/returns/reference?type=${kind}&reference=${encodeURIComponent(reference)}`);
      if(requestId!==returnLoadSequence)return;
      const items=Array.isArray(out.items)?out.items:[];
      n.preview.dataset.items=JSON.stringify(items);n.preview.dataset.meta=JSON.stringify({original:Number(out.originalAmount||0),previous:Number(out.previousReturns||0),referenceId:Number(out.referenceId||0)});
      const title=kind==='SALE'?'Sold medicines in this reference':'Purchased medicines in this reference';
      n.preview.innerHTML=items.length?`<div class="return-preview msms-v8-return-table"><div class="return-lines-heading"><b>${title}</b><small>Select the medicine and enter the quantity you want to return.</small></div><div class="full-table"><table class="table"><thead><tr><th>RETURN</th><th>MEDICINE</th><th>BATCH</th><th>${kind==='SALE'?'SOLD':'BOUGHT'} QTY</th><th>PREVIOUSLY RETURNED</th><th>AVAILABLE</th><th>RATE</th><th>RETURN QTY</th></tr></thead><tbody>${items.map((x,i)=>{const av=Math.max(0,Number(x.available||0));return `<tr><td><input type="checkbox" class="msms-v8-return-check" data-i="${i}" ${av>0?'':'disabled'}></td><td><strong>${esc(x.name||'—')}</strong></td><td>${esc(x.batch||'—')}</td><td>${Number(x.originalQty||0)}</td><td>${Number(x.returnedQty||0)}</td><td><strong>${av}</strong></td><td>${money(x.returnRate||x.rate||0)}</td><td><input type="number" class="msms-v8-return-qty" data-i="${i}" min="1" max="${av}" value="${av>0?1:0}" ${av>0?'':'disabled'}></td></tr>`}).join('')}</tbody></table></div></div>`:`<div class="return-preview"><div class="return-lines-heading"><b>${title}</b></div><div class="empty">No medicine is available for return from this reference.</div></div>`;
      n.preview.querySelectorAll('.msms-v8-return-check,.msms-v8-return-qty').forEach(el=>el.addEventListener('input',()=>{const i=Number(el.dataset.i),x=items[i],q=n.preview.querySelector(`.msms-v8-return-qty[data-i="${i}"]`);if(q&&x){const max=Math.max(0,Number(x.available||0));let v=Number(q.value||0);if(!Number.isFinite(v))v=0;q.value=String(Math.max(0,Math.min(max,Math.floor(v))))}syncReturn()}));
      syncReturn();
    }catch(e){if(requestId!==returnLoadSequence)return;n.preview.dataset.items='[]';n.preview.dataset.meta='{}';n.preview.innerHTML=`<div class="return-preview"><div class="empty">${esc(e.message||'Return medicines could not be loaded.')}</div></div>`;syncReturn()}
  }
  function selectedReturn(){
    const n=returnNodes();if(!n?.preview)return [];
    let items=[];try{items=JSON.parse(n.preview.dataset.items||'[]')}catch{}
    return items.map((x,i)=>{const cb=n.preview.querySelector(`.msms-v8-return-check[data-i="${i}"]`),q=n.preview.querySelector(`.msms-v8-return-qty[data-i="${i}"]`),qty=Number(q?.value||0),available=Math.max(0,Number(x.available||0));return cb?.checked&&Number.isInteger(qty)&&qty>=1&&qty<=available?{...x,qty,quantity:qty,amount:qty*Number(x.returnRate||x.rate||0)}:null}).filter(Boolean);
  }
  function syncReturn(){
    const n=returnNodes();if(!n?.summary)return;let meta={};try{meta=JSON.parse(n.preview?.dataset.meta||'{}')}catch{}
    const sel=selectedReturn(),amount=sel.reduce((s,x)=>s+Number(x.amount||0),0),remaining=Math.max(0,Number(meta.original||0)-Number(meta.previous||0));
    n.summary.innerHTML=`<div class="summary-line"><span>Selected items</span><span>${sel.length}</span></div><div class="summary-line"><span>Return amount</span><span>− ${money(amount)}</span></div><div class="summary-line"><span>Previous returns</span><span>− ${money(meta.previous||0)}</span></div><div class="summary-line total"><span>Revised amount</span><span>${money(Math.max(0,remaining-amount))}</span></div>`;
  }
  async function generateReturn(){
    if(returnBusy)return;const n=returnNodes();if(!n)return;
    const kind=String(n.type.value||'sale').toUpperCase()==='PURCHASE'?'PURCHASE':'SALE',reference=String(n.ref.value||'').trim(),sel=selectedReturn();
    if(!reference)return notify('Select an invoice or purchase order first.');
    if(!sel.length)return notify('Select at least one medicine and enter a valid return quantity.');
    let meta={};try{meta=JSON.parse(n.preview.dataset.meta||'{}')}catch{}
    const amount=sel.reduce((s,x)=>s+Number(x.amount||0),0),remaining=Math.max(0,Number(meta.original||0)-Number(meta.previous||0));
    if(amount>remaining+0.005)return notify(`Return amount cannot exceed the remaining amount of ${money(remaining)}.`);
    returnBusy=true;
    try{
      const refOut=await api(`/api/returns/reference?type=${kind}&reference=${encodeURIComponent(reference)}`);
      const saved=await api('/api/returns/durable',{method:'POST',body:JSON.stringify({type:kind,returnNo:'',reference,referenceId:Number(refOut.referenceId||0),stockAlreadyApplied:false,reason:String(n.reason?.value||'').trim(),items:sel.map(x=>({medicineId:Number(x.medicineId||0),batchId:Number(x.batchId||0),batch:String(x.batch||''),name:String(x.name||''),quantity:Number(x.qty||0),rate:Number(x.rate||0),amount:Number(x.amount||0),unit:String(x.unit||'Unit')}))})});
      notify(`${kind==='SALE'?'Sales':'Purchase'} return invoice ${String(saved.returnNo||'')} generated successfully.`);
      if(typeof window.render==='function')window.render('returns');
    }catch(e){notify('Return could not be generated: '+e.message)}finally{returnBusy=false}
  }
  let returnReferenceSequence=0;
  async function populateReturnReferences(){
    const n=returnNodes();if(!n)return;
    const requestId=++returnReferenceSequence;const kind=String(n.type.value||'sale').toUpperCase()==='PURCHASE'?'PURCHASE':'SALE';
    try{
      const out=await api(`/api/returns/references?type=${kind}`);if(requestId!==returnReferenceSequence)return;const rows=Array.isArray(out.references)?out.references:[],current=String(n.ref.value||'');
      n.ref.innerHTML=rows.length?rows.map(r=>`<option value="${esc(r.reference)}">${esc(r.reference)} · ${esc(r.party||'')}</option>`).join(''):'<option value="">No saved invoice/order</option>';
      if(current&&rows.some(r=>String(r.reference)===current))n.ref.value=current;
      else if(rows[0])n.ref.value=rows[0].reference;
    }catch(e){if(requestId!==returnReferenceSequence)return;n.ref.innerHTML='<option value="">Unable to load references</option>';notify('Return references: '+e.message)}
  }
  function bindReturns(){
    const n=returnNodes();if(!n)return;hideLegacy(n);
    if(!n.type.dataset.v8Bound){n.type.dataset.v8Bound='1';n.type.addEventListener('change',async()=>{await populateReturnReferences();loadReturn()},{capture:true})}
    if(!n.ref.dataset.v8Bound){n.ref.dataset.v8Bound='1';n.ref.addEventListener('change',()=>setTimeout(loadReturn,0),true)}
    const btn=[...document.querySelectorAll('button')].find(b=>/generate return invoice/i.test(b.textContent||''));
    if(btn&&!btn.dataset.v8Bound){const clone=btn.cloneNode(true);clone.removeAttribute('onclick');clone.dataset.v8Bound='1';btn.replaceWith(clone);clone.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();generateReturn()},{capture:true})}
    populateReturnReferences().then(loadReturn);
  }

  /* Expose the complete Returns controller so the single render authority can
   * invoke this controller directly. No second Returns renderer is allowed to
   * compete with it. */
  window.__MSMS_V8_BIND_RETURNS__=bindReturns;
  window.__MSMS_V8_POPULATE_RETURN_REFERENCES__=populateReturnReferences;
  window.__MSMS_V8_LOAD_RETURN__=loadReturn;

  /* Dues actions are routed by screenshot-live-sections to preserve the approved UI. */

  const baseRender=window.render;
  if(typeof baseRender==='function'&&!window.__MSMS_V8_RENDER_WRAP__){
    window.__MSMS_V8_RENDER_WRAP__=true;
    window.render=function(page='dashboard'){const out=baseRender.apply(this,arguments);if(page==='returns')setTimeout(bindReturns,30);return out};
  }
  /* Do not observe the whole document here. The old MutationObserver watched the
     return preview that this module itself updates, so every preview render caused
     another bind -> reload -> DOM mutation cycle. That feedback loop is the source
     of the Returns page freeze. Binding is now driven only by the page render wrapper
     and an initial one-shot check. */
  setTimeout(()=>{if(document.getElementById('return-type'))bindReturns()},300);
})();
