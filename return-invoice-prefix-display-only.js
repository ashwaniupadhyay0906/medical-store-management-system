/* Targeted fix ONLY for the Sales Return invoice display number.
   The displayed invoice number always uses the Sales Return Invoice/Bill Prefix
   currently configured in Business Settings. No other return data, layout,
   numbering sequence, stock, dues, or responsive behavior is changed. */
(function(){
  'use strict';
  const text=v=>String(v??'').trim();
  const account=()=>{try{return JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')||{};}catch{return {};}};
  const email=()=>text(window.currentUser?.email||account().email||'owner').toLowerCase();
  const business=()=>{try{return JSON.parse(localStorage.getItem(`msmsBusinessSettings:${email()}`)||'{}')||{};}catch{return {};}};
  const salePrefix=()=>{
    const a=account(),b=business(),u=window.currentUser||{};
    return text(b.salesReturnPrefix||u.salesReturnPrefix||a.salesReturnPrefix||'SR') || 'SR';
  };
  const format=(prefix,n)=>`${prefix}${/[\-\s]$/.test(prefix)?'':'-'}${String(Math.max(1,n)).padStart(6,'0')}`;
  function normalize(entry){
    if(!entry||text(entry.type).toLowerCase()!=='sale')return entry;
    const prefix=salePrefix();
    const old=text(entry.returnNo||entry.invoiceNo);
    const m=old.match(/(\d+)\s*$/);
    const n=m?Number(m[1]):1;
    const wanted=format(prefix,n);
    if(old!==wanted){
      entry.returnNo=wanted;
      if(Object.prototype.hasOwnProperty.call(entry,'invoiceNo'))entry.invoiceNo=wanted;
    }
    return entry;
  }
  const base=window.returnOutput;
  if(typeof base==='function'&&!window.__salesReturnPrefixDisplayOnly){
    window.__salesReturnPrefixDisplayOnly=true;
    window.returnOutput=function(mode){
      const entry=window.latestGeneratedReturn;
      if(entry)normalize(entry);
      return base.apply(this,arguments);
    };
  }
  const baseMarkup=window.returnInvoiceMarkup;
  if(typeof baseMarkup==='function'&&!window.__salesReturnPrefixMarkupDisplayOnly){
    window.__salesReturnPrefixMarkupDisplayOnly=true;
    window.returnInvoiceMarkup=function(entry){
      normalize(entry);
      return baseMarkup.apply(this,arguments);
    };
  }
  window.__salesReturnDisplayPrefix=()=>salePrefix();
})();
