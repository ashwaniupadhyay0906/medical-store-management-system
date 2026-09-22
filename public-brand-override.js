(()=>{
  const brand='SNTRR Medical Store';
  const tagline='SNTRR – Smart Network for Transactions, Records & Retail';
  function updatePublicBrand(){
    const logo=document.querySelector('.public-logo');
    if(logo)logo.innerHTML=`✚ ${brand}<small>${tagline}</small>`;
    document.querySelectorAll('.public-kicker').forEach(node=>{
      if(/smart pharmacy management/i.test(node.textContent))node.textContent=tagline;
    });
    const title=document.querySelector('.public-hero h1 span');if(title)title.textContent=brand;
    const hello=document.querySelector('.public-hello');if(hello)hello.textContent='Welcome';
    const preview=document.querySelector('.public-preview h3');if(preview)preview.textContent=brand;
    document.querySelectorAll('.public-contact h3').forEach(node=>{if(/pragati medical store/i.test(node.textContent))node.textContent=brand});
    document.querySelectorAll('.public-card p,.public-footer').forEach(node=>{if(/pragati medical store/i.test(node.textContent))node.innerHTML=node.innerHTML.replace(/Pragati Medical Store/gi,brand)});
  }
  updatePublicBrand();requestAnimationFrame(updatePublicBrand);setTimeout(updatePublicBrand,120);
})();
