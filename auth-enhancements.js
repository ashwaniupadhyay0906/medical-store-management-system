function addPasswordVisibilityButton(inputId){
  const input=document.querySelector('#'+inputId);
  if(!input||input.parentElement.classList.contains('password-visibility-wrap'))return;
  const wrapper=document.createElement('span');
  wrapper.className='password-visibility-wrap';
  wrapper.style.cssText='position:relative;display:block';
  input.parentNode.insertBefore(wrapper,input);
  wrapper.appendChild(input);
  const toggle=document.createElement('button');
  toggle.type='button';
  toggle.innerHTML='&#128065;';
  toggle.title='Show password';
  toggle.setAttribute('aria-label','Show password');
  toggle.style.cssText='position:absolute;right:10px;top:50%;transform:translateY(-50%);background:none;color:#60777e;font-size:18px;padding:4px;cursor:pointer;z-index:2';
  toggle.addEventListener('click',event=>{
    event.preventDefault();
    const hidden=input.type==='password';
    input.type=hidden?'text':'password';
    toggle.title=hidden?'Hide password':'Show password';
    toggle.setAttribute('aria-label',toggle.title);
  });
  wrapper.appendChild(toggle);
}

function configureAuthHelpers(){
  document.querySelectorAll('.password-input .eye').forEach(button=>button.remove());
  ['login-password','create-password','confirm-password','security-answer'].forEach(addPasswordVisibilityButton);
  $('#create-form').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();$('#create-account').click()}};
  $('#login-form').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();$('#sign-in').click()}};
}

const startAppWithHelpers=startApp;
startApp=function(name){startAppWithHelpers(name);configureAuthHelpers();$('#page-title').textContent=`${timeGreeting()}, ${currentUser.name} 👋`};
configureAuthHelpers();
const creator=document.querySelector('.public-contact div:nth-child(2) p');
if(creator)creator.textContent='Ashwani Upadhyay (MCA)';
