function renderAccountFooter(){
  const footer=document.querySelector('#account-footer');
  if(!footer||!currentUser)return;

  const displayName=currentUser.name||'Administrator';
  const initials=displayName.split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase();
  const photo=currentUser.photo
    ? `<img src="${currentUser.photo}" alt="${displayName} profile photo">`
    : initials;

  const shopFields=[
    ['Shop Name',currentUser.shop],
    ['Owner / Proprietor',displayName],
    ['Contact Number',currentUser.mobile],
    ['Email',currentUser.email],
    ['WhatsApp Number',currentUser.whatsapp],
    ['Shop Address',currentUser.address],
    ['City',currentUser.city],
    ['State',currentUser.state],
    ['PIN Code',currentUser.pin],
    ['Opening & Closing Time',currentUser.hours],
    ['Weekly Holiday',currentUser.holiday]
  ];

  const userFields=[
    ['Username',currentUser.username],
    ['Email',currentUser.email],
    ['Mobile Number',currentUser.mobile],
    ['Role','Administrator'],
    ['Account Created',currentUser.createdAt||currentUser.accountCreated||'—']
  ];

  const licenceFields=[
    ['Pharmacy Registration No.',currentUser.pharmacyReg],
    ['GSTIN',currentUser.gstin],
    ['Drug Licence No.',currentUser.license],
    ['Pharmacist Name',currentUser.pharmacistName],
    ['Registration Number',currentUser.pharmacistReg],
    ['Qualification',currentUser.qualification],
    ['Licence Validity / Expiry',currentUser.licenseExpiry]
  ];

  const fieldMarkup=(items)=>items
    .filter(([,value])=>value!==undefined&&value!==null&&String(value).trim()!=='')
    .map(([label,value])=>`<div class="footer-field"><span>${label}</span><strong>${value}</strong></div>`)
    .join('');

  footer.innerHTML=`
    <div class="footer-sections">
      <section class="footer-section administrator-section">
        <h3 class="footer-section-title">Administrator</h3>
        <div class="admin-profile">
          <div class="admin-avatar">${photo}</div>
          <div>
            <div class="admin-name">${displayName}</div>
            <span class="admin-role">Administrator</span>
          </div>
        </div>
      </section>

      <section class="footer-section shop-section">
        <h3 class="footer-section-title">Shop & User Profile</h3>
        <div class="footer-fields">${fieldMarkup(shopFields.concat(userFields))}</div>
      </section>

      <section class="footer-section licence-section">
        <h3 class="footer-section-title">Licence & Business</h3>
        <div class="footer-fields">${fieldMarkup(licenceFields)}</div>
      </section>
    </div>`;
}

