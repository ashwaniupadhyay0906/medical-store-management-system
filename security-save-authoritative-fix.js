/* Authoritative Security & Password save/cancel behavior. No layout changes. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const modalEl=()=>$('#account-modal');
  const isSecurityModal=()=>!!($('#current-password')&&$('#new-password')&&$('#confirm-new-password'));
  const notifySafe=msg=>{if(typeof window.notifySafe==='function')window.notifySafe(msg);else if(typeof window.notify==='function')window.notify(msg);};
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const account=()=>JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');
  const saveLocal=patch=>{const a=account();localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...a,...patch}));if(typeof window.saveUser==='function')window.saveUser(patch)};
  const backToAdmin=()=>{
    modalEl()?.classList.add('hidden');
    const menu=$('#profile-menu');
    if(menu)menu.classList.remove('hidden');
  };
  const closeToDashboard=()=>{
    modalEl()?.classList.add('hidden');
    $('#profile-menu')?.classList.add('hidden');
    if(typeof window.openPage==='function')window.openPage('dashboard');
  };
  async function saveSecurity(){
    const current=$('#current-password')?.value||'';
    const next=$('#new-password')?.value||'';
    const confirm=$('#confirm-new-password')?.value||'';
    const twoFactorEnabled=!!$('#two-factor-toggle')?.checked;
    const twoFactorMethod=$('#two-factor-method')?.value||'';
    const twoFactorContact=$('#two-factor-contact')?.value.trim()||'';
    const a=account();

    if(next||current||confirm){
      if(!current){notifySafe('Enter current password');return;}
      if(next.length<8){notifySafe('New password must be at least 8 characters');return;}
      if(next!==confirm){notifySafe('Password mismatch. Please enter the same password again');return;}
      const t=token();
      if(t){
        try{
          const r=await fetch('/api/auth/change-password',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${t}`},body:JSON.stringify({currentPassword:current,newPassword:next})});
          const out=await r.json().catch(()=>({}));
          if(!r.ok)throw new Error(out.error||'Unable to change password');
        }catch(e){notifySafe(e.message||'Unable to change password');return;}
      }else if(String(a.password||'')!==current){
        notifySafe('Current password is incorrect');return;
      }
    }

    saveLocal({
      ...(next?{password:next}:{}),
      twoFactorEnabled,
      twoFactorMethod,
      twoFactorContact
    });
    backToAdmin();
    notifySafe('Security settings saved');
  }

  // Capture phase makes this authoritative even if older scripts attached competing click handlers.
  document.addEventListener('click',function(e){
    const saveBtn=e.target.closest?.('#modal-save');
    if(saveBtn&&isSecurityModal()){
      e.preventDefault();
      e.stopImmediatePropagation();
      saveSecurity();
      return;
    }
    const cancelBtn=e.target.closest?.('#modal-cancel');
    if(cancelBtn&&isSecurityModal()){
      e.preventDefault();
      e.stopImmediatePropagation();
      closeToDashboard();
    }
  },true);

  // Rebind after the modal is rendered as an additional safeguard for programmatic activation.
  function arm(){
    if(!isSecurityModal())return;
    const save=$('#modal-save'),cancel=$('#modal-cancel');
    if(save){save.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();saveSecurity();};}
    if(cancel){cancel.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();closeToDashboard();};}
  }
  const oldOpen=window.openSecurity;
  if(typeof oldOpen==='function'&&!window.__authoritativeSecurityFix){
    window.__authoritativeSecurityFix=true;
    window.openSecurity=function(){const r=oldOpen.apply(this,arguments);setTimeout(arm,0);setTimeout(arm,100);return r;};
  }
  document.addEventListener('click',e=>{if(e.target.closest?.('#security-password'))setTimeout(arm,50);},true);
  window.__armSecuritySaveFix=arm;
})();
