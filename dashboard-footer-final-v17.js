/* MSMS V18 - responsive account footer with separated Administrator, Shop Details and Licence & Business sections. */
(function(){
  function safe(v,fallback='Not provided'){
    const s=String(v??'').trim();
    return s || fallback;
  }
  function esc(v){
    return typeof escapeHtml==='function' ? escapeHtml(String(v??'')) : String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function has(v){ return String(v??'').trim()!==''; }
  function field(label,value){
    return `<div class="footer-field"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
  }
  function initials(name){
    const parts=String(name||'Administrator').trim().split(/\s+/).filter(Boolean);
    return (parts.slice(0,2).map(x=>x[0]).join('')||'A').toUpperCase();
  }
  window.renderAccountFooter=function(){
    const footer=document.querySelector('#account-footer');
    if(!footer || !window.currentUser) return;
    const u=window.currentUser;
    const name=safe(u.name,'Administrator');
    const photo=String(u.photo||'').trim();
    const avatar=photo && !/default-profile-avatar|ashwani-profile\.jpg/i.test(photo)
      ? `<img src="${esc(photo)}" alt="Profile photo">`
      : `<span class="footer-initials" aria-label="Profile photo not uploaded">${esc(initials(name))}</span>`;

    /* Keep the footer information semantically separated so mobile/tablet can stack
       complete sections instead of squeezing unrelated fields into one grid. */
    const shopFields=[
      ['Shop Name',u.shop],
      ['Owner / Proprietor',u.name],
      ['Shop Address',u.address],
      ['City',u.city],
      ['State',u.state],
      ['PIN Code',u.pin],
      ['Contact Number',u.mobile],
      ['Email',u.email],
      ['WhatsApp Number',u.whatsapp],
      ['Opening & Closing Time',u.hours],
      ['Weekly Holiday',u.holiday],
      ['Username',u.username]
    ].filter(([,v])=>has(v));

    const licenceFields=[
      ['Pharmacy Registration No.',u.pharmacyReg],
      ['Drug Licence No.',u.license],
      ['GSTIN',u.gstin],
      ['Pharmacist Name',u.pharmacist],
      ['Pharmacist Registration No.',u.pharmacistReg],
      ['Qualification',u.qualification],
      ['Licence Validity / Expiry',u.licenseExpiry]
    ].filter(([,v])=>has(v));

    footer.className='msms-site-footer detailed-account-footer';
    footer.innerHTML=`
      <div class="footer-section footer-admin-section">
        <strong class="footer-section-title">Administrator</strong>
        <div class="footer-admin-person">
          <div class="footer-avatar">${avatar}</div>
          <div class="footer-admin-name"><strong>${esc(name)}</strong><small>Administrator</small><button type="button" class="footer-upload-profile" onclick="completeProfile()">Upload profile image</button></div>
        </div>
      </div>

      <div class="footer-section footer-shop-section">
        <strong class="footer-section-title">Shop Details</strong>
        <div class="footer-fields-grid">
          ${shopFields.length ? shopFields.map(([label,value])=>field(label,value)).join('') : field('Shop Details','Complete your shop profile')}
        </div>
      </div>

      <div class="footer-section footer-licence-section">
        <strong class="footer-section-title">Licence &amp; Business</strong>
        <div class="footer-fields-grid">
          ${licenceFields.length ? licenceFields.map(([label,value])=>field(label,value)).join('') : field('Licence Details','Complete pharmacy and licence details')}
        </div>
      </div>

      <div class="footer-bottom">
        <span>© 2026 Medical Store Management System. All rights reserved.</span>
        <span>Version 1.0.0</span>
      </div>`;
  };

  /* Preserve the existing updateUserUI behaviour and only refresh the footer after it. */
  const baseUpdate=window.updateUserUI;
  if(typeof baseUpdate==='function'){
    window.updateUserUI=function(){
      baseUpdate();
      window.renderAccountFooter();
    };
  }

  document.addEventListener('DOMContentLoaded',()=>setTimeout(window.renderAccountFooter,80));
  setTimeout(window.renderAccountFooter,150);
})();
