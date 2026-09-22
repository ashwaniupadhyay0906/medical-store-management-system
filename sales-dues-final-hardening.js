/* Final Sales/Purchase Dues hardening: Hindi reminder, real invoice preview, Select All. */
(function(){
  'use strict';
  if(window.__MSMS_DUES_FINAL_HARDENING__)return;
  window.__MSMS_DUES_FINAL_HARDENING__=true;
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const auth=()=>token()?{Authorization:'Bearer '+token()}:{};
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(String(v??'')):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  const notify=m=>window.notify?.(m);
  const api=async(url,options={})=>{const r=await fetch(url,{...options,headers:{Accept:'application/json',...(options.body?{'Content-Type':'application/json'}:{}),...auth(),...(options.headers||{})},cache:'no-store'});const out=await r.json().catch(()=>({}));if(!r.ok)throw new Error(out.error||`Request failed (${r.status})`);return out};
  const selected={sale:new Set(),purchase:new Set()};
  let enhanceTimer=0;
  function currentType(){const p=String(location.hash||'').toLowerCase();if(p.includes('purchase-dues'))return 'purchase';if(p.includes('sales-dues'))return 'sale';return document.querySelector('[data-due-type]')?.getAttribute('data-due-type')||'';}
  function rowKey(row,type){return String(row?.dataset?.dueRef||row?.querySelector('.linkish')?.textContent||'').trim();}
  function setRowKeys(type){document.querySelectorAll('.msms-two-col .msms-table tbody tr').forEach(tr=>{const ref=String(tr.querySelector('.linkish')?.textContent||'').trim();const cb=tr.querySelector('td:first-child input[type=checkbox]');if(cb&&ref){tr.dataset.dueRef=ref;cb.dataset.dueRef=ref;cb.checked=selected[type].has(ref)}})}
  function wireSelectAll(type){
    const host=document.querySelector('.msms-two-col');if(!host)return;
    setRowKeys(type);
    const master=host.querySelector('.msms-bulk input[type=checkbox]');
    const rows=[...host.querySelectorAll('.msms-table tbody tr input[type=checkbox]')];
    if(!master||!rows.length)return;
    master.checked=rows.length>0&&rows.every(x=>x.checked);
    master.indeterminate=rows.some(x=>x.checked)&&!master.checked;
    if(!master.dataset.msmsBound){
      master.dataset.msmsBound='1';
      master.addEventListener('change',()=>{if(window.__MSMS_SALES_DUES_ACTIONS_V6__)return;rows.forEach(cb=>{cb.checked=master.checked;const k=String(cb.dataset.dueRef||'');if(master.checked&&k)selected[type].add(k);else if(k)selected[type].delete(k)});});
    }
    rows.forEach(cb=>{if(cb.dataset.msmsBound)return;cb.dataset.msmsBound='1';cb.addEventListener('change',()=>{if(window.__MSMS_SALES_DUES_ACTIONS_V6__)return;const k=String(cb.dataset.dueRef||'');if(cb.checked&&k)selected[type].add(k);else selected[type].delete(k);wireSelectAll(type)})});
  }
  async function openSalesInvoice(invoiceId,print=false){
    try{
      if(!invoiceId)return notify('Invoice record is not available.');
      const out=await api('/api/invoices/persistent?id='+encodeURIComponent(invoiceId));
      const inv=(out.invoices||[])[0];
      if(!inv)return notify('Original invoice could not be found.');
      const sale={
        id:Number(inv.id||invoiceId),invoice:String(inv.invoice||''),date:String(inv.date||''),time:String(inv.time||''),
        customer:String(inv.customer||'Walk-in Customer'),mobile:String(inv.mobile||''),address:String(inv.address||''),city:String(inv.city||''),state:String(inv.state||''),pin:String(inv.pin||''),
        doctor:String(inv.doctor||''),prescription:String(inv.prescription||''),payment:String(inv.payment||'Credit'),paymentStatus:String(inv.paymentStatus||''),
        amount:Number(inv.amount||0),amountPaid:Number(inv.amountPaid||0),balance:Number(inv.balance||0),totals:inv.totals||{},
        items:Array.isArray(inv.items)?inv.items.map(x=>({id:Number(x.id||0),medicineId:Number(x.medicineId||0),name:String(x.name||''),batch:String(x.batch||'—'),expiry:String(x.expiry||'—'),qty:Number(x.qty||0),unit:String(x.unit||x.saleUnit||'Unit'),saleUnit:String(x.saleUnit||x.unit||'Unit'),mrp:Number(x.mrp||0),price:Number(x.price||0),discountPercent:Number(x.discountPercent||0),gstRate:Number(x.gstRate||0),amount:Number(x.amount||0)})):[]
      };
      const builder=window.professionalInvoiceMarkup||window.invoiceMarkup;
      if(typeof builder!=='function')return notify('Original invoice template is unavailable.');
      let markup=builder(sale);
      const payable=Number(sale.balance)>0?Number(sale.balance):Number(sale.amount||0);
      if(typeof window.withInvoiceQr==='function')markup=window.withInvoiceQr(markup,payable,sale.invoice);
      const popup=window.open('','_blank');
      if(!popup)return notify('Please allow pop-ups to view or print the invoice.');
      popup.document.write(markup);popup.document.close();
      if(print){popup.onload=()=>popup.print();}
    }catch(e){notify('Invoice could not be opened: '+e.message)}
  }
  function reminderRichToText(root,channel){
    const clone=root.cloneNode(true);
    const walk=(node)=>{
      [...node.childNodes].forEach(n=>{
        if(n.nodeType!==1)return;
        const tag=n.tagName.toLowerCase();
        if(channel==='WHATSAPP'){
          if(tag==='strong'||tag==='b'){const wrap=document.createElement('span');wrap.textContent='*'+n.textContent+'*';n.replaceWith(wrap);return;}
          if(tag==='em'||tag==='i'){const wrap=document.createElement('span');wrap.textContent='_'+n.textContent+'_';n.replaceWith(wrap);return;}
          if(tag==='s'||tag==='strike'){const wrap=document.createElement('span');wrap.textContent='~'+n.textContent+'~';n.replaceWith(wrap);return;}
          if(tag==='li'){n.insertBefore(document.createTextNode('• '),n.firstChild);}
        }
        walk(n);
      });
    };
    walk(clone);
    return String(clone.innerText||clone.textContent||'').replace(/\u00a0/g,' ').replace(/\n{3,}/g,'\n\n').trim();
  }
  function reminderEditorStyles(){
    if(document.getElementById('msms-reminder-editor-style'))return;
    const st=document.createElement('style');st.id='msms-reminder-editor-style';st.textContent=`
      .msms-reminder-editor{border:1px solid #d8e4e5;border-radius:12px;overflow:hidden;background:#fff}
      .msms-reminder-toolbar{display:flex;flex-wrap:wrap;gap:5px;padding:8px;background:#f5faf9;border-bottom:1px solid #d8e4e5;align-items:center}
      .msms-reminder-toolbar button,.msms-reminder-toolbar select,.msms-reminder-toolbar input{height:32px;border:1px solid #d3dfdf;border-radius:7px;background:#fff;padding:0 8px;cursor:pointer}
      .msms-reminder-toolbar button:hover{background:#e9f6f3}
      .msms-reminder-editor-area{min-height:220px;max-height:360px;overflow:auto;padding:12px;outline:none;line-height:1.55;font-size:15px;white-space:pre-wrap}
      .msms-reminder-editor-area:focus{box-shadow:inset 0 0 0 2px rgba(12,166,145,.12)}
      .msms-reminder-help{display:block;margin-top:8px;color:#667;font-size:12px}
    `;document.head.appendChild(st);
  }
  function buildReminderEditor(preview){
    reminderEditorStyles();
    const html=preview.split('\n').map(line=>line?`<div>${esc(line)}</div>`:'<div><br></div>').join('');
    return `<div class="msms-reminder-editor" id="msms-reminder-editor">
      <div class="msms-reminder-toolbar" role="toolbar" aria-label="Reminder formatting tools">
        <button type="button" data-cmd="bold"><b>B</b></button><button type="button" data-cmd="italic"><i>I</i></button><button type="button" data-cmd="underline"><u>U</u></button><button type="button" data-cmd="strikeThrough"><s>S</s></button>
        <button type="button" data-cmd="insertUnorderedList">• List</button><button type="button" data-cmd="insertOrderedList">1. List</button>
        <button type="button" data-cmd="justifyLeft">Left</button><button type="button" data-cmd="justifyCenter">Center</button><button type="button" data-cmd="justifyRight">Right</button>
        <select data-font-size aria-label="Font size"><option value="3">Normal</option><option value="2">Small</option><option value="4">Large</option><option value="5">XL</option></select>
        <input type="color" data-fore-color title="Text color" value="#222222" aria-label="Text color"><input type="color" data-back-color title="Highlight color" value="#fff3a6" aria-label="Highlight color">
        <button type="button" data-cmd="removeFormat">Clear format</button><button type="button" data-emoji="🙏">🙏</button><button type="button" data-emoji="🧾">🧾</button><button type="button" data-emoji="💰">💰</button>
      </div>
      <div id="msms-reminder-editor-area" class="msms-reminder-editor-area" contenteditable="true" spellcheck="true">${html}</div>
    </div><small class="msms-reminder-help">आप message को पूरा edit/modify कर सकते हैं। SMS में rich formatting plain text में जाएगी; WhatsApp में basic *bold*, _italic_, ~strike~ formatting भेजी जाएगी, provider की policy/template के अनुसार।</small>`;
  }
  function bindReminderEditor(){
    const editor=document.getElementById('msms-reminder-editor'),area=document.getElementById('msms-reminder-editor-area');if(!editor||!area)return;
    editor.querySelectorAll('[data-cmd]').forEach(btn=>btn.addEventListener('mousedown',e=>e.preventDefault()));
    editor.querySelectorAll('[data-cmd]').forEach(btn=>btn.addEventListener('click',()=>{area.focus();document.execCommand(btn.dataset.cmd,false,null)}));
    const fs=editor.querySelector('[data-font-size]');if(fs)fs.addEventListener('change',()=>{area.focus();document.execCommand('fontSize',false,fs.value)});
    const fg=editor.querySelector('[data-fore-color]');if(fg)fg.addEventListener('input',()=>{area.focus();document.execCommand('foreColor',false,fg.value)});
    const bg=editor.querySelector('[data-back-color]');if(bg)bg.addEventListener('input',()=>{area.focus();document.execCommand('hiliteColor',false,bg.value)});
    editor.querySelectorAll('[data-emoji]').forEach(btn=>btn.addEventListener('click',()=>{area.focus();document.execCommand('insertText',false,btn.dataset.emoji)}));
  }
  async function sendReminderForRecord(type,record){
    if(type!=='sale')return notify('Purchase due reminder is not available for supplier accounts.');
    const customerId=Number(record?.partyId||record?.customerId||0), mobile=String(record?.mobile||'').trim();
    if(!customerId)return notify('इस ग्राहक का database customer record नहीं मिला।');
    if(!mobile)return notify('इस ग्राहक का mobile number saved नहीं है। Customer profile में mobile number save करें।');
    const invoice=String(record?.reference||'').trim(), amount=Number(record?.balance||0);
    if(!invoice||amount<=0)return notify('इस invoice का valid outstanding balance नहीं मिला।');
    const shopName=String(window.currentUser?.shop||'').trim()||'दुकान';
    const owner=String(window.currentUser?.name||'').trim()||'Registered Owner';
    const preview=`🙏 नमस्कार ${record.party||'ग्राहक'} जी,\nआपके बिल की भुगतान राशि अभी बकाया है।\n🧾 बिल नंबर: ${invoice}\n💰 बकाया राशि: ${money(amount)}\nकृपया सुविधानुसार अपना बकाया भुगतान कर दें।\nआपके सहयोग के लिए धन्यवाद। 🙏\n${shopName}\nस्वामी: ${owner}`;
    const html=`<div class="account-section"><p><strong>ग्राहक:</strong> ${esc(record.party||'—')}</p><p><strong>मोबाइल:</strong> ${esc(mobile)}</p><p><strong>बकाया:</strong> ${money(amount)}</p><label style="display:block;margin:12px 0 6px"><strong>Reminder channel</strong></label><div style="display:flex;gap:18px;flex-wrap:wrap"><label><input type="radio" name="due-reminder-channel-final" value="SMS" checked> SMS</label><label><input type="radio" name="due-reminder-channel-final" value="WHATSAPP"> WhatsApp</label></div><label style="display:block;margin-top:14px"><strong>Hindi message editor</strong></label>${buildReminderEditor(preview)}</div>`;
    if(typeof window.modal!=='function')return notify('Reminder window could not be opened.');
    window.modal('Send Due Reminder','ग्राहक को बकाया भुगतान का हिंदी reminder भेजें।',html,'Send Reminder');
    setTimeout(bindReminderEditor,0);
    const save=document.getElementById('modal-save');if(!save)return;
    save.onclick=async()=>{
      const channel=document.querySelector('input[name="due-reminder-channel-final"]:checked')?.value||'SMS';
      const area=document.getElementById('msms-reminder-editor-area');
      const message=area?reminderRichToText(area,channel):preview;
      if(!message.trim())return notify('Reminder message खाली नहीं हो सकता।');
      save.disabled=true;
      try{
        await api('/api/sales-dues/reminder',{method:'POST',body:JSON.stringify({channel,customerId,reference:invoice,message})});
        document.getElementById('account-modal')?.classList.add('hidden');
        notify(channel==='SMS'?'हिंदी SMS reminder भेजने की request सफल रही।':'हिंदी WhatsApp reminder भेजने की request सफल रही।');
      }catch(e){save.disabled=false;notify('Reminder failed: '+e.message)}
    };
  }
  async function loadDueRecord(type,ref){
    const out=await api('/api/due-summary?type='+type);const records=Array.isArray(out.records)?out.records:[];return records.find(r=>String(r.reference||'')===String(ref))||null;
  }
  function wireDueActions(type){
    const host=document.querySelector('.msms-two-col');if(!host)return;
    wireSelectAll(type);
    const selectedRecord=document.querySelector('#due-open-side')?.closest('.msms-side')?window.__MSMS_DUE_SELECTED_RECORD__:null;
    const open=document.getElementById('due-open-side');
    if(open&&!open.dataset.msmsBound&&!window.__MSMS_SALES_DUES_ACTIONS_V6__){open.dataset.msmsBound='1';open.addEventListener('click',async()=>{const ref=String(window.__MSMS_DUE_SELECTED_REF__||'');if(type==='sale'&&ref){const r=await loadDueRecord(type,ref);await openSalesInvoice(r?.id,false)}else notify('Select a valid invoice first.')})}
    const reminderSide=document.getElementById('due-reminder-side');
    if(reminderSide&&!reminderSide.dataset.msmsBound&&!window.__MSMS_SALES_DUES_ACTIONS_V6__){reminderSide.dataset.msmsBound='1';reminderSide.addEventListener('click',async()=>{const ref=String(window.__MSMS_DUE_SELECTED_REF__||'');if(!ref)return notify('Select an invoice first.');const r=await loadDueRecord(type,ref);if(r)await sendReminderForRecord(type,r);else notify('Due record could not be found.')})}
    const bulk=document.getElementById('due-reminder');
    if(bulk&&!bulk.dataset.msmsBound&&!window.__MSMS_SALES_DUES_ACTIONS_V6__){bulk.dataset.msmsBound='1';bulk.addEventListener('click',async()=>{const refs=[...selected[type]];if(!refs.length)return notify('पहले कम से कम एक due record select करें।');if(refs.length>1)return notify('एक बार में एक customer/invoice का reminder भेजें ताकि गलत amount किसी दूसरे customer को न जाए।');const r=await loadDueRecord(type,refs[0]);if(r)await sendReminderForRecord(type,r);});}
    host.querySelectorAll('[data-due-view]').forEach(b=>{if(b.dataset.msmsBound)return;b.dataset.msmsBound='1';b.addEventListener('click',()=>{const ref=String(b.closest('tr')?.dataset.dueRef||'');window.__MSMS_DUE_SELECTED_REF__=ref;})});
  }
  function schedule(){clearTimeout(enhanceTimer);enhanceTimer=setTimeout(()=>{const type=currentType();if(type==='sale'||type==='purchase')wireDueActions(type)},80)}
  const oldRender=window.render;
  if(typeof oldRender==='function'){
    window.render=function(page='dashboard'){const r=oldRender.apply(this,arguments);if(page==='sales-dues'||page==='purchase-dues'){setTimeout(()=>{const type=page==='sales-dues'?'sale':'purchase';wireDueActions(type)},120)}return r};
  }
  document.addEventListener('click',e=>{if(e.target?.closest?.('[data-due-view]'))schedule();});
  setInterval(schedule,1000);
})();
