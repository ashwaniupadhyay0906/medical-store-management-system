/* Security question consistency: Create Account, Administrator Security & Password,
   and Forgot Password all use the exact same two-question list. */
(function(){
  const QUESTIONS=[
    'What is your first school name?',
    'What is your mother name?',
    'What is your favourite/special person name?'
  ];
  window.MSMS_CREATE_ACCOUNT_SECURITY_QUESTIONS=QUESTIONS.slice();
  window.MSMS_CREATE_ACCOUNT_SECURITY_QUESTION_COUNT=2;
  window.MSMS_isValidSecurityQuestion=function(q){return QUESTIONS.indexOf(String(q||'').trim())!==-1;};
})();
