(function(){
  const logoPath='assets/pragati-medical-logo.png';
  const iconPath='assets/pragati-medical-favicon.png';

  function setBrand(){
    let favicon=document.querySelector('link[rel="icon"]');
    if(!favicon){favicon=document.createElement('link');favicon.rel='icon';favicon.type='image/png';document.head.appendChild(favicon)}
    favicon.href=iconPath;
    const logo=document.querySelector('.sidebar .logo');
    if(!logo||logo.dataset.brandImageReady)return;
    const label=logo.querySelector('span:last-child');
    const image=document.createElement('img');
    image.className='sidebar-brand-logo';
    image.src=logoPath;
    image.alt='Pragati Medical Store logo';
    logo.prepend(image);
    logo.classList.add('logo-with-brand-image');
    logo.dataset.brandImageReady='true';
    if(label)label.setAttribute('aria-label','Pragati Medical Store');
  }

  function setWelcome(){
    const title=document.querySelector('#page-title');
    if(!title||typeof currentUser==='undefined')return;
    const user=currentUser||{};
    const name=user.name||'Administrator';
    const shop=user.shop||'Pragati Medical Store';
    title.classList.add('has-store-welcome');
    title.replaceChildren();
    const greeting=document.createElement('span');
    greeting.textContent=`${typeof timeGreeting==='function'?timeGreeting():'Welcome'}, ${name} 👋`;
    const welcome=document.createElement('small');
    welcome.className='store-welcome';
    welcome.textContent=`Welcome to ${shop}`;
    title.append(greeting,welcome);
  }

  setBrand();
  const previousStart=window.startApp;
  if(typeof previousStart==='function'){
    window.startApp=function(name){const result=previousStart(name);setBrand();setWelcome();return result};
  }
  const previousUpdate=window.updateUserUI;
  if(typeof previousUpdate==='function'){
    window.updateUserUI=function(){const result=previousUpdate();setWelcome();return result};
  }
})();
