(()=>{
  const brand='SNTRR Medical Store';
  const tagline='SNTRR – Smart Network for Transactions, Records & Retail';
  const replace=value=>String(value||'').replace(/Pragati Medical Store/gi,brand).replace(/\bPragati\b/g,'SNTRR');
  const updateGreeting=()=>{
    const greeting=document.querySelector('#page-title');if(!greeting||!window.currentUser)return;
    const greetingText=typeof timeGreeting==='function'?timeGreeting():'Welcome';
    greeting.textContent=`${greetingText}, ${currentUser.name||'Owner'} 👋 — Welcome to ${currentUser.shop||brand}`;
  };
  const apply=()=>{
    document.title=replace(document.title);
    const storeInput=document.querySelector('#create-form label input:not([id])');
    if(storeInput){storeInput.value='';storeInput.placeholder='Provide shop name';}
    const logoText=document.querySelector('.logo>span:last-child');
    const logoMarkup=`SNTRR <b>Medical Store</b><small>${tagline}</small>`;
    if(logoText&&logoText.innerHTML!==logoMarkup)logoText.innerHTML=logoMarkup;
    document.querySelectorAll('.brand').forEach(node=>{
      if(!node.querySelector('.sntrr-tagline'))node.insertAdjacentHTML('beforeend',`<small class="sntrr-tagline">${tagline}</small>`);
    });
    document.querySelectorAll('body *').forEach(node=>{
      if(node.children.length===0&&node.textContent){const next=replace(node.textContent);if(next!==node.textContent)node.textContent=next}
      ['title','placeholder','aria-label'].forEach(attribute=>{if(node.hasAttribute(attribute)){const next=replace(node.getAttribute(attribute));if(next!==node.getAttribute(attribute))node.setAttribute(attribute,next)}});
    });
  };
  const savedStart=window.startApp;
  window.startApp=function(name){
    const result=savedStart(name);
    if(window.currentUser&&/pragati/i.test(String(currentUser.shop||''))){
      currentUser.shop=brand;
      const account=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}');
      localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...account,shop:brand}));
      if(typeof updateUserUI==='function')updateUserUI();
    }
    const greeting=document.querySelector('#page-title');
    if(greeting&&window.currentUser){
      const greetingText=typeof timeGreeting==='function'?timeGreeting():'Welcome';
      greeting.textContent=`${greetingText}, ${currentUser.name||'Owner'} 👋 — Welcome to ${currentUser.shop||brand}`;
    }
    updateGreeting();apply();return result;
  };
  const savedOpenPage=window.openPage;
  if(typeof savedOpenPage==='function')window.openPage=function(page){const result=savedOpenPage(page);updateGreeting();return result};
  apply();
})();
