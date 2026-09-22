/*
 * MSMS FINAL PROFILE AVATAR AUTHORITY
 *
 * Rules:
 *  1. No uploaded profile photo => initials from first + last name (Ashwani Upadhyay => AU).
 *  2. Uploaded /uploads/... profile photo => show the real photo everywhere.
 *  3. Broken/stale photo URL => immediately fall back to initials; never expose IMG alt text.
 *  4. Upload/remove is database-backed through /api/uploads + /api/profile-photo.
 *  5. Header, profile menu, Shop & User Profile, dashboard profile and account footer use one renderer.
 */
(function(){
  'use strict';

  const ACCOUNT_KEY='pragatiMedicalAccount';
  const LEGACY_PHOTO=/default-profile-avatar|ashwani-profile\.jpg/i;
  const PHOTO_PATH=/^\/uploads\/[a-zA-Z0-9._-]+$/;

  const esc=value=>typeof window.escapeHtml==='function'
    ? window.escapeHtml(String(value??''))
    : String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function getUser(){
    try{
      if(typeof currentUser!=='undefined' && currentUser) return currentUser;
      return window.currentUser||{};
    }catch(_){
      return window.currentUser||{};
    }
  }

  function getInitials(name){
    const parts=String(name||'Administrator').trim().split(/\s+/).filter(Boolean);
    if(!parts.length)return 'A';
    if(parts.length===1)return parts[0].charAt(0).toUpperCase()||'A';
    return `${parts[0].charAt(0)}${parts[parts.length-1].charAt(0)}`.toUpperCase();
  }

  function isValidPhoto(photo){
    const value=String(photo||'').trim();
    return !!value && !LEGACY_PHOTO.test(value) && PHOTO_PATH.test(value);
  }

  function photoUrl(photo){
    const value=String(photo||'').trim();
    if(!isValidPhoto(value))return '';
    return value.startsWith('/')?`${location.origin}${value}`:value;
  }

  function initialsMarkup(name){
    return `<span class="profile-avatar-initials" aria-label="Profile photo not uploaded">${esc(getInitials(name))}</span>`;
  }

  function renderContainer(container,name,photo,force){
    if(!container)return;
    const safeName=String(name||'Administrator').trim()||'Administrator';
    const src=photoUrl(photo);
    const existing=container.dataset.msmsAvatarPhoto||'';
    const desired=src||`initials:${getInitials(safeName)}`;

    if(!force && existing===desired)return;
    container.dataset.msmsAvatar='1';
    container.dataset.msmsAvatarPhoto=desired;
    container.setAttribute('aria-label',src?'Profile photo':'Profile initials');

    // The profile edit modal owns stable #modal-photo and #modal-initials nodes.
    // Never replace that container's innerHTML because doing so removes the nodes
    // used by upload/preview/save handlers and makes the real photo test impossible.
    if(container.id==='modal-avatar'){
      const image=container.querySelector('#modal-photo');
      const initial=container.querySelector('#modal-initials');
      if(image&&initial){
        image.alt='';
        image.setAttribute('aria-hidden','true');
        if(src){
          image.src=src;
          image.classList.remove('hidden');
          initial.classList.add('hidden');
          container.classList.add('has-photo');
          image.onerror=()=>{
            image.classList.add('hidden');
            image.removeAttribute('src');
            initial.textContent=getInitials(safeName);
            initial.classList.remove('hidden');
            container.classList.remove('has-photo');
            container.dataset.msmsAvatarPhoto=`initials:${getInitials(safeName)}`;
          };
        }else{
          image.classList.add('hidden');
          image.removeAttribute('src');
          initial.textContent=getInitials(safeName);
          initial.classList.remove('hidden');
          container.classList.remove('has-photo');
        }
        return;
      }
    }

    if(src){
      container.innerHTML=`<img class="profile-avatar-image" src="${esc(src)}" alt="" aria-hidden="true"><span class="profile-avatar-initials" hidden>${esc(getInitials(safeName))}</span>`;
      const image=container.querySelector('img');
      if(image){
        image.addEventListener('error',()=>{
          // A stale/removed server file must never expose the IMG alt text.
          container.dataset.msmsAvatarPhoto=`initials:${getInitials(safeName)}`;
          container.innerHTML=initialsMarkup(safeName);
          container.classList.remove('has-photo');
        },{once:true});
      }
      container.classList.add('has-photo');
    }else{
      container.innerHTML=initialsMarkup(safeName);
      container.classList.remove('has-photo');
    }
  }

  function renderAll(force=false){
    const user=getUser();
    const name=String(user.name||'Administrator');
    const photo=String(user.photo||'');

    document.querySelectorAll('.profile > .profile-avatar, .profile-menu .menu-user .profile-avatar, .admin-avatar, .footer-avatar, .dashboard-profile-avatar, .account-photo .profile-avatar, [data-msms-avatar="1"]').forEach(container=>renderContainer(container,name,photo,force));
  }

  function writeAccountPhoto(photo){
    try{
      const old=JSON.parse(localStorage.getItem(ACCOUNT_KEY)||'{}');
      localStorage.setItem(ACCOUNT_KEY,JSON.stringify({...old,...getUser(),photo:photo||''}));
    }catch(_){/* local cache is best effort */}
  }

  function token(){
    return localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  }

  async function apiJson(url,options={}){
    const headers={...(options.headers||{})};
    if(!headers['Content-Type'])headers['Content-Type']='application/json';
    const t=token();
    if(t)headers.Authorization=`Bearer ${t}`;
    const response=await fetch(url,{...options,headers});
    let result={};
    try{result=await response.json()}catch(_){result={}};
    if(!response.ok)throw new Error(result.error||`Request failed (${response.status})`);
    return result;
  }

  function fileAsDataUrl(file){
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onerror=()=>reject(new Error('Could not read the selected profile photo.'));
      reader.onload=()=>resolve(reader.result);
      reader.readAsDataURL(file);
    });
  }

  async function uploadProfilePhoto(file){
    const data=await fileAsDataUrl(file);
    const uploaded=await apiJson('/api/uploads',{
      method:'POST',
      body:JSON.stringify({fileName:file.name,mimeType:file.type,data,purpose:'profile-photo'})
    });
    await apiJson('/api/profile-photo',{
      method:'POST',
      body:JSON.stringify({fileUrl:uploaded.fileUrl})
    });
    return uploaded.fileUrl;
  }

  async function removeProfilePhoto(){
    const oldPhoto=String(getUser().photo||'').trim();
    await apiJson('/api/profile-photo',{method:'DELETE',body:JSON.stringify({fileUrl:oldPhoto})});
    // The DB is cleared first. Removing the physical file is best effort and is not allowed to
    // make the user appear to still have a photo.
    if(PHOTO_PATH.test(oldPhoto)){
      try{await apiJson('/api/uploads',{method:'DELETE',body:JSON.stringify({fileUrl:oldPhoto})})}catch(_){/* safe cleanup only */}
    }
  }

  async function bindProfilePhotoControls(){
    const input=document.getElementById('photo-upload');
    const remove=document.getElementById('remove-photo');
    if(!input)return;

    const syncModal=()=>{
      const user=getUser();
      const name=String(user.name||'Administrator');
      const photo=String(user.photo||'');
      const container=document.getElementById('modal-photo')?.closest('.profile-avatar');
      if(container)renderContainer(container,name,photo,true);
      if(remove)remove.disabled=!isValidPhoto(photo);
    };

    // Override legacy FileReader/localStorage-only handlers with the real server-backed flow.
    input.onchange=async event=>{
      const file=event.target.files?.[0];
      if(!file)return;
      if(!['image/jpeg','image/png','image/webp'].includes(file.type)){
        window.notify?.('Choose a JPG, PNG or WEBP profile photo');
        input.value='';
        return;
      }
      if(file.size>10*1024*1024){
        window.notify?.('Profile photo must be 10 MB or smaller');
        input.value='';
        return;
      }
      try{
        window.notify?.('Uploading profile photo...');
        const url=await uploadProfilePhoto(file);
        if(typeof currentUser!=='undefined' && currentUser){ currentUser.photo=url; }
        else window.currentUser={...getUser(),photo:url};
        writeAccountPhoto(url);
        renderAll(true);
        syncModal();
        window.notify?.('Profile photo uploaded and saved to database');
      }catch(error){
        window.notify?.(error.message||'Profile photo upload failed');
      }finally{
        input.value='';
      }
    };

    if(remove){
      remove.onclick=async()=>{
        if(!isValidPhoto(getUser().photo)){
          syncModal();
          return;
        }
        try{
          window.notify?.('Removing profile photo...');
          await removeProfilePhoto();
          if(typeof currentUser!=='undefined' && currentUser){ currentUser.photo=''; }
          else window.currentUser={...getUser(),photo:''};
          writeAccountPhoto('');
          renderAll(true);
          syncModal();
          window.notify?.('Profile photo removed. Initials avatar restored.');
        }catch(error){
          window.notify?.(error.message||'Profile photo could not be removed');
        }
      };
    }

    syncModal();
  }

  function wrapProfileOpeners(){
    const originalOpen=window.openCompleteProfile;
    if(typeof originalOpen==='function'&&!originalOpen.__msmsAvatarWrapped){
      const wrapped=function(){
        const result=originalOpen.apply(this,arguments);
        setTimeout(bindProfilePhotoControls,0);
        setTimeout(()=>renderAll(true),0);
        return result;
      };
      wrapped.__msmsAvatarWrapped=true;
      window.openCompleteProfile=wrapped;
    }

    const originalComplete=window.completeProfile;
    if(typeof originalComplete==='function'&&!originalComplete.__msmsAvatarWrapped){
      const wrapped=function(){
        if(typeof window.openCompleteProfile==='function')return window.openCompleteProfile.apply(this,arguments);
        const result=originalComplete.apply(this,arguments);
        setTimeout(bindProfilePhotoControls,0);
        return result;
      };
      wrapped.__msmsAvatarWrapped=true;
      window.completeProfile=wrapped;
    }
  }

  // Expose one small public API for other modules that need to refresh profile visuals.
  window.MSMSProfileAvatar={
    getInitials,
    isValidPhoto,
    renderAll,
    bindProfilePhotoControls
  };

  // Keep every update path synchronized with the same avatar renderer.
  const originalUpdate=window.updateUserUI;
  if(typeof originalUpdate==='function'&&!originalUpdate.__msmsAvatarWrapped){
    const wrapped=function(){
      const result=originalUpdate.apply(this,arguments);
      setTimeout(()=>renderAll(true),0);
      return result;
    };
    wrapped.__msmsAvatarWrapped=true;
    window.updateUserUI=wrapped;
  }

  wrapProfileOpeners();
  renderAll(true);
  setTimeout(()=>{wrapProfileOpeners();renderAll(true)},100);
  setTimeout(()=>{wrapProfileOpeners();renderAll(true)},800);

  const observer=new MutationObserver(()=>{
    wrapProfileOpeners();
    renderAll(false);
  });
  observer.observe(document.body,{childList:true,subtree:true});

  document.addEventListener('DOMContentLoaded',()=>{
    wrapProfileOpeners();
    renderAll(true);
  });
})();