function openCompleteProfile(){
  const shopInfo=`
    <div class="account-section profile-edit-section">
      <h3>Shop information</h3>
      <div class="form-grid profile-form-grid">
        <label>Shop Name<input id="shop-name" value="${val('shop','Pragati Medical Store')}"></label>
        <label>Owner / Proprietor<input id="owner-full-name" value="${val('name')}"></label>
        <label>Pharmacy Registration No.<input id="pharmacy-reg" value="${val('pharmacyReg')}"></label>
        <label>GSTIN<input id="gstin" value="${val('gstin')}"></label>
        <label>Drug Licence No.<input id="drug-license" value="${val('license')}"></label>
        <label>Contact Number<input id="owner-mobile" value="${val('mobile')}"></label>
        <label>Email<input id="owner-email" value="${val('email')}" type="email"></label>
        <label>WhatsApp Number<input id="whatsapp" value="${val('whatsapp')}"></label>
        <label class="profile-form-wide">Shop Address<input id="shop-address" value="${val('address')}"></label>
        <label>City<input id="city" value="${val('city')}"></label>
        <label>State<input id="state" value="${val('state')}"></label>
        <label>PIN Code<input id="pin" value="${val('pin')}"></label>
        <label>Opening & Closing Time<input id="hours" value="${val('hours','09:00 AM - 10:00 PM')}"></label>
        <label>Weekly Holiday<input id="holiday" value="${val('holiday','Sunday')}"></label>
      </div>
    </div>`;

  const userProfile=`
    <div class="account-section profile-edit-section">
      <h3>User profile</h3>
      <div class="account-photo profile-photo-controls">
        <div class="profile-avatar">
          <img id="modal-photo" class="hidden" alt="Profile photo">
          <span id="modal-initials">${initials()}</span>
        </div>
        <div class="profile-photo-actions">
          <label class="upload-label">Upload Profile Photo<input id="photo-upload" type="file" accept="image/*"></label>
          <button id="remove-photo" class="secondary remove-photo-btn" type="button">Remove Photo</button>
        </div>
      </div>
      <div class="form-grid profile-form-grid">
        <label>Username<input id="username" value="${val('username',currentUser.email.split('@')[0]||'owner')}"></label>
        <label>Role<input value="${val('role','Owner')}" disabled></label>
        <label>Account Created<input value="${val('created','03 Aug 2026')}" disabled></label>
        <label>Last Login<input value="${new Date().toLocaleString()}" disabled></label>
        <label>Mobile Number<input value="${val('mobile')}" disabled></label>
        <label>Email<input value="${val('email')}" type="email" disabled></label>
      </div>
    </div>`;

  const pharmacy=`
    <div class="account-section profile-edit-section">
      <h3>Pharmacy details</h3>
      <div class="form-grid profile-form-grid">
        <label>Pharmacist Name<input id="pharmacist" value="${val('pharmacist')}" placeholder="Registered pharmacist"></label>
        <label>Registration Number<input id="pharmacist-reg" value="${val('pharmacistReg')}" placeholder="Registration number"></label>
        <label>Qualification<input id="qualification" value="${val('qualification')}" placeholder="B.Pharm / D.Pharm"></label>
        <label>Licence Validity / Expiry<input id="license-expiry" value="${val('licenseExpiry')}" type="date"></label>
      </div>
    </div>`;

  modal('Shop & User Profile','Fill your shop, owner and pharmacy information.',`<div class="profile-edit-layout">${shopInfo}${userProfile}${pharmacy}</div>`);

  const photo=$('#modal-photo');
  const removePhoto=$('#remove-photo');
  const syncPhotoState=()=>{
    const hasPhoto=!!currentUser.photo;
    photo.src=currentUser.photo||'';
    photo.classList.toggle('hidden',!hasPhoto);
    $('#modal-initials').classList.toggle('hidden',hasPhoto);
    removePhoto.disabled=!hasPhoto;
  };
  syncPhotoState();

  $('#photo-upload').onchange=event=>{
    const file=event.target.files[0];
    if(!file)return;
    if(!file.type.startsWith('image/')){notify('Please choose an image file');event.target.value='';return}
    if(file.size>2*1024*1024){notify('Profile photo must be 2 MB or smaller');event.target.value='';return}
    const reader=new FileReader();
    reader.onload=()=>{
      currentUser.photo=reader.result;
      saveUser({photo:reader.result});
      syncPhotoState();
      renderAccountFooter();
      notify('Profile photo updated');
    };
    reader.readAsDataURL(file);
  };

  removePhoto.onclick=()=>{
    if(!currentUser.photo)return;
    currentUser.photo='';
    saveUser({photo:''});
    $('#photo-upload').value='';
    syncPhotoState();
    renderAccountFooter();
    notify('Profile photo removed');
  };

  $('#modal-save').onclick=()=>{
    const name=$('#owner-full-name').value.trim();
    if(!name){notify('Owner name is required');return}
    saveUser({
      name,shop:$('#shop-name').value.trim(),pharmacyReg:$('#pharmacy-reg').value.trim(),
      gstin:$('#gstin').value.trim(),license:$('#drug-license').value.trim(),
      mobile:$('#owner-mobile').value.trim(),email:$('#owner-email').value.trim(),
      whatsapp:$('#whatsapp').value.trim(),address:$('#shop-address').value.trim(),
      city:$('#city').value.trim(),state:$('#state').value.trim(),pin:$('#pin').value.trim(),
      hours:$('#hours').value.trim(),holiday:$('#holiday').value.trim(),
      username:$('#username').value.trim(),pharmacist:$('#pharmacist').value.trim(),
      pharmacistReg:$('#pharmacist-reg').value.trim(),qualification:$('#qualification').value.trim(),
      licenseExpiry:$('#license-expiry').value
    });
    $('#account-modal').classList.add('hidden');
    renderAccountFooter();
    notify('Shop and profile details saved');
  };
}

$('#view-profile').onclick=openCompleteProfile;
const updateBaseUserUI=updateUserUI;
updateUserUI=function(){updateBaseUserUI();renderAccountFooter()};
renderAccountFooter();
const baseOpenPage=openPage;
openPage=function(page){
  baseOpenPage(page);
  if(page==='dashboard'&&currentUser&&currentUser.name){
    $('#page-title').textContent=`${timeGreeting()}, ${currentUser.name} 👋`;
  }
};
document.querySelector('#nav').addEventListener('click',event=>{
  if(event.target.closest('[data-page="dashboard"]'))
    setTimeout(()=>{
      if(currentUser&&currentUser.name)
        $('#page-title').textContent=`${timeGreeting()}, ${currentUser.name} 👋`;
    },0);
});
setTimeout(()=>{
  const creator=[...document.querySelectorAll('.public-contact p')].find(item=>item.textContent.trim()==='Ashwani Upadhyay');
  if(creator)creator.textContent='Ashwani Upadhyay (MCA)';
},0);
