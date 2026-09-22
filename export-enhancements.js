
/* Export button bridge. Final export implementation lives in final-requirements-fix.js. */
(function(){
  function collectRows(){
    const rows=[];
    document.querySelectorAll('#content table').forEach(t=>t.querySelectorAll('tr').forEach(tr=>{
      const cells=[...tr.querySelectorAll('th,td')].map(c=>c.innerText.replace(/\s+/g,' ').trim());
      if(cells.length)rows.push(cells);
    }));
    return rows.length?rows:[['Report','No data available']];
  }
  document.addEventListener('click',function(e){
    if(e.target.closest?.('#msms-export-pdf-preview,#msms-ultimate-document-viewer')) return;
    const app=document.querySelector('#app');
    if(!app || app.classList.contains('hidden')) return;
    const b=e.target.closest?.('button,a');
    if(!b||b.closest('#account-modal'))return;
    const text=(b.innerText||b.textContent||b.getAttribute('aria-label')||'').trim();
    if(!/export/i.test(text)&&!/export/i.test(b.id||''))return;
    e.preventDefault();e.stopImmediatePropagation();
    const title=document.querySelector('#content h2')?.textContent?.trim()||'MSMS Report';
    if(typeof window.exportRows==='function')window.exportRows(title.toLowerCase().replace(/\s+/g,'-')+'.csv',collectRows());
  },true);
})();
