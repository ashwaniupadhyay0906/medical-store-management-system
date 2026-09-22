/* FINAL EXPORT PREVIEW BUTTON FIX
   Only fixes Back and Print on the Export -> PDF Preview screen.
   Does not alter the existing PDF layout, Download PDF, or orientation behavior.
*/
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  function root(){return $('#msms-export-pdf-preview')}
  function closePreview(){
    const r=root();
    if(r) r.remove();
    document.body.classList.remove('msms-export-open');
    document.documentElement.classList.remove('msms-export-open');
  }
  function printPreview(r){
    const frame=r?.querySelector('#msms-export-frame');
    const orientation=r?.querySelector('#msms-export-orientation')?.value||'portrait';
    if(!frame)return;
    const doPrint=()=>{
      try{
        const doc=frame.contentDocument;
        if(doc?.head){
          let st=doc.getElementById('msms-final-export-print-style');
          if(!st){st=doc.createElement('style');st.id='msms-final-export-print-style';doc.head.appendChild(st)}
          st.textContent=`@page{size:A4 ${orientation};margin:10mm}@media print{html,body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`;
        }
        frame.contentWindow.focus();
        frame.contentWindow.print();
      }catch(e){
        try{
          const w=window.open('','_blank');
          if(!w)return;
          w.document.open();
          w.document.write(frame.srcdoc||'');
          w.document.close();
          w.onload=()=>{try{w.print()}catch{}};
        }catch{}
      }
    };
    if(frame.contentDocument?.readyState==='complete') doPrint();
    else frame.addEventListener('load',doPrint,{once:true});
  }
  function bind(){
    const r=root();
    if(!r)return;
    r.style.zIndex='2147483647';
    r.style.pointerEvents='auto';
    const back=r.querySelector('#msms-export-back');
    const print=r.querySelector('#msms-export-print');
    [back,print].forEach(b=>{
      if(!b)return;
      b.style.pointerEvents='auto';
      b.style.position='relative';
      b.style.zIndex='2';
    });
    if(back){
      back.onclick=e=>{e.preventDefault();e.stopPropagation();closePreview()};
      back.onpointerdown=e=>{e.stopPropagation()};
    }
    if(print){
      print.onclick=e=>{e.preventDefault();e.stopPropagation();printPreview(r)};
      print.onpointerdown=e=>{e.stopPropagation()};
    }
  }
  const observer=new MutationObserver(()=>{if(root())bind()});
  observer.observe(document.documentElement,{childList:true,subtree:true});
  document.addEventListener('DOMContentLoaded',bind,{once:true});
  window.__msmsFinalExportPreviewButtonFix=true;
})();
