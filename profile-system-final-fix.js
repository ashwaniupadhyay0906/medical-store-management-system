/*
 * FINAL PROFILE SYSTEM FIX
 * Single source of truth for user identity, profile save, avatar preview and DB sync.
 * Existing UI/layout is preserved.
 */
(function(){
  'use strict';

  const ACCOUNT_KEY='pragatiMedicalAccount';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const headers=()=>({Authorization:`Bearer ${token()}`,'Content-Type':'application/json'});
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const validPhoto=v=>/^\/uploads\/[a-zA-Z0-9._-]+$/.test(String(v||'').trim());

  function account(){try{return JSON.parse(localStorage.getItem(ACCOUNT_KEY)||'{}')||{}}catch{return {}}}
  function cache(patch){
    const merged={...account(),...patch};
    try{localStorage.setItem(ACCOUNT_KEY,JSON.stringify(merged))}catch{}
    if(typeof currentUser!=='undefined')Object.assign(currentUser,patch);
  }

  async function api(path,options={}){
    const response=await fetch(path,{...options,headers:{...headers(),...(options.headers||{})}});
    let data={};try{data=await response.json()}catch{}
    if(!response.ok)throw new Error(data.error||`Request failed (${response.status})`);
    return data;
  }

  function initials(name){
    const parts=String(name||'Administrator').trim().split(/\s+/).filter(Boolean);
    if(!parts.length)return 'A';
    if(parts.length===1)return parts[0][0].toUpperCase();
    return `${parts[0][0]}${parts[parts.length-1][0]}`.toUpperCase();
  }

  function current(){return typeof currentUser!=='undefined'&&currentUser?currentUser:account()}

  function syncIdentity(){
    const u=current(),name=String(u.name||'Administrator').trim()||'Administrator';
    const email=String(u.email||'').trim();
    const i=initials(name);
    const pageTitle=document.querySelector('#page-title');
    if(pageTitle&&typeof timeGreeting==='function')pageTitle.textContent=`${timeGreeting()}, ${name} 👋`;
    const profileName=document.querySelector('#profile-name');
    if(profileName)profileName.innerHTML=`${esc(name)}<small>${esc(u.role||'Administrator')}</small>`;
    const menuName=document.querySelector('#menu-name');
    if(menuName)menuName.textContent=name;
    const menuEmail=document.querySelector('#menu-email');
    if(menuEmail)menuEmail.textContent=u.role||'Administrator';
    const profileInitials=document.querySelector('#profile-initials');
    if(profileInitials)profileInitials.textContent=i;
    const menuInitials=document.querySelector('#menu-initials');
    if(menuInitials)menuInitials.textContent=i;
    window.MSMSProfileAvatar?.renderAll?.(true);
    window.renderAccountFooter?.();
  }

  async function loadProfile(){
    if(!token())return null;
    try{
      const result=await api('/api/profile',{method:'GET'});
      const u=result.user;
      if(!u)return null;
      const patch={
        ...u,
        photo:u.profilePhoto||'',
        createdAt:u.createdAt||u.accountCreated||'',
        accountCreated:u.accountCreated||u.createdAt||'',
        lastLogin:u.lastLogin||'',
        pharmacist:u.pharmacist||u.pharmacistName||'',
        pharmacistName:u.pharmacistName||u.pharmacist||'',
        qualifications:Array.isArray(u.qualifications)?u.qualifications:((u.qualification||'').split(',').map(x=>x.trim()).filter(Boolean)),
        qualification:Array.isArray(u.qualifications)?u.qualifications.join(', '):(u.qualification||'')
      };
      // /api/profile is the authoritative current-session identity. Keep it
      // available to all later UI/cache layers so stale app_state cannot rename the user.
      window.__MSMS_AUTH_USER={...(window.__MSMS_AUTH_USER||{}),...u};
      cache(patch);
      syncIdentity();
      return patch;
    }catch(error){
      console.warn('Final profile load skipped:',error.message);
      return null;
    }
  }

  function profileBody(){
    const u=current();
    const qualifications=Array.isArray(u.qualifications)?u.qualifications.slice():String(u.qualification||'').split(',').map(x=>x.trim()).filter(Boolean);
    const chips=()=>qualifications.map((q,i)=>`<span class="qualification-chip" data-index="${i}">${esc(q)}<button type="button" class="qualification-remove" data-index="${i}" aria-label="Remove qualification">×</button></span>`).join('');
    return {qualifications,html:`
      <div class="profile-edit-layout professional-profile-dialog">
        <div class="account-section profile-edit-section">
          <div class="profile-section-head"><div><span class="profile-section-kicker">BUSINESS</span><h3>Shop Information</h3><p>Store identity, contact and operating details.</p></div></div>
          <div class="form-grid profile-form-grid">
            <label>Shop Name<input id="shop-name" value="${esc(u.shop||'Pragati Medical Store')}"></label>
            <label>Owner / Proprietor<input id="owner-full-name" value="${esc(u.name||'')}"></label>
            <label>Pharmacy Registration No.<input id="pharmacy-reg" value="${esc(u.pharmacyReg||'')}"></label>
            <label>GSTIN<input id="gstin" value="${esc(u.gstin||'')}"></label>
            <label>Drug Licence No.<input id="drug-license" value="${esc(u.license||'')}"></label>
            <label>Contact Number<input id="owner-mobile" value="${esc(u.mobile||'')}" inputmode="tel"></label>
            <label>Email<input id="owner-email" value="${esc(u.email||'')}" type="email"></label>
            <label>WhatsApp Number<input id="whatsapp" value="${esc(u.whatsapp||'')}" inputmode="tel"></label>
            <label class="profile-form-wide">Shop Address<textarea id="shop-address" rows="2">${esc(u.address||'')}</textarea></label>
            <label>City<input id="city" value="${esc(u.city||'')}"></label>
            <label>State<input id="state" value="${esc(u.state||'')}"></label>
            <label>PIN Code<input id="pin" value="${esc(u.pin||'')}" inputmode="numeric"></label>
            <label>Opening & Closing Time<input id="hours" value="${esc(u.hours||'')}" placeholder="09:00 AM - 10:00 PM"></label>
            <label>Weekly Holiday<input id="holiday" value="${esc(u.holiday||'')}" placeholder="Sunday"></label>
          </div>
        </div>

        <div class="account-section profile-edit-section">
          <div class="profile-section-head"><div><span class="profile-section-kicker">ACCOUNT</span><h3>Owner / User Profile</h3><p>Identity and login information are linked to your account.</p></div></div>
          <div class="account-photo profile-photo-controls">
            <div class="profile-avatar profile-photo-clickable" id="modal-avatar">
              <img id="modal-photo" class="hidden" alt="" aria-hidden="true"><span id="modal-initials">${esc(initials(u.name))}</span>
            </div>
            <div class="profile-photo-actions"><label class="upload-label">Upload Profile Photo<input id="photo-upload" type="file" accept="image/jpeg,image/png,image/webp"></label><button id="remove-photo" class="secondary remove-photo-btn" type="button">Remove Photo</button></div>
          </div>
          <div class="form-grid profile-form-grid">
            <label>Username<input id="username" value="${esc(u.username||u.email?.split('@')[0]||'owner')}"></label>
            <label>Role<input value="${esc(u.role||'ADMIN')}" disabled></label>
            <label>Account Created<input value="${esc(formatDate(u.createdAt||u.accountCreated))}" disabled readonly></label>
            <label>Last Login<input value="${esc(formatDate(u.lastLogin))}" disabled readonly></label>
            <label>Mobile Number<input id="profile-mobile" value="${esc(u.mobile||'')}" inputmode="tel"></label>
            <label>Email<input value="${esc(u.email||'')}" type="email" disabled readonly></label>
          </div>
          <div class="profile-readonly-note">Account Created and Last Login are system-generated and cannot be edited.</div>
        </div>

        <div class="account-section profile-edit-section">
          <div class="profile-section-head"><div><span class="profile-section-kicker">PHARMACY</span><h3>Pharmacy Details</h3><p>Registered pharmacist and qualification information.</p></div></div>
          <div class="form-grid profile-form-grid">
            <label>Pharmacist Name<input id="pharmacist" value="${esc(u.pharmacistName||u.pharmacist||'')}"></label>
            <label>Registration Number<input id="pharmacist-reg" value="${esc(u.pharmacistReg||'')}"></label>
            <label>Qualification<div class="qualification-input-row"><input id="qualification" value="" placeholder="B.Pharm / D.Pharm"><button id="add-qualification" class="secondary qualification-add-btn" type="button">+ Add</button></div><div id="qualification-list" class="qualification-list">${chips()}</div></label>
            <label>Licence Validity / Expiry<input id="license-expiry" value="${esc(u.licenseExpiry||'')}" type="date"></label>
          </div>
        </div>
      </div>`};
  }

  function formatDate(value){
    if(!value)return '—';
    const d=new Date(String(value).replace(' ','T'));
    return Number.isNaN(d.getTime())?String(value):d.toLocaleString('en-IN',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
  }

  function setModalPhoto(){
    const u=current(),photo=document.querySelector('#modal-photo'),initial=document.querySelector('#modal-initials'),remove=document.querySelector('#remove-photo');
    if(!photo||!initial)return;
    const has=validPhoto(u.photo);
    photo.src=has?u.photo:'';
    photo.classList.toggle('hidden',!has);
    initial.textContent=initials(u.name);
    initial.classList.toggle('hidden',has);
    if(remove)remove.disabled=!has;
    const avatar=document.querySelector('#modal-avatar');
    if(avatar)avatar.classList.toggle('has-photo',has);
  }

  async function uploadPhoto(file){
    if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Choose a JPG, PNG or WEBP profile photo.');
    if(file.size>10*1024*1024)throw new Error('Profile photo must be 10 MB or smaller.');
    const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('Could not read the selected photo.'));r.readAsDataURL(file)});
    const uploaded=await api('/api/uploads',{method:'POST',body:JSON.stringify({fileName:file.name,mimeType:file.type,data,purpose:'profile-photo'})});
    await api('/api/profile-photo',{method:'POST',body:JSON.stringify({fileUrl:uploaded.fileUrl})});
    cache({photo:uploaded.fileUrl});
    syncIdentity();
    setModalPhoto();
  }

  async function removePhoto(){
    const u=current();
    if(!validPhoto(u.photo))return;
    const old=u.photo;
    await api('/api/profile-photo',{method:'DELETE',body:JSON.stringify({fileUrl:old})});
    try{await api('/api/uploads',{method:'DELETE',body:JSON.stringify({fileUrl:old})})}catch{}
    cache({photo:''});
    syncIdentity();
    setModalPhoto();
  }

  function bindPreview(){
    if(document.body.dataset.msmsProfilePreviewBound)return;
    document.body.dataset.msmsProfilePreviewBound='1';
    document.addEventListener('click',event=>{
      const img=event.target.closest('.profile-avatar img');
      if(!img||img.classList.contains('hidden')||!img.getAttribute('src'))return;
      event.preventDefault();
      event.stopPropagation();
      openPreview(img.currentSrc||img.src);
    },true);
  }

  function openPreview(src){
    if(!src)return;
    let overlay=document.querySelector('#profile-photo-preview');
    if(!overlay){
      overlay=document.createElement('div');
      overlay.id='profile-photo-preview';
      overlay.innerHTML='<div class="profile-photo-preview-backdrop"></div><section class="profile-photo-preview-card" role="dialog" aria-modal="true" aria-label="Profile photo preview"><button type="button" class="profile-photo-preview-close" aria-label="Close">×</button><img alt="Profile photo preview"></section>';
      document.body.appendChild(overlay);
      const close=()=>overlay.classList.add('hidden');
      overlay.querySelector('.profile-photo-preview-close').onclick=close;
      overlay.querySelector('.profile-photo-preview-backdrop').onclick=close;
      overlay.addEventListener('click',e=>{if(e.target===overlay)close()});
    }
    overlay.querySelector('img').src=src;
    overlay.classList.remove('hidden');
  }

  document.addEventListener('keydown',event=>{if(event.key==='Escape')document.querySelector('#profile-photo-preview')?.classList.add('hidden')});

  async function openProfile(){
    await loadProfile();
    const built=profileBody();
    if(typeof modal!=='function')return;
    modal('Shop & User Profile','Professional profile management for your shop, account and pharmacy details.',built.html,'Save changes');
    setModalPhoto();

    let qualifications=built.qualifications;
    const list=document.querySelector('#qualification-list');
    const renderQualifications=()=>{
      if(!list)return;
      list.innerHTML=qualifications.length?qualifications.map((q,i)=>`<span class="qualification-chip" data-index="${i}">${esc(q)}<button type="button" class="qualification-remove" data-index="${i}" aria-label="Remove qualification">×</button></span>`).join(''):'<span class="qualification-empty">No qualification added yet.</span>';
      list.querySelectorAll('.qualification-remove').forEach(btn=>btn.onclick=()=>{qualifications.splice(Number(btn.dataset.index),1);renderQualifications()});
    };
    renderQualifications();

    document.querySelector('#add-qualification')?.addEventListener('click',()=>{
      const input=document.querySelector('#qualification'),q=input?.value.trim();
      if(!q){notify('Enter a qualification first');input?.focus();return}
      if(qualifications.some(x=>x.toLowerCase()===q.toLowerCase())){notify('This qualification is already added');return}
      qualifications.push(q);input.value='';renderQualifications();input.focus();
    });

    // This modal owns the profile-photo controls. Bind them directly here so the
    // handler cannot be lost/overwritten by another avatar module after the modal
    // has been rendered. The upload/remove operations remain server + MySQL backed.
    const photoInput=document.querySelector('#photo-upload');
    const removeButton=document.querySelector('#remove-photo');
    // Mark these controls as owned by the authoritative profile system before
    // MutationObserver-based legacy modules can attach a competing handler.
    if(photoInput)photoInput.dataset.dbPhotoHandler='authoritative-profile-system';
    if(removeButton)removeButton.dataset.dbPhotoHandler='authoritative-profile-system';
    if(photoInput){
      photoInput.onchange=async event=>{
        const file=event.target.files?.[0];
        if(!file)return;
        try{
          notify('Uploading profile photo...');
          await uploadPhoto(file);
          if(typeof window.__MSMS_AUTH_USER==='object'&&window.__MSMS_AUTH_USER){
            window.__MSMS_AUTH_USER.photo=current().photo||'';
          }
          setModalPhoto();
          if(window.MSMSProfileAvatar?.renderAll)window.MSMSProfileAvatar.renderAll(true);
          notify('Profile photo uploaded and saved to database');
        }catch(error){
          notify(error.message||'Profile photo upload failed');
          setModalPhoto();
        }finally{event.target.value=''}
      };
    }
    if(removeButton){
      removeButton.onclick=async()=>{
        if(!validPhoto(current().photo)){setModalPhoto();return}
        removeButton.disabled=true;
        try{
          notify('Removing profile photo...');
          await removePhoto();
          if(typeof window.__MSMS_AUTH_USER==='object'&&window.__MSMS_AUTH_USER){
            window.__MSMS_AUTH_USER.photo='';
          }
          setModalPhoto();
          if(window.MSMSProfileAvatar?.renderAll)window.MSMSProfileAvatar.renderAll(true);
          notify('Profile photo removed. Initials avatar restored.');
        }catch(error){
          setModalPhoto();
          notify(error.message||'Profile photo could not be removed');
        }
      };
    }

    const save=document.querySelector('#modal-save');
    if(save)save.onclick=async()=>{
      const name=document.querySelector('#owner-full-name')?.value.trim();
      const shop=document.querySelector('#shop-name')?.value.trim();
      const email=document.querySelector('#owner-email')?.value.trim().toLowerCase();
      if(!name){notify('Owner name is required');return}
      if(!shop){notify('Shop name is required');return}
      if(!/^\S+@\S+\.\S+$/.test(email)){notify('Enter a valid email address');return}
      const patch={
        name,shop,email,
        username:document.querySelector('#username')?.value.trim()||email.split('@')[0],
        mobile:(document.querySelector('#profile-mobile')?.value.trim()||document.querySelector('#owner-mobile')?.value.trim()||''),
        whatsapp:document.querySelector('#whatsapp')?.value.trim()||'',
        address:document.querySelector('#shop-address')?.value.trim()||'',
        city:document.querySelector('#city')?.value.trim()||'',
        state:document.querySelector('#state')?.value.trim()||'',
        pin:document.querySelector('#pin')?.value.trim()||'',
        hours:document.querySelector('#hours')?.value.trim()||'',
        holiday:document.querySelector('#holiday')?.value.trim()||'',
        pharmacyReg:document.querySelector('#pharmacy-reg')?.value.trim()||'',
        gstin:document.querySelector('#gstin')?.value.trim()||'',
        license:document.querySelector('#drug-license')?.value.trim()||'',
        pharmacistName:document.querySelector('#pharmacist')?.value.trim()||'',
        pharmacistReg:document.querySelector('#pharmacist-reg')?.value.trim()||'',
        qualifications:qualifications.slice(),
        qualification:qualifications.join(', '),
        licenseExpiry:document.querySelector('#license-expiry')?.value||''
      };
      save.disabled=true;
      try{
        await api('/api/profile',{method:'POST',body:JSON.stringify(patch)});
        const fresh=await loadProfile();
        if(!fresh)cache(patch);
        document.querySelector('#account-modal')?.classList.add('hidden');
        syncIdentity();
        notify('Shop and user profile saved successfully');
      }catch(error){
        notify(error.message||'Could not save profile to database');
      }finally{save.disabled=false}
    };
  }

  function install(){
    bindPreview();
    const button=document.querySelector('#view-profile');
    if(button)button.onclick=e=>{e.preventDefault();e.stopPropagation();openProfile()};
    syncIdentity();
    if(token())setTimeout(loadProfile,50);
  }

  install();
  document.addEventListener('DOMContentLoaded',install,{once:true});
  window.MSMSProfileSystem={loadProfile,openProfile,openPreview,initials,syncIdentity};
})();
