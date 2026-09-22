/* MSMS EXPORT CHOOSER - capture before legacy export handlers */
(function(){
  if (window.__msmsExportChooserInstalled) return;
  window.__msmsExportChooserInstalled = true;

  function isExportTarget(el){
    if(!el) return false;
    // Export belongs to the authenticated application only. Never intercept
    // public landing/auth buttons or hidden dashboard preview controls.
    var app=document.getElementById('app');
    var publicHome=document.getElementById('public-home');
    if(publicHome && !publicHome.classList.contains('hidden')) return false;
    if(!app || app.classList.contains('hidden')) return false;
    var node=el.closest ? el.closest('button,a,[role="button"]') : null;
    if(!node || !app.contains(node)) return false;
    var txt=(node.innerText||node.textContent||node.getAttribute('aria-label')||'').trim().toLowerCase();
    var cls=(node.className||'').toString().toLowerCase();
    var id=(node.id||'').toLowerCase();
    return /\bexport\b/.test(txt) || /\bexport\b/.test(cls) || /\bexport\b/.test(id);
  }

  function closeChooser(){
    var old=document.getElementById('msmsExportChooser');
    if(old) old.remove();
  }

  function downloadBlob(blob,name){
    var a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download=name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); },1000);
  }

  function collectVisibleTable(){
    var table=document.querySelector('#app table:not([style*="display: none"])') ||
               document.querySelector('#app table');
    if(!table) return {headers:[],rows:[]};
    var headers=[].slice.call(table.querySelectorAll('thead th')).map(function(x){return (x.innerText||'').trim();});
    var rows=[].slice.call(table.querySelectorAll('tbody tr')).map(function(tr){
      return [].slice.call(tr.querySelectorAll('td')).map(function(td){return (td.innerText||'').trim();});
    }).filter(function(r){return r.some(Boolean);});
    return {headers:headers,rows:rows};
  }

  function csvExcel(){
    var data=collectVisibleTable();
    var rows=[data.headers].concat(data.rows);
    var csv=rows.map(function(row){
      return row.map(function(v){
        v=String(v==null?'':v).replace(/"/g,'""');
        return '"'+v+'"';
      }).join(',');
    }).join('\r\n');

    downloadBlob(new Blob(["\ufeff"+csv],{type:'text/csv;charset=utf-8'}),'MSMS-export.csv');

    // Excel-compatible .xls using an HTML table; no external dependency.
    var html='<html><head><meta charset="UTF-8"></head><body><table border="1">';
    rows.forEach(function(row,i){
      html+='<tr>'+row.map(function(v){
        var safe=String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
        return i===0?'<th style="font-weight:bold;background:#ffff00">'+safe+'</th>':'<td>'+safe+'</td>';
      }).join('')+'</tr>';
    });
    html+='</table></body></html>';
    downloadBlob(new Blob([html],{type:'application/vnd.ms-excel'}),'MSMS-export.xls');
  }

  function professionalPdf(){
    // Never use document.write/window.print for the dashboard export chooser.
    // The previous implementation could write into the current public document when
    // a popup was blocked/reused, which is why source code appeared on the landing page.
    var data=collectVisibleTable();
    var title=document.querySelector('#app h1,#app h2,[data-page-title]')?.innerText || 'MSMS Report';
    var content=typeof window.makeProfessionalPdf==='function'
      ? window.makeProfessionalPdf([data.headers].concat(data.rows),title)
      : null;
    if(!content){
      alert('Professional PDF generator is not available.');
      return;
    }
    var blob=new Blob([content],{type:'application/pdf'});
    var url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=(title||'MSMS-report').replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'').toLowerCase()+'.pdf';
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(url)},1500);
  }


  function showChooser(original){
    closeChooser();
    if(typeof window.showUnifiedExportChooser==='function'){
      var title=(document.querySelector('#content h2')?.innerText||'MSMS Directory').trim();
      var table=document.querySelector('#content table');
      var rows=table?[...table.querySelectorAll('tr')].map(function(tr){return [...tr.querySelectorAll('th,td')].map(function(td){return (td.innerText||'').replace(/\s+/g,' ').trim()})}):[['Report','No data available']];
      window.showUnifiedExportChooser(rows,title);
      return;
    }
    alert('Export chooser is not ready. Please try again.');
  }

  // Capture-phase listener runs before normal/bubble handlers.
  document.addEventListener('click',function(e){
    if(e.target.closest?.('#msms-export-pdf-preview,#msms-ultimate-document-viewer')) return;
    if(!isExportTarget(e.target)) return;
    if(document.body.dataset.msmsExplicitPdf==='1'){
      delete document.body.dataset.msmsExplicitPdf;
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if(e.stopImmediatePropagation) e.stopImmediatePropagation();
    showChooser(e.target);
  },true);

})();
