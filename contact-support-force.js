/* Force every Contact Support entry point to the live direct-contact screen. */
(function(){
  function openContact(event){
    event?.preventDefault();
    event?.stopImmediatePropagation();
    if(typeof window.contactSupport==='function')window.contactSupport();
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('button,a');
    if(!button)return;
    const label=(button.textContent||'').replace(/\s+/g,' ').trim().toLowerCase();
    if(button.id==='support-contact'||button.id==='open-contact-support'||label.includes('contact support'))openContact(event);
  },true);
})();
