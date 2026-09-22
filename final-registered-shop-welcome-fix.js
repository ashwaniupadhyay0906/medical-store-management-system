/* Final registered-shop welcome header fix.
 * Keeps the signed-in header consistent across every page, including Dashboard.
 * The registered shop name comes only from the authenticated current user/cache;
 * no application/project name is substituted when a shop name is available.
 * Existing UI/layout is preserved: greeting + the existing .store-welcome badge.
 */
(function(){
  'use strict';

  const ACCOUNT_KEY='pragatiMedicalAccount';
  let syncing=false;

  function readCachedUser(){
    try{return JSON.parse(localStorage.getItem(ACCOUNT_KEY)||'{}')||{}}catch{return {}};
  }

  function getUser(){
    if(typeof window.currentUser!=='undefined' && window.currentUser) return window.currentUser;
    if(window.__MSMS_AUTH_USER) return window.__MSMS_AUTH_USER;
    return readCachedUser();
  }

  function getShop(user){
    return String(user?.shop||'').trim();
  }

  function sync(){
    if(syncing)return;
    const app=document.getElementById('app');
    const title=document.getElementById('page-title');
    if(!app || app.classList.contains('hidden') || !title)return;

    const user=getUser();
    const name=String(user?.name||'').trim();
    const shop=getShop(user);
    if(!name || !shop)return;

    const greetingText=`${typeof window.timeGreeting==='function'?window.timeGreeting():'Welcome'}, ${name} 👋`;
    const welcomeText=`Welcome to ${shop}`;

    const existingGreeting=title.querySelector(':scope > .msms-header-greeting');
    const existingWelcome=title.querySelector(':scope > .store-welcome');
    if(existingGreeting?.textContent===greetingText && existingWelcome?.textContent===welcomeText){
      title.classList.add('has-store-welcome');
      return;
    }

    syncing=true;
    try{
      title.classList.add('has-store-welcome');
      title.dataset.mssWelcome='ready';
      title.replaceChildren();

      const greeting=document.createElement('span');
      greeting.className='msms-header-greeting';
      greeting.textContent=greetingText;

      const welcome=document.createElement('span');
      welcome.className='store-welcome';
      welcome.textContent=welcomeText;

      title.append(greeting,welcome);
    }finally{
      syncing=false;
    }
  }

  function install(){
    const baseOpen=window.openPage;
    if(typeof baseOpen==='function'&&!window.__MSMS_REGISTERED_SHOP_WELCOME_OPEN){
      window.__MSMS_REGISTERED_SHOP_WELCOME_OPEN=true;
      window.openPage=function(page){
        const result=baseOpen.apply(this,arguments);
        sync();
        requestAnimationFrame(sync);
        setTimeout(sync,0);
        setTimeout(sync,120);
        return result;
      };
    }

    const baseUpdate=window.updateUserUI;
    if(typeof baseUpdate==='function'&&!window.__MSMS_REGISTERED_SHOP_WELCOME_UPDATE){
      window.__MSMS_REGISTERED_SHOP_WELCOME_UPDATE=true;
      window.updateUserUI=function(){
        const result=baseUpdate.apply(this,arguments);
        sync();
        return result;
      };
    }

    const title=document.getElementById('page-title');
    if(title&&!title.dataset.mssWelcomeObserver){
      title.dataset.mssWelcomeObserver='true';
      const observer=new MutationObserver(()=>{
        if(!syncing)sync();
      });
      observer.observe(title,{childList:true,characterData:true,subtree:true});
    }

    sync();
  }

  document.addEventListener('DOMContentLoaded',()=>{
    install();
    setTimeout(install,100);
    setTimeout(install,500);
    setTimeout(install,1200);
  });

  /* Auth/profile data can arrive asynchronously after the initial render. */
  setInterval(()=>sync(),1000);
})();
