/* MSMS FINAL COMPLETE WORKING-FLOW V2
 * UI-preserving stabilization and channel behavior.
 * - Purchase navigation/rendering is isolated from legacy render wrappers.
 * - Purchase amount/discount/paid fields update in place; no render-on-keystroke.
 * - Reminder editor gets rich formatting without changing the surrounding page UI.
 * - WhatsApp uses the device/web chat composer directly; SMS uses the configured
 *   provider and falls back to the device SMS composer when no provider is configured.
 */
(function(){
  'use strict';
  if(window.__MSMS_COMPLETE_WORKING_FLOW_V2__)return;
  window.__MSMS_COMPLETE_WORKING_FLOW_V2__=true;

  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(String(v??'')):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN',{minimumFractionDigits:0,maximumFractionDigits:2})}`;
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,opt={})=>{const headers=new Headers(opt.headers||{});headers.set('Accept','application/json');if(opt.body!==undefined&&!headers.has('Content-Type'))headers.set('Content-Type','application/json');const t=token();if(t)headers.set('Authorization','Bearer '+t);const r=await fetch(url,{...opt,headers,cache:'no-store'});const d=await r.json().catch(()=>({}));if(!r.ok){const err=new Error(d.error||`Request failed (${r.status})`);err.status=r.status;throw err}return d};
  const notifySafe=m=>typeof window.notify==='function'?window.notify(m):alert(m);

  /* ---------- Stable Purchases renderer ---------- */
  function purchaseState(){
    let info={};let draft=[];
    try{if(typeof purchaseInfo!=='undefined'&&purchaseInfo)info=purchaseInfo}catch{}
    try{if(typeof purchaseDraft!=='undefined'&&Array.isArray(purchaseDraft))draft=purchaseDraft}catch{}
    const gross=draft.reduce((s,x)=>s+Number(x.qty||x.quantity||0)*Number(x.purchaseRate||0),0);
    const itemDiscount=draft.reduce((s,x)=>{const g=Number(x.qty||x.quantity||0)*Number(x.purchaseRate||0);const p=Math.min(100,Math.max(0,Number(x.discountReceivedPercent||x.discountPercent||0)||0));return s+g*p/100},0);
    const after=Math.max(0,gross-itemDiscount);
    const subRate=Math.min(100,Math.max(0,Number(info.subtotalDiscount||0)||0));
    const subDiscount=Math.round(after*subRate)/100;
    const total=Math.max(0,after-subDiscount);
    const paid=info.payment==='Credit'?Math.min(total,Math.max(0,Number(info.paid||0)||0)):Math.min(total,Math.max(0,Number(info.paid||0)||0));
    return {draft,gross,itemDiscount,after,subRate,subDiscount,total,paid,balance:Math.max(0,total-paid)};
  }

  function bindPurchaseStable(){
    const ids=['purchase-subtotal-discount','purchase-paid'];
    const update=()=>{
      if(typeof window.savePurchaseInfo==='function')window.savePurchaseInfo();
      const s=purchaseState();
      const root=document.getElementById('content');if(!root)return;
      const labels={
        'Purchase subtotal':s.gross,
        'Discount received':s.itemDiscount,
        'Net purchase total':s.total,
        'Amount paid':s.paid,
        'Purchase balance':s.balance
      };
      root.querySelectorAll('.sale-summary-panel .summary-line').forEach(row=>{
        const key=String(row.firstElementChild?.textContent||'').trim().replace(/\s*\(.*?\)/,'');
        if(labels[key]!==undefined&&row.lastElementChild)row.lastElementChild.textContent=money(labels[key]);
        if(key==='Subtotal discount received'&&row.lastElementChild)row.lastElementChild.textContent='− '+money(s.subDiscount);
      });
      const sub=root.querySelector('#purchase-subtotal-discount');
      if(sub&&String(sub.value)!==String(s.subRate))sub.value=String(s.subRate);
    };
    ids.forEach(id=>{const e=document.getElementById(id);if(!e||e.dataset.msmsStableBound==='1')return;e.dataset.msmsStableBound='1';e.addEventListener('input',update);e.addEventListener('change',update);});
    const payment=document.getElementById('purchase-payment');
    if(payment&&!payment.dataset.msmsStableBound){payment.dataset.msmsStableBound='1';payment.addEventListener('change',()=>{if(typeof window.savePurchaseInfo==='function')window.savePurchaseInfo();update()});}
    update();
  }

  function renderPurchasesStable(){
    const root=document.getElementById('content');
    if(!root)return;
    try{
      const page=typeof window.purchasePage==='function'?window.purchasePage():'';
      if(!page)throw new Error('Purchase page renderer is unavailable.');
      root.innerHTML=page;
      bindPurchaseStable();
      if(typeof window.bindSupplier==='function')window.bindSupplier();
      if(typeof window.bindMedicinePicker==='function')window.bindMedicinePicker();
      if(typeof window.loadLiveSuppliers==='function')window.loadLiveSuppliers();
      if(typeof window.loadLiveInventory==='function')window.loadLiveInventory();
    }catch(e){root.innerHTML=`<div class="finance-error"><strong>Purchases could not be loaded.</strong><span>${esc(e.message)}</span><button type="button" class="primary" id="msms-purchase-retry">Retry</button></div>`;document.getElementById('msms-purchase-retry')?.addEventListener('click',renderPurchasesStable)}
  }

  /* Bypass only the legacy purchase render chain. All other pages retain their existing UI/renderers. */
  const priorRender=window.render;
  window.render=function(page='dashboard'){
    if(page==='purchases'){renderPurchasesStable();return;}
    return typeof priorRender==='function'?priorRender.apply(this,arguments):undefined;
  };

  /* Bypass only legacy purchase navigation wrappers that could trigger several nested render calls. */
  const priorOpen=window.openPage;
  window.openPage=function(page){
    if(page==='purchases'){
      document.querySelectorAll('.nav-item').forEach(n=>n.classList.toggle('active',n.dataset.page===page));
      const info=typeof navInfo!=='undefined'?navInfo[page]:null;
      if(info){const crumb=document.getElementById('crumb'),title=document.getElementById('page-title');if(crumb)crumb.textContent=info[0];if(title)title.textContent=info[1];}
      renderPurchasesStable();
      window.scrollTo({top:0,left:0,behavior:'auto'});
      return;
    }
    return typeof priorOpen==='function'?priorOpen.apply(this,arguments):undefined;
  };

  /* After add/remove/save, purchase functions call render('purchases'), now stable. */
  window.MSMSStablePurchaseRender=renderPurchasesStable;

  /* ---------- Rich due-reminder editor ---------- */
  function stripHtml(html){const d=document.createElement('div');d.innerHTML=html;return (d.innerText||d.textContent||'').replace(/\u00a0/g,' ');}
  function whatsappText(html){
    const box=document.createElement('div');box.innerHTML=html;
    const walk=node=>{
      if(node.nodeType===3)return node.nodeValue||'';
      if(node.nodeType!==1)return '';
      const tag=node.tagName.toLowerCase();
      if(tag==='br')return '\n';
      let text='';for(const child of node.childNodes)text+=walk(child);
      if(['strong','b'].includes(tag))text=`*${text.trim()}*`;
      else if(['em','i'].includes(tag))text=`_${text.trim()}_`;
      else if(['s','strike','del'].includes(tag))text=`~${text.trim()}~`;
      else if(tag==='li')text=`• ${text.trim()}\n`;
      else if(['p','div','blockquote'].includes(tag))text=text.trimEnd()+'\n';
      return text;
    };
    return walk(box).replace(/\n{3,}/g,'\n\n').trim();
  }
  function editorToolbar(){
    const b=(cmd,label,title)=>`<button type="button" class="secondary rem-tool" data-rem-cmd="${esc(cmd)}" title="${esc(title)}">${label}</button>`;
    return `<div class="rem-toolbar" role="toolbar" aria-label="Message formatting">
      ${b('bold','B','Bold')}${b('italic','I','Italic')}${b('underline','U','Underline')}${b('strikeThrough','S','Strikethrough')}
      ${b('insertUnorderedList','• List','Bulleted list')}${b('insertOrderedList','1. List','Numbered list')}
      ${b('justifyLeft','Left','Align left')}${b('justifyCenter','Center','Center')}${b('justifyRight','Right','Align right')}
      <select id="rem-size" class="secondary" title="Text size"><option value="">Normal</option><option value="2">Small</option><option value="4">Large</option><option value="5">Very large</option></select>
      <button type="button" class="secondary rem-tool" data-rem-action="undo" title="Undo">↶</button><button type="button" class="secondary rem-tool" data-rem-action="redo" title="Redo">↷</button>
      <button type="button" class="secondary rem-tool" data-rem-action="link" title="Insert link">🔗</button><button type="button" class="secondary rem-tool" data-rem-action="emoji" title="Emoji">🙏</button>
      <button type="button" class="secondary" id="rem-clear-format">Clear format</button>
    </div>`;
  }
  function bindReminderEditor(){
    const editor=document.getElementById('rem-editor');if(!editor||editor.dataset.bound==='1')return;editor.dataset.bound='1';
    editor.focus();
    document.querySelectorAll('[data-rem-cmd]').forEach(btn=>btn.addEventListener('click',()=>{editor.focus();document.execCommand(btn.dataset.remCmd,false,null);editor.dispatchEvent(new Event('input',{bubbles:true}))}));
    document.getElementById('rem-size')?.addEventListener('change',e=>{editor.focus();if(e.target.value)document.execCommand('fontSize',false,e.target.value);else document.execCommand('removeFormat',false,null)});
    document.getElementById('rem-clear-format')?.addEventListener('click',()=>{editor.focus();document.execCommand('removeFormat',false,null);document.execCommand('formatBlock',false,'div')});
    document.querySelector('[data-rem-action="undo"]')?.addEventListener('click',()=>{editor.focus();document.execCommand('undo')});
    document.querySelector('[data-rem-action="redo"]')?.addEventListener('click',()=>{editor.focus();document.execCommand('redo')});
    document.querySelector('[data-rem-action="link"]')?.addEventListener('click',()=>{editor.focus();const url=prompt('Enter URL');if(url&&/^https?:\/\//i.test(url))document.execCommand('createLink',false,url)});
    document.querySelector('[data-rem-action="emoji"]')?.addEventListener('click',()=>{editor.focus();document.execCommand('insertText',false,'🙏')});
    editor.addEventListener('input',()=>{editor.dataset.dirty='1'});
  }

  function reminderData(){
    const state=window.__MSMS_REMINDER_CONTEXT__||{};
    return state;
  }
  function openReminder(r){
    const digits=String(r.mobile||'').replace(/\D/g,'');
    if(!/^\d{10}$/.test(digits)&&!/^91\d{10}$/.test(digits))return notifySafe('Customer mobile number is not valid.');
    const normalized=digits.length===10?'91'+digits:digits;
    const user=window.currentUser||{};
    const shopName=String(user.shop||user.shopName||'Vibhu Medical Store').trim()||'Vibhu Medical Store';
    const ownerName=String(user.name||user.ownerName||'Registered Owner').trim()||'Registered Owner';
    const msg=`🙏 नमस्कार ${r.party||'ग्राहक'} जी,\n\nआपके बिल की भुगतान राशि अभी बकाया है।\n\n🧾 बिल नंबर: ${r.reference||''}\n💰 बकाया राशि: ${money(r.balance||0)}\n\nकृपया सुविधानुसार अपना बकाया भुगतान कर दें।\n\nआपके सहयोग के लिए धन्यवाद। 🙏\n\n${shopName}\nस्वामी: ${ownerName}`;
    window.__MSMS_REMINDER_CONTEXT__={...r,normalized,message:msg,shopName,ownerName};
    if(typeof window.modal!=='function')return;
    const body=`<div class="account-section rem-editor-section">
      <p><strong>Customer:</strong> ${esc(r.party||'')}</p><p><strong>Mobile:</strong> ${esc(r.mobile||'')}</p><p><strong>Outstanding:</strong> ${money(r.balance||0)}</p>
      <label>Reminder channel<div class="rem-channels"><label><input type="radio" name="rem-channel" value="SMS" checked> SMS</label><label><input type="radio" name="rem-channel" value="WHATSAPP"> WhatsApp</label></div></label>
      <label>Message editor</label>${editorToolbar()}
      <div id="rem-editor" class="rem-editor" contenteditable="true" role="textbox" aria-multiline="true">${esc(msg).replace(/\n/g,'<br>')}</div>
      <small class="rem-help">WhatsApp supports bold, italic and strike formatting. SMS is sent as plain text.</small>
    </div>`;
    const returnPage=document.querySelector('.nav-item.active')?.dataset.page||'sales-dues';
    window.modal('Send Due Reminder','ग्राहक को बकाया भुगतान का हिंदी reminder भेजें।',body,'Send Reminder');
    const cancel=document.getElementById('modal-cancel');
    if(cancel){cancel.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();document.getElementById('account-modal')?.classList.add('hidden');const active=document.querySelector('.nav-item.active')?.dataset.page;if(returnPage&&returnPage!=='dashboard'&&active!==returnPage&&typeof window.openPage==='function')window.openPage(returnPage);};}
    bindReminderEditor();
    const save=document.getElementById('modal-save');
    if(save)save.onclick=async()=>{
      const channel=document.querySelector('input[name="rem-channel"]:checked')?.value||'SMS';
      const editor=document.getElementById('rem-editor');
      const plain=stripHtml(editor?.innerHTML||msg).trim();
      if(!plain)return notifySafe('Reminder message cannot be empty.');
      save.disabled=true;
      try{
        if(channel==='WHATSAPP'){
          /* Browser click -> wa.me opens WhatsApp/WhatsApp Web and pre-fills this exact chat/message. */
          const waText=whatsappText(editor?.innerHTML||msg);
          const url=`https://wa.me/${normalized}?text=${encodeURIComponent(waText)}`;
          const popup=window.open(url,'_blank','noopener,noreferrer');
          if(!popup){window.location.href=url;return;}
          document.getElementById('account-modal')?.classList.add('hidden');
          notifySafe('WhatsApp chat opened with the reminder ready to send.');
        }else{
          try{
            const out=await api('/api/sales-dues/reminder',{method:'POST',body:JSON.stringify({channel:'SMS',customerId:Number(r.partyId||0),reference:r.reference,message:plain})});
            document.getElementById('account-modal')?.classList.add('hidden');
            notifySafe(out?.provider==='MSG91'?'SMS reminder sent successfully.':'SMS composer opened.');
          }catch(err){
            /* If MSG91 is not configured, a browser cannot send an SMS silently. Open the device SMS composer instead. */
            if(/SMS service configured/i.test(String(err.message||''))){
              const url=`sms:+${normalized}?body=${encodeURIComponent(plain)}`;
              window.location.href=url;
              document.getElementById('account-modal')?.classList.add('hidden');
              notifySafe('SMS composer opened with the reminder ready to send.');
            }else throw err;
          }
        }
      }catch(e){save.disabled=false;notifySafe('Reminder failed: '+e.message)}
    };
  }

  async function selectedDueRecord(button){
    const out=await api('/api/due-summary?type=sale');
    const rows=Array.isArray(out.records)?out.records:[];
    if(button?.id==='due-reminder-side'){
      const side=document.querySelector('.msms-side');
      const ref=String(side?.querySelector('.msms-profile strong')?.textContent||'').trim();
      const r=rows.find(x=>String(x.reference||x.invoice||'')===ref);
      if(r)return r;
    }
    const checked=[...document.querySelectorAll('.msms-table tbody tr')].filter(tr=>tr.querySelector('td:first-child input[type="checkbox"]:checked'));
    if(checked.length){
      const refs=checked.map(tr=>String(tr.querySelector('.linkish')?.textContent||'').trim()).filter(Boolean);
      const r=rows.find(x=>refs.includes(String(x.reference||x.invoice||'')));
      if(r)return r;
    }
    return null;
  }
  function patchDueReminderButtons(){
    [document.getElementById('due-reminder'),document.getElementById('due-reminder-side')].filter(Boolean).forEach(btn=>btn.dataset.v2ReminderReady='1');
  }

  /* Capture before screenshot-live-sections' bubbling listeners so the legacy
     API-send handler cannot run for WhatsApp/SMS composer behavior. */
  document.addEventListener('click',e=>{
    const btn=e.target.closest?.('#due-reminder,#due-reminder-side');
    if(!btn)return;
    e.preventDefault();e.stopImmediatePropagation();
    (async()=>{try{const r=await selectedDueRecord(btn);if(!r)return notifySafe('Select a sales due invoice first.');if(typeof window.MSMSFinalOpenReminder==='function'){window.MSMSFinalOpenReminder(r);return}openReminder(r)}catch(err){notifySafe('Could not load reminder details: '+err.message)}})();
  },true);


  /* screenshot-live-sections keeps the selected due record in a closure. Observe only for the two buttons. */
  const dueObserver=new MutationObserver(()=>{patchDueReminderButtons()});
  dueObserver.observe(document.body,{childList:true,subtree:true});
  patchDueReminderButtons();

  /* Try to derive the selected row from the visible due side panel immediately before opening. */
  document.addEventListener('click',e=>{
    const b=e.target.closest?.('[data-due-view]');if(!b)return;
    const tr=b.closest('tr');
    if(!tr)return;
    const ref=String(tr.querySelector('.linkish')?.textContent||'').trim();
    const text=tr.textContent||'';
    const vals=[...tr.querySelectorAll('td')].map(x=>String(x.textContent||'').trim());
    const party=vals[3]||'';
    window.__MSMS_LAST_DUE_REF__=ref;
    window.__MSMS_LAST_DUE_PARTY__=party;
  },true);

  /* CSS is scoped to the reminder controls and does not alter existing page cards/tables. */
  const style=document.createElement('style');style.textContent=`
    .rem-editor-section{display:flex;flex-direction:column;gap:8px}
    .rem-channels{display:flex;gap:24px;align-items:center;margin-top:6px}.rem-channels label{display:inline-flex;align-items:center;gap:7px;font-weight:600}.rem-channels input{width:16px;height:16px}
    .rem-toolbar{display:flex;flex-wrap:wrap;gap:6px;padding:8px;border:1px solid #d7e7e3;border-radius:10px;background:#f7fbfa}.rem-toolbar .secondary{min-height:36px;padding:6px 10px}.rem-editor{min-height:170px;max-height:300px;overflow:auto;border:1px solid #cfe2de;border-radius:10px;padding:12px;background:#fff;line-height:1.55;outline:none}.rem-editor:focus{border-color:#0a9a85;box-shadow:0 0 0 2px #0a9a8520}.rem-help{color:#70868d}
  `;document.head.appendChild(style);
})();
