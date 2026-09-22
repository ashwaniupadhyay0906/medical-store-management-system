/* MSMS FINAL EXACT ACCOUNT FOOTER */
(function(){
  function userSafe(){try{return currentUser;}catch(e){return window.currentUser||{};}}
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(String(v??'')):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const has=v=>String(v??'').trim()!=='';
  const val=(v,f='Not provided')=>has(v)?String(v):f;
  function initials(name){return (String(name||'Administrator').trim().split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('')||'A').toUpperCase();}
  function avatar(){
    const p=String(userSafe().photo||'').trim();
    if(p&&!/default-profile-avatar|ashwani-profile\.jpg/i.test(p))return `<img src="${esc(p)}" alt="Profile photo">`;
    return `<span class="footer-initials" aria-label="Profile image not uploaded">${esc(initials(userSafe().name))}</span>`;
  }
  function field(label,value){return `<div class="footer-field"><span>${esc(label)}</span><strong>${esc(val(value))}</strong></div>`;}
  function render(){
    const f=document.getElementById('account-footer'); if(!f)return;
    const u=userSafe();
    const loc=String(u.location||'').split(',').map(x=>x.trim());
    const city=u.city||loc[0]||'';
    const state=u.state||loc[1]||'';
    const pin=u.pin||loc[2]||'';
    const name=val(u.name,'Administrator');
    const shop=val(u.shop,'Pragati Medical Store');
    const shopFields=[
      ['Shop Name',shop],['Owner / Proprietor',u.name],['Shop Address',u.address],['City',city],['State',state],['PIN Code',pin],
      ['Contact Number',u.mobile],['Email',u.email],['WhatsApp Number',u.whatsapp],['Opening & Closing Time',u.hours],['Weekly Holiday',u.holiday],['Username',u.username],['Mobile Number',u.mobile],['Account Created',u.accountCreated]
    ];
    const licenceFields=[
      ['Pharmacy Registration No.',u.pharmacyReg],['Drug Licence No.',u.license],['GSTIN',u.gstin],['Registration Number',u.registrationNumber||u.pharmacyReg],
      ['Pharmacist Name',u.pharmacist],['Pharmacist Registration No.',u.pharmacistReg],['Qualification',u.qualification],['Licence Validity / Expiry',u.licenseExpiry]
    ];
    f.className='msms-site-footer detailed-account-footer';
    f.innerHTML=`
      <section class="footer-section footer-admin-section">
        <strong class="footer-section-title">Administrator</strong>
        <div class="footer-admin-person">
          <div class="footer-avatar">${avatar()}</div>
          <div class="footer-admin-name"><strong>${esc(name)}</strong><small>Administrator</small>
            <button class="footer-account-menu" type="button" aria-label="Manage account" title="Manage account" onclick="completeProfile()">⋮</button>
            <button class="footer-upload-profile" type="button" onclick="completeProfile()">Upload profile image</button>
          </div>
        </div>
      </section>
      <section class="footer-section footer-shop-section">
        <strong class="footer-section-title">Shop &amp; User Profile</strong>
        <div class="footer-fields-grid">${shopFields.map(([l,v])=>field(l,v)).join('')}</div>
      </section>
      <section class="footer-section footer-licence-section">
        <strong class="footer-section-title">Licence &amp; Business</strong>
        <div class="footer-fields-grid">${licenceFields.map(([l,v])=>field(l,v)).join('')}</div>
      </section>
      <div class="footer-bottom"><span>© 2026 Medical Store Management System. All rights reserved.</span><span>Version 1.0.0</span></div>`;
  }
  window.renderAccountFooter=render;
  const oldUpdate=window.updateUserUI;
  if(typeof oldUpdate==='function'&&!oldUpdate.__msmsExactFooter){
    const wrapped=function(){oldUpdate.apply(this,arguments);render();}; wrapped.__msmsExactFooter=true; window.updateUserUI=wrapped;
  }
  document.addEventListener('DOMContentLoaded',()=>setTimeout(render,50));
  setTimeout(render,100);
})();
