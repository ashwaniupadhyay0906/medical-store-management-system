(()=>{
  const brand='SNTRR Medical Store';
  const tagline='SNTRR – Smart Network for Transactions, Records & Retail';
  const setText=(selector,value)=>{const element=document.querySelector(selector);if(element)element.textContent=value};
  const applyBrand=()=>{
    document.title=brand;
    const storeInput=document.querySelector('#create-form label input:not([id])');
    if(storeInput){storeInput.value='';storeInput.placeholder='Provide shop name';}
    const logo=document.querySelector('.logo>span:last-child');
    if(logo)logo.innerHTML=`SNTRR <b>Medical Store</b><small>${tagline}</small>`;
    const publicLogo=document.querySelector('.public-logo');
    if(publicLogo)publicLogo.innerHTML=`✚ ${brand}<small>${tagline}</small>`;
    setText('.public-hero .public-kicker',tagline);
    setText('.public-hero h1 span',brand);
    setText('.public-preview h3',brand);
    setText('.public-hello','Welcome');
    document.querySelectorAll('.public-contact h3').forEach(element=>{if(/medical store/i.test(element.textContent))element.textContent=brand});
  };
  const updateGreeting=()=>{
    const heading=document.querySelector('#page-title');if(!heading||!window.currentUser)return;
    const time=typeof timeGreeting==='function'?timeGreeting():'Welcome';
    heading.textContent=`${time}, ${currentUser.name||'Owner'} 👋 — Welcome to ${currentUser.shop||brand}`;
  };
  const initialStart=window.startApp;
  if(typeof initialStart==='function')window.startApp=function(name){
    const result=initialStart(name);
    if(currentUser&&!currentUser.shop)currentUser.shop=brand;
    updateGreeting();applyBrand();return result;
  };
  const initialOpenPage=window.openPage;
  if(typeof initialOpenPage==='function')window.openPage=function(page){const result=initialOpenPage(page);updateGreeting();return result};
  applyBrand();
})();
