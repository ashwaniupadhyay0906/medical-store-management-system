function passwordPolicyMessage(password){
  if(String(password||'').length<8)return 'Use at least 8 characters.';
  if(!/[A-Z]/.test(password))return 'Add at least one capital letter.';
  if(!/[a-z]/.test(password))return 'Add at least one small letter.';
  if(!/[0-9]/.test(password))return 'Add at least one number.';
  if(!/[!@#$%^&*()_+\-=[\]{};\':"\\|,.<>/?]/.test(password))return 'Add at least one symbol.';
  return '';
}
function passwordHelp(){return '<small class="password-rule-help">Use 8+ characters with one capital letter, one small letter, one number and one symbol.</small>'}
function showPasswordError(id,message){const target=document.querySelector('#'+id);if(target){target.textContent=message;target.classList.remove('hidden')}}
function hidePasswordError(id){const target=document.querySelector('#'+id);if(target)target.classList.add('hidden')}
function addRecoveryEye(inputId){if(typeof addPasswordVisibilityButton==='function')addPasswordVisibilityButton(inputId)}
async function api(path,body){const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),result=await response.json();if(!response.ok){const error=new Error(result.error||'Request failed');error.status=response.status;error.data=result;throw error}return result}
async function otpRequest(email,purpose,password){return api('/api/email-otp/send',{email,purpose,password})}
function saveAccount(data){const account=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...account,...data}))}
function startDatabaseSession(result){
  const user=result?.user||{};
  // Keep the authenticated database identity separate from any stale local/cache state.
  // This is the authoritative identity for the lifetime of the current session.
  window.__MSMS_AUTH_USER={...user};
  const account={...user,name:String(user.name||'').trim(),email:String(user.email||'').trim(),shop:user.shop||'Pragati Medical Store',shopId:user.shopId,role:user.role||'ADMIN',photo:user.profilePhoto||'',cloudAccount:true,securityQuestionOne:user.securityQuestionOne||'',securityAnswerOne:user.securityAnswerOne||'',securityQuestionTwo:user.securityQuestionTwo||'',securityAnswerTwo:user.securityAnswerTwo||''};
  localStorage.setItem('pragatiAuthToken',result.token);
  sessionStorage.removeItem('pragatiCloudSession');
  localStorage.setItem('pragatiMedicalAccount',JSON.stringify(account));
  if(typeof storeKey==='function')localStorage.removeItem(storeKey());
  currentUser={...currentUser,...account};
  startApp(account.name);
  // Refresh the complete profile from MySQL after the shell is visible.
  setTimeout(()=>window.MSMSProfileSystem?.loadProfile?.(),0);
  setTimeout(()=>window.loadPersistentProfileAssets?.(),0);
}
window.startDatabaseSession=startDatabaseSession;
function setEmailVerificationState(verified){
  const email=$('#create-email'),box=$('#email-verification-box'),state=$('#email-verification-state'),button=$('#verify-email-button');
  if(!email||!box)return;
  email.dataset.verified=verified?'true':'';
  if(verified){
    state.textContent='Verified ✓';
    state.classList.add('is-verified');
    button.textContent='Verified';
    button.disabled=true;
    button.classList.add('verified');
  }else{
    state.textContent='Not verified';
    state.classList.remove('is-verified');
    button.textContent='Verify email';
    button.disabled=false;
    button.classList.remove('verified');
  }
}
function emailVerificationBox(){
  return '<div id="email-verification-box" class="email-verification-box"><div><strong>Email verification</strong><small>Verify your email before creating the account.</small></div><div class="email-verification-actions"><span id="email-verification-state">Not verified</span><button id="verify-email-button" type="button" class="verify-email-button">Verify email</button></div></div>';
}
async function openSignupOtp(email){
  let result=await otpRequest(email,'email verification');
  const debug=result.debugCode?`<div class="signup-otp-test">Test OTP: ${result.debugCode}</div>`:'';
  const body=`<div class="signup-otp-modal"><div class="signup-otp-kicker">EMAIL VERIFICATION</div><h2>Verify your email</h2><p>Enter the 6-digit OTP sent to <strong>${email}</strong>.</p>${debug}<label>Verification code<input id="signup-email-otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="Enter 6-digit OTP"></label><div class="signup-otp-actions"><button id="signup-verify-email" class="primary" type="button">Verify Email <span>→</span></button><button id="signup-resend-otp" class="secondary" type="button">Resend OTP</button></div><p id="signup-otp-error" class="form-error hidden"></p></div>`;
  modal('','',body,'');
  $('#account-modal-content').classList.add('signup-otp-content');
  $('#account-modal-content').insertAdjacentHTML('afterbegin','<button type="button" class="signup-otp-close" aria-label="Close">×</button>');
  $('#signup-email-otp').focus();
  $('#signup-verify-email').onclick=async()=>{
    const code=$('#signup-email-otp').value.trim();
    if(!/^\d{6}$/.test(code)){const e=$('#signup-otp-error');e.textContent='Enter the 6-digit OTP.';e.classList.remove('hidden');return}
    try{
      await api('/api/email-otp/verify',{email,code,purpose:'signup'});
      $('#account-modal').classList.add('hidden');
      setEmailVerificationState(true);
      notify('Email verified successfully. You can now create your account.');
    }catch(error){const e=$('#signup-otp-error');e.textContent=error.message;e.classList.remove('hidden')}
  };
  $('#signup-resend-otp').onclick=async()=>{
    const button=$('#signup-resend-otp');button.disabled=true;
    try{
      const next=await otpRequest(email,'email verification');
      const old=$('.signup-otp-test');if(old)old.remove();
      if(next.debugCode)$('#signup-email-otp').insertAdjacentHTML('beforebegin',`<div class="signup-otp-test">Test OTP: ${next.debugCode}</div>`);
      notify('A new OTP has been sent.');
    }catch(error){const e=$('#signup-otp-error');e.textContent=error.message;e.classList.remove('hidden')}
    finally{setTimeout(()=>{if(document.body.contains(button))button.disabled=false},1000)}
  };
  $('#signup-otp-close').onclick=()=>$('#account-modal').classList.add('hidden');
}
async function verifySignupEmail(){
  const email=$('#create-email').value.trim().toLowerCase();
  if(!/^\S+@\S+\.\S+$/.test(email)){showAuthError('create-error','Enter a valid email address first.');return}
  try{await openSignupOtp(email)}catch(error){showAuthError('create-error',error.message)}
}
async function registerDatabaseAccount(){
  const name=$('#owner-name').value.trim(),email=$('#create-email').value.trim().toLowerCase(),password=$('#create-password').value,confirm=$('#confirm-password').value,questionOne=$('#security-question-1-create')?.value||'',answerOne=$('#security-answer-1-create')?.value.trim()||'',questionTwo=$('#security-question-2-create')?.value||'',answerTwo=$('#security-answer-2-create')?.value.trim()||'',storeName=$('#create-store-name')?.value.trim()||'Pragati Medical Store',policyError=passwordPolicyMessage(password);
  hideAuthError('create-error');
  if(!name||!email||!password||!confirm||!questionOne||!answerOne||!questionTwo||!answerTwo){showAuthError('create-error','Complete all required account and both security question details.');return}
  if(questionOne===questionTwo){showAuthError('create-error','Choose two different security questions.');return}
  if(!/^\S+@\S+\.\S+$/.test(email)){showAuthError('create-error','Enter a valid email address first.');return}
  if($('#create-email')?.dataset.verified!=='true'){showAuthError('create-error','Verify your email address before creating the account.');return}
  if(policyError){const rule=document.querySelector('#create-password-help');if(rule){rule.textContent=policyError;rule.style.color='#b87511'}return}
  if(password!==confirm){showAuthError('create-error','Password mismatch.');return}
  try{startDatabaseSession(await api('/api/auth/register',{storeName,name,email,password,securityQuestion:questionOne,securityAnswer:answerOne,securityQuestionTwo:questionTwo,securityAnswerTwo:answerTwo}))}catch(error){showAuthError('create-error',error.message)}
}
async function loginDatabaseAccount(){const email=$('#login-email').value.trim().toLowerCase(),password=$('#login-password').value;hideAuthError('login-error');if(!email||!password){showAuthError('login-error','Enter your email and password.');return}try{if(typeof window.MSMSHandleAccountLogin==='function'){await window.MSMSHandleAccountLogin(email,password);return}startDatabaseSession(await api('/api/auth/login',{email,password}))}catch(error){showAuthError('login-error',error.message)}}
function recoveryPasswordForm(){return `<div class="account-section"><label>Create password<input id="recovery-new-password" type="password" placeholder="Create a secure password"></label>${passwordHelp()}<p id="recovery-password-error" class="form-error hidden"></p><label>Confirm password<input id="recovery-confirm-password" type="password" placeholder="Re-enter password"></label></div>`}
async function openOtpReset(email){const result=await otpRequest(email,'password reset'),demo=result.debugCode?` <strong>Test OTP: ${result.debugCode}</strong>`:'';modal('Reset Password',`A 6-digit OTP was sent to ${email}.${demo}`,`<div class="account-section"><label>Email OTP<input id="recovery-email-otp" inputmode="numeric" maxlength="6" placeholder="Enter 6-digit code"></label>${recoveryPasswordForm()}</div>`,'Reset password');addRecoveryEye('recovery-new-password');addRecoveryEye('recovery-confirm-password');$('#recovery-new-password').oninput=()=>{const message=passwordPolicyMessage($('#recovery-new-password').value);if(message)showPasswordError('recovery-password-error',message);else hidePasswordError('recovery-password-error')};$('#modal-save').onclick=async()=>{const password=$('#recovery-new-password').value,confirm=$('#recovery-confirm-password').value,policyError=passwordPolicyMessage(password);if(policyError){showPasswordError('recovery-password-error',policyError);return}if(password!==confirm){showPasswordError('recovery-password-error','Passwords do not match.');return}try{await api('/api/auth/reset-password',{email,code:$('#recovery-email-otp').value.trim(),password});saveAccount({email});$('#account-modal').classList.add('hidden');notify('Password changed. Sign in with your new password.');$('#login-email').value=email;$('#login-password').value=''}catch(error){notify(error.message)}}}
async function openSecurityReset(email,questionOne,questionTwo){
  modal('Recover with Security Questions','Enter the security answer(s) saved during Create Account or Security & Password.',`<div class="account-section">
    <label>${questionOne}<input id="recovery-security-answer" type="text" placeholder="Enter your answer" autocomplete="off"></label>
    ${questionTwo?`<label>${questionTwo}<input id="recovery-security-answer-2" type="text" placeholder="Enter your answer" autocomplete="off"></label>`:''}
    <p id="security-recovery-error" class="form-error hidden"></p>
    <button id="security-email-fallback" type="button" class="secondary" style="width:100%;display:none;margin-top:10px">Recover with email OTP</button>
    ${recoveryPasswordForm()}
  </div>`,'Reset password');
  addRecoveryEye('recovery-new-password');addRecoveryEye('recovery-confirm-password');
  $('#security-email-fallback').onclick=async()=>{try{await openOtpReset(email)}catch(error){notify(error.message)}};
  $('#modal-save').onclick=async()=>{
    const answer=$('#recovery-security-answer').value.trim();
    const answer2=$('#recovery-security-answer-2')?.value.trim()||'';
    const password=$('#recovery-new-password').value,confirm=$('#recovery-confirm-password').value,policyError=passwordPolicyMessage(password);
    if(!answer||questionTwo&&!answer2){notify('Enter all security answers.');return}
    if(policyError){showPasswordError('recovery-password-error',policyError);return}
    if(password!==confirm){showPasswordError('recovery-password-error','Passwords do not match.');return}
    try{
      await api('/api/auth/reset-with-security-answer',{email,answer,answer2,password});
      saveAccount({email});$('#account-modal').classList.add('hidden');notify('Password changed. Sign in with your new password.');$('#login-email').value=email;$('#login-password').value='';
    }catch(error){
      const message='Security question answer not match. Please change with email.';
      const errorBox=$('#security-recovery-error');
      if(errorBox){errorBox.textContent=error.message.includes('Security question')?message:error.message;errorBox.classList.remove('hidden')}
      $('#security-email-fallback').style.display='block';
      notify(message);
    }
  };
}
function chooseRecovery(){
  modal('Forgot Password','Choose how you want to recover your account.',`<div class="account-section recovery-choice-section">
    <button id="recover-security-question" class="secondary" type="button" style="width:100%;margin:0 0 10px">Recover with security question</button>
    <button id="recover-email-otp" class="primary" type="button" style="width:100%">Recover with email OTP</button>
  </div>`,'');

  const getRecoveryEmail=()=>{
    const loginEmail=$('#login-email')?.value.trim().toLowerCase()||'';
    if(/^\S+@\S+\.\S+$/.test(loginEmail))return loginEmail;
    try{
      const account=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');
      const stored=String(account.email||'').trim().toLowerCase();
      if(/^\S+@\S+\.\S+$/.test(stored))return stored;
    }catch(_){/* ignore malformed local recovery data */}
    return '';
  };

  $('#recover-security-question').onclick=async()=>{
    const email=getRecoveryEmail();
    if(!email){notify('Enter your registered email in the login page first.');return}
    try{
      const result=await api('/api/auth/recovery-question',{email});
      if(!result.available){notify('Security question is not set. Use email OTP.');return}
      await openSecurityReset(email,result.questionOne||result.question,result.hasSecond?result.questionTwo:null);
    }catch(error){notify(error.message)}
  };

  $('#recover-email-otp').onclick=()=>{
    modal('Recover with Email OTP','Enter your registered email to receive a password-reset OTP.',`<div class="account-section">
      <label>Registered email<input id="recovery-otp-email" type="email" placeholder="you@example.com" autocomplete="email"></label>
      <p id="recovery-otp-email-error" class="form-error hidden"></p>
    </div>`,'Send OTP');
    const preset=getRecoveryEmail();
    if(preset)$('#recovery-otp-email').value=preset;
    $('#modal-save').onclick=async()=>{
      const email=$('#recovery-otp-email').value.trim().toLowerCase(),errorBox=$('#recovery-otp-email-error');
      if(!/^\S+@\S+\.\S+$/.test(email)){
        errorBox.textContent='Enter a valid registered email address.';
        errorBox.classList.remove('hidden');
        return;
      }
      try{
        await openOtpReset(email);
      }catch(error){
        errorBox.textContent=error.message;
        errorBox.classList.remove('hidden');
      }
    };
    $('#recovery-otp-email').focus();
  };
}
function configurePasswordInstructions(){
  const password=$('#create-password');
  if(!password)return;
  const label=password.closest('label');
  if(label.firstChild)label.firstChild.textContent='Create password';
  const rule=document.createElement('small');
  rule.id='create-password-help';rule.className='password-rule-help';
  rule.textContent='Use 8+ characters with one capital letter, one small letter, one number and one symbol.';
  label.appendChild(rule);
  const security=document.createElement('div');
  security.id='legacy-create-security-disabled';
  security.style.display='none';
  const createLabels={
    store:$('#create-store-name')?.closest('label'),
    owner:$('#owner-name')?.closest('label'),
    email:$('#create-email')?.closest('label'),
    password:$('#create-password')?.closest('label'),
    confirm:$('#confirm-password')?.closest('label')
  };
  Object.entries(createLabels).forEach(([name,node])=>{if(node)node.classList.add('create-field-'+name)});
  const emailLabel=createLabels.email;
  if(emailLabel){emailLabel.insertAdjacentHTML('afterend',emailVerificationBox());$('#verify-email-button').onclick=verifySignupEmail;$('#create-email').addEventListener('input',()=>setEmailVerificationState(false));}
  password.addEventListener('input',()=>{
    const message=passwordPolicyMessage(password.value);
    rule.textContent=message||'Password strength: valid.';
    rule.style.color=message?'#b87511':'#087d70';
    if(!message)hideAuthError('create-error');
  });
  const securityAnswer=document.querySelector('#security-answer');
  if(securityAnswer){
    securityAnswer.addEventListener('input',()=>{
      // Security answers are free-form text. Never run password validation on this field.
      hideAuthError('create-error');
    });
    securityAnswer.addEventListener('change',()=>hideAuthError('create-error'));
  }
}
$('#sign-in').onclick=loginDatabaseAccount;
$('#create-account').onclick=async()=>{
  const email=$('#create-email').value.trim().toLowerCase();
  hideAuthError('create-error');
  if(!email||!/^\S+@\S+\.\S+$/.test(email)){showAuthError('create-error','Enter a valid email address first.');return}
  if($('#create-email').dataset.verified!=='true'){await verifySignupEmail();return}
  await registerDatabaseAccount();
};
document.querySelector('#login-form a').onclick=event=>{event.preventDefault();chooseRecovery()};
configurePasswordInstructions();
