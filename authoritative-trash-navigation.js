/* Keeps the existing Trash navigation entry without reintroducing the legacy localStorage Trash workflow. */
(function(){
  'use strict';
  function ensure(){
    if(document.querySelector('[data-page="trash"]'))return;
    const reports=document.querySelector('[data-page="reports"]');
    if(!reports)return;
    reports.insertAdjacentHTML('afterend','<button class="nav-item" data-page="trash"><span>♲</span> Trash</button>');
  }
  ensure();
  new MutationObserver(ensure).observe(document.body,{childList:true,subtree:true});
})();
