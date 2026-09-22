
/* Dashboard DOM contract v8 — presentation/DOM synchronization only. */
(function () {
  'use strict';
  function normalize() {
    var host=document.querySelector('.ref-dashboard');
    if(!host) return false;
    var cards=host.querySelectorAll('.ref-stat-card');
    var aliases=['sales','returns','net','stock'];
    cards.forEach(function(card,i){
      if(i<aliases.length){
        card.classList.add('ref-stat-card-'+aliases[i]);
        card.setAttribute('data-dashboard-stat',aliases[i]);
      }
    });
    host.setAttribute('data-dashboard-ready', cards.length >= 4 ? 'true' : 'loading');
    return cards.length >= 4;
  }
  function run(){ normalize(); }
  var observer=new MutationObserver(run);
  observer.observe(document.documentElement,{subtree:true,childList:true});
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',run,{once:true});
  else run();
  window.addEventListener('resize',run,{passive:true});
})();
