/* Final universal live-search repair: every search field filters immediately and highlights matches. */
(function(){
  'use strict';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const isSearch=el=>el&&el.tagName==='INPUT'&&(
    el.type==='search'||el.classList.contains('search')||/search/i.test(el.id||'')||/search/i.test(el.placeholder||'')
  );
  const mark=(text,q)=>{
    const s=String(text??''); if(!q)return esc(s);
    const re=new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'ig'); let out='',last=0,m;
    while((m=re.exec(s))){out+=esc(s.slice(last,m.index))+`<mark class="live-search-highlight">${esc(m[0])}</mark>`;last=m.index+m[0].length;if(m[0]==='')re.lastIndex++}
    return out+esc(s.slice(last));
  };
  function rowMatches(row,q){return !q||String(row.textContent||'').toLowerCase().includes(q.toLowerCase())}
  function highlightNode(root,q){
    if(!root)return;
    root.querySelectorAll('tbody tr, .option-row, .delete-medicine-row, .support-link, .real-search-result, .medicine-row').forEach(row=>{
      row.classList.toggle('live-search-match',!!q&&rowMatches(row,q));
      if(!q)return;
      const walker=document.createTreeWalker(row,NodeFilter.SHOW_TEXT,{acceptNode(node){
        const p=node.parentElement; if(!p||['SCRIPT','STYLE','INPUT','TEXTAREA','SELECT','OPTION','MARK'].includes(p.tagName))return NodeFilter.FILTER_REJECT;
        return node.nodeValue&&node.nodeValue.toLowerCase().includes(q.toLowerCase())?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;
      }});
      const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
      nodes.forEach(node=>{const holder=document.createElement('span');holder.innerHTML=mark(node.nodeValue,q);const frag=document.createDocumentFragment();while(holder.firstChild)frag.appendChild(holder.firstChild);node.parentNode.replaceChild(frag,node)});
    });
  }
  function genericFilter(input){
    const q=String(input.value||'').trim();
    const scope=input.closest('#content')||input.closest('#account-modal-content')||input.closest('.modal-content')||input.closest('.modal')||input.closest('.panel')||document;
    const tables=[...scope.querySelectorAll('.full-table table, table.table')];
    if(tables.length){
      tables.forEach(table=>table.querySelectorAll('tbody tr').forEach(row=>row.hidden=!rowMatches(row,q)));
      const tbodyRows=tables.flatMap(t=>[...t.querySelectorAll('tbody tr')]);
      const empty=tables.find(t=>t.querySelector('tbody'))?.closest('.full-table')?.querySelector('.live-search-empty');
      if(!empty&&q&&tbodyRows.length&&!tbodyRows.some(r=>!r.hidden)){
        const host=tables[0].closest('.full-table');if(host){const d=document.createElement('div');d.className='empty live-search-empty';d.textContent='No matching record found.';host.appendChild(d)}
      } else if(empty) empty.remove();
    }
    highlightNode(scope,q);
  }
  function bind(input){
    if(!isSearch(input)||input.dataset.universalLiveSearch==='1')return;
    input.dataset.universalLiveSearch='1';
    input.addEventListener('input',()=>{setTimeout(()=>genericFilter(input),0)});
    input.addEventListener('focus',()=>setTimeout(()=>genericFilter(input),0));
  }
  function scan(root=document){root.querySelectorAll('input').forEach(bind)}
  scan();
  new MutationObserver(m=>m.forEach(x=>x.addedNodes.forEach(n=>{if(n.nodeType===1){if(n.matches?.('input'))bind(n);scan(n)}}))).observe(document.body,{childList:true,subtree:true});
  window.__universalLiveSearch={bind,filter:genericFilter};
})();
