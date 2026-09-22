/* Shared display identity for the public page and signed-in workspace. */
(function(){
  const systemName='Medical Store Management System';
  const logoPath='assets/pragati-medical-logo.png';
  const home=document.querySelector('#public-home');
  const style=document.createElement('style');
  style.textContent=`
    .public-logo.management-brand{display:flex;align-items:center;gap:11px;font:800 20px/1.05 'Plus Jakarta Sans';color:#143d49}
    .public-logo.management-brand img{width:48px;height:48px;object-fit:cover;border-radius:14px;border:1px solid #cfe9e2;box-shadow:0 5px 14px rgba(10,91,79,.14);flex:none}
    .public-logo.management-brand span{display:block}.public-logo.management-brand small{display:block;margin-top:5px;color:#0a8b7a;font:800 8px 'DM Sans';letter-spacing:1.5px}
    .sidebar .logo>span:last-child{font-size:15px;line-height:1.12}.sidebar .logo>span:last-child small{line-height:1.25;max-width:150px}
    .public-contact.footer-enhanced{grid-template-columns:1.25fr 1.05fr .9fr;gap:34px;align-items:start}
    .public-footer-brand h3{display:flex;align-items:center;gap:10px;margin-bottom:9px}.public-footer-brand h3 img{width:42px;height:42px;object-fit:cover;border-radius:12px;background:#fff}.public-footer-brand h3 .footer-brand-copy{display:flex;flex-direction:column;align-items:center;text-align:center;line-height:1.12}.public-footer-brand h3 .footer-brand-copy b{font-weight:800}.public-footer-brand h3 .footer-brand-copy small{margin-top:4px;font:800 10px 'DM Sans';letter-spacing:1.15px;color:#65d8be}.public-footer-brand p{margin:0;color:#c3e7df;line-height:1.55}
    .footer-feature-note{margin-top:14px;color:#a5d9ce;font-size:12px;font-weight:700}.footer-feature-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 12px;margin-top:14px}.footer-feature-list span{color:#e5fbf5;font-size:12px;line-height:1.3;padding:4px 6px;border-radius:7px;transition:transform .18s ease,background .18s ease,color .18s ease;cursor:default}.footer-feature-list span:hover{background:rgba(101,216,190,.18);color:#fff;transform:translateX(3px)}.footer-feature-list span::before{content:'•';color:#57ddbc;font-weight:900;margin-right:6px}
    .footer-creator{border-left:1px solid rgba(177,230,220,.28);padding-left:27px}.footer-creator strong{display:block;color:#fff;font-size:17px;margin-bottom:10px}.footer-creator p{margin:0;color:#c4e8e0;font-size:14px;line-height:1.42}.footer-creator p b,.footer-creator p span,.footer-creator p a{display:block}.footer-creator p b{color:#65e0c3;font-size:15px;margin-bottom:3px}.footer-creator p span{margin:0}.footer-creator a{color:#d9fff5;text-decoration:none;font-weight:700;margin-top:3px}.footer-creator a:hover{text-decoration:underline}.creator-photo{width:82px;height:82px;display:block;margin-top:14px;object-fit:cover;object-position:center;border-radius:50%;border:3px solid #65d8be;box-shadow:0 7px 18px rgba(0,0,0,.3)}.footer-version{display:inline-block;margin-top:14px;padding:4px 9px;border-radius:999px;background:rgba(99,220,191,.13);border:1px solid rgba(99,220,191,.35);color:#bff5e8;font-size:11px;font-weight:800;letter-spacing:.45px;transition:transform .18s ease,background .18s ease,box-shadow .18s ease;cursor:default}.footer-version:hover{transform:translateY(-2px);background:rgba(99,220,191,.25);box-shadow:0 6px 14px rgba(0,0,0,.18)}
    .auth-brand-home{display:inline-flex;align-items:center;gap:7px;margin-top:15px;padding:9px 12px;border:1px solid rgba(255,255,255,.45);border-radius:9px;background:rgba(255,255,255,.12);color:#fff;font:700 12px 'DM Sans',sans-serif;cursor:pointer}.auth-brand-home:hover{background:rgba(255,255,255,.22)}
    .footer-access-title{display:block;color:#fff;font-weight:800;font-size:17px;margin-bottom:10px}.footer-access-copy{margin:0;color:#c4e8e0;line-height:1.6;font-size:14px}
    .public-page{background:radial-gradient(circle at 88% 8%,#d9f7ef 0,transparent 29%),#f7fbfa}.public-nav{backdrop-filter:blur(10px);box-shadow:0 8px 25px rgba(16,72,75,.04)}.public-hero{position:relative}.public-hero::before{content:'';position:absolute;right:3%;top:8%;width:270px;height:270px;border-radius:50%;background:radial-gradient(circle,#bdf0df,transparent 68%);z-index:0}.public-hero>div{position:relative;z-index:1}.public-hello{letter-spacing:.1px}.public-kicker{display:inline-flex;align-items:center;gap:7px;padding:7px 10px;border-radius:999px;background:#e4f8f1}.public-kicker::before{content:'✦';font-size:11px}.public-hero h1{letter-spacing:-1.8px}.public-hero p{font-size:17px}.public-preview{position:relative;overflow:hidden;border-color:#cde8e1}.public-preview::after{content:'';position:absolute;right:-52px;bottom:-52px;width:160px;height:160px;border-radius:50%;background:#d9f6ed;z-index:0}.public-preview>*{position:relative;z-index:1}.preview-stats div{background:linear-gradient(145deg,#fff,#f0fbf7);transition:transform .2s ease,box-shadow .2s ease}.preview-stats div:hover{transform:translateY(-3px);box-shadow:0 10px 22px rgba(9,111,95,.1)}.public-card{transition:transform .22s ease,box-shadow .22s ease,border-color .22s ease}.public-card:hover{transform:translateY(-5px);border-color:#86d7c5;box-shadow:0 15px 28px rgba(10,89,79,.1)}.feature-grid .public-card b{color:#0c605b}.public-trust-strip{max-width:1120px;margin:-12px auto 10px;padding:0 7%;display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.public-trust-strip span{display:flex;align-items:center;justify-content:center;min-height:52px;border:1px solid #d7ebe5;border-radius:13px;background:rgba(255,255,255,.82);font-size:12px;font-weight:800;color:#235762;box-shadow:0 8px 16px rgba(20,72,75,.05)}.public-trust-strip span::before{content:'✓';display:grid;place-items:center;width:19px;height:19px;margin-right:7px;border-radius:50%;background:#dcf5ec;color:#078871;font-size:12px}.public-footer{letter-spacing:.1px}
    @media(max-width:900px){.public-contact.footer-enhanced{grid-template-columns:1fr 1fr}.footer-access{grid-column:1/-1}.footer-creator{border-left:0;padding-left:0}}
    @media(max-width:800px){.public-trust-strip{grid-template-columns:repeat(2,1fr);margin:0 auto;padding:0 6%}.public-trust-strip span{justify-content:flex-start;padding:0 12px}}
    @media(max-width:620px){
  .public-contact.footer-enhanced{
    grid-template-columns:1fr 1fr;
    gap:18px 16px;
    padding:26px 18px 24px;
    align-items:start;
  }
  .public-footer-brand{
    grid-column:1 / -1;
    min-width:0;
  }
  .public-footer-brand h3{
    margin-bottom:7px;
    gap:9px;
  }
  .public-footer-brand h3 img{
    width:38px;
    height:38px;
    border-radius:10px;
  }
  .public-footer-brand h3 .footer-brand-copy b{
    font-size:15px;
  }
  .public-footer-brand h3 .footer-brand-copy small{
    font-size:7px;
    letter-spacing:1px;
  }
  .footer-feature-list{
    grid-template-columns:repeat(3,minmax(0,1fr));
    gap:4px 7px;
    margin-top:10px;
  }
  .footer-feature-list span{
    padding:3px 3px;
    font-size:9.5px;
    line-height:1.25;
    white-space:nowrap;
  }
  .footer-feature-list span::before{
    margin-right:3px;
  }
  .footer-feature-note{
    margin-top:9px;
    font-size:10px;
    line-height:1.4;
  }
  .footer-creator{
    min-width:0;
    border-left:0;
    border-top:1px solid rgba(177,230,220,.28);
    padding:16px 0 0;
  }
  .footer-creator strong,
  .footer-access-title{
    font-size:13px;
    margin-bottom:7px;
  }
  .footer-creator p,
  .footer-access-copy{
    font-size:10.5px;
    line-height:1.5;
    overflow-wrap:anywhere;
  }
  .footer-creator p b{
    font-size:11px;
  }
  .creator-photo{
    width:56px;
    height:56px;
    margin-top:10px;
    border-width:2px;
  }
  .footer-version{
    margin-top:8px;
    padding:3px 7px;
    font-size:9px;
  }
  .footer-access{
    min-width:0;
    border-top:1px solid rgba(177,230,220,.28);
    padding-top:16px;
  }
  .public-trust-strip{
    grid-template-columns:1fr 1fr;
    gap:8px;
    padding:0 18px;
  }
  .public-trust-strip span{
    min-height:44px;
    padding:7px 9px;
    font-size:9.5px;
    line-height:1.3;
  }
}

@media(max-width:420px){
  .public-contact.footer-enhanced{
    grid-template-columns:1fr;
    gap:15px;
    padding:23px 14px 21px;
  }
  .public-footer-brand,
  .footer-creator,
  .footer-access{
    grid-column:1;
  }
  .footer-feature-list{
    grid-template-columns:repeat(2,minmax(0,1fr));
    gap:5px 8px;
  }
  .footer-feature-list span{
    font-size:10px;
  }
  .footer-creator,
  .footer-access{
    padding-top:13px;
  }
  .public-trust-strip{
    grid-template-columns:1fr;
    padding:0 14px;
  }
}
    @media(max-width:800px){.public-logo.management-brand{font-size:16px}.public-logo.management-brand img{width:40px;height:40px}}
  `;
  document.head.append(style);

  function publicBrand(){
    if(!home)return;
    const logo=home.querySelector('.public-logo');
    if(logo){
      logo.classList.add('management-brand');
      logo.innerHTML=`<img src="${logoPath}" alt="PMS logo"><span>${systemName}<small>SMART PHARMACY MANAGEMENT</small></span>`;
    }
    const welcome=home.querySelector('.public-hero h1 span');if(welcome)welcome.textContent=systemName;
    const preview=home.querySelector('.public-preview h3');if(preview)preview.textContent=systemName;
    const hello=home.querySelector('.public-hello');if(hello)hello.textContent='One secure workspace for your pharmacy';
    const heroCopy=home.querySelector('.public-hero h1 + p');if(heroCopy)heroCopy.textContent='Create professional invoices, keep batch-wise medicine stock accurate, manage purchases and returns, track customer dues and review your business from one simple workspace.';
    const features=home.querySelector('.feature-grid');
    if(features)features.innerHTML=`<article class="public-card"><b>Sales & Billing</b><p>Create multi-medicine invoices, calculate discount and GST automatically, manage cash, UPI, card or credit payments, and print or download bills.</p></article><article class="public-card"><b>Medicine & Inventory</b><p>Maintain medicine name, batch, expiry, unit, packaging, category, rate and stock quantity with low-stock and expiry alerts.</p></article><article class="public-card"><b>Purchases & Returns</b><p>Create purchase orders, receive stock, record supplier payments and process sales or purchase returns while keeping quantities correct.</p></article><article class="public-card"><b>Customers & Suppliers</b><p>Save reusable customer and supplier profiles, search records quickly, track balances and use stored details in every new sale or purchase.</p></article><article class="public-card"><b>Reports, Dues & Export</b><p>Review sales, returns, expenses, income, profit and pending dues. Export records and keep invoices available for later viewing or printing.</p></article><article class="public-card"><b>Business Settings & Security</b><p>Manage shop details, tax defaults, invoice prefixes, password recovery, document verification, notifications and secure account access.</p></article>`;
    const securityCards=home.querySelector('.security-grid');
    if(securityCards){const passwordCard=securityCards.children[1],third=securityCards.lastElementChild;if(passwordCard)passwordCard.innerHTML='<b>Password validation</b><p>Create password and confirm password must match before your account or password change is saved securely.</p>';if(third)third.innerHTML='<b>Data and account privacy</b><p>Your pharmacy workspace stays linked to the registered account, with protected password recovery and profile-based records.</p>';}
    if(!home.querySelector('.public-trust-strip')){const hero=home.querySelector('.public-hero');if(hero)hero.insertAdjacentHTML('afterend','<div class="public-trust-strip"><span>Multi-medicine billing</span><span>Batch & expiry tracking</span><span>UPI-ready payment records</span><span>Print-ready professional invoices</span></div>');}
    const contact=home.querySelector('.public-contact');
    if(contact){
      const staticOptions=['Dashboard','Sales & Billing','Purchases','Returns','Sold Items','Medicines','Inventory','Customers','Suppliers','Expenses & Income','Sales Dues','Purchase Dues','Reports','Trash'];
      contact.classList.add('footer-enhanced');
      contact.innerHTML=`<div class="public-footer-brand"><h3><img src="${logoPath}" alt="MSMS logo"><span class="footer-brand-copy"><b>${systemName}</b><small>SMART PHARMACY MANAGEMENT</small></span></h3><div class="footer-feature-list">${staticOptions.map(option=>`<span>${option}</span>`).join('')}</div><div class="footer-feature-note">These options are available after secure login.</div></div><div class="footer-creator"><strong>Developed By</strong><p><b>Ashwani Upadhyay (MCA)</b><span>Contact no: +91 8881470574</span><a href="https://mail.google.com/mail/?view=cm&fs=1&to=ashwaniupadhyay1020@gmail.com&su=Medical%20Store%20Management%20System%20Enquiry" target="_blank" rel="noopener">ashwaniupadhyay1020@gmail.com</a></p><img class="creator-photo" src="assets/ashwani-profile.jpg" alt="Ashwani Upadhyay"><span class="footer-version">Version 1.0.0</span></div><div class="footer-access"><span class="footer-access-title">Secure pharmacy workspace</span><p class="footer-access-copy">A complete pharmacy operations workspace for secure billing, stock monitoring, supplier purchases, customer records, returns, dues and reports. Registered users can safely access their saved shop data after login.</p></div>`;
    }
    const footer=home.querySelector('.public-footer');if(footer)footer.textContent=`© 2026 ${systemName} · Pharmacy management workspace`;
  }

  function workspaceBrand(){
    const label=document.querySelector('.sidebar .logo>span:last-child');
    const labelMarkup='Medical Store Management <b>System</b><small>SMART PHARMACY MANAGEMENT</small>';
    if(label&&label.innerHTML!==labelMarkup)label.innerHTML=labelMarkup;
    const title=document.querySelector('#page-title');
    if(title&&typeof currentUser!=='undefined'&&currentUser?.name){
      const shopName=String(currentUser.shop||systemName).trim()||systemName;
      if(title.dataset.mssWelcome==='ready'&&title.querySelector('.store-welcome')?.textContent===`Welcome to ${shopName}`)return;
      const greeting=document.createElement('span');
      greeting.textContent=`${typeof timeGreeting==='function'?timeGreeting():'Welcome'}, ${currentUser.name} 👋`;
      const welcome=document.createElement('span');
      welcome.className='store-welcome';
      welcome.textContent=`Welcome to ${shopName}`;
      title.className='has-store-welcome';
      title.dataset.mssWelcome='ready';
      title.replaceChildren(greeting,welcome);
    }
  }

  function authBrand(){
    document.querySelectorAll('.auth-art .brand,.mobile-brand').forEach(root=>{
      const className=root.classList.contains('mobile-brand')?'mobile-brand-logo':'auth-brand-logo';
      root.innerHTML=`<img class="${className}" src="${logoPath}" alt="MSS logo"><span>${systemName}</span>`;
    });
    const createPassword=document.querySelector('#create-password');
    if(createPassword&&createPassword.parentElement.firstChild)createPassword.parentElement.firstChild.nodeValue='Create password';
    const art=document.querySelector('.auth-art');
    if(art){
      // Create Account already has its dedicated Home button. Remove any
      // legacy/injected Home button so two buttons can never overlap.
      if(art.querySelector('.create-home')){
        art.querySelectorAll('.auth-brand-home').forEach(button=>button.remove());
      }else if(!art.querySelector('.auth-brand-home')){
        const homeButton=document.createElement('button');
        homeButton.type='button';homeButton.className='auth-brand-home';homeButton.innerHTML='⌂ <span>Home</span>';
        homeButton.onclick=()=>window.showPublicHome?.();
        art.querySelector('.brand')?.insertAdjacentElement('afterend',homeButton);
      }
    }
  }

  const previousStart=window.startApp;
  if(typeof previousStart==='function')window.startApp=function(name){const result=previousStart(name);publicBrand();workspaceBrand();authBrand();return result};
  const previousUpdate=window.updateUserUI;
  if(typeof previousUpdate==='function')window.updateUserUI=function(){const result=previousUpdate();workspaceBrand();return result};
  const previousOpen=window.openPage;
  if(typeof previousOpen==='function')window.openPage=function(page){const result=previousOpen(page);if(page==='dashboard')workspaceBrand();return result};
  const previousRender=window.render;
  if(typeof previousRender==='function')window.render=function(page){const result=previousRender(page);setTimeout(workspaceBrand,0);return result};
  document.querySelector('#nav')?.addEventListener('click',()=>setTimeout(workspaceBrand,0));
  const title=document.querySelector('#page-title');
  /* Title changes are handled by render/navigation hooks. */
  /* Do not observe the entire application body: branding is applied on render/navigation. */
  document.addEventListener('click',()=>setTimeout(workspaceBrand,0),true);
  window.aboutPragati=function(){
    const updated='06-08-2026, 11:45 PM';
    modal('मेडिकल स्टोर मैनेजमेंट सिस्टम के बारे में','फार्मेसी बिलिंग और स्टॉक मैनेजमेंट सॉफ्टवेयर।',`<div class="account-section"><p style="line-height:1.75">मेडिकल स्टोर मैनेजमेंट सिस्टम एक प्रोफेशनल फार्मेसी मैनेजमेंट सॉफ्टवेयर है। इसमें बिलिंग, इन्वेंटरी, परचेज ऑर्डर, ग्राहक और सप्लायर रिकॉर्ड, UPI भुगतान QR, सेल्स व परचेज रिटर्न, बकाया भुगतान, रिपोर्ट और स्टॉक अलर्ट उपलब्ध हैं।</p><div class="option-row"><span><strong>सॉफ्टवेयर संस्करण</strong></span><span>1.0.0</span></div><div class="option-row"><span><strong>डेवलपर का नाम</strong></span><span>Ashwani Upadhyay</span></div><div class="option-row"><span><strong>अंतिम अपडेट</strong></span><span>${updated}</span></div><div class="option-row"><span><strong>लाइसेंस विवरण</strong><small>सिंगल-स्टोर एडमिनिस्ट्रेटर लाइसेंस</small></span><span>सक्रिय</span></div><button id="check-software-update" class="secondary" style="margin-top:14px">अपडेट जांचें</button></div>`,'वापस');
    $('#modal-save').onclick=window.supportHome;$('#check-software-update').onclick=()=>notify('आप सॉफ्टवेयर के नवीनतम संस्करण 1.0 का उपयोग कर रहे हैं');
  };
  window.aboutPragati=function(){
    const updated='06-08-2026, 11:45 PM';
    modal('About Medical Store Management System','फार्मेसी बिलिंग और स्टॉक मैनेजमेंट सॉफ्टवेयर।',`<div class="account-section"><p style="line-height:1.75">Medical Store Management System एक प्रोफेशनल फार्मेसी मैनेजमेंट सॉफ्टवेयर है। इसमें बिलिंग, इन्वेंटरी, परचेज ऑर्डर, ग्राहक और सप्लायर रिकॉर्ड, UPI पेमेंट QR, सेल्स और परचेज रिटर्न, बकाया भुगतान, रिपोर्ट और स्टॉक अलर्ट की सुविधाएँ उपलब्ध हैं।</p><div class="option-row"><span><strong>Software version</strong></span><span>1.0.0</span></div><div class="option-row"><span><strong>Developer name</strong></span><span>Ashwani Upadhyay</span></div><div class="option-row"><span><strong>Last update</strong></span><span>${updated}</span></div><div class="option-row"><span><strong>License details</strong><small>Single-store administrator licence</small></span><span>Active</span></div><button id="check-software-update" class="secondary" style="margin-top:14px">Check for updates</button></div>`,'Back');
    $('#modal-save').onclick=window.supportHome;$('#check-software-update').onclick=()=>notify('You are using the latest version 1.0');
  };
  document.title=systemName;
  publicBrand();workspaceBrand();authBrand();
})();
