/* Pragati Medical Store — WhatsApp Desktop text-only automatic Unicode reminder — 2026-09-05 v2 */
(function(){
  'use strict';
  if(window.__MSMS_NATIVE_WHATSAPP_REMINDER_TEXT_ONLY__)return;
  window.__MSMS_NATIVE_WHATSAPP_REMINDER_TEXT_ONLY__=true;
  const $=s=>document.querySelector(s);
  const notify=m=>window.notify?.(m);
  function channel(){
    for(const s of ['input[name="msms-rem-channel"]:checked','input[name="due-reminder-channel-final"]:checked','input[name="due-reminder-channel"]:checked','input[name="due-reminder-channel-final-v2"]:checked','#live-rem-channel']){
      const e=$(s); if(e)return String(e.value||'').toUpperCase();
    }
    return '';
  }
  function editor(){return $('#msms-rem-editor')||$('#msms-reminder-editor-area')||$('#msms-v6-area')||$('#rem-editor');}
  function mobile(){
    const r=window.__MSMS_ACTIVE_REMINDER_RECORD__;
    const n=String(r?.mobile||'').replace(/\D/g,'');
    if(n)return n;
    const t=String($('#account-modal')?.innerText||'');
    return String(t.match(/(?:Mobile|मोबाइल)\s*:\s*(\+?\d[\d\s().-]{8,})/i)?.[1]||'').replace(/\D/g,'');
  }
  function normalize(n){n=String(n||'').replace(/\D/g,'');return /^91\d{10}$/.test(n)?n:/^\d{10}$/.test(n)?'91'+n:'';}
  function text(root){
    if(!root)return '';
    const d=document.createElement('div');
    d.innerHTML=root.innerHTML||'';
    const walk=node=>{
      if(node.nodeType===Node.TEXT_NODE)return node.nodeValue||'';
      if(node.nodeType!==Node.ELEMENT_NODE)return '';
      const tag=node.tagName;
      if(tag==='BR'||tag==='HR')return '\n';
      const content=Array.from(node.childNodes).map(walk).join('');
      if(tag==='STRONG'||tag==='B')return '*'+content+'*';
      if(tag==='EM'||tag==='I')return '_'+content+'_';
      if(tag==='S'||tag==='STRIKE'||tag==='DEL')return '~'+content+'~';
      const prefix=tag==='LI'?'• ':'';
      const block=['ADDRESS','ARTICLE','ASIDE','BLOCKQUOTE','DIV','DL','DT','DD','FIELDSET','FIGCAPTION','FIGURE','FOOTER','FORM','H1','H2','H3','H4','H5','H6','HEADER','LI','MAIN','NAV','OL','P','PRE','SECTION','TABLE','TR','UL'].includes(tag);
      return prefix+content+(block?'\n':'');
    };
    return walk(d).replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  }
  async function nativeTextSend(){
    const number=normalize(mobile()),ed=editor(),msg=text(ed);
    if(!number)throw new Error('Customer mobile number is not valid.');
    if(!msg)throw new Error('Reminder message cannot be empty.');
    const r=await fetch('/api/whatsapp/native-reminder-text',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phone:number,message:msg})});
    const j=await r.json().catch(()=>({}));
    if(!r.ok||!j?.pasted)throw new Error(j?.error||'WhatsApp text could not be pasted automatically.');
    $('#account-modal')?.classList.add('hidden');
    notify('WhatsApp Desktop में reminder text + emojis automatically तैयार कर दिया गया है। अब सिर्फ Send दबाएँ।');
  }
  function activeModal(){const m=$('#account-modal');return !!m&&!m.classList.contains('hidden')&&!!editor()}
  document.addEventListener('click',e=>{
    const b=e.target?.closest?.('#modal-save');if(!b||!activeModal()||channel()!=='WHATSAPP')return;
    e.preventDefault();e.stopImmediatePropagation();
    if(b.dataset.nativeTextBusy==='1')return;
    b.dataset.nativeTextBusy='1';b.disabled=true;
    nativeTextSend().catch(err=>{b.dataset.nativeTextBusy='0';b.disabled=false;notify('WhatsApp reminder failed: '+(err?.message||'Unable to paste reminder text automatically.'))});
  },true);
  let last=null;
  setInterval(()=>{const fn=window.MSMSFinalOpenReminder;if(typeof fn==='function'&&fn!==last&&!fn.__nativeTextWrapped){const w=function(r){window.__MSMS_ACTIVE_REMINDER_RECORD__=r||null;return fn.apply(this,arguments)};w.__nativeTextWrapped=true;window.MSMSFinalOpenReminder=w;last=w}},200);
})();
