/* MSMS WHATSAPP REMINDER IMAGE RENDERER — REAL CANVAS FIX — 2026-09-05
 * Renders the reminder DOM directly onto an HTML canvas.
 * No SVG, no foreignObject, no data:image/svg+xml, no HTML-to-SVG conversion.
 * This preserves Hindi, emoji, basic WhatsApp/editor formatting and highlight
 * in a real PNG which can be pasted into WhatsApp Web with Ctrl+V.
 */
(function(){
  'use strict';
  if(window.__MSMS_REAL_CANVAS_WHATSAPP_FIX__)return;
  window.__MSMS_REAL_CANVAS_WHATSAPP_FIX__=true;

  const notify=m=>window.notify?.(m);
  const $=s=>document.querySelector(s);

  function selectedChannel(){
    const selectors=[
      'input[name="msms-rem-channel"]:checked',
      'input[name="msms-v6-channel"]:checked',
      'input[name="due-reminder-channel-final"]:checked',
      'input[name="due-reminder-channel"]:checked',
      'input[name="due-reminder-channel-final-v2"]:checked',
      '#live-rem-channel'
    ];
    for(const s of selectors){const el=$(s);if(el)return String(el.value||'').toUpperCase();}
    return '';
  }

  function getEditor(){return $('#msms-rem-editor,#msms-v6-area,#msms-reminder-editor-area');}

  function getMessageText(root){
    return String(root?.innerText||root?.textContent||'')
      .replace(/\u00a0/g,' ')
      .replace(/\r\n?/g,'\n')
      .replace(/\n{3,}/g,'\n\n')
      .trim();
  }

  function findMobile(){
    const active=window.__MSMS_ACTIVE_REMINDER_RECORD__;
    const direct=String(active?.mobile||'').replace(/\D/g,'');
    if(direct)return direct;
    const root=document.querySelector('#account-modal');
    const text=String(root?.innerText||'');
    const m=text.match(/(?:Mobile|मोबाइल)\s*:\s*(\+?\d[\d\s().-]{8,})/i);
    return String(m?.[1]||'').replace(/\D/g,'');
  }

  function normalizeMobile(value){
    const digits=String(value||'').replace(/\D/g,'');
    if(/^91\d{10}$/.test(digits))return digits;
    if(/^\d{10}$/.test(digits))return '91'+digits;
    return '';
  }

  function blockTag(tag){return new Set(['ADDRESS','ARTICLE','ASIDE','BLOCKQUOTE','DIV','DL','DT','DD','FIELDSET','FIGCAPTION','FIGURE','FOOTER','FORM','H1','H2','H3','H4','H5','H6','HEADER','HR','MAIN','NAV','OL','P','PRE','SECTION','TABLE','TR','UL']).has(tag);}
  function isTransparent(c){return !c||c==='transparent'||c==='rgba(0, 0, 0, 0)';}

  function styleFor(node){
    const el=node.nodeType===Node.ELEMENT_NODE?node:node.parentElement;
    const cs=el?getComputedStyle(el):null;
    let weight=cs?.fontWeight||'400';
    let style=cs?.fontStyle||'normal';
    let decoration=cs?.textDecorationLine||'';
    let bg=cs?.backgroundColor||'';
    let color=cs?.color||'#173f4b';
    let size=parseFloat(cs?.fontSize||'16')||16;
    let family=cs?.fontFamily||'Nirmala UI, "Segoe UI Emoji", "Segoe UI Symbol", sans-serif';
    let align=cs?.textAlign||'left';
    let p=el;
    while(p&&p.nodeType===Node.ELEMENT_NODE){
      if(['MARK'].includes(p.tagName)&&isTransparent(bg))bg='#fff59d';
      const inline=p.getAttribute?.('style')||'';
      if(/background(?:-color)?\s*:/i.test(inline)&&isTransparent(bg)){
        const m=inline.match(/background(?:-color)?\s*:\s*([^;]+)/i);if(m)bg=m[1].trim();
      }
      if(['B','STRONG'].includes(p.tagName))weight='700';
      if(['I','EM'].includes(p.tagName))style='italic';
      if(['U'].includes(p.tagName)&&!decoration.includes('underline'))decoration+=' underline';
      if(['S','STRIKE','DEL'].includes(p.tagName)&&!decoration.includes('line-through'))decoration+=' line-through';
      p=p.parentElement;
    }
    const bold=Number(weight)>=600||/bold/i.test(weight);
    return {bold,italic:style==='italic',underline:/underline/i.test(decoration),strike:/line-through/i.test(decoration),bg:isTransparent(bg)?null:bg,color,size,family,align};
  }

  function fontString(st){return `${st.italic?'italic ':''}${st.bold?'700':'400'} ${Math.max(10,st.size)}px ${st.family}`;}

  function graphemes(text){
    try{if(window.Intl?.Segmenter)return [...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text)].map(x=>x.segment);}catch{}
    return Array.from(text);
  }

  function collectBlocks(root){
    const blocks=[];
    let current={runs:[],align:'left'};
    const flush=()=>{if(current.runs.length||blocks.length===0){blocks.push(current);}current={runs:[],align:'left'};};
    const addText=(text,style)=>{if(text)current.runs.push({text,style});};
    const addNewline=()=>flush();
    const walk=(node,inList=false)=>{
      if(node.nodeType===Node.TEXT_NODE){addText(node.nodeValue||'',styleFor(node));return;}
      if(node.nodeType!==Node.ELEMENT_NODE)return;
      const tag=node.tagName;
      if(tag==='BR'){addNewline();return;}
      if(tag==='HR'){addText('────────────────────────────────',styleFor(node));addNewline();return;}
      if(tag==='LI'){
        addText('• ',styleFor(node));
        [...node.childNodes].forEach(n=>walk(n,true));
        addNewline();return;
      }
      const block=blockTag(tag);
      if(block&&current.runs.length)flush();
      if(block){current.align=getComputedStyle(node).textAlign||'left';}
      [...node.childNodes].forEach(n=>walk(n,inList));
      if(block)flush();
    };
    [...root.childNodes].forEach(n=>walk(n,false));
    while(blocks.length>1&&!blocks[blocks.length-1].runs.length)blocks.pop();
    return blocks;
  }

  function layoutBlocks(blocks,maxWidth,padding,lineGap){
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d');
    const lines=[];
    for(const block of blocks){
      let line=[];let lineWidth=0;let maxSize=16;
      const pushLine=()=>{lines.push({runs:line,width:lineWidth,size:maxSize,align:block.align||'left'});line=[];lineWidth=0;maxSize=16;};
      for(const run of block.runs){
        const gs=graphemes(run.text);
        ctx.font=fontString(run.style);
        let part='';
        for(const g of gs){
          const next=part+g;
          const w=ctx.measureText(next).width;
          if(line.length&&lineWidth+w>maxWidth&&g!=='\n'){
            if(part){line.push({text:part,style:run.style,width:ctx.measureText(part).width});lineWidth+=ctx.measureText(part).width;part='';}
            pushLine();
          }
          if(g==='\n'){if(part){line.push({text:part,style:run.style,width:ctx.measureText(part).width});lineWidth+=ctx.measureText(part).width;part='';}pushLine();continue;}
          part+=g;
        }
        if(part){const w=ctx.measureText(part).width;line.push({text:part,style:run.style,width:w});lineWidth+=w;maxSize=Math.max(maxSize,run.style.size);}
      }
      if(line.length||!lines.length)pushLine();
    }
    return lines;
  }

  async function imageBlobFromEditor(root){
    if(!root)throw new Error('Reminder editor was not found.');
    const rect=root.getBoundingClientRect();
    const cssWidth=Math.max(520,Math.min(1200,Math.ceil(rect.width||720)));
    const padding=32;
    const maxWidth=cssWidth-padding*2;
    const blocks=collectBlocks(root);
    const measure=document.createElement('canvas');
    const mctx=measure.getContext('2d');
    const lines=layoutBlocks(blocks,maxWidth,padding,8);
    let height=padding*2;
    for(const line of lines)height+=Math.max(24,line.size*1.65)+8;
    height=Math.max(220,Math.min(2600,Math.ceil(height)));
    const scale=Math.min(2,Math.max(1,window.devicePixelRatio||1));
    const canvas=document.createElement('canvas');
    canvas.width=Math.ceil(cssWidth*scale);canvas.height=Math.ceil(height*scale);
    const ctx=canvas.getContext('2d');
    if(!ctx)throw new Error('Canvas is not available in this browser.');
    ctx.scale(scale,scale);
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,cssWidth,height);
    let y=padding;
    for(const line of lines){
      const lineHeight=Math.max(24,line.size*1.65);
      let x=padding;
      if(line.align==='center')x=padding+(maxWidth-line.width)/2;
      else if(line.align==='right')x=padding+(maxWidth-line.width);
      const baseline=y+lineHeight*0.76;
      for(const run of line.runs){
        ctx.font=fontString(run.style);
        const w=ctx.measureText(run.text).width;
        if(run.style.bg){ctx.fillStyle=run.style.bg;ctx.fillRect(x,baseline-lineHeight*0.82,w,lineHeight*0.92);}
        ctx.fillStyle=run.style.color||'#173f4b';ctx.fillText(run.text,x,baseline);
        if(run.style.underline||run.style.strike){ctx.strokeStyle=run.style.color||'#173f4b';ctx.lineWidth=1;ctx.beginPath();const yy=run.style.strike?baseline-lineHeight*0.28:baseline+2;ctx.moveTo(x,yy);ctx.lineTo(x+w,yy);ctx.stroke();}
        x+=w;
      }
      y+=lineHeight+8;
    }
    return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('PNG creation failed.')),'image/png',1));
  }

  async function copyImage(blob){
    if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw new Error('Image clipboard is not supported by this browser.');
    await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
  }

  function openWhatsApp(number){
    const url=`https://web.whatsapp.com/send?phone=${encodeURIComponent(number)}`;
    const opened=window.open(url,'_blank','noopener,noreferrer');
    if(!opened)window.location.href=url;
  }

  async function sendAsImage(){
    const number=normalizeMobile(findMobile());
    if(!number){notify('Customer mobile number is not valid.');return false;}
    const editor=getEditor();
    const text=getMessageText(editor);
    if(!editor||!text){notify('Reminder message cannot be empty.');return false;}
    const blob=await imageBlobFromEditor(editor);
    await copyImage(blob);
    openWhatsApp(number);
    $('#account-modal')?.classList.add('hidden');
    notify('Reminder image copied. WhatsApp chat opened — press Ctrl+V, then Send.');
    return true;
  }

  function isReminderModal(){
    const modal=$('#account-modal');
    if(!modal||modal.classList.contains('hidden'))return false;
    if(getEditor())return true;
    const title=String($('#account-modal-content h2')?.textContent||'').toLowerCase();
    return title.includes('reminder')||document.body.innerText.includes('Send Due Reminder');
  }

  document.addEventListener('click',function(e){
    const button=e.target?.closest?.('#modal-save');
    if(!button||!isReminderModal()||selectedChannel()!=='WHATSAPP')return;
    e.preventDefault();e.stopImmediatePropagation();
    if(button.dataset.msmsImageBusy==='1')return;
    button.dataset.msmsImageBusy='1';button.disabled=true;
    sendAsImage().catch(err=>{button.dataset.msmsImageBusy='0';button.disabled=false;notify('WhatsApp reminder image failed: '+(err?.message||'Unable to prepare image.'));});
  },true);

  let lastFn=null;
  setInterval(()=>{
    const fn=window.MSMSFinalOpenReminder;
    if(typeof fn==='function'&&fn!==lastFn&&!fn.__msmsRealCanvasWrapped){
      const wrapped=function(record){window.__MSMS_ACTIVE_REMINDER_RECORD__=record||null;return fn.apply(this,arguments)};
      wrapped.__msmsRealCanvasWrapped=true;
      window.MSMSFinalOpenReminder=wrapped;
      lastFn=wrapped;
    }
  },200);
})();
