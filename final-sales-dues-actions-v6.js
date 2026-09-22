/* V6 final Sales Dues actions: one authoritative handler for reminder + invoice view.
 * Preserves existing UI and reuses the existing billing invoice template.
 */
(function(){
  'use strict';
  if(window.__MSMS_SALES_DUES_ACTIONS_V6__)return;
  window.__MSMS_SALES_DUES_ACTIONS_V6__=true;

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
  function nativeSend(channel,mobile,message){
    const digits=String(mobile||'').replace(/\D/g,'');
    const normalized=digits.length===10?'91'+digits:digits;
    if(!/^91\d{10}$/.test(normalized))throw new Error('Customer mobile number is not valid.');
    const text=encodeURIComponent(message);
    if(channel==='WHATSAPP'){
      window.open(`https://wa.me/${normalized}?text=${text}`,'_blank','noopener');
      notify('WhatsApp खुल रहा है। वहाँ Send दबाकर reminder भेजें।');
    }else{
      window.location.href=`sms:+${normalized}?body=${text}`;
      notify('SMS application खुल रही है। वहाँ Send दबाकर reminder भेजें।');
    }
  }
  function buildEditor(preview){
    const html=String(preview||'').split('\n').map(x=>x?`<div>${esc(x)}</div>`:'<div><br></div>').join('');
    const style=`<style id="msms-v6-editor-style">.msms-v6-editor{border:1px solid #d7e3e4;border-radius:12px;overflow:hidden;background:#fff}.msms-v6-tools{display:flex;flex-wrap:wrap;gap:5px;padding:8px;background:#f4faf8;border-bottom:1px solid #d7e3e4}.msms-v6-tools button,.msms-v6-tools select,.msms-v6-tools input{height:32px;border:1px solid #cfdcdc;border-radius:7px;background:#fff;padding:0 8px;cursor:pointer}.msms-v6-area{min-height:220px;max-height:360px;overflow:auto;padding:12px;outline:none;line-height:1.55;font-size:15px}.msms-v6-area:focus{box-shadow:inset 0 0 0 2px rgba(12,166,145,.12)}</style>`;
    return `${style}<div class="msms-v6-editor"><div class="msms-v6-tools">
      <button type="button" data-cmd="bold"><b>B</b></button><button type="button" data-cmd="italic"><i>I</i></button><button type="button" data-cmd="underline"><u>U</u></button><button type="button" data-cmd="strikeThrough"><s>S</s></button>
      <button type="button" data-cmd="insertUnorderedList">• List</button><button type="button" data-cmd="insertOrderedList">1. List</button>
      <button type="button" data-cmd="justifyLeft">Left</button><button type="button" data-cmd="justifyCenter">Center</button><button type="button" data-cmd="justifyRight">Right</button>
      <select data-font-size><option value="3">Normal</option><option value="2">Small</option><option value="4">Large</option><option value="5">XL</option></select>
      <input type="color" data-fg value="#222222" title="Text color"><input type="color" data-bg value="#fff3a6" title="Highlight">
      <button type="button" data-cmd="removeFormat">Clear</button><button type="button" data-emoji="🙏">🙏</button><button type="button" data-emoji="🧾">🧾</button><button type="button" data-emoji="💰">💰</button>
    </div><div id="msms-v6-area" class="msms-v6-area" contenteditable="true" spellcheck="true">${html}</div></div><small style="display:block;margin-top:8px;color:#667">Message को पूरी तरह edit/modify कर सकते हैं। SMS plain text में जाएगा; WhatsApp में basic formatting preserve करने की कोशिश होगी।</small>`;
  }
  function richText(area,channel){
    const clone=area.cloneNode(true);
    clone.querySelectorAll('br').forEach(b=>b.replaceWith(document.createTextNode('\n')));
    clone.querySelectorAll('div,p').forEach(el=>el.insertAdjacentText('afterend','\n'));
    if(channel==='WHATSAPP'){
      clone.querySelectorAll('strong,b').forEach(el=>el.replaceWith(document.createTextNode('*'+el.textContent+'*')));
      clone.querySelectorAll('em,i').forEach(el=>el.replaceWith(document.createTextNode('_'+el.textContent+'_')));
      clone.querySelectorAll('s,strike').forEach(el=>el.replaceWith(document.createTextNode('~'+el.textContent+'~')));
      clone.querySelectorAll('li').forEach(el=>el.insertBefore(document.createTextNode('• '),el.firstChild));
    }
    return String(clone.innerText||clone.textContent||'').replace(/\u00a0/g,' ').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  }
  function bindEditor(){
    const root=document.querySelector('.msms-v6-editor'),area=document.getElementById('msms-v6-area');if(!root||!area)return;
    root.querySelectorAll('[data-cmd]').forEach(b=>{b.onmousedown=e=>e.preventDefault();b.onclick=()=>{area.focus();document.execCommand(b.dataset.cmd,false,null)}});
    root.querySelector('[data-font-size]')?.addEventListener('change',e=>{area.focus();document.execCommand('fontSize',false,e.target.value)});
    root.querySelector('[data-fg]')?.addEventListener('input',e=>{area.focus();document.execCommand('foreColor',false,e.target.value)});
    root.querySelector('[data-bg]')?.addEventListener('input',e=>{area.focus();document.execCommand('hiliteColor',false,e.target.value)});
    root.querySelectorAll('[data-emoji]').forEach(b=>b.onclick=()=>{area.focus();document.execCommand('insertText',false,b.dataset.emoji)});
  }
  async function getRecord(ref){
    const out=await api('/api/due-summary?type=sale');
    return (out.records||[]).find(x=>String(x.reference||x.invoice||'').trim()===String(ref).trim())||null;
  }
  async function showInvoice(ref){
    if(!ref)return notify('Select an invoice first.');
    try{
      const r=await getRecord(ref);if(!r)throw new Error('Original invoice could not be found.');
      const id=Number(r.id||0);if(!id)throw new Error('Invoice database ID is missing.');
      const out=await api(`/api/invoices/persistent?id=${id}`),inv=(out.invoices||[])[0];
      if(!inv)throw new Error('Original invoice could not be found.');
      const builder=window.professionalInvoiceMarkup||window.invoiceMarkup;if(typeof builder!=='function')throw new Error('Original billing invoice template is unavailable.');
      let markup=builder(inv);
      if(typeof window.withInvoiceQr==='function')markup=window.withInvoiceQr(markup,Number(inv.balance||inv.amount||0),String(inv.invoice||ref));
      if(typeof window.modal!=='function')throw new Error('Invoice preview window is unavailable.');
      const frameId='msms-sales-due-invoice-preview-frame';
      window.modal('Invoice Preview',`Original invoice ${esc(String(inv.invoice||ref))} · Same billing invoice layout.`,`<div class=\"msms-due-invoice-preview\"><iframe id=\"${frameId}\" title=\"Invoice preview\" style=\"width:100%;height:70vh;min-height:560px;border:1px solid #d8e5e3;border-radius:10px;background:#fff;\"></iframe></div>`, 'Close');
      const frame=document.getElementById(frameId);if(!frame)throw new Error('Invoice preview frame could not be created.');
      frame.srcdoc=markup;
      const modalBox=document.querySelector('#account-modal .modal-content');if(modalBox){modalBox.style.width='min(1100px,96vw)';modalBox.style.maxWidth='1100px';}
      const frameWrap=frame.closest('.msms-due-invoice-preview');if(frameWrap){frameWrap.style.width='100%';frameWrap.style.overflow='hidden';}
    }catch(e){notify('Invoice could not be opened: '+e.message)}
  }
  async function showReminder(ref){
    if(!ref)return notify('Select an invoice first.');
    try{
      const r=await getRecord(ref);if(!r)throw new Error('Due invoice could not be found.');
      const customerId=Number(r.partyId||r.customerId||0),mobile=String(r.mobile||'').trim();
      if(!customerId)throw new Error('इस ग्राहक का database customer record नहीं मिला।');
      if(!mobile)throw new Error('इस ग्राहक का mobile number saved नहीं है। Customer profile में mobile number save करें।');
      const shopName=String(window.currentUser?.shop||'').trim()||'Medical Store';
      const owner=String(window.currentUser?.name||'').trim()||'Registered Owner';
      const name=String(r.party||r.customer||'ग्राहक'),invoice=String(r.reference||r.invoice||''),due=Number(r.balance||0);
      const preview=`🙏 नमस्कार ${name} जी,\nआपके बिल की भुगतान राशि अभी बकाया है।\n🧾 बिल नंबर: ${invoice}\n💰 बकाया राशि: ${money(due)}\nकृपया सुविधानुसार अपना बकाया भुगतान कर दें।\nआपके सहयोग के लिए धन्यवाद। 🙏\n${shopName}\nस्वामी: ${owner}`;
      const html=`<div class="account-section"><p><strong>ग्राहक:</strong> ${esc(name)}</p><p><strong>मोबाइल:</strong> ${esc(mobile)}</p><p><strong>बकाया:</strong> ${money(due)}</p><label style="display:block;margin:12px 0 6px"><strong>Reminder channel</strong></label><div style="display:flex;gap:18px"><label><input type="radio" name="msms-v6-channel" value="SMS" checked> SMS</label><label><input type="radio" name="msms-v6-channel" value="WHATSAPP"> WhatsApp</label></div><label style="display:block;margin-top:14px"><strong>Hindi message</strong></label>${buildEditor(preview)}</div>`;
      modal('Send Due Reminder','ग्राहक को बकाया भुगतान का हिंदी reminder भेजें।',html,'Send Reminder');
      setTimeout(bindEditor,0);
      const save=document.getElementById('modal-save');if(!save)return;
      save.onclick=async()=>{
        const channel=document.querySelector('input[name="msms-v6-channel"]:checked')?.value||'SMS',area=document.getElementById('msms-v6-area');
        const message=area?richText(area,channel):preview;if(!message)return notify('Reminder message खाली नहीं हो सकता।');
        save.disabled=true;
        try{
          const out=await api('/api/sales-dues/reminder',{method:'POST',body:JSON.stringify({channel,customerId,reference:invoice,message})});
          document.getElementById('account-modal')?.classList.add('hidden');
          notify(channel==='SMS'?'हिंदी SMS reminder भेज दिया गया।':'हिंदी WhatsApp reminder भेज दिया गया।');
        }catch(e){
          save.disabled=false;
          if(e.status===503||/configured|provider|WHATSAPP_ACCESS|MSG91/i.test(e.message||'')){
            try{nativeSend(channel,mobile,message);document.getElementById('account-modal')?.classList.add('hidden');}catch(n){notify(n.message)}
          }else notify('Reminder failed: '+e.message);
        }
      };
    }catch(e){notify('Reminder could not be prepared: '+e.message)}
  }
  function currentRefFromRow(btn){return String(btn.closest('tr')?.dataset.dueRef||btn.closest('tr')?.querySelector('.linkish')?.textContent||'').trim()}
  document.addEventListener('click',e=>{
    const view=e.target?.closest?.('#due-open-side');
    if(view){e.preventDefault();e.stopImmediatePropagation();const ref=String(window.__MSMS_DUE_SELECTED_REF__||'').trim();void showInvoice(ref);return;}
    const rem=e.target?.closest?.('#due-reminder-side');
    if(rem){e.preventDefault();e.stopImmediatePropagation();const ref=String(window.__MSMS_DUE_SELECTED_REF__||'').trim();void showReminder(ref);return;}
    const rowRem=e.target?.closest?.('[data-send-reminder-index]');
    if(rowRem){e.preventDefault();e.stopImmediatePropagation();const ref=currentRefFromRow(rowRem);if(ref)void showReminder(ref);else notify('Select an invoice first.');return;}
    const bulk=e.target?.closest?.('#due-reminder');
    if(bulk){e.preventDefault();e.stopImmediatePropagation();const refs=[...document.querySelectorAll('.msms-table tbody tr')].filter(tr=>tr.querySelector('td:first-child input[type="checkbox"]:checked')).map(tr=>String(tr.dataset.dueRef||tr.querySelector('.linkish')?.textContent||'').trim()).filter(Boolean);const current=String(window.__MSMS_DUE_SELECTED_REF__||'').trim();const ref=current&&refs.includes(current)?current:(refs.length===1?refs[0]:'');if(ref)void showReminder(ref);else if(refs.length>1)notify('Reminder एक समय में एक invoice/customer के लिए भेजें। पहले केवल एक invoice select करें।');else notify('पहले एक sales due select करें।');}
  },true);
})();
