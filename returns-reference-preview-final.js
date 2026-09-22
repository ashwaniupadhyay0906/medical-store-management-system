/* Final targeted Returns reference preview fix.
   Only synchronizes the small reference preview below Return type/reference.
   Sale return => selected sales invoice items.
   Purchase return => selected purchase order items.
   No other Returns/UI flow is changed. */
(function(){
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v??''):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const moneySafe=v=>typeof money==='function'?money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN')}`;
  const txt=v=>String(v??'').trim();

  function getSelectedReference(){
    const type=txt(document.getElementById('return-type')?.value)||'sale';
    const reference=txt(document.getElementById('return-reference')?.value);
    const data=typeof storeData==='function'?storeData():{};
    const records=type==='sale'?(data.sales||[]):(data.purchases||[]);
    const key=type==='sale'?'invoice':'orderNo';
    return {type,reference,record:records.find(r=>txt(r?.[key])===reference)||null};
  }

  function renderPreview(){
    const type=document.getElementById('return-type');
    const reference=document.getElementById('return-reference');
    if(!type||!reference)return;
    let root=document.getElementById('return-medicine-preview');
    if(!root){
      const label=reference.closest('label');
      if(!label)return;
      label.insertAdjacentHTML('afterend','<div id="return-medicine-preview" class="return-medicine-preview"></div>');
      root=document.getElementById('return-medicine-preview');
    }

    const {type:kind,reference:ref,record}=getSelectedReference();
    const items=Array.isArray(record?.items)?record.items:[];
    const title=kind==='sale'?'Sold medicines in this reference':'Purchased medicines in this reference';

    if(!record||!ref){
      root.innerHTML='<div class="empty">Select an invoice or purchase order to see its medicine details.</div>';
      return;
    }

    root.innerHTML=items.length
      ? `<div class="return-preview"><strong>${title}</strong><div class="full-table"><table class="table"><thead><tr><th>MEDICINE</th><th>BATCH</th><th>QTY</th><th>RATE</th></tr></thead><tbody>${items.map(item=>`<tr><td>${esc(item.name||'—')}</td><td>${esc(item.batch||'—')}</td><td>${Number(item.qty)||0}</td><td>${moneySafe(item.price??item.sellingRate??item.purchaseRate)}</td></tr>`).join('')}</tbody></table></div></div>`
      : `<div class="return-preview"><strong>${title}</strong><div class="empty">This selected reference has no medicine items.</div></div>`;
  }

  function bind(){
    const type=document.getElementById('return-type');
    const reference=document.getElementById('return-reference');
    if(!type||!reference)return;
    if(type.dataset.referencePreviewFix==='yes'){
      renderPreview();
      return;
    }
    type.dataset.referencePreviewFix='yes';
    reference.dataset.referencePreviewFix='yes';
    type.addEventListener('change',()=>{
      /* Other Returns handlers first rebuild the reference list. */
      setTimeout(renderPreview,0);
    },true);
    reference.addEventListener('change',()=>setTimeout(renderPreview,0),true);
    renderPreview();
  }

  const baseRender=window.render;
  if(typeof baseRender==='function'&&!window.__returnsReferencePreviewFinal){
    window.__returnsReferencePreviewFinal=true;
    window.render=function(page='dashboard'){
      const result=baseRender(page);
      if(page==='returns')setTimeout(bind,0);
      return result;
    };
  }
  window.renderReturnReferencePreview=renderPreview;
  setTimeout(bind,0);
})();
