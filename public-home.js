function resetCreateAccountForm(){
  const form=document.querySelector('#create-form');
  if(!form)return;
  const clear=()=>{
    ['#create-store-name','#owner-name','#create-email','#create-password','#confirm-password','#security-answer'].forEach(selector=>{
      const field=document.querySelector(selector);
      if(field){field.value='';field.setCustomValidity?.('');}
    });
    const question=document.querySelector('#security-question');
    if(question)question.value='';
    const email=document.querySelector('#create-email');
    if(email)email.dataset.verified='';
    const verificationState=document.querySelector('#email-verification-state');
    if(verificationState){verificationState.textContent='Not verified';verificationState.classList.remove('is-verified');}
    const verifyButton=document.querySelector('#verify-email-button');
    if(verifyButton){verifyButton.textContent='Verify email';verifyButton.disabled=false;verifyButton.classList.remove('verified');}
    const error=document.querySelector('#create-error');
    if(error){error.textContent='';error.classList.add('hidden');}
    const passwordHelp=document.querySelector('#create-password-help');
    if(passwordHelp){passwordHelp.textContent='Use 8+ characters with one capital letter, one small letter, one number and one symbol.';passwordHelp.style.color='';}
  };
  clear();
  // Some browsers restore/autofill form values asynchronously after navigation.
  // Clear once more after the browser has completed that pass.
  requestAnimationFrame(clear);
  setTimeout(clear,250);
}

function showPublicAuth(mode){
  document.querySelector('#public-home').classList.add('hidden');
  const auth=document.querySelector('#auth');
  auth.classList.remove('hidden');
  auth.classList.toggle('create-mode',mode==='create');
  document.querySelector('#login-form').classList.toggle('hidden',mode==='create');
  document.querySelector('#create-form').classList.toggle('hidden',mode!=='create');
  document.querySelector('#create-menu-panel')?.classList.add('hidden');
  if(mode==='create')resetCreateAccountForm();
}
function showPublicHome(){
  document.querySelector('#auth').classList.add('hidden');
  document.querySelector('#public-home').classList.remove('hidden');
  window.scrollTo({top:0,behavior:'smooth'});
}

