function securityAccount(){return JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')}
function securitySave(data){saveUser(data)}
function securitySessions(){return JSON.parse(localStorage.getItem('pragatiMedicalSessions')||'[]')}
function saveSessions(sessions){localStorage.setItem('pragatiMedicalSessions',JSON.stringify(sessions.slice(0,10)))}
function recordSession(){if(!currentUser.email)return;const sessions=securitySessions();const entry={name:currentUser.name,email:currentUser.email,time:new Date().toLocaleString(),device:navigator.userAgent.includes('Mobile')?'Mobile browser':'Desktop browser',location:'India'};if(!sessions.some(item=>item.email===entry.email&&item.device===entry.device))sessions.unshift(entry);saveSessions(sessions)}

function securityQuestions(){
  const questions=(window.MSMS_CREATE_ACCOUNT_SECURITY_QUESTIONS||[
    'What is your first school name?',
    'What is your mother name?',
    'What is your favourite/special person name?'
  ]);
  const account=securityAccount();
  modal('Security Questions','Use the same security questions that are available during Create Account.',`<div class="account-section">
    <label>Question 1<select id="security-question-1">${questions.map(q=>`<option value="${String(q).replace(/"/g,'&quot;')}">${q}</option>`).join('')}</select></label>
    <label>Answer<input id="security-answer-1" type="text" autocomplete="off" placeholder="Enter your answer"></label>
    <label>Question 2<select id="security-question-2"><option value="">Not set</option>${questions.map(q=>`<option value="${String(q).replace(/"/g,'&quot;')}">${q}</option>`).join('')}</select></label>
    <label>Answer<input id="security-answer-2" type="text" autocomplete="off" placeholder="Enter your answer"></label>
  </div>`,'Save security questions');
  if(account.securityQuestionOne&&questions.includes(account.securityQuestionOne))$('#security-question-1').value=account.securityQuestionOne;
  if(account.securityQuestionTwo&&questions.includes(account.securityQuestionTwo))$('#security-question-2').value=account.securityQuestionTwo;
  if(account.securityAnswerOne)$('#security-answer-1').value=account.securityAnswerOne;
  if(account.securityAnswerTwo)$('#security-answer-2').value=account.securityAnswerTwo;
  $('#modal-save').onclick=async()=>{
    const q1=$('#security-question-1').value,q2=$('#security-question-2').value;
    const a1=$('#security-answer-1').value.trim(),a2=$('#security-answer-2').value.trim();
    if(!a1){notify('Enter the answer for Question 1');return}
    if(q2&&q1===q2){notify('Please choose two different security questions');return}
    if(q2&&!a2){notify('Enter the answer for Question 2');return}
    try{
      await api('/api/auth/security-questions',{questionOne:q1,answerOne:a1,questionTwo:q2,answerTwo:a2});
      securitySave({securityQuestionOne:q1,securityAnswerOne:a1.toLowerCase(),securityQuestionTwo:q2,securityAnswerTwo:a2.toLowerCase()});
      $('#account-modal').classList.add('hidden');notify('Security questions saved and connected to password recovery');
    }catch(error){notify(error.message)}
  };
}
function activeSessions(){const sessions=securitySessions();modal('Active Sessions','Devices that have recently signed in to this account.',`<div class="account-section">${sessions.length?sessions.map((session,index)=>`<div class="activity-item"><strong>${index===0?'Current session · ':''}${session.device}</strong><small>${session.name||session.email} · ${session.location} · ${session.time}</small></div>`).join(''):'<p>No saved sessions yet.</p>'}</div>`,'');}
function openSecurity(){const account=securityAccount();modal('Security & Password','Protect access to Pragati Medical Store.',`<div class="account-section"><h3>Change password</h3><div class="form-grid"><label>Current password<input id="current-password" type="password"></label><label>New password<input id="new-password" type="password" placeholder="Minimum 8 characters"></label><label>Confirm password<input id="confirm-new-password" type="password" placeholder="Re-enter new password"></label></div></div><div class="account-section"><h3>Login security</h3><label class="check"><input id="two-factor-toggle" type="checkbox" ${account.twoFactorEnabled?'checked':''}> Enable two-factor authentication</label><div id="two-factor-options" class="form-grid" style="${account.twoFactorEnabled?'':'display:none'}"><label>Verification method<select id="two-factor-method"><option>Email verification</option><option>Authenticator app</option></select></label><label>Verification contact<input id="two-factor-contact" value="${account.twoFactorContact||account.email||''}" placeholder="Email or authenticator label"></label></div><div class="option-row"><span><strong>Active sessions</strong><small>View logged-in devices, time and location</small></span><button id="review-sessions" class="more" type="button">Review</button></div></div><div class="account-section"><h3>Recovery & Account</h3><div class="option-row"><span><strong>Security questions</strong><small>${account.securityAnswerOne?'Recovery questions are set':'Set recovery answers for forgotten password'}</small></span><button id="set-security-questions" class="more" type="button">Set up</button></div></div>`,'Save security settings');
  $('#two-factor-toggle').onchange=event=>$('#two-factor-options').style.display=event.target.checked?'grid':'none';$('#review-sessions').onclick=activeSessions;$('#set-security-questions').onclick=securityQuestions;
  $('#modal-save').onclick=()=>{const password=$('#new-password').value;if(password||$('#current-password').value){if($('#current-password').value!==account.password){notify('Current password is incorrect');return}if(password.length<8){notify('New password must be at least 8 characters');return}if(password!==$('#confirm-new-password').value){notify('Password mismatch');return}}securitySave({...(password?{password}:{}),twoFactorEnabled:$('#two-factor-toggle').checked,twoFactorContact:$('#two-factor-contact').value.trim()});$('#account-modal').classList.add('hidden');notify('Security settings saved')};
}
function forgotPassword(){
  // email-auth.js owns the complete recovery flow: registered email ->
  // security question OR email OTP -> OTP/password reset.
  if(typeof window.chooseRecovery==='function'){
    return window.chooseRecovery();
  }
  const account=securityAccount();
  if(!account.securityAnswerOne){notify('Set security questions from Security & Password first');return}
  modal('Recover Password','Use the security question saved during Create Account or Security & Password.',`<div class="account-section"><label>${account.securityQuestionOne}<input id="recovery-answer" type="text" autocomplete="off"></label></div>`,'Verify answer');
}

$('#security-password').onclick=openSecurity;
const recoveryLink=document.querySelector('#login-form a');if(recoveryLink)recoveryLink.onclick=event=>{event.preventDefault();(typeof window.chooseRecovery==='function'?window.chooseRecovery:forgotPassword)()};
// Login ownership: email-auth.js is the single authoritative database login controller.
function securityAccount(){return JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')}
function securitySave(data){saveUser(data)}
function securitySessions(){return JSON.parse(localStorage.getItem('pragatiMedicalSessions')||'[]')}
function saveSessions(sessions){localStorage.setItem('pragatiMedicalSessions',JSON.stringify(sessions.slice(0,10)))}
function recordSession(){if(!currentUser.email)return;const sessions=securitySessions();const entry={name:currentUser.name,email:currentUser.email,time:new Date().toLocaleString(),device:navigator.userAgent.includes('Mobile')?'Mobile browser':'Desktop browser',location:'India'};if(!sessions.some(item=>item.email===entry.email&&item.device===entry.device))sessions.unshift(entry);saveSessions(sessions)}

function securityQuestions(){
  const questions=(window.MSMS_CREATE_ACCOUNT_SECURITY_QUESTIONS||[
    'What is your first school name?',
    'What is your mother name?',
    'What is your favourite/special person name?'
  ]);
  const account=securityAccount();
  modal('Security Questions','Use the same security questions that are available during Create Account.',`<div class="account-section">
    <label>Question 1<select id="security-question-1">${questions.map(q=>`<option value="${String(q).replace(/"/g,'&quot;')}">${q}</option>`).join('')}</select></label>
    <label>Answer<input id="security-answer-1" type="text" autocomplete="off" placeholder="Enter your answer"></label>
    <label>Question 2<select id="security-question-2"><option value="">Not set</option>${questions.map(q=>`<option value="${String(q).replace(/"/g,'&quot;')}">${q}</option>`).join('')}</select></label>
    <label>Answer<input id="security-answer-2" type="text" autocomplete="off" placeholder="Enter your answer"></label>
  </div>`,'Save security questions');
  if(account.securityQuestionOne&&questions.includes(account.securityQuestionOne))$('#security-question-1').value=account.securityQuestionOne;
  if(account.securityQuestionTwo&&questions.includes(account.securityQuestionTwo))$('#security-question-2').value=account.securityQuestionTwo;
  if(account.securityAnswerOne)$('#security-answer-1').value=account.securityAnswerOne;
  if(account.securityAnswerTwo)$('#security-answer-2').value=account.securityAnswerTwo;
  $('#modal-save').onclick=async()=>{
    const q1=$('#security-question-1').value,q2=$('#security-question-2').value;
    const a1=$('#security-answer-1').value.trim(),a2=$('#security-answer-2').value.trim();
    if(!a1){notify('Enter the answer for Question 1');return}
    if(q2&&q1===q2){notify('Please choose two different security questions');return}
    if(q2&&!a2){notify('Enter the answer for Question 2');return}
    try{
      await api('/api/auth/security-questions',{questionOne:q1,answerOne:a1,questionTwo:q2,answerTwo:a2});
      securitySave({securityQuestionOne:q1,securityAnswerOne:a1.toLowerCase(),securityQuestionTwo:q2,securityAnswerTwo:a2.toLowerCase()});
      $('#account-modal').classList.add('hidden');notify('Security questions saved and connected to password recovery');
    }catch(error){notify(error.message)}
  };
}
function activeSessions(){const sessions=securitySessions();modal('Active Sessions','Devices that have recently signed in to this account.',`<div class="account-section">${sessions.length?sessions.map((session,index)=>`<div class="activity-item"><strong>${index===0?'Current session · ':''}${session.device}</strong><small>${session.name||session.email} · ${session.location} · ${session.time}</small></div>`).join(''):'<p>No saved sessions yet.</p>'}</div>`,'');}
function openSecurity(){const account=securityAccount();modal('Security & Password','Protect access to Pragati Medical Store.',`<div class="account-section"><h3>Change password</h3><div class="form-grid"><label>Current password<input id="current-password" type="password"></label><label>New password<input id="new-password" type="password" placeholder="Minimum 8 characters"></label><label>Confirm password<input id="confirm-new-password" type="password" placeholder="Re-enter new password"></label></div></div><div class="account-section"><h3>Login security</h3><label class="check"><input id="two-factor-toggle" type="checkbox" ${account.twoFactorEnabled?'checked':''}> Enable two-factor authentication</label><div id="two-factor-options" class="form-grid" style="${account.twoFactorEnabled?'':'display:none'}"><label>Verification method<select id="two-factor-method"><option>Email verification</option><option>Authenticator app</option></select></label><label>Verification contact<input id="two-factor-contact" value="${account.twoFactorContact||account.email||''}" placeholder="Email or authenticator label"></label></div><div class="option-row"><span><strong>Active sessions</strong><small>View logged-in devices, time and location</small></span><button id="review-sessions" class="more" type="button">Review</button></div></div><div class="account-section"><h3>Recovery & Account</h3><div class="option-row"><span><strong>Security questions</strong><small>${account.securityAnswerOne?'Recovery questions are set':'Set recovery answers for forgotten password'}</small></span><button id="set-security-questions" class="more" type="button">Set up</button></div></div>`,'Save security settings');
  $('#two-factor-toggle').onchange=event=>$('#two-factor-options').style.display=event.target.checked?'grid':'none';$('#review-sessions').onclick=activeSessions;$('#set-security-questions').onclick=securityQuestions;
  $('#modal-save').onclick=()=>{const password=$('#new-password').value;if(password||$('#current-password').value){if($('#current-password').value!==account.password){notify('Current password is incorrect');return}if(password.length<8){notify('New password must be at least 8 characters');return}if(password!==$('#confirm-new-password').value){notify('Password mismatch');return}}securitySave({...(password?{password}:{}),twoFactorEnabled:$('#two-factor-toggle').checked,twoFactorContact:$('#two-factor-contact').value.trim()});$('#account-modal').classList.add('hidden');notify('Security settings saved')};
}
function forgotPassword(){
  // email-auth.js owns the complete recovery flow: registered email ->
  // security question OR email OTP -> OTP/password reset.
  if(typeof window.chooseRecovery==='function'){
    return window.chooseRecovery();
  }
  const account=securityAccount();
  if(!account.securityAnswerOne){notify('Set security questions from Security & Password first');return}
  modal('Recover Password','Use the security question saved during Create Account or Security & Password.',`<div class="account-section"><label>${account.securityQuestionOne}<input id="recovery-answer" type="text" autocomplete="off"></label></div>`,'Verify answer');
}

$('#security-password').onclick=openSecurity;
// Login ownership: email-auth.js is the single authoritative database login controller.
