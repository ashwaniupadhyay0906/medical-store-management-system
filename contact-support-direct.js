/* Direct contact screen using the registered shop profile details. */
(function(){
  const safe=value=>escapeHtml(value==null?'':String(value));
  const phone=value=>String(value||'').replace(/\D/g,'');
  window.contactSupport=function(){
    const email=String(currentUser.email||'').trim();
    const mobile=phone(currentUser.mobile);
    const whatsapp=phone(currentUser.whatsapp||currentUser.mobile);
    const emailLink=email?`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent('Pragati Medical Store Support')}`:'';
    modal('Contact Support','Use your registered shop contact details or raise a support ticket.',`<div class="account-section"><div class="support-contact-card"><strong>Email</strong><span>${email?safe(email):'Not registered'}</span>${email?`<a class="primary support-contact-action" target="_blank" rel="noopener" href="${emailLink}">Send email in Gmail</a>`:'<small>Add your email in Shop & User Profile.</small>'}</div><div class="support-contact-card"><strong>Phone</strong><span>${mobile?`+91 ${safe(mobile.replace(/^91/,''))}`:'Not registered'}</span>${mobile?`<a class="secondary support-contact-action" href="tel:+${safe(mobile.startsWith('91')?mobile:`91${mobile}`)}">Call registered number</a>`:'<small>Add your mobile in Shop & User Profile.</small>'}</div><div class="support-contact-card"><strong>WhatsApp support</strong><span>${whatsapp?`+${safe(whatsapp.startsWith('91')?whatsapp:`91${whatsapp}`)}`:'Not registered'}</span>${whatsapp?`<a class="secondary support-contact-action" target="_blank" rel="noopener" href="https://wa.me/${safe(whatsapp.startsWith('91')?whatsapp:`91${whatsapp}`)}">Open WhatsApp</a>`:'<small>Add WhatsApp number in Shop & User Profile.</small>'}</div><div class="support-contact-card"><strong>Support timing</strong><span>Monday–Saturday, 9:00 AM – 6:00 PM IST</span></div><hr><label>Ticket subject *<input id="ticket-subject" placeholder="Example: Invoice print problem"></label><label>Problem details *<textarea id="ticket-details" rows="5" style="width:100%;margin-top:6px;padding:11px;border:1px solid #dce7e7;border-radius:7px" placeholder="Describe the issue clearly"></textarea></label></div>`,'Raise a ticket');
    $('#modal-save').onclick=()=>{
      const subject=$('#ticket-subject').value.trim(),details=$('#ticket-details').value.trim();
      if(!subject||!details){notify('Enter ticket subject and problem details');return}
      const tickets=JSON.parse(localStorage.getItem('pragatiSupportTickets')||'[]');
      tickets.unshift({id:`TKT-${Date.now()}`,subject,details,status:'Open',createdAt:new Date().toLocaleString(),email,mobile});
      localStorage.setItem('pragatiSupportTickets',JSON.stringify(tickets));
      $('#account-modal').classList.add('hidden');notify('Support ticket raised successfully');
    };
  };
  window.supportHome=function(){
    modal('Help & Support','Choose a support option or contact us directly.',`<div class="account-section"><button id="open-contact-support" class="support-link">12. Contact Support <span style="float:right">→</span></button><p style="margin:14px 0 0;color:#6f8792">Use Contact Support for registered email, phone, WhatsApp and support tickets.</p></div>`,'');
    $('#open-contact-support').onclick=window.contactSupport;
  };
  const helpButton=document.querySelector('#help-support');
  if(helpButton)helpButton.onclick=window.supportHome;
})();
