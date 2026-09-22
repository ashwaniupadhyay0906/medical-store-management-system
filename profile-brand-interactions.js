/* Professional brand, profile-photo controls and account-specific welcome message. */
(function(){
  const logoPath='assets/pragati-medical-logo.png';
  const $=selector=>document.querySelector(selector);

  function showPhotoPreview(src,name){
    if(!src)return;
    modal('Profile Photo',name||'Your uploaded profile photo',`<div class="profile-photo-preview"><img src="${src}" alt="Profile photo preview"></div>`,'Close');
    $('#modal-save').onclick=()=>$('#account-modal').classList.add('hidden');
  }

  function updateWelcome(){
    const title=$('#page-title');
    if(!title||!window.currentUser||!currentUser.name)return;
    const greeting=document.createElement('span');
    greeting.textContent=`${typeof timeGreeting==='function'?timeGreeting():'Welcome'}, ${currentUser.name} 👋`;
    const welcome=document.createElement('span');
    welcome.className='store-welcome';
    welcome.textContent='Welcome to Medical Store Management System';
    title.className='has-store-welcome';
    title.replaceChildren(greeting,welcome);
  }

  function addLogo(selector,className){
    const root=$(selector);
    if(!root||root.querySelector(`.${className}`))return;
    const image=document.createElement('img');
    image.src=logoPath;
    image.alt='Pragati Medical Store logo';
    image.className=className;
    root.prepend(image);
  }

  function applyBrand(){
    addLogo('.auth-art .brand','auth-brand-logo');
    addLogo('.mobile-brand','mobile-brand-logo');
    document.querySelectorAll('.sidebar .logo .brand-mark,.auth-art .brand .brand-mark,.mobile-brand .brand-mark').forEach(mark=>mark.remove());
    const publicBrand=document.querySelector('#public-home header strong');
    if(publicBrand){publicBrand.classList.add('public-brand-with-logo');addLogo('#public-home header strong','public-brand-logo');}
  }

  function enhanceProfileModal(){
    const photo=$('#modal-photo'),input=$('#photo-upload');
    if(!photo||!input)return;
    const avatar=photo.closest('.profile-avatar');
    if(!avatar)return;
    avatar.classList.toggle('has-photo',!photo.classList.contains('hidden'));
    if(!avatar.querySelector('.profile-photo-edit')){
      const edit=document.createElement('button');
      edit.type='button';edit.className='profile-photo-edit';edit.title='Change profile photo';edit.setAttribute('aria-label','Change profile photo');edit.textContent='✎';
      edit.onclick=event=>{event.preventDefault();event.stopPropagation();input.click()};
      avatar.append(edit);
    }
    photo.onclick=event=>{if(photo.classList.contains('hidden'))return;event.preventDefault();event.stopPropagation();showPhotoPreview(photo.src,currentUser.name)};
    input.addEventListener('change',()=>setTimeout(()=>avatar.classList.toggle('has-photo',!photo.classList.contains('hidden')),100));
  }

  function attachHeaderPhotoPreview(){
    ['#profile-photo','#menu-photo'].forEach(selector=>{
      const photo=$(selector);if(!photo||photo.dataset.previewReady)return;
      photo.dataset.previewReady='true';
      photo.addEventListener('click',event=>{if(photo.classList.contains('hidden'))return;event.preventDefault();event.stopPropagation();showPhotoPreview(photo.src,currentUser.name)});
      photo.closest('.profile-avatar')?.addEventListener('click',event=>{if(photo.classList.contains('hidden'))return;event.preventDefault();event.stopPropagation();showPhotoPreview(photo.src,currentUser.name)});
    });
  }

  const previousOpenProfile=window.openCompleteProfile;
  if(typeof previousOpenProfile==='function'){
    window.openCompleteProfile=function(){const result=previousOpenProfile();enhanceProfileModal();return result};
    const button=$('#view-profile');if(button)button.onclick=()=>window.openCompleteProfile();
  }
  const previousUpdate=window.updateUserUI;
  if(typeof previousUpdate==='function')window.updateUserUI=function(){const result=previousUpdate();attachHeaderPhotoPreview();updateWelcome();return result};
  const previousStart=window.startApp;
  if(typeof previousStart==='function')window.startApp=function(name){const result=previousStart(name);applyBrand();attachHeaderPhotoPreview();updateWelcome();return result};
  const previousOpenPage=window.openPage;
  if(typeof previousOpenPage==='function')window.openPage=function(page){const result=previousOpenPage(page);if(page==='dashboard')updateWelcome();return result};
  applyBrand();attachHeaderPhotoPreview();
})();