const publicHome=document.querySelector('#public-home');
publicHome.innerHTML=`
  <style>
    .public-page{font-family:'DM Sans',sans-serif;color:#153946;background:#f7fbfa}.public-nav{height:82px;padding:0 7%;display:flex;align-items:center;justify-content:space-between;background:#fff;border-bottom:1px solid #e1eded;position:sticky;top:0;z-index:2}.public-logo{font:700 20px 'Plus Jakarta Sans'}.public-logo small{display:block;font:700 8px 'DM Sans';letter-spacing:1.5px;color:#6d8992;margin-top:4px}.public-nav nav{display:flex;gap:30px}.public-nav a{color:#52717b;text-decoration:none;font-size:13px;font-weight:700}.public-actions{display:flex;gap:10px}.public-page button{cursor:pointer;font:700 13px 'DM Sans';border-radius:8px;padding:12px 17px}.public-secondary{background:#fff;border:1px solid #d4e4e3;color:#41616a}.public-primary{border:0;background:#0a9a85;color:#fff;box-shadow:0 8px 18px #0a9a8530}.public-hero{padding:82px 7% 68px;display:grid;grid-template-columns:1.05fr .95fr;gap:68px;align-items:center;max-width:1400px;margin:auto}.public-kicker{font-size:11px;letter-spacing:1.6px;font-weight:800;color:#009b83}.public-hero h1{font:800 54px/1.1 'Plus Jakarta Sans';margin:15px 0;color:#173f4b}.public-hero h1 span{color:#0a9a85}.public-hero p{font-size:18px;line-height:1.7;color:#718c96;max-width:560px}.public-hello{margin:0;color:#0a9a85!important;font:700 16px 'Plus Jakarta Sans'}.public-points{display:flex;gap:18px;flex-wrap:wrap;margin-top:28px;color:#54727a;font-size:12px;font-weight:700}.public-preview{padding:21px;border:1px solid #dbeae8;border-radius:22px;background:#fff;box-shadow:0 22px 55px #0c3d4812}.public-preview h3{margin:0 0 18px}.preview-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.preview-stats div,.preview-panel{border:1px solid #e1eeee;border-radius:10px;padding:14px}.preview-stats span,.preview-panel p{display:block;color:#78929a;font-size:10px;margin:0}.preview-stats strong{display:block;font:700 20px 'Plus Jakarta Sans';margin-top:8px}.preview-bottom{display:grid;grid-template-columns:1.6fr 1fr;gap:10px;margin-top:10px}.preview-chart{height:154px;background:linear-gradient(to top,#e5f7f2 25%,transparent 25%);border-radius:7px}.public-section{padding:74px 7%;max-width:1400px;margin:auto}.public-section.light{max-width:none;background:#eff9f6}.section-heading{text-align:center;max-width:720px;margin:0 auto 34px}.section-heading h2{font:800 34px 'Plus Jakarta Sans';margin:10px 0}.section-heading p{color:#66838c;line-height:1.6}.feature-grid,.step-grid,.security-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}.public-card{background:#fff;border:1px solid #dfecea;border-radius:14px;padding:23px}.public-card b{display:block;margin:12px 0 8px;font-size:16px}.public-card p{color:#728c95;font-size:13px;line-height:1.6;margin:0}.public-number{color:#0a9a85;font-weight:800}.public-contact{background:#173f4b;color:#d7efea;padding:34px 7%;display:grid;grid-template-columns:2fr 1fr 1fr;gap:28px}.public-contact h3{font:700 19px 'Plus Jakarta Sans';color:#fff;margin:0 0 9px}.public-contact p,.public-contact a{color:#b6d8d1;display:block;font-size:13px;line-height:1.7;margin:0;text-decoration:none}.public-footer{padding:16px 7%;background:#11323c;color:#a9ccc5;font-size:12px;text-align:center}@media(max-width:800px){
  .public-nav{
    height:auto;
    min-height:68px;
    padding:12px 18px;
    gap:10px;
    align-items:center;
  }
  .public-nav nav{display:none}
  .public-menu-toggle{display:inline-flex !important;align-items:center;justify-content:center}
  .public-nav nav.mobile-open{
    display:flex;
    position:absolute;
    top:68px;
    left:10px;
    right:10px;
    z-index:20;
    flex-direction:column;
    gap:8px;
    padding:12px;
    border:1px solid #dfecea;
    border-radius:12px;
    background:#fff;
    box-shadow:0 12px 30px rgba(16,62,75,.12);
  }
  .public-nav nav.mobile-open a{padding:8px 10px}
  .public-logo{
    min-width:0;
    max-width:48%;
    font-size:15px;
    line-height:1.2;
  }
  .public-logo small{
    font-size:6.5px;
    letter-spacing:1px;
    white-space:normal;
  }
  .public-actions{
    flex:0 0 auto;
    gap:6px;
  }
  .public-actions button{
    min-height:40px;
    padding:9px 10px;
    font-size:10px;
    white-space:nowrap;
  }
  .public-menu-toggle{
    display:none;
    min-width:40px !important;
    padding:9px 8px !important;
    font-size:17px !important;
    line-height:1 !important;
  }
  .public-hero{
    display:flex;
    flex-direction:column;
    align-items:stretch;
    gap:30px;
    padding:44px 18px 48px;
  }
  .public-hero>div{
    min-width:0;
    width:100%;
  }
  .public-hero h1{
    font-size:clamp(32px,9.5vw,42px);
    line-height:1.12;
    margin:14px 0;
  }
  .public-hero p{
    font-size:15px;
    line-height:1.65;
  }
  .public-hero>div:first-child .public-actions{
    display:grid;
    grid-template-columns:1fr;
    gap:9px;
    width:100%;
    margin-top:18px;
  }
  .public-hero>div:first-child .public-actions button{
    width:100%;
  }
  .public-points{
    display:grid;
    grid-template-columns:1fr 1fr;
    gap:9px 12px;
    margin-top:20px;
    font-size:10px;
  }
  .public-preview{
    width:100%;
    padding:16px;
    border-radius:16px;
  }
  .public-preview h3{
    font-size:15px;
    margin-bottom:13px;
  }
  .preview-stats{
    grid-template-columns:repeat(3,minmax(0,1fr));
    gap:7px;
  }
  .preview-stats div{
    min-width:0;
    padding:10px 7px;
  }
  .preview-stats span{
    font-size:8px;
    line-height:1.25;
  }
  .preview-stats strong{
    font-size:14px;
    margin-top:6px;
    white-space:nowrap;
  }
  .preview-bottom{
    grid-template-columns:1fr;
    gap:8px;
  }
  .preview-chart{height:110px}
  .public-section{
    padding:50px 18px;
  }
  .section-heading{
    margin-bottom:25px;
  }
  .section-heading h2{
    font-size:clamp(27px,7.5vw,35px);
    line-height:1.2;
  }
  .section-heading p{
    font-size:14px;
  }
  /* Phone / iPhone compact layout */
  .feature-grid{
    grid-template-columns:repeat(2,minmax(0,1fr));
    gap:8px;
  }
  .step-grid{
    grid-template-columns:repeat(4,minmax(0,1fr));
    gap:6px;
  }
  .security-grid{
    grid-template-columns:repeat(3,minmax(0,1fr));
    gap:7px;
  }
  .public-card{
    min-width:0;
    padding:13px 10px;
    border-radius:11px;
  }
  .feature-grid .public-card{
    min-height:112px;
  }
  .step-grid .public-card{
    min-height:155px;
    padding:10px 7px;
    text-align:center;
    display:flex;
    flex-direction:column;
    align-items:center;
  }
  .security-grid .public-card{
    min-height:118px;
    padding:12px 8px;
  }
  .public-card b{
    font-size:11px;
    line-height:1.28;
    margin:7px 0 5px;
    overflow-wrap:anywhere;
  }
  .public-card p{
    font-size:9px;
    line-height:1.45;
    overflow-wrap:anywhere;
  }
  .step-grid .public-number{
    font-size:10px;
  }
  .step-grid .public-card b{
    font-size:9.5px;
  }
  .step-grid .public-card p{
    font-size:8.5px;
  }
  .security-grid .public-card b{
    font-size:9.5px;
  }
  .security-grid .public-card p{
    font-size:8.5px;
  }
  .public-contact{
    grid-template-columns:1fr 1fr;
    gap:16px;
    padding:26px 18px 22px;
  }
  .public-contact > :first-child{
    grid-column:1 / -1;
  }
  .public-footer{
    padding:15px 18px;
    font-size:10px;
    line-height:1.5;
  }
}
@media(max-width:380px){
  .public-nav{padding-left:12px;padding-right:12px}
  .public-logo{font-size:13px}
  .public-actions{gap:5px}
  .public-actions button{padding:8px 7px;font-size:9px}
  .public-hero{padding-left:14px;padding-right:14px}
  .public-section{padding-left:12px;padding-right:12px}
  .public-hero h1{font-size:30px}
  .public-points{grid-template-columns:1fr 1fr}
  .feature-grid{gap:6px}
  .feature-grid .public-card{min-height:108px;padding:11px 8px}
  .step-grid{gap:4px}
  .step-grid .public-card{min-height:145px;padding:9px 5px}
  .step-grid .public-card b{font-size:8.7px}
  .step-grid .public-card p{font-size:7.7px}
  .security-grid{gap:5px}
  .security-grid .public-card{padding:10px 6px;min-height:108px}
  .security-grid .public-card b{font-size:8.7px}
  .security-grid .public-card p{font-size:7.7px}
  .public-contact{grid-template-columns:1fr 1fr;padding-left:14px;padding-right:14px}
}
  </style>
  <div class="public-page">
    <header class="public-nav"><div class="public-logo">✚ Pragati Medical Store<small>SMART PHARMACY MANAGEMENT</small></div><nav><a href="#features">Features</a><a href="#how-it-works">How it works</a><a href="#security">Security</a></nav><div class="public-actions"><button class="public-secondary" onclick="showPublicAuth('login')">Log in</button><button class="public-primary" onclick="showPublicAuth('create')">Create account</button></div></header>
    <main><section class="public-hero"><div><p class="public-hello">Hello Greek</p><span class="public-kicker">SMART PHARMACY MANAGEMENT</span><h1>Welcome to <span>Pragati Medical Store</span></h1><p>All your medicine here available. Manage billing, medicines, stock, suppliers and daily pharmacy work in one easy place.</p><div class="public-actions"><button class="public-primary" onclick="showPublicAuth('create')">Create your account →</button><button class="public-secondary" onclick="showPublicAuth('login')">Already have an account? Log in</button></div><div class="public-points"><span>✓ Fast POS billing</span><span>✓ Batch & expiry tracking</span><span>✓ Real-time stock</span><span>✓ Business reports</span></div></div><div class="public-preview"><h3>Pragati Medical Store</h3><div class="preview-stats"><div><span>Today's Sales</span><strong>₹24,580</strong></div><div><span>Today's Bills</span><strong>126</strong></div><div><span>Stock Value</span><strong>₹4.82L</strong></div></div><div class="preview-bottom"><div class="preview-panel"><b>Sales overview</b><div class="preview-chart"></div></div><div class="preview-panel"><b>Stock alerts</b><p>Azithral 500<br><br>Becozinc Tablet<br><br>Calpol 650</p></div></div></div></section>
    <section id="features" class="public-section"><div class="section-heading"><span class="public-kicker">EVERYTHING IN ONE PLACE</span><h2>All the features your store needs</h2><p>Preview the complete workspace before signing in. Features unlock once you create an account or log in.</p></div><div class="feature-grid"><article class="public-card"><b>Sales & Billing</b><p>Create invoices, handle payments and keep transaction records.</p></article><article class="public-card"><b>Medicines & Inventory</b><p>Track batches, expiry dates, stock levels, pricing, GST and racks.</p></article><article class="public-card"><b>Purchases & Returns</b><p>Manage purchase orders, inward stock, sales and purchase returns.</p></article><article class="public-card"><b>Customers & Suppliers</b><p>Keep customer history and supplier balances organized.</p></article><article class="public-card"><b>Reports & Expenses</b><p>Review sales, profit, purchases, expenses and reports.</p></article><article class="public-card"><b>Settings & Security</b><p>Control business details, passwords, alerts, documents and sessions.</p></article></div></section>
    <section id="how-it-works" class="public-section light"><div class="section-heading"><span class="public-kicker">SIMPLE WORKFLOW</span><h2>How it works</h2><p>Get started in four simple steps.</p></div><div class="step-grid"><article class="public-card"><span class="public-number">01</span><b>Create account or log in</b><p>Use the buttons at the top to securely open your pharmacy workspace.</p></article><article class="public-card"><span class="public-number">02</span><b>Complete your profile</b><p>Add shop, owner, pharmacist and business details from the profile area.</p></article><article class="public-card"><span class="public-number">03</span><b>Manage your store</b><p>Use billing, inventory, customers, purchases and reports after login.</p></article><article class="public-card"><span class="public-number">04</span><b>Stay in control</b><p>Secure data, real-time reports and clear business insights.</p></article></div></section>
    <section id="security" class="public-section"><div class="section-heading"><span class="public-kicker">SECURITY & CONTROL</span><h2>Your store data stays protected</h2><p>Dashboard actions remain locked until you log in. Password confirmation and account details help protect access.</p></div><div class="security-grid"><article class="public-card"><b>Protected access</b><p>Only registered users can open and use the pharmacy management features.</p></article><article class="public-card"><b>Password validation</b><p>New and confirm passwords must match before an account or password change is saved.</p></article><article class="public-card"><b>Store address</b><p>Pragati Medical Store<br>Ishopur, Mahapur, Ghazipur<br>Uttar Pradesh</p></article></div></section></main>
    <section class="public-contact"><div><h3>Pragati Medical Store</h3><p>Ishopur, Mahapur, Ghazipur, Uttar Pradesh</p></div><div><h3>Website created by</h3><p>Ashwani Upadhyay</p><a href="tel:8881470574">8881470574</a></div><div><h3>Email</h3><a href="mailto:ashwaniupadhyay1020@gmail.com">ashwaniupadhyay1020@gmail.com</a></div></section><footer class="public-footer">© 2026 Pragati Medical Store · Pharmacy management workspace</footer>
  </div>`;

const originalOpenPage=openPage;
openPage=function(page){originalOpenPage(page);if(page==='dashboard'&&currentUser&&currentUser.name){$('#page-title').textContent=`${timeGreeting()}, ${currentUser.name} 👋`}};
