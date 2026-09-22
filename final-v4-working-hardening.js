/* Medical Store Management System — final V4 working-mode hardening.
 * Preserves the existing UI while removing legacy demo persistence paths from
 * account/profile/support actions and enforcing database-authoritative state.
 */
(function(){
  'use strict';
  const APP='Medical Store Management System';
  const token=()=>String(window.getAuthToken?.()||localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||localStorage.getItem('msmsToken')||localStorage.getItem('token')||'');
  async function api(path,options={}){
    const headers={Accept:'application/json',...(options.body!==undefined?{'Content-Type':'application/json'}:{}),...(options.headers||{})};
    const t=token(); if(t) headers.Authorization='Bearer '+t;
    const r=await fetch(path,{...options,headers,cache:'no-store'});
    const out=await r.json().catch(()=>({}));
    if(!r.ok) throw new Error(out.error||`Request failed (${r.status})`);
    return out;
  }
  const notify=m=>window.notify?.(String(m));
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  /* Application branding: replace only visible application-level text. Shop
     names are data and are intentionally left untouched. */
  function brandNode(){
    const selectors=['title','#auth .brand','#auth .mobile-brand','#public-home header strong','#public-home h3','#public-home footer strong','.sidebar .logo'];
    selectors.forEach(sel=>document.querySelectorAll(sel).forEach(el=>{
      const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);const nodes=[];let n;
      while((n=walker.nextNode()))nodes.push(n);
      nodes.forEach(x=>{if(/Pragati Medical Store/i.test(x.nodeValue||''))x.nodeValue=x.nodeValue.replace(/Pragati Medical Store/gi,APP)});
      if(el.tagName==='TITLE')el.textContent=APP;
    }));
  }

  function validImageUrl(v){return /^\/uploads\/[A-Za-z0-9._-]+\.(?:jpe?g|png|webp)$/i.test(String(v||''));}
  async function uploadFile(file,purpose='profile'){
    if(!file)throw new Error('Please choose a file.');
    const allowed=purpose==='profile'?['image/jpeg','image/png','image/webp']:['image/jpeg','image/png','image/webp','application/pdf'];
    if(!allowed.includes(file.type))throw new Error(purpose==='profile'?'Profile photo must be JPG, PNG or WEBP.':'Document must be JPG, PNG, WEBP or PDF.');
    if(purpose==='profile'&&file.size>10*1024*1024)throw new Error('Profile photo must be 10 MB or smaller.');
    if(purpose==='document'&&(file.size<100*1024||file.size>1024*1024))throw new Error('Document size must be between 100 KB and 1 MB.');
    const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(new Error('File could not be read.'));r.onload=()=>resolve(r.result);r.readAsDataURL(file)});
    return api('/api/uploads',{method:'POST',body:JSON.stringify({fileName:file.name,mimeType:file.type,data,purpose})});
  }

  /* Make the profile save path database-authoritative. Existing modules keep
     their layout/forms; this wrapper simply persists the submitted fields. */
  function hookProfileSave(){
    if(window.__msmsV4ProfileSaveHook)return;
    const original=window.saveUser;
    if(typeof original!=='function')return;
    window.__msmsV4ProfileSaveHook=true;
    window.saveUser=async function(data={}){
      const profileKeys=['name','shop','email','mobile','username','whatsapp','address','city','state','pin','pinCode','pharmacyReg','gstin','license','hours','holiday','pharmacistName','pharmacist','pharmacistReg','qualification','licenseExpiry'];
      if(!profileKeys.some(k=>Object.prototype.hasOwnProperty.call(data,k))) return original.apply(this,arguments);
      const merged={...(window.currentUser||{}),...data};
      const profile={
        name:String(merged.name||'').trim(),shop:String(merged.shop||'').trim(),email:String(merged.email||'').trim().toLowerCase(),
        mobile:String(merged.mobile||'').trim(),username:String(merged.username||'').trim(),whatsapp:String(merged.whatsapp||'').trim(),
        address:String(merged.address||'').trim(),city:String(merged.city||'').trim(),state:String(merged.state||'').trim(),
        pin:String(merged.pin||merged.pinCode||'').trim(),pharmacyReg:String(merged.pharmacyReg||'').trim(),gstin:String(merged.gstin||'').trim(),
        license:String(merged.license||'').trim(),hours:String(merged.hours||'').trim(),holiday:String(merged.holiday||'').trim(),
        pharmacistName:String(merged.pharmacistName||merged.pharmacist||'').trim(),pharmacistReg:String(merged.pharmacistReg||'').trim(),
        qualification:String(merged.qualification||'').trim(),licenseExpiry:String(merged.licenseExpiry||'').trim()
      };
      if(!profile.name||!profile.shop||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)){
        /* Keep legacy account creation/local UI flows intact when there is no
           authenticated cloud session yet. */
        return original.apply(this,arguments);
      }
      try{
        await api('/api/profile',{method:'POST',body:JSON.stringify(profile)});
        const fresh=await api('/api/profile');
        if(fresh.user){window.currentUser={...(window.currentUser||{}),...fresh.user,photo:fresh.user.profilePhoto||''};window.MSMSProfileAvatar?.renderAll?.(true);window.updateUserUI?.();}
        return true;
      }catch(e){notify(e.message);throw e}
    };
  }

  async function wireProfilePhoto(){
    const input=document.querySelector('#photo-upload'); if(!input||input.dataset.msmsV4==='1')return;
    input.dataset.msmsV4='1';
    input.addEventListener('change',async()=>{
      const file=input.files?.[0]; if(!file)return;
      try{
        input.disabled=true; const out=await uploadFile(file,'profile');
        const saved=await api('/api/profile-photo',{method:'POST',body:JSON.stringify({fileUrl:out.fileUrl})});
        window.currentUser={...(window.currentUser||{}),photo:saved.fileUrl};
        window.MSMSProfileAvatar?.renderAll?.(true);window.updateUserUI?.();
        const img=document.querySelector('#modal-photo');if(img){img.src=saved.fileUrl;img.classList.remove('hidden')}
        document.querySelector('#modal-initials')?.classList.add('hidden');notify('Profile photo saved successfully.');
      }catch(e){notify(e.message)}finally{input.disabled=false}
    });
  }

  function hookLogout(){
    const b=document.querySelector('#logout'); if(!b||b.dataset.msmsV4==='1')return;
    b.dataset.msmsV4='1';
    const clone=b.cloneNode(true); b.replaceWith(clone);
    clone.addEventListener('click',async()=>{
      try{if(token())await api('/api/auth/logout',{method:'POST'});}catch(e){console.warn('Logout:',e.message)}
      localStorage.removeItem('pragatiAuthToken');sessionStorage.removeItem('pragatiCloudSession');localStorage.removeItem('msmsToken');localStorage.removeItem('token');
      document.querySelector('#profile-menu')?.classList.add('hidden');document.querySelector('#app')?.classList.add('hidden');document.querySelector('#public-home')?.classList.remove('hidden');
      notify('You have been logged out.');
    });
  }

  /* Support tickets are server records, not browser-only localStorage. */
  function hookSupport(){
    const save=document.querySelector('#modal-save');
    if(!save||!document.querySelector('#ticket-subject')||!document.querySelector('#ticket-details'))return;
    if(save.dataset.msmsV4Support==='1')return;
    save.dataset.msmsV4Support='1';
    const subject=document.querySelector('#ticket-subject'),details=document.querySelector('#ticket-details');
    if(!subject||!details)return;
    const old=save.onclick;
    save.onclick=async()=>{
      const s=subject.value.trim(),d=details.value.trim();
      if(!s||!d){notify('Enter ticket subject and problem details.');return}
      try{
        save.disabled=true;
        await api('/api/support/tickets',{method:'POST',body:JSON.stringify({subject:s,problemDetails:d})});
        document.querySelector('#account-modal')?.classList.add('hidden');notify('Support ticket raised successfully.');
      }catch(e){notify(e.message)}finally{save.disabled=false}
    };
  }

  /* Replace user-facing undefined/null/NaN values without touching source data. */
  function cleanUserText(){
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);const nodes=[];let n;while((n=walker.nextNode()))nodes.push(n);
    nodes.forEach(x=>{let v=x.nodeValue||'';v=v.replace(/\bundefined\b/g,'—').replace(/\bnull\b/g,'—').replace(/\bNaN\b/g,'0');if(v!==x.nodeValue)x.nodeValue=v});
  }

  function boot(){
    brandNode();hookProfileSave();hookLogout();wireProfilePhoto();hookSupport();cleanUserText();
    new MutationObserver(m=>{for(const x of m)if(x.addedNodes?.length){brandNode();wireProfilePhoto();hookLogout();hookSupport();cleanUserText();}}).observe(document.body,{childList:true,subtree:true});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
  window.MSMSV4Hardening={api,uploadFile,brandNode};
})();
