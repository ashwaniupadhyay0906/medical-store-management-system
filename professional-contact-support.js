/* Professional Contact Support screen without removing other Help & Support tools. */
(function(){
  const safe=value=>escapeHtml(value==null?'':String(value));
  const digits=value=>String(value||'').replace(/\D/g,'');
  const card=(title,value,action)=>`<section style="border:1px solid #dce9e7;border-radius:12px;padding:14px 16px;background:#fbfefd;margin-bottom:10px"><div style="display:flex;justify-content:space-between;gap:12px;align-items:center"><div><strong style="display:block;color:#173f4b;font-size:14px">${title}</strong><span style="display:block;margin-top:4px;color:#5d7780;word-break:break-word">${value}</span></div>${action||''}</div></section>`;
  window.contactSupport=function(){
    const email=String(currentUser.email||'').trim();
    const mobile=digits(currentUser.mobile);
    const whatsapp=digits(currentUser.whatsapp||currentUser.mobile);
    const to=email?`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent('Pragati Medical Store Support')}`:'';
    const callNumber=mobile?(mobile.startsWith('91')?mobile:`91${mobile}`):'';
    const whatsNumber=whatsapp?(whatsapp.startsWith('91')?whatsapp:`91${whatsapp}`):'';
    const actionStyle='style="display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;text-decoration:none;padding:9px 12px;border-radius:8px;background:#079b88;color:#fff;font-weight:700;font-size:12px"';
    const neutralStyle='style="display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;text-decoration:none;padding:9px 12px;border-radius:8px;border:1px solid #bcd9d4;color:#087d70;background:#fff;font-weight:700;font-size:12px"';
    modal('Contact Support','Use your registered shop contact details or create a support request.',`<div class="account-section" style="padding-top:2px">${card('Registered email',email?safe(email):'Not registered',email?`<a ${actionStyle} target="_blank" rel="noopener" href="${to}">Email via Gmail</a>`:'')} ${card('Registered phone',callNumber?`+${safe(callNumber)}`:'Not registered',callNumber?`<a ${neutralStyle} href="tel:+${callNumber}">Call now</a>`:'')} ${card('WhatsApp support',whatsNumber?`+${safe(whatsNumber)}`:'Not registered',whatsNumber?`<a ${neutralStyle} target="_blank" rel="noopener" href="https://wa.me/${whatsNumber}">Open WhatsApp</a>`:'')} ${card('Support timing','Monday–Saturday, 9:00 AM – 6:00 PM IST','')}<div style="margin:18px 0 12px;padding-top:16px;border-top:1px solid #dce9e7"><strong style="color:#173f4b">Raise a ticket</strong><span style="display:block;margin-top:4px;color:#6d858d;font-size:13px">Our team can review your saved issue details.</span></div><label>Ticket subject *<input id="ticket-subject" placeholder="Example: Invoice print problem"></label><label>Problem details *<textarea id="ticket-details" rows="4" style="width:100%;margin-top:6px;padding:11px;border:1px solid #dce7e7;border-radius:8px;resize:vertical" placeholder="Describe the issue clearly"></textarea></label></div>`,'Raise a ticket');
    $('#modal-save').onclick=()=>{const subject=$('#ticket-subject').value.trim(),details=$('#ticket-details').value.trim();if(!subject||!details){notify('Enter ticket subject and problem details');return}const tickets=JSON.parse(localStorage.getItem('pragatiSupportTickets')||'[]');tickets.unshift({id:`TKT-${Date.now()}`,subject,details,status:'Open',createdAt:new Date().toLocaleString(),email,mobile:callNumber});localStorage.setItem('pragatiSupportTickets',JSON.stringify(tickets));$('#account-modal').classList.add('hidden');notify('Support ticket raised successfully')};
    $('#modal-cancel').textContent='Back to Help & Support';$('#modal-cancel').onclick=window.supportHome;
  };
  window.supportHome=function(){
    modal('Help & Support','Find answers, learn the software or contact support.',`<div class="account-section"><button id="open-help-centre" class="support-link">Help Centre <span style="float:right">→</span></button><button id="open-user-guide" class="support-link">User Guide <span style="float:right">→</span></button><button id="open-contact-support" class="support-link">12. Contact Support <span style="float:right">→</span></button><button id="open-about-software" class="support-link">About Medical Store Management System <span style="float:right">→</span></button></div>`,'');
    $('#open-help-centre').onclick=()=>typeof helpCentre==='function'&&helpCentre();
    $('#open-user-guide').onclick=()=>typeof userGuide==='function'&&userGuide();
    $('#open-contact-support').onclick=window.contactSupport;
    $('#open-about-software').onclick=()=>typeof aboutSoftware==='function'&&aboutSoftware();
  };
  const help=document.querySelector('#help-support');if(help)help.onclick=window.supportHome;
})();
