(function(){
  const apiToken=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const apiHeaders=()=>({Authorization:`Bearer ${apiToken()}`,'Content-Type':'application/json'});
  const profileUrl='/api/profile';
  const safe=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const formatDateTime=v=>{
    if(!v)return '—';
    const d=new Date(String(v).replace(' ','T'));
    return Number.isNaN(d.getTime())?String(v):d.toLocaleString('en-IN',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
  };
  const localPatch=patch=>{
    currentUser={...currentUser,...patch};
    const account=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');
    localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...account,...patch,...currentUser}));
    if(typeof updateUserUI==='function')updateUserUI();
    if(typeof renderAccountFooter==='function')renderAccountFooter();
  };
  async function loadDurableProfile(){
    if(!apiToken())return;
    try{
      const r=await fetch(profileUrl,{headers:apiHeaders()});
      if(!r.ok)throw new Error('Profile load failed');
      const data=await r.json();
      if(data.user){
        const u=data.user;
        localPatch({
          ...u,photo:u.profilePhoto||'',
          city:u.city||'',state:u.state||'',pin:u.pin||'',
          pharmacist:u.pharmacist||u.pharmacistName||'',pharmacistName:u.pharmacistName||u.pharmacist||'',
          qualifications:Array.isArray(u.qualifications)?u.qualifications:((u.qualification||'').split(',').map(x=>x.trim()).filter(Boolean)),
          accountCreated:u.accountCreated||u.createdAt||'',createdAt:u.createdAt||u.accountCreated||'',lastLogin:u.lastLogin||''
        });
      }
    }catch(e){console.warn('Durable profile load skipped:',e.message)}
  }
  window.loadDurableProfile=loadDurableProfile;

  // Persist Shop & User Profile changes to the real MySQL backend as well as the existing local cache.
  const baseSaveUser=window.saveUser;
  window.saveUser=function(patch){
    baseSaveUser?.(patch);
    if(!apiToken())return;
    const account=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');
    const merged={...currentUser,...account,...patch};
    const payload={
      name:merged.name||'',shop:merged.shop||'Pragati Medical Store',email:merged.email||'',mobile:merged.mobile||'',
      username:merged.username||'',whatsapp:merged.whatsapp||'',address:merged.address||'',city:merged.city||'',state:merged.state||'',pin:merged.pin||'',
      pharmacyReg:merged.pharmacyReg||'',gstin:merged.gstin||'',license:merged.license||'',hours:merged.hours||'',holiday:merged.holiday||'',
      pharmacistName:merged.pharmacistName||merged.pharmacist||'',pharmacistReg:merged.pharmacistReg||'',
      qualifications:Array.isArray(merged.qualifications)?merged.qualifications:((merged.qualification||'').split(',').map(x=>x.trim()).filter(Boolean)),
      licenseExpiry:merged.licenseExpiry||''
    };
    fetch(profileUrl,{method:'POST',headers:apiHeaders(),body:JSON.stringify(payload)})
      .then(async r=>{if(!r.ok){const x=await r.json().catch(()=>({}));throw new Error(x.error||'Profile save failed')}return r.json()})
      .then(()=>loadDurableProfile())
      .catch(e=>console.warn('Profile database save pending:',e.message));
  };

  // Replace only the Shop & User Profile dialog. Existing navigation and other administrator dialogs remain untouched.
  window.openCompleteProfile=function(){
    const qualifications=Array.isArray(currentUser.qualifications)?currentUser.qualifications.slice():((currentUser.qualification||'').split(',').map(x=>x.trim()).filter(Boolean));
    const qualificationMarkup=()=>qualifications.map((q,i)=>`<span class="qualification-chip" data-index="${i}">${safe(q)}<button type="button" class="qualification-remove" data-index="${i}" aria-label="Remove qualification">×</button></span>`).join('');
    const hours=currentUser.hours||'';
    const shopInfo=`<div class="account-section profile-edit-section"><div class="profile-section-head"><div><span class="profile-section-kicker">BUSINESS</span><h3>Shop Information</h3><p>Store identity, contact and operating details.</p></div></div><div class="form-grid profile-form-grid"><label>Shop Name<input id="shop-name" value="${safe(currentUser.shop||'Pragati Medical Store')}"></label><label>Owner / Proprietor<input id="owner-full-name" value="${safe(currentUser.name||'')}"></label><label>Pharmacy Registration No.<input id="pharmacy-reg" value="${safe(currentUser.pharmacyReg||'')}"></label><label>GSTIN<input id="gstin" value="${safe(currentUser.gstin||'')}"></label><label>Drug Licence No.<input id="drug-license" value="${safe(currentUser.license||'')}"></label><label>Contact Number<input id="owner-mobile" type="text" inputmode="tel" autocomplete="tel" value="${safe(currentUser.mobile||'')}" placeholder="Enter mobile number"></label><label>Email<input id="owner-email" value="${safe(currentUser.email||'')}" type="email"></label><label>WhatsApp Number<input id="whatsapp" type="text" inputmode="tel" value="${safe(currentUser.whatsapp||'')}" placeholder="WhatsApp number"></label><label class="profile-form-wide">Shop Address<textarea id="shop-address" rows="2" placeholder="Full shop address">${safe(currentUser.address||'')}</textarea></label><label>City<input id="city" value="${safe(currentUser.city||'')}"></label><label>State<input id="state" value="${safe(currentUser.state||'')}"></label><label>PIN Code<input id="pin" value="${safe(currentUser.pin||'')}" inputmode="numeric"></label><label>Opening & Closing Time<input id="hours" value="${safe(hours)}" placeholder="09:00 AM - 10:00 PM"></label><label>Weekly Holiday<input id="holiday" value="${safe(currentUser.holiday||'')}" placeholder="Sunday"></label></div></div>`;
    const userProfile=`<div class="account-section profile-edit-section"><div class="profile-section-head"><div><span class="profile-section-kicker">ACCOUNT</span><h3>Owner / User Profile</h3><p>Identity and login information are linked to your account.</p></div></div><div class="account-photo profile-photo-controls"><div class="profile-avatar"><img id="modal-photo" class="hidden" alt="Profile photo"><span id="modal-initials">${initials()}</span></div><div class="profile-photo-actions"><label class="upload-label">Upload Profile Photo<input id="photo-upload" type="file" accept="image/*"></label><button id="remove-photo" class="secondary remove-photo-btn" type="button">Remove Photo</button></div></div><div class="form-grid profile-form-grid"><label>Username<input id="username" value="${safe(currentUser.username||currentUser.email?.split('@')[0]||'owner')}"></label><label>Role<input value="${safe(currentUser.role||'ADMIN')}" disabled></label><label>Account Created<input value="${safe(formatDateTime(currentUser.createdAt||currentUser.accountCreated))}" disabled readonly></label><label>Last Login<input value="${safe(formatDateTime(currentUser.lastLogin))}" disabled readonly></label><label>Mobile Number<input id="profile-mobile" type="text" inputmode="tel" autocomplete="tel" value="${safe(currentUser.mobile||'')}" placeholder="Enter mobile number"></label><label>Email<input value="${safe(currentUser.email||'')}" type="email" disabled readonly></label></div><div class="profile-readonly-note">Account Created and Last Login are system-generated and cannot be edited.</div></div>`;
    const pharmacy=`<div class="account-section profile-edit-section"><div class="profile-section-head"><div><span class="profile-section-kicker">PHARMACY</span><h3>Pharmacy Details</h3><p>Registered pharmacist and qualification information.</p></div></div><div class="form-grid profile-form-grid"><label>Pharmacist Name<input id="pharmacist" value="${safe(currentUser.pharmacistName||currentUser.pharmacist||'')}" placeholder="Registered pharmacist"></label><label>Registration Number<input id="pharmacist-reg" value="${safe(currentUser.pharmacistReg||'')}" placeholder="Registration number"></label><label class="qualification-entry">Qualification<div class="qualification-input-row"><input id="qualification" value="" placeholder="B.Pharm / D.Pharm"><button id="add-qualification" class="secondary qualification-add-btn" type="button">+ Add</button></div><div id="qualification-list" class="qualification-list">${qualificationMarkup()}</div></label><label>Licence Validity / Expiry<input id="license-expiry" value="${safe(currentUser.licenseExpiry||'')}" type="date"></label></div></div>`;
    modal('Shop & User Profile','Professional profile management for your shop, account and pharmacy details.',`<div class="profile-edit-layout professional-profile-dialog">${shopInfo}${userProfile}${pharmacy}</div>`);
    const photo=$('#modal-photo'), removePhoto=$('#remove-photo');
    const syncPhoto=()=>{const has=!!currentUser.photo;photo.src=currentUser.photo||'';photo.classList.toggle('hidden',!has);$('#modal-initials').classList.toggle('hidden',has);removePhoto.disabled=!has};
    syncPhoto();
    $('#photo-upload').onchange=e=>{const f=e.target.files?.[0];if(!f)return;if(!f.type.startsWith('image/')){notify('Please choose an image file');e.target.value='';return}if(f.size>10*1024*1024){notify('Profile photo must be 10 MB or smaller');e.target.value='';return}const reader=new FileReader();reader.onload=()=>{currentUser.photo=reader.result;saveUser({photo:reader.result});syncPhoto();notify('Profile photo updated')};reader.readAsDataURL(f)};
    removePhoto.onclick=()=>{if(!currentUser.photo)return;currentUser.photo='';saveUser({photo:''});$('#photo-upload').value='';syncPhoto();notify('Profile photo removed')};
    const renderQualifications=()=>{$('#qualification-list').innerHTML=qualificationMarkup()||'<span class="qualification-empty">No qualification added yet.</span>';document.querySelectorAll('.qualification-remove').forEach(btn=>btn.onclick=()=>{qualifications.splice(Number(btn.dataset.index),1);renderQualifications()})};
    $('#add-qualification').onclick=()=>{const input=$('#qualification'),q=input.value.trim();if(!q){notify('Enter a qualification first');input.focus();return}if(qualifications.some(x=>x.toLowerCase()===q.toLowerCase())){notify('This qualification is already added');return}qualifications.push(q);input.value='';renderQualifications();input.focus()};
    renderQualifications();
    $('#modal-save').onclick=async()=>{
      const name=$('#owner-full-name').value.trim(); if(!name){notify('Owner name is required');return}
      const email=$('#owner-email').value.trim(); if(!email){notify('Email is required');return}
      const patch={name,shop:$('#shop-name').value.trim(),pharmacyReg:$('#pharmacy-reg').value.trim(),gstin:$('#gstin').value.trim(),license:$('#drug-license').value.trim(),mobile:($('#profile-mobile').value.trim()||$('#owner-mobile').value.trim()),email,whatsapp:$('#whatsapp').value.trim(),address:$('#shop-address').value.trim(),city:$('#city').value.trim(),state:$('#state').value.trim(),pin:$('#pin').value.trim(),hours:$('#hours').value.trim(),holiday:$('#holiday').value.trim(),username:$('#username').value.trim(),pharmacist:$('#pharmacist').value.trim(),pharmacistName:$('#pharmacist').value.trim(),pharmacistReg:$('#pharmacist-reg').value.trim(),qualifications:qualifications.slice(),qualification:qualifications.join(', '),licenseExpiry:$('#license-expiry').value};
      localPatch(patch);
      try{const r=await fetch(profileUrl,{method:'POST',headers:apiHeaders(),body:JSON.stringify(patch)});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||'Could not save profile to database');await loadDurableProfile();$('#account-modal').classList.add('hidden');notify('Shop and user profile saved to database')}catch(e){notify(e.message)}
    };
  };
  const button=document.querySelector('#view-profile');if(button)button.onclick=()=>window.openCompleteProfile();
  // Refresh durable profile after every authenticated app start/login.
  const oldStart=window.startApp;
  if(typeof oldStart==='function'&&!window.__profileDatabaseStartWrapped){
    window.__profileDatabaseStartWrapped=true;
    window.startApp=function(name){oldStart(name);setTimeout(loadDurableProfile,100)};
  }
  setTimeout(loadDurableProfile,250);
})();
