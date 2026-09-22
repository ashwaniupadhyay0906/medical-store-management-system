/* MSMS FINAL USER WORKING FLOW FIX — 2026-09-01
 * UI-preserving final controller for reminders, themes and Staff & Users.
 * It also removes legacy purchase input re-render feedback and keeps Returns
 * loading one authoritative reference at a time.
 */
(function(){
  'use strict';
  if(window.__MSMS_FINAL_USER_WORKING_FLOW_FIX__)return;
  window.__MSMS_FINAL_USER_WORKING_FLOW_FIX__=true;

  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(String(v??'')):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,opt={})=>{const h=new Headers(opt.headers||{});h.set('Accept','application/json');if(opt.body!==undefined&&!h.has('Content-Type'))h.set('Content-Type','application/json');const t=token();if(t)h.set('Authorization','Bearer '+t);const r=await fetch(url,{...opt,headers:h,cache:'no-store'});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||`Request failed (${r.status})`);return d};
  const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
  const notify=m=>window.notify?.(m);

  /* ---------- Purchase stability ---------- */
  function repairPurchaseBindings(){
    const root=document.getElementById('content');
    if(!root||!document.getElementById('purchase-supplier'))return;
    const sub=document.getElementById('purchase-subtotal-discount'),paid=document.getElementById('purchase-paid');
    const info=()=>{try{return purchaseInfo}catch{return null}};
    const save=()=>{if(typeof window.savePurchaseInfo==='function')window.savePurchaseInfo()};
    const update=()=>{
      save();
      let draft=[];try{draft=Array.isArray(purchaseDraft)?purchaseDraft:[]}catch{}
      const p=info()||{};
      const gross=draft.reduce((s,x)=>s+Number(x.qty||x.quantity||0)*Number(x.purchaseRate||0),0);
      const itemDisc=draft.reduce((s,x)=>{const g=Number(x.qty||x.quantity||0)*Number(x.purchaseRate||0);const d=Math.min(100,Math.max(0,Number(x.discountReceivedPercent||0)||0));return s+g*d/100},0);
      const after=Math.max(0,gross-itemDisc),rate=Math.min(100,Math.max(0,Number(p.subtotalDiscount||0)||0)),gst=draft.reduce((s,x)=>{const g=Number(x.qty||x.quantity||0)*Number(x.purchaseRate||0),d=Math.min(100,Math.max(0,Number(x.discountReceivedPercent||0)||0)),lineNet=Math.max(0,g-g*d/100),r=Math.min(100,Math.max(0,Number(x.gstPercent||0)||0));return s+lineNet*r/100},0),gstAmount=Math.round(gst*100)/100,gstInclusive=after+gstAmount,subDisc=Math.round(gstInclusive*rate)/100,taxable=Math.max(0,gstInclusive-subDisc),roundOff=Math.round(taxable)-taxable,total=Math.round(taxable),paidAmount=Math.min(total,Math.max(0,Number(p.paid||0)||0));
      const values={'Purchase subtotal':gross,'Discount received':itemDisc,'GST included':gstAmount,'GST':gstAmount,'Round off':roundOff,'Net purchase total':total,'Amount paid':paidAmount,'Purchase balance':Math.max(0,total-paidAmount)};
      root.querySelectorAll('.sale-summary-panel .summary-line').forEach(row=>{
        const key=String(row.firstElementChild?.textContent||'').trim().replace(/\s*\(.*?\)/,'');
        if(values[key]!==undefined&&row.lastElementChild)row.lastElementChild.textContent=money(values[key]);
        if(/^Subtotal discount received/i.test(String(row.firstElementChild?.textContent||''))&&row.lastElementChild)row.lastElementChild.textContent='− '+money(subDisc);
      });
    };
    [sub,paid].filter(Boolean).forEach(el=>{
      if(el.dataset.msmsNoRenderBound==='1')return;
      el.dataset.msmsNoRenderBound='1';
      el.oninput=()=>{if(el===sub&&info())info().subtotalDiscount=el.value;if(el===paid&&info())info().paid=el.value;update()};
      el.onchange=()=>{if(el===sub&&info())info().subtotalDiscount=el.value;if(el===paid&&info())info().paid=el.value;update()};
    });
    update();
    window.__MSMSPurchaseTotals=update;
  }

  function ensureSubtotalDiscountUI(){
    const root=document.getElementById('content');
    const panel=root?.querySelector('.sale-summary-panel');
    if(!root||!panel)return;
    let rate=0;
    try{rate=Math.min(100,Math.max(0,Number((typeof purchaseInfo!=='undefined'&&purchaseInfo?.subtotalDiscount)||0)||0))}catch{}
    const fmtRate=Number.isInteger(rate)?String(rate):String(rate);
    const rows=[...panel.querySelectorAll('.summary-line')];
    let row=rows.find(r=>/^Subtotal discount received/i.test(String(r.firstElementChild?.textContent||'').trim()));
    if(!row){
      const discountRow=rows.find(r=>String(r.firstElementChild?.textContent||'').trim()==='Discount received');
      if(discountRow){
        discountRow.insertAdjacentHTML('afterend',`<div class="summary-line"><span>Subtotal discount received (${fmtRate}%)</span><span>− ${money(0)}</span></div>`);
        row=discountRow.nextElementSibling;
      }
    }
    if(row){
      const label=row.firstElementChild;
      if(label)label.textContent=`Subtotal discount received (${fmtRate}%)`;
    }
    if(!document.getElementById('purchase-subtotal-discount')){
      const fields=panel.parentElement?.querySelector('.sale-entry-panel .sale-fields-polished');
      if(fields){
        fields.insertAdjacentHTML('beforeend',`<label>Subtotal Discount Received (%)<input id="purchase-subtotal-discount" type="number" min="0" max="100" step="0.01" value="${esc(fmtRate)}" placeholder="0"><small>Applies after individual discounts</small></label>`);
      }
    }
  }

  /* The previous purchase module re-rendered the complete page 180ms after every
     keystroke. Replace only those two handlers; all visual markup stays intact. */
  function patchPurchaseModule(){
    try{
      const original=window.savePurchaseInfo;
      if(typeof original==='function'&&!window.__MSMS_SAVE_PURCHASE_STABLE){
        window.__MSMS_SAVE_PURCHASE_STABLE=true;
        window.savePurchaseInfo=function(){
          const r=original.apply(this,arguments);
          try{
            if(typeof purchaseInfo!=='undefined'){
              const get=id=>document.getElementById(id)?.value;
              const fields=['purchase-supplier','purchase-supplier-id','purchase-mobile','purchase-email','purchase-address','purchase-city','purchase-state','purchase-pin','purchase-gstin','purchase-invoice','purchase-date','purchase-payment','purchase-paid','purchase-subtotal-discount'];
              const map=['supplier','supplierId','mobile','email','address','city','state','pin','gstin','invoice','date','payment','paid','subtotalDiscount'];
              const next={...purchaseInfo};fields.forEach((id,i)=>{const v=get(id);if(v!==undefined)next[map[i]]=v});purchaseInfo=next;
            }
          }catch{}
          return r;
        };
      }
    }catch{}
    ensureSubtotalDiscountUI();
    repairPurchaseBindings();
  }

  /* ---------- Reminder template/editor ---------- */
  const defaultTemplate=`🙏 नमस्कार {{customer_name}} जी,<br><br>आपके बिल की भुगतान राशि अभी <strong>बकाया</strong> है।<br><br>🧾 बिल नंबर: {{invoice_no}}<br>💰 बकाया राशि: {{outstanding}}<br><br>कृपया सुविधानुसार अपना बकाया भुगतान कर दें।<br><br>आपके सहयोग के लिए धन्यवाद। 🙏<br><br>{{shop_name}}<br>स्वामी: {{owner_name}}`;
  function ctx(r){const u=window.currentUser||{};return {customer_name:String(r.party||r.customer||'ग्राहक').trim(),invoice_no:String(r.reference||r.invoice||'').trim(),outstanding:money(r.balance||0),shop_name:String(u.shop||u.shopName||'Pragati Medical Store').trim()||'Pragati Medical Store',owner_name:String(u.ownerName||u.name||'Registered Owner').trim()||'Registered Owner'};}
  function applyTemplate(html,r){const c=ctx(r);return String(html||defaultTemplate).replace(/\{\{\s*([a-z_]+)\s*\}\}/gi,(_,k)=>esc(c[k]??''));}
  function reminderTextFromHtml(html,formatWhatsApp=false){
    const d=document.createElement('div');d.innerHTML=String(html||'');
    const blockTags=new Set(['ADDRESS','ARTICLE','ASIDE','BLOCKQUOTE','DIV','DL','DT','DD','FIELDSET','FIGCAPTION','FIGURE','FOOTER','FORM','H1','H2','H3','H4','H5','H6','HEADER','HR','LI','MAIN','NAV','OL','P','PRE','SECTION','TABLE','TR','UL']);
    const walk=node=>{
      if(node.nodeType===Node.TEXT_NODE)return node.nodeValue||'';
      if(node.nodeType!==Node.ELEMENT_NODE)return '';
      const tag=node.tagName;
      if(tag==='BR'||tag==='HR')return '\n';
      const content=Array.from(node.childNodes).map(walk).join('');
      if(formatWhatsApp){
        if(tag==='STRONG'||tag==='B')return '*'+content+'*';
        if(tag==='EM'||tag==='I')return '_'+content+'_';
        if(tag==='S'||tag==='STRIKE'||tag==='DEL')return '~'+content+'~';
      }
      const prefix=tag==='LI'?'• ':'';
      const suffix=blockTags.has(tag)?'\n':'';
      return prefix+content+suffix;
    };
    return walk(d).replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  }
  function plainText(html){return reminderTextFromHtml(html,false);}
  function whatsappFormattedText(html){return reminderTextFromHtml(html,true);}
  async function getTemplate(channel){const d=await api(`/api/reminder-template?channel=${encodeURIComponent(channel)}`);if(d?.template?.html)return d.template.html;throw new Error('Saved reminder template is unavailable.');}
  function templateize(html,r){let out=String(html||'');const c=ctx(r);[['customer_name',c.customer_name],['invoice_no',c.invoice_no],['outstanding',c.outstanding],['shop_name',c.shop_name],['owner_name',c.owner_name]].forEach(([key,value])=>{if(value)out=out.split(String(value)).join(`{{${key}}}`);});return out}
  async function saveTemplate(channel,html,r){const cleaned=templateize(html,r).trim();if(!cleaned)throw new Error('Reminder template cannot be empty.');await api('/api/reminder-template',{method:'PUT',body:JSON.stringify({channel,html:cleaned})});}
  function toolbar(){return `<div class="msms-rem-toolbar"><button type="button" data-rem-cmd="bold"><b>B</b></button><button type="button" data-rem-cmd="italic"><i>I</i></button><button type="button" data-rem-cmd="underline"><u>U</u></button><button type="button" data-rem-cmd="strikeThrough"><s>S</s></button><button type="button" data-rem-cmd="insertUnorderedList">• List</button><button type="button" data-rem-cmd="insertOrderedList">1. List</button><button type="button" data-rem-cmd="justifyLeft">Left</button><button type="button" data-rem-cmd="justifyCenter">Center</button><button type="button" data-rem-cmd="justifyRight">Right</button><select id="msms-rem-size"><option value="">Normal</option><option value="2">Small</option><option value="4">Large</option><option value="5">Very large</option></select><input id="msms-rem-highlight" type="color" value="#fff59d" title="Highlight selected text"><button type="button" id="msms-rem-highlight-btn">Highlight</button><button type="button" data-rem-action="undo">↶</button><button type="button" data-rem-action="redo">↷</button><button type="button" data-rem-action="emoji">🙏</button><button type="button" id="msms-rem-clear">Clear format</button></div>`}
  function bindEditor(){
    const e=document.getElementById('msms-rem-editor');if(!e||e.dataset.bound==='1')return;e.dataset.bound='1';
    const run=(cmd,value=null)=>{e.focus();try{document.execCommand(cmd,false,value)}catch{};e.dispatchEvent(new Event('input',{bubbles:true}))};
    e.addEventListener('input',()=>e.dataset.dirty='1');
    e.parentElement?.querySelectorAll('[data-rem-cmd]').forEach(b=>b.onclick=()=>run(b.dataset.remCmd));
    e.parentElement?.querySelector('[data-rem-action="undo"]')?.addEventListener('click',()=>run('undo'));
    e.parentElement?.querySelector('[data-rem-action="redo"]')?.addEventListener('click',()=>run('redo'));
    e.parentElement?.querySelector('[data-rem-action="emoji"]')?.addEventListener('click',()=>run('insertText','🙏'));
    e.parentElement?.querySelector('#msms-rem-clear')?.addEventListener('click',()=>{run('removeFormat');run('formatBlock','div')});
    e.parentElement?.querySelector('#msms-rem-size')?.addEventListener('change',x=>run('fontSize',x.target.value||'3'));
    e.parentElement?.querySelector('#msms-rem-highlight-btn')?.addEventListener('click',()=>{const c=e.parentElement.querySelector('#msms-rem-highlight')?.value||'#fff59d';run('hiliteColor',c)});
  }
  function whatsappFormattedText(html){
    const d=document.createElement('div');d.innerHTML=String(html||'');
    d.querySelectorAll('br').forEach(x=>x.replaceWith(document.createTextNode('\n')));
    d.querySelectorAll('li').forEach(x=>x.insertBefore(document.createTextNode('• '),x.firstChild));
    d.querySelectorAll('strong,b').forEach(x=>x.replaceWith(document.createTextNode('*'+x.textContent+'*')));
    d.querySelectorAll('em,i').forEach(x=>x.replaceWith(document.createTextNode('_'+x.textContent+'_')));
    d.querySelectorAll('s,strike,del').forEach(x=>x.replaceWith(document.createTextNode('~'+x.textContent+'~')));
    d.querySelectorAll('div,p').forEach(x=>x.insertAdjacentText('afterend','\n'));
    return String(d.innerText||d.textContent||'').replace(/\u00a0/g,' ').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  }

  async function openReminderFixed(r){
    /* Persist the exact invoice record synchronously before rendering the modal.
       Native WhatsApp handoff must never fall back to a previously opened invoice. */
    window.__MSMS_ACTIVE_REMINDER_RECORD__=r?{...r}:null;
    window.__MSMS_DUE_SELECTED_REF__=String(r?.reference||r?.invoice||r?.orderNo||'');
    const digits=String(r.mobile||'').replace(/\D/g,'');if(!/^\d{10}$/.test(digits)&&!/^91\d{10}$/.test(digits))return notify('Customer mobile number is not valid.');
    const normalized=digits.length===10?'91'+digits:digits;
    const returnPage=document.querySelector('.nav-item.active')?.dataset.page||'sales-dues';
    const initial=applyTemplate(await getTemplate('WHATSAPP'),r);
    const body=`<div class="account-section msms-reminder-modal"><p><strong>Customer:</strong> ${esc(r.party||'')}</p><p><strong>Mobile:</strong> ${esc(r.mobile||'')}</p><p><strong>Outstanding:</strong> ${money(r.balance||0)}</p><label>Reminder channel</label><div class="msms-rem-channels"><label><input type="radio" name="msms-rem-channel" value="WHATSAPP" checked> WhatsApp</label><label><input type="radio" name="msms-rem-channel" value="SMS"> SMS</label></div><label>Message editor</label>${toolbar()}<div id="msms-rem-editor" class="msms-rem-editor" contenteditable="true">${initial}</div><small>Saved template loads automatically. WhatsApp reminder is prepared as a PNG image so Hindi, emojis, bold, italic, underline, strike and highlight are preserved. The Windows WhatsApp app opens with the image copied to the clipboard; press Ctrl+V and Send. SMS remains plain text.</small><div class="msms-rem-template-actions"><button type="button" class="secondary" id="msms-save-rem-template">Save Template</button><button type="button" class="secondary" id="msms-reset-rem-template">Reset Template</button></div></div>`;
    if(typeof window.modal!=='function')return;
    window.modal('Send Due Reminder','ग्राहक को बकाया भुगतान का हिंदी reminder भेजें।',body,'Send Reminder');
    bindEditor();
    const initialEditor=document.getElementById('msms-rem-editor');
    if(initialEditor)initialEditor.dataset.dirty='0';
    const saveTpl=document.getElementById('msms-save-rem-template');
    saveTpl?.addEventListener('click',async()=>{const ch=document.querySelector('input[name="msms-rem-channel"]:checked')?.value||'WHATSAPP';const html=document.getElementById('msms-rem-editor')?.innerHTML||'';saveTpl.disabled=true;try{await saveTemplate(ch,html,r);notify('Reminder template saved successfully.')}catch(e){notify('Template save failed: '+e.message)}finally{saveTpl.disabled=false}});
    document.getElementById('msms-reset-rem-template')?.addEventListener('click',async()=>{const ch=document.querySelector('input[name="msms-rem-channel"]:checked')?.value||'WHATSAPP';document.getElementById('msms-rem-editor').innerHTML=applyTemplate(defaultTemplate,r);try{await saveTemplate(ch,defaultTemplate);notify('Reminder template reset.')}catch{}});
    document.querySelectorAll('input[name="msms-rem-channel"]').forEach(x=>x.addEventListener('change',async()=>{const ch=x.value;const html=await getTemplate(ch);const editor=document.getElementById('msms-rem-editor');if(editor){editor.innerHTML=applyTemplate(html,r);editor.dataset.dirty='0';}bindEditor()}));
    const cancel=document.getElementById('modal-cancel');if(cancel){cancel.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();document.getElementById('account-modal')?.classList.add('hidden');if(returnPage&&document.querySelector('.nav-item.active')?.dataset.page!==returnPage)window.openPage?.(returnPage)}}
    const send=document.getElementById('modal-save');if(!send)return;
    send.onclick=async()=>{const ch=document.querySelector('input[name="msms-rem-channel"]:checked')?.value||'WHATSAPP',editor=document.getElementById('msms-rem-editor'),html=editor?.innerHTML||'',message=plainText(html);if(!message)return notify('Reminder message cannot be empty.');send.disabled=true;try{
      if(ch==='WHATSAPP'){
        /*
         * WhatsApp Web/device composer is the application's original user-facing
         * reminder flow. The browser composer does not require Meta Cloud API
         * credentials and preserves Unicode when the message is URL-encoded.
         * WhatsApp-native text formatting (*bold*, _italic_, ~strike~) is kept;
         * editor-only highlight/alignment are intentionally not sent as HTML.
         * The user completes the final Send action inside WhatsApp.
         */
        const waMessage=whatsappFormattedText(html);
        const waUrl=`https://wa.me/${encodeURIComponent(normalized)}?text=${encodeURIComponent(waMessage)}`;
        window.open(waUrl,'_blank','noopener,noreferrer');
        document.getElementById('account-modal')?.classList.add('hidden');
        notify('WhatsApp खुल रहा है। Message तैयार है; WhatsApp में Send दबाएँ।');
      }else{
        await api('/api/sales-dues/reminder',{method:'POST',body:JSON.stringify({channel:'SMS',customerId:Number(r.partyId||0),reference:r.reference,message})});
        document.getElementById('account-modal')?.classList.add('hidden');
        notify('SMS reminder sent successfully.');
      }
    }catch(e){send.disabled=false;notify('Reminder failed: '+e.message)}};
  }
  window.MSMSFinalOpenReminder=openReminderFixed;
  function patchReminderClicks(){
    document.addEventListener('click',async e=>{const b=e.target.closest?.('#due-reminder,#due-reminder-side,[data-send-reminder-index]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();try{
      const out=await api('/api/due-summary?type=sale'),rows=Array.isArray(out.records)?out.records:[];let r=null;
      /* Resolve the record from the actual UI action first. This prevents a stale side-panel/selection record from another invoice. */
      const tr=b.closest('tr');
      const rowRef=String(tr?.dataset.dueRef||tr?.querySelector('.linkish')?.textContent||'').trim();
      if(rowRef)r=rows.find(x=>String(x.reference||x.invoice||'')===rowRef)||null;
      if(!r&&b.id==='due-reminder-side'){const side=document.querySelector('.msms-side'),ref=String(side?.querySelector('.msms-profile strong')?.textContent||'').trim();r=rows.find(x=>String(x.reference||x.invoice||'')===ref)||null;}
      if(!r&&b.dataset.sendReminderIndex!==undefined){const idx=Number(b.dataset.sendReminderIndex);const groups=Array.isArray(out.groups)?out.groups:[];r=groups[idx]?.records?.[0]||null;if(!r&&groups[idx])r={...groups[idx],balance:groups[idx].total,reference:groups[idx].records?.[0]?.reference||''};}
      if(!r){const preferred=String(window.__MSMS_DUE_SELECTED_REF__||'').trim();if(preferred)r=rows.find(x=>String(x.reference||x.invoice||'')===preferred)||null;}
      if(!r){const checked=[...document.querySelectorAll('.msms-table tbody tr input[data-due-select]:checked')];const refs=checked.map(x=>String(x.closest('tr')?.dataset.dueRef||'').trim()).filter(Boolean);if(refs.length)r=rows.find(x=>String(x.reference||x.invoice||'')===refs[refs.length-1])||null;}
      if(!r)return notify('Select a sales due invoice first.');openReminderFixed(r);
    }catch(err){notify('Could not load reminder details: '+err.message)}},{capture:true});
  }

  /* Notification drawer: make View all a real action instead of returning to the dashboard. */
  document.addEventListener('click',e=>{
    const b=e.target.closest?.('#msms-view-all-notifications');if(!b)return;e.preventDefault();e.stopImmediatePropagation();
    (async()=>{try{const d=await api('/api/notifications'),rows=Array.isArray(d.notifications)?d.notifications:[];window.modal('All Notifications','All saved system, sales, purchase and alert notifications.',`<div class="account-section msms-all-notifications">${rows.length?rows.map(n=>`<div class="option-row"><span><strong>${esc(n.title||'Notification')}</strong><small>${esc(n.message||'')} · ${esc(n.type||'system')}</small></span><small>${esc(n.createdAt||'')}</small></div>`).join(''):'<div class="empty">No notifications found.</div>'}</div>`,'');document.getElementById('msms-notification-popover')?.remove()}catch(err){notify(err.message)}})();
  },{capture:true});

  /* ---------- Appearance / Mode ---------- */
  const themeStyle='';
  function applyTheme(theme){
    if(typeof window.__MSMS_APPLY_THEME__==='function'){window.__MSMS_APPLY_THEME__(theme);return;}
    theme=['light','dark','night','system'].includes(theme)?theme:'light';
    const root=document.documentElement;
    root.setAttribute('data-msms-theme',theme);
    if(!['light','dark','night'].includes(theme))theme=window.matchMedia?.('(prefers-color-scheme: dark)').matches?'dark':'light';
    root.removeAttribute('data-msms-system-dark');
    root.setAttribute('data-msms-theme',theme);
    root.style.colorScheme=theme==='light'?'light':'dark';
    localStorage.setItem('pragatiThemeMode',theme);
    window.__MSMS_THEME_MODE__=theme;
  }
  function modeView(){const saved=localStorage.getItem('pragatiThemeMode')||'light';const current=['light','dark','night'].includes(saved)?saved:(window.matchMedia?.('(prefers-color-scheme: dark)').matches?'dark':'light');window.modal('Mode','Choose how the Medical Store Management System should look.',`<div class="account-section"><h3>Appearance mode</h3>${[['light','Light','Bright daytime interface'],['dark','Dark','Dark interface for normal low-light use'],['night','Night','Extra-dark interface for very low light']].map(([v,t,d])=>`<label class="option-row"><span><strong>${t}</strong><small>${d}</small></span><input type="radio" name="msms-theme-mode" value="${v}" ${current===v?'checked':''} style="width:18px;height:18px"></label>`).join('')}</div>`,'Apply');const modeModal=document.getElementById('account-modal');if(modeModal){modeModal.dataset.msmsPendingTheme=current;modeModal.dataset.msmsThemeBound='';}document.getElementById('modal-save').onclick=()=>{const selected=document.querySelector('input[name="msms-theme-mode"]:checked')?.value||current;applyTheme(selected);if(modeModal)modeModal.dataset.msmsPendingTheme=selected;document.getElementById('account-modal')?.classList.add('hidden');notify('Mode updated successfully.')}}

  function ensureModeButton(){
    const menu=document.getElementById('profile-menu');if(!menu||document.getElementById('profile-mode'))return;
    const b=document.createElement('button');b.id='profile-mode';b.type='button';b.textContent='◐  Mode';
    const help=document.getElementById('help-support');
    if(help)help.insertAdjacentElement('afterend',b);else menu.insertBefore(b,document.getElementById('logout'));
    b.onclick=e=>{e.preventDefault();e.stopPropagation();menu.classList.add('hidden');modeView()};
  }

  /* ---------- Staff & Users ---------- */
  const permissionModules=['Dashboard','Sales & Billing','Purchases','Returns','Medicines','Inventory','Customers','Suppliers','Expenses & Income','Sales Dues','Purchase Dues','Reports'];
  let staffRows=[];
  async function loadStaff(){const d=await api('/api/staff');staffRows=Array.isArray(d.staff)?d.staff:[];drawStaff()}
  function drawStaff(){const root=document.getElementById('content');if(!root)return;root.innerHTML=`<div class="page-head"><div><h2>Staff & Users</h2><p>Manage staff accounts, roles and module access.</p></div><button class="primary" id="msms-add-staff">+ Add Staff Member</button></div><div class="toolbar"><input class="search" id="msms-staff-search" placeholder="Search staff name, username or mobile..."><button class="secondary" id="msms-staff-refresh">↻ Refresh</button></div><div class="full-table"><table class="table"><thead><tr><th>NAME</th><th>USERNAME</th><th>MOBILE</th><th>ROLE</th><th>STATUS</th><th>CREATED</th><th>ACTION</th></tr></thead><tbody id="msms-staff-body"></tbody></table></div>`;renderStaffRows();document.getElementById('msms-add-staff').onclick=()=>staffForm();document.getElementById('msms-staff-refresh').onclick=()=>loadStaff().catch(e=>notify(e.message));document.getElementById('msms-staff-search').oninput=renderStaffRows}
  function renderStaffRows(){const body=document.getElementById('msms-staff-body');if(!body)return;const q=(document.getElementById('msms-staff-search')?.value||'').toLowerCase();const rows=staffRows.filter(x=>`${x.name} ${x.username} ${x.mobile} ${x.email}`.toLowerCase().includes(q));body.innerHTML=rows.length?rows.map(x=>`<tr><td><strong>${esc(x.name)}</strong><small>${esc(x.email||'')}</small></td><td>${esc(x.username||'—')}</td><td>${esc(x.mobile||'—')}</td><td><span class="status okay">${esc(x.role==='ADMIN'?'Admin':x.role==='MANAGER'?'Manager':'Staff')}</span></td><td><span class="status ${x.active?'okay':'danger'}">${x.active?'Active':'Inactive'}</span></td><td>${esc(String(x.createdAt||'').slice(0,10)||'—')}</td><td><button type="button" class="more" data-staff-edit="${x.id}">Edit</button> <button type="button" class="more" data-staff-toggle="${x.id}">${x.active?'Deactivate':'Activate'}</button></td></tr>`).join(''):'<tr><td colspan="7"><div class="empty">No staff accounts found.</div></td></tr>';body.querySelectorAll('[data-staff-edit]').forEach(b=>b.onclick=()=>staffForm(staffRows.find(x=>Number(x.id)===Number(b.dataset.staffEdit))));body.querySelectorAll('[data-staff-toggle]').forEach(b=>b.onclick=async()=>{const x=staffRows.find(x=>Number(x.id)===Number(b.dataset.staffToggle));if(!x)return;try{await api(`/api/staff/${x.id}`,{method:'PUT',body:JSON.stringify({active:!x.active})});await loadStaff();notify(`Staff account ${x.active?'activated':'deactivated'}.`)}catch(e){notify(e.message)}})}
  function staffForm(record){const edit=Boolean(record?.id);const perms=new Set(Array.isArray(record?.permissions)?record.permissions:permissionModules);window.modal(edit?'Edit Staff Member':'Add Staff Member','Create a controlled staff login with role-based access.',`<form id="msms-staff-form"><div class="form-grid"><label>Full Name *<input id="sf-name" value="${esc(record?.name||'')}" required></label><label>Username *<input id="sf-username" value="${esc(record?.username||'')}" required></label><label>Email *<input id="sf-email" type="email" value="${esc(record?.email||'')}" required></label><label>Mobile<input id="sf-mobile" value="${esc(record?.mobile||'')}"></label><label>Role *<select id="sf-role"><option value="STAFF" ${record?.role==='STAFF'||!record?'selected':''}>Staff</option><option value="MANAGER" ${record?.role==='MANAGER'?'selected':''}>Manager</option></select></label>${edit?'':'<label>Password *<input id="sf-password" type="password" minlength="8" required></label>'}</div><div class="account-section"><h3>Module permissions</h3>${permissionModules.map(p=>`<label class="option-row"><span><strong>${p}</strong></span><input type="checkbox" data-staff-perm="${esc(p)}" ${perms.has(p)?'checked':''} style="width:18px;height:18px"></label>`).join('')}</div></form>`,'Save');document.getElementById('modal-save').onclick=async()=>{const f=document.getElementById('msms-staff-form');if(!f?.reportValidity())return;const permissions=[...document.querySelectorAll('[data-staff-perm]:checked')].map(x=>x.dataset.staffPerm),payload={name:document.getElementById('sf-name').value.trim(),username:document.getElementById('sf-username').value.trim(),email:document.getElementById('sf-email').value.trim(),mobile:document.getElementById('sf-mobile').value.trim(),role:document.getElementById('sf-role').value,permissions};if(!edit)payload.password=document.getElementById('sf-password').value;const btn=document.getElementById('modal-save');btn.disabled=true;try{await api(edit?`/api/staff/${record.id}`:'/api/staff',{method:edit?'PUT':'POST',body:JSON.stringify(payload)});document.getElementById('account-modal')?.classList.add('hidden');await loadStaff();notify(edit?'Staff account updated.':'Staff account created.')}catch(e){notify(e.message)}finally{btn.disabled=false}}}

  function ensureStaffNav(){const nav=document.getElementById('nav');if(!nav)return;if(!nav.querySelector('[data-page="staff"]')){const reports=nav.querySelector('[data-page="reports"]'),b=document.createElement('button');b.className='nav-item';b.dataset.page='staff';b.innerHTML='<span>♧</span> Staff & Users';reports?.insertAdjacentElement('afterend',b)}if(typeof navInfo!=='undefined')navInfo.staff=['Staff & Users','Manage roles and access']}

  /* ---------- Final authority hooks ----------
     This module must not wrap render. The single final dispatcher in
     zz-final-working-flow-authority.js invokes this staff renderer directly. */
  window.__MSMS_STAFF_RENDER__=function(){
    ensureStaffNav();
    drawStaff();
    loadStaff().catch(e=>{
      const root=document.getElementById('content');
      if(root)root.innerHTML=`<div class="finance-error"><strong>Staff data could not be loaded.</strong><span>${esc(e.message)}</span><button class="primary" id="msms-staff-retry">Retry</button></div>`;
      document.getElementById('msms-staff-retry')?.addEventListener('click',()=>loadStaff().catch(()=>{}),{once:true});
    });
  };
  ensureStaffNav();
  ensureModeButton();
  applyTheme(localStorage.getItem('pragatiThemeMode')||'light');
  if(!document.getElementById('msms-final-user-flow-style')){const s=document.createElement('style');s.id='msms-final-user-flow-style';s.textContent=themeStyle+`.msms-rem-toolbar{display:flex;flex-wrap:wrap;gap:6px;padding:8px;border:1px solid #d7e7e3;border-radius:10px;background:#f7fbfa;margin:6px 0}.msms-rem-toolbar button,.msms-rem-toolbar select,.msms-rem-toolbar input{min-height:34px;padding:5px 9px;border:1px solid #d7e7e3;border-radius:7px;background:#fff;cursor:pointer}.msms-rem-toolbar input[type=color]{width:40px;padding:3px}.msms-rem-editor{min-height:180px;max-height:320px;overflow:auto;border:1px solid #cfe2de;border-radius:10px;padding:12px;background:#fff;line-height:1.55;outline:none}.msms-rem-editor:focus{border-color:#0a9a85;box-shadow:0 0 0 2px #0a9a8520}.msms-rem-channels{display:flex;gap:22px;margin:7px 0 12px}.msms-rem-channels label{display:flex!important;align-items:center;gap:6px}.msms-rem-template-actions{display:flex;gap:8px;margin-top:10px}.msms-reminder-modal>small{display:block;color:#70868d;margin-top:7px}.msms-reminder-modal label{font-size:12px;font-weight:700;margin-top:10px}`;document.head.appendChild(s)}
  window.repairPurchaseBindings=repairPurchaseBindings;
  window.ensureSubtotalDiscountUI=ensureSubtotalDiscountUI;
  patchReminderClicks();
  patchPurchaseModule();
  document.addEventListener('DOMContentLoaded',()=>{ensureStaffNav();ensureModeButton();applyTheme(localStorage.getItem('pragatiThemeMode')||'light');patchPurchaseModule()},{once:true});
  setTimeout(()=>{ensureStaffNav();ensureModeButton();patchPurchaseModule()},500);
})();
