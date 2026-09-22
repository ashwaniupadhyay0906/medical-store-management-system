(() => {
  const get = id => document.getElementById(id);
  const showMessage = message => {
    let alert = get('auth-top-alert');
    if (!alert) {
      alert = document.createElement('div');
      alert.id = 'auth-top-alert';
      alert.setAttribute('role', 'status');
      document.body.appendChild(alert);
    }
    alert.textContent = message;
    alert.classList.add('visible');
    clearTimeout(window.authTopAlertTimer);
    window.authTopAlertTimer = setTimeout(() => alert.classList.remove('visible'), 4200);
  };
  const displayName = {google: 'Google', apple: 'Apple', microsoft: 'Microsoft', phone: 'Phone'};

  function addLoginOptions() {
    const login = get('login-form');
    if (!login || get('identity-options')) return;
    const options = document.createElement('section');
    options.id = 'identity-options';
    options.className = 'identity-options';
    options.innerHTML = '<div class="identity-divider"><span>OR CONTINUE WITH</span></div><button type="button" class="identity-button" data-provider="google"><b>G</b> Continue with Google</button><button type="button" class="identity-button" data-provider="apple"><b>●</b> Continue with Apple</button><button type="button" class="identity-button" data-provider="microsoft"><b>⊞</b> Continue with Microsoft</button><button type="button" class="identity-button" data-provider="phone"><b>☎</b> Continue with phone</button><p class="identity-hint">Existing account data opens only after the selected identity is verified and matches a registered account.</p>';
    login.querySelector('.switch')?.before(options);
    options.querySelectorAll('[data-provider]').forEach(button => button.addEventListener('click', () => startProvider(button.dataset.provider)));
  }

  async function startProvider(provider) {
    try {
      const response = await fetch('/api/auth/providers');
      const config = await response.json();
      const item = config.providers?.[provider];
      if (item?.enabled) return window.location.assign(item.startUrl);
      if (!config.localIdentityFallback) return showMessage(`${displayName[provider]} sign-in needs its official credentials in .env.`);
      const kind = provider === 'phone' ? 'mobile number' : 'email address';
      const fieldId = provider === 'phone' ? 'local-identity-mobile' : 'local-identity-email';
      modal(`Continue with ${displayName[provider]}`, `Verify your ${kind} to continue safely on this local installation.`, `<div class="account-section"><label>${kind === 'mobile number' ? 'Mobile number' : 'Registered email'}<input id="${fieldId}" ${provider === 'phone' ? 'type="tel" inputmode="numeric"' : 'type="email"'} autocomplete="${provider === 'phone' ? 'tel' : 'email'}" placeholder="Enter ${kind}"></label><p id="local-identity-status" class="form-error hidden"></p><div id="local-identity-otp-wrap" class="hidden"><label>Verification OTP<input id="local-identity-otp" inputmode="numeric" maxlength="6" placeholder="Enter 6-digit OTP"></label></div></div>`, 'Send OTP');
      let sent = false;
      const status = message => { const el = document.getElementById('local-identity-status'); if(el){el.textContent=message;el.classList.remove('hidden');} };
      document.getElementById('modal-save').onclick = async () => {
        const value = document.getElementById(fieldId)?.value.trim();
        if(!value) return status(`Enter your ${kind}.`);
        try {
          if(!sent){
            const path = provider === 'phone' ? '/api/phone-otp/send' : '/api/email-otp/send';
            const body = provider === 'phone' ? {mobile:value} : {email:value,purpose:'identity sign-in'};
            const sendResponse = await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
            const sendData = await sendResponse.json();
            if(!sendResponse.ok) throw new Error(sendData.error||'OTP could not be sent.');
            document.getElementById('local-identity-otp-wrap')?.classList.remove('hidden');
            if(sendData.debugCode) status(`Test OTP: ${sendData.debugCode}`); else status('OTP sent successfully. Enter it below.');
            sent = true;
            document.getElementById('modal-save').textContent='Continue';
            document.getElementById('local-identity-otp')?.focus();
            return;
          }
          const code = document.getElementById('local-identity-otp')?.value.trim();
          if(!/^\d{6}$/.test(code||'')) return status('Enter the 6-digit OTP.');
          const body = provider === 'phone' ? {provider,mobile:value,code} : {provider,email:value,code};
          const verifyResponse = await fetch('/api/auth/local-identity',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
          const result = await verifyResponse.json();
          if(!verifyResponse.ok) throw new Error(result.error||'Identity verification failed.');
          document.getElementById('account-modal')?.classList.add('hidden');
          window.startDatabaseSession?.(result);
        } catch(error) { status(error.message||'Identity verification failed.'); }
      };
    } catch { showMessage('Login provider status could not be checked. Start the local server and try again.'); }
  }

  async function request(path, body) {
    const response = await fetch(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Request failed.');
    return data;
  }

  function addVerification(label, kind) {
    const input = label.querySelector('input');
    const field = document.createElement('div');
    field.className = 'contact-verification';
    field.innerHTML = `<button type="button" class="verify-contact">Verify</button><small class="verification-state">Not verified</small><div class="otp-entry hidden"><input inputmode="numeric" maxlength="6" placeholder="${kind === 'mobile' ? 'Mobile OTP' : 'Email OTP'}"><button type="button" class="verify-otp">Verify OTP</button></div>`;
    label.appendChild(field);
    const state = field.querySelector('.verification-state');
    field.querySelector('.verify-contact').onclick = async () => {
      const value = input.value.trim();
      if (!value) return showMessage(`Enter ${kind === 'mobile' ? 'mobile number' : 'email address'} first.`);
      try {
        const result = kind === 'mobile'
          ? await request('/api/phone-otp/send', {mobile: value})
          : await request('/api/email-otp/send', {email: value, purpose: 'email verification'});
        field.querySelector('.otp-entry').classList.remove('hidden');
        field.querySelector('.otp-entry input').focus();
        showMessage(`OTP sent successfully.${result.debugCode ? ` Test OTP: ${result.debugCode}` : ''}`);
      } catch (error) { showMessage(error.message); }
    };
    field.querySelector('.verify-otp').onclick = async () => {
      const value = input.value.trim(), code = field.querySelector('.otp-entry input').value.trim();
      if (!code) return showMessage('Enter the OTP first.');
      try {
        if (kind === 'mobile') await request('/api/phone-otp/verify', {mobile: value, code});
        else await request('/api/email-otp/verify', {email: value, code, purpose: 'signup'});
        input.dataset.verified = 'true'; state.textContent = `${kind === 'mobile' ? 'Mobile' : 'Email'} verified ✓`; state.classList.add('is-verified');
        field.querySelector('.otp-entry').classList.add('hidden'); showMessage(`${kind === 'mobile' ? 'Mobile number' : 'Email'} verified successfully.`);
        if (kind === 'email') document.querySelectorAll('.signup-password-hidden').forEach(field => field.classList.remove('signup-password-hidden'));
      } catch (error) { showMessage(error.message); }
    };
    input.addEventListener('input', () => { input.dataset.verified = ''; state.textContent = 'Not verified'; state.classList.remove('is-verified'); });
  }

  function addSignupVerification() {
    const form = get('create-form');
    const shopInput = form?.querySelector('label input:not([id])');
    const owner = get('owner-name')?.closest('label');
    const email = get('create-email')?.closest('label');
    if (!form || !shopInput || !owner || !email || get('create-mobile')) return;
    shopInput.value = ''; shopInput.placeholder = 'Provide shop name';
    const switchText = get('login-form')?.querySelector('.switch')?.firstChild;
    if (switchText) switchText.nodeValue = 'New to MSMS? ';
    const mobile = document.createElement('label');
    mobile.innerHTML = 'Mobile no.<input id="create-mobile" type="tel" inputmode="numeric" maxlength="15" placeholder="Enter mobile number">';
    owner.after(mobile);
    [get('create-password')?.closest('label'), get('confirm-password')?.closest('label'), form.querySelector('.account-section')].filter(Boolean).forEach(field => field.classList.add('signup-password-hidden'));
    addVerification(mobile, 'mobile');
    addVerification(email, 'email');
    const createButton = get('create-account');
    createButton?.addEventListener('click', event => {
      const mobileVerified = get('create-mobile')?.dataset.verified === 'true';
      const emailVerified = get('create-email')?.dataset.verified === 'true';
      if (mobileVerified && emailVerified) return;
      event.preventDefault(); event.stopImmediatePropagation();
      showMessage('First verify mobile number and email address.');
    }, true);
    createButton.onclick = () => {
      const mobileVerified = get('create-mobile')?.dataset.verified === 'true';
      const emailVerified = get('create-email')?.dataset.verified === 'true';
      if (!mobileVerified || !emailVerified) return showMessage('First verify mobile number and email address.');
      window.registerDatabaseAccount?.();
    };
  }

  const style = document.createElement('style');
  style.textContent = '.identity-options{display:grid;gap:9px;margin:18px 0 14px}.identity-divider{display:flex;align-items:center;gap:9px;color:#81979c;font-size:10px;font-weight:800;letter-spacing:.08em}.identity-divider::before,.identity-divider::after{content:"";height:1px;background:#dce9e8;flex:1}.identity-button{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;padding:11px;border:1px solid #d7e6e4;border-radius:10px;background:#fff;color:#214754;font:700 13px/1.2 inherit;cursor:pointer;transition:.18s ease}.identity-button:hover{border-color:#009f88;background:#effbf8;box-shadow:0 7px 15px #0a9b8414;transform:translateY(-1px)}.identity-button b{display:grid;place-items:center;min-width:18px;font-size:16px;color:#0b927e}.identity-hint{margin:2px 0 0;color:#71888d;font-size:11px;line-height:1.45}.contact-verification{position:relative;padding:7px 0 0}.verify-contact,.verify-otp{border:0;border-radius:7px;background:#e7f7f2;color:#007f6f;font:800 11px/1 inherit;padding:7px 9px;cursor:pointer}.verification-state{margin-left:8px;font-size:11px;color:#a56512;font-weight:700}.verification-state.is-verified{color:#07856f}.otp-entry{display:flex;gap:7px;margin-top:7px}.otp-entry input{min-width:0;flex:1;padding:9px!important;margin:0!important}.otp-entry.hidden,.signup-password-hidden{display:none!important}#auth-top-alert{position:fixed;top:18px;left:50%;z-index:9999;max-width:min(480px,calc(100vw - 32px));padding:13px 18px;border-radius:11px;background:#123d48;color:#fff;box-shadow:0 15px 35px #001b2540;font:700 13px/1.35 inherit;opacity:0;pointer-events:none;transform:translate(-50%,-16px);transition:.2s}.auth-shell:not(.hidden)~#auth-top-alert.visible,#auth-top-alert.visible{opacity:1;transform:translate(-50%,0)}';
  document.head.appendChild(style);
  addLoginOptions();
  addSignupVerification();
})();
