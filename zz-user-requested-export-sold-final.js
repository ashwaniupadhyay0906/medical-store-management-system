/* FINAL USER REQUESTED PATCH
   - Sold Items sorted by invoice sequence
   - Export Excel = plain .xlsx with normal cells/borders + A4 print setup
   - Export PDF keeps preview flow; Back and Print are explicitly functional
   - No other workflow is changed
*/
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(v==null?'':String(v)):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const data=()=>typeof window.storeData==='function'?window.storeData():{};
  const num=v=>{const m=String(v??'').match(/(\d+)\s*$/);return m?Number(m[1]):0};
  const safeBase=t=>String(t||'msms-report').replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'').toLowerCase()||'msms-report';
  const downloadBlob=(content,name,type)=>{const blob=content instanceof Blob?content:new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)};

  /* ---------- Sold Items: always display in invoice sequence ---------- */
  function renderSoldItemsFinal(){
    const input=$('#sold-items-search'),root=$('#sold-items-results');
    if(!root)return;
    const query=input?.value||'',term=query.toLowerCase(),sales=data().sales||[];
    const lines=[];
    sales.forEach((sale,saleIndex)=>{
      (sale.items||[]).forEach(item=>lines.push({...item,invoice:sale.invoice,customer:sale.customer,date:sale.date,saleIndex}));
    });
    const filtered=lines.filter(item=>`${item.name||''} ${item.invoice||''} ${item.customer||''}`.toLowerCase().includes(term));
    filtered.sort((a,b)=>num(a.invoice)-num(b.invoice));
    const mark=v=>typeof window.markMatch==='function'?window.markMatch(v,query):esc(v);
    root.innerHTML=filtered.length?`<div class="full-table"><table class="table"><thead><tr><th>INVOICE</th><th>DATE</th><th>MEDICINE</th><th>CUSTOMER</th><th>QTY</th><th>RATE</th><th>AMOUNT</th><th>ACTION</th></tr></thead><tbody>${filtered.map(item=>`<tr><td><strong>${mark(item.invoice||'—')}</strong></td><td>${esc(item.date||'—')}</td><td><strong>${mark(item.name||'—')}</strong></td><td>${mark(item.customer||'—')}</td><td>${Number(item.qty)||0}</td><td>${typeof window.money==='function'?window.money(item.price):'₹'+Number(item.price||0).toLocaleString('en-IN')}</td><td>${typeof window.money==='function'?window.money((Number(item.qty)||0)*(Number(item.price)||0)):'₹'+((Number(item.qty)||0)*(Number(item.price)||0)).toLocaleString('en-IN')}</td><td><button type="button" class="more" onclick="openSavedInvoice(${item.saleIndex},'preview')">View / Print</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">No sold item found.</div>';
  }
  window.renderSoldItems=renderSoldItemsFinal;
  document.addEventListener('input',e=>{if(e.target?.id==='sold-items-search')renderSoldItemsFinal()},true);

  /* ---------- Professional XLSX generator ---------- */
  const xml=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
  const colName=n=>{let out='',x=Number(n)+1;while(x){const r=(x-1)%26;out=String.fromCharCode(65+r)+out;x=Math.floor((x-1)/26)}return out};
  const u16=n=>new Uint8Array([n&255,(n>>>8)&255]);
  const u32=n=>new Uint8Array([n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255]);
  const concat=parts=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let o=0;parts.forEach(p=>{out.set(p,o);o+=p.length});return out};
  function crc32(bytes){let t=crc32.t;if(!t){t=crc32.t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);t[n]=c>>>0}}let c=0xffffffff;for(const b of bytes)c=t[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0}
  function zipStore(files){const enc=new TextEncoder(),local=[],central=[];let offset=0;files.forEach(f=>{const name=enc.encode(f.name),bytes=typeof f.data==='string'?enc.encode(f.data):f.data,crc=crc32(bytes);const lh=concat([u32(0x04034b50),u16(20),u16(0),u16(0),u16(0),u16(0),u32(crc),u32(bytes.length),u32(bytes.length),u16(name.length),u16(0),name]);local.push(lh,bytes);const ch=concat([u32(0x02014b50),u16(20),u16(20),u16(0),u16(0),u16(0),u16(0),u32(crc),u32(bytes.length),u32(bytes.length),u16(name.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(offset),name]);central.push(ch);offset+=lh.length+bytes.length});const cd=concat(central),end=concat([u32(0x06054b50),u16(0),u16(0),u16(files.length),u16(files.length),u32(cd.length),u32(offset),u16(0)]);return concat([...local,cd,end])}
  function exportContext(){const u=window.currentUser||{};return{shop:String(u.shop||u.shopName||'Pragati Medical Store').trim()||'Pragati Medical Store',address:[u.address,u.city,u.state,u.pin].filter(v=>String(v||'').trim()).join(', ')||'Address not set'}}
  function normalizeExportRows(rows){
    const clean=(rows&&rows.length?rows:[['Report','No data available']]).map(r=>Array.isArray(r)?r.map(v=>String(v??'')):[]);
    if(!clean.length)return [['Report','No data available']];
    const header=clean[0];
    const keep=header.map((v,i)=>{const h=String(v||'').trim().toLowerCase();return !(/^action$/.test(h)||/^(actions|operations)$/.test(h)||/^select$/.test(h)||h==='☐'||h==='□')});
    if(String(header[0]||'').trim()==='')keep[0]=false;
    const indices=keep.map((v,i)=>v?i:-1).filter(i=>i>=0);
    return clean.map(row=>indices.map(i=>row[i]??''));
  }
  function xlsxBytes(rows,title){
    const clean=normalizeExportRows(rows),ctx=exportContext(),dataHeader=clean[0]||[],cols=Math.max(1,dataHeader.length),lastCol=colName(cols-1),dataStart=5,lastRow=dataStart+Math.max(0,clean.length-1);
    const widths=Array.from({length:cols},(_,ci)=>{
      let max=String(dataHeader[ci]??'').length;
      for(const row of clean.slice(1))max=Math.max(max,String(row[ci]??'').length);
      return Math.max(12,Math.min(42,max+2));
    });
    const sheetRows=[];
    const cell=(ref,value,style=5)=>`<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
    sheetRows.push(`<row r="1" ht="28" customHeight="1">${cell('A1',ctx.shop,1)}</row>`);
    sheetRows.push(`<row r="2" ht="20" customHeight="1">${cell('A2',ctx.address,2)}</row>`);
    sheetRows.push(`<row r="3" ht="24" customHeight="1">${cell('A3',title||'Medical Store Report',3)}</row>`);
    sheetRows.push('<row r="4" ht="8" customHeight="1"></row>');
    clean.forEach((row,ri)=>{const rno=dataStart+ri;const cells=Array.from({length:cols},(_,ci)=>cell(`${colName(ci)}${rno}`,row[ci]??'',ri===0?4:5));sheetRows.push(`<row r="${rno}" ht="${ri===0?24:20}" customHeight="1">${cells.join('')}</row>`)});
    const colsXml=widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('');
    const merges=`<mergeCells count="3"><mergeCell ref="A1:${lastCol}1"/><mergeCell ref="A2:${lastCol}2"/><mergeCell ref="A3:${lastCol}3"/></mergeCells>`;
    const autoFilter=clean.length>1?`<autoFilter ref="A${dataStart}:${lastCol}${lastRow}"/>`:'';
    const landscape=cols>=8;
    const sheet=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${lastCol}${Math.max(lastRow,4)}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A5" sqref="A5"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>${colsXml}</cols><sheetData>${sheetRows.join('')}</sheetData>${merges}${autoFilter}<pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="${landscape?'landscape':'portrait'}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
    const types=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;
    const rels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    const wb=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>`;
    const wbRel=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
    const styles=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="18"/><name val="Calibri"/></font><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="13"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0A9A85"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9F7F2"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBFD8D2"/></left><right style="thin"><color rgb="FFBFD8D2"/></right><top style="thin"><color rgb="FFBFD8D2"/></top><bottom style="thin"><color rgb="FFBFD8D2"/></bottom><diagonal/></border></borders><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="2" borderId="1" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1" horizontal="left"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1" horizontal="left"/></xf></cellXfs></styleSheet>`;
    return zipStore([{name:'[Content_Types].xml',data:types},{name:'_rels/.rels',data:rels},{name:'xl/workbook.xml',data:wb},{name:'xl/_rels/workbook.xml.rels',data:wbRel},{name:'xl/styles.xml',data:styles},{name:'xl/worksheets/sheet1.xml',data:sheet}]);
  }
  function collectRows(){
    const table=$('#content table');
    if(!table)return [['Report','No data available']];
    const rows=[...table.querySelectorAll('tr')].map(tr=>[...tr.querySelectorAll('th,td')].map(c=>(c.innerText||'').replace(/\s+/g,' ').trim()));
    return normalizeExportRows(rows);
  }

  function pdfText(v){return String(v??'').replace(/₹/g,'Rs.').replace(/[^\x20-\x7E]/g,' ').replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)')}
  function pdfRawFinal(rows,title,orientation){
    const landscape=orientation==='landscape',pageW=landscape?842:595,pageH=landscape?595:842,left=34,right=34,top=38,bottom=32,clean=(rows||[]).map(r=>(r||[]).map(v=>String(v??''))),cols=Math.max(1,...clean.map(r=>r.length)),usable=pageW-left-right;
    const widths=Array.from({length:cols},(_,c)=>{let m=0;clean.forEach(r=>m=Math.max(m,(r[c]||'').length));return Math.max(48,Math.min(145,m*3.7+18))});const total=widths.reduce((a,b)=>a+b,0),scale=Math.min(1,usable/total),w=widths.map(x=>x*scale),tableW=w.reduce((a,b)=>a+b,0),rowsPerPage=landscape?24:36,pages=[];for(let i=1;i<clean.length;i+=rowsPerPage)pages.push(clean.slice(i,i+rowsPerPage));if(!pages.length)pages.push([]);
    const u=window.currentUser||{},shop=u.shop||'Pragati Medical Store',address=[u.address,u.city,u.state,u.pin].filter(Boolean).join(', ')||'Medical Store',objs=[];objs[1]='<< /Type /Catalog /Pages 2 0 R >>';objs[3]='<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';objs[4]='<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';let oi=5,refs=[];
    pages.forEach(page=>{const po=oi++,co=oi++;refs.push(po);let y=pageH-top,x;const c=['BT','/F2 16 Tf',`${left} ${y} Td`,`(${pdfText(shop)}) Tj`,'/F1 9 Tf','0 -14 Td',`(${pdfText(address)}) Tj`,'/F2 12 Tf','0 -19 Td',`(${pdfText(title)}) Tj`,'/F1 8 Tf','0 -14 Td',`(Generated: ${pdfText(new Date().toLocaleString('en-IN'))}) Tj`,'ET'];y-=66;const head=clean[0]||[];c.push('q','0.93 g',`${left} ${y-20} ${tableW} 20 re f`,'Q','q','0.45 G','0.5 w',`${left} ${y-20} ${tableW} 20 re S`,'Q','BT','/F2 8 Tf');x=left;head.forEach((cell,i)=>{c.push(`${x+3} ${y-13} Td`,`(${pdfText(cell).slice(0,40)}) Tj`,`${-(x+3)} 0 Td`);x+=w[i]||70});c.push('ET');x=left;w.forEach(cw=>{x+=cw;c.push(`${x} ${y-20} m ${x} ${y} l S`)});y-=20;page.forEach(row=>{const rh=18;c.push('q','0.65 G','0.45 w',`${left} ${y-rh} ${tableW} ${rh} re S`,'Q');x=left;c.push('BT','/F1 7 Tf');row.forEach((cell,i)=>{c.push(`${x+3} ${y-12} Td`,`(${pdfText(cell).slice(0,40)}) Tj`,`${-(x+3)} 0 Td`);x+=w[i]||70});c.push('ET');x=left;w.forEach(cw=>{x+=cw;c.push(`${x} ${y-rh} m ${x} ${y} l S`)});y-=rh});c.push('BT','/F1 7 Tf',`${left} ${bottom-10} Td`,`(Computer generated report - ${pdfText(shop)}) Tj`,'ET');const stream=c.join('\n');objs[co]=`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;objs[po]=`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${co} 0 R >>`});objs[2]=`<< /Type /Pages /Kids [${refs.map(x=>x+' 0 R').join(' ')}] /Count ${refs.length} >>`;
    let pdf='%PDF-1.4\n',offs=[0];for(let i=1;i<objs.length;i++){if(!objs[i])continue;offs[i]=pdf.length;pdf+=`${i} 0 obj\n${objs[i]}\nendobj\n`}const xref=pdf.length;pdf+=`xref\n0 ${objs.length}\n0000000000 65535 f \n`;for(let i=1;i<objs.length;i++)pdf+=offs[i]!==undefined?String(offs[i]).padStart(10,'0')+' 00000 n \n':'0000000000 00000 f \n';pdf+=`trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;return pdf;
  }
  window.pdfRaw=pdfRawFinal;
  /* ---------- Export PDF preview with working Back + Print ---------- */
  function pdfPreview(rows,title){
    const old=$('#msms-export-pdf-preview');if(old)old.remove();
    const root=document.createElement('section');root.id='msms-export-pdf-preview';
    const wideReport=(rows[0]||[]).length>=9;
    root.innerHTML=`<div class="msms-export-preview-bar"><button type="button" id="msms-export-back">← Back</button><strong>PDF Preview · ${esc(title)}</strong><div><label>Orientation <select id="msms-export-orientation"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label><button type="button" id="msms-export-print">Print</button></div></div><iframe id="msms-export-frame" title="PDF Preview"></iframe>`;
    document.body.appendChild(root);document.body.classList.add('msms-export-open');
    const frame=root.querySelector('#msms-export-frame'),orientation=root.querySelector('#msms-export-orientation');
    if(wideReport) orientation.value='landscape';
    const escAll=v=>esc(v);
    const render=()=>{const landscape=orientation.value==='landscape',pageWidth=landscape?'277mm':'190mm',pageMinH=landscape?'190mm':'277mm',head=rows[0]||[],columnCount=head.length,tableMinWidth=landscape?'1080px':'1080px';const html=`<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4 ${landscape?'landscape':'portrait'};margin:10mm}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#eef4f2;color:#173940;font:10px Arial,sans-serif}.sheet{width:min(1400px,calc(100vw - 28px));min-height:${pageMinH};margin:14px auto;background:#fff;border:1px solid #b9d9d1;border-radius:10px;overflow:hidden;box-shadow:0 8px 28px rgba(23,63,75,.10)}.head{padding:20px 24px;background:linear-gradient(120deg,#0b7769,#0a9a85);color:#fff}.head h1{margin:0;font-size:23px;line-height:1.2}.head p{margin:6px 0 0;font-size:10px;opacity:.92}.title{padding:13px 16px;background:#e9f7f2;color:#075d51;font-size:17px;font-weight:800;border-bottom:1px solid #cfe2dd}.table-wrap{width:100%;overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch}.table-wrap table{width:100%;min-width:${tableMinWidth};border-collapse:collapse;table-layout:auto}.table-wrap th,.table-wrap td{padding:8px 7px;border:1px solid #cfe2dd;text-align:left;vertical-align:top;word-break:normal;overflow-wrap:anywhere;line-height:1.3}.table-wrap th{background:#164f46;color:#fff;font-size:9px;text-transform:uppercase;letter-spacing:.15px;white-space:normal}.table-wrap td{font-size:10px}.table-wrap tbody tr:nth-child(even){background:#f8fcfb}.table-wrap tbody tr:hover{background:#edf9f5}.foot{padding:10px 12px;color:#66817a;font-size:8px;border-top:1px solid #dcebe5}@media(max-width:700px){.sheet{width:calc(100vw - 16px);margin:8px auto;border-radius:8px}.head{padding:14px 16px}.head h1{font-size:18px}.title{font-size:14px;padding:11px 12px}.table-wrap table{min-width:1080px}.table-wrap th,.table-wrap td{padding:7px 6px;font-size:9px}.foot{font-size:7px}}@media print{html,body{background:#fff}.sheet{width:auto;min-height:auto;margin:0;border:0;border-radius:0;box-shadow:none}.table-wrap{overflow:visible}.table-wrap table{min-width:0;width:100%;table-layout:fixed}.table-wrap th,.table-wrap td{font-size:${landscape?'8px':'7px'};padding:5px 4px;word-break:break-word}.head{background:#0b7769}.title{background:#e9f7f2}}</style></head><body><main class="sheet"><header class="head"><h1>${escAll(window.currentUser?.shop||'Pragati Medical Store')}</h1><p>${escAll([window.currentUser?.address,window.currentUser?.city,window.currentUser?.state,window.currentUser?.pin].filter(Boolean).join(', '))}</p></header><div class="title">${escAll(title)}</div><div class="table-wrap"><table><thead><tr>${head.map(v=>`<th>${escAll(v)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r=>`<tr>${head.map((_,i)=>`<td>${escAll(r[i]??'')}</td>`).join('')}</tr>`).join('')}</tbody></table></div><footer class="foot">Computer generated report · ${escAll(new Date().toLocaleString('en-IN'))}</footer></main></body></html>`;frame.srcdoc=html};
    const close=()=>{root.remove();document.body.classList.remove('msms-export-open')};
    const print=()=>{try{const doc=frame.contentDocument;if(doc){let st=doc.getElementById('msms-final-export-print-style');if(!st){st=doc.createElement('style');st.id='msms-final-export-print-style';doc.head.appendChild(st)}st.textContent=`@page{size:A4 ${orientation.value};margin:10mm}@media print{html,body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`;frame.contentWindow.focus();frame.contentWindow.print()}}catch{if(typeof window.notify==='function')window.notify('Print could not be opened')}};
    root.querySelector('#msms-export-back').onclick=e=>{e.preventDefault();e.stopImmediatePropagation();close()};
    root.querySelector('#msms-export-print').onclick=e=>{e.preventDefault();e.stopImmediatePropagation();if(frame.contentDocument?.readyState==='complete')print();else frame.addEventListener('load',print,{once:true})};
    orientation.onchange=render;render();
  }

  function exportChooser(rows,title){
    rows=normalizeExportRows(rows&&rows.length?rows:[['Report','No data available']]);title=title||$('#content h2')?.textContent?.trim()||'MSMS Report';
    if(typeof window.modal!=='function')return;
    modal('Export','Choose Excel file or PDF download.',`<div class="export-choice-list"><button type="button" class="export-choice" id="zz-final-excel"><span>📊</span><span><strong>Excel file</strong><small>Normal .xlsx file with regular cells/borders and A4 print setup.</small></span><b>↓</b></button><button type="button" class="export-choice" id="zz-final-pdf"><span>📄</span><span><strong>PDF download</strong><small>Open PDF preview, then use Back, Download PDF or Print.</small></span><b>↓</b></button></div>`,'Close');
    $('#zz-final-excel').onclick=e=>{e.preventDefault();e.stopImmediatePropagation();try{const bytes=xlsxBytes(rows);downloadBlob(bytes,safeBase(title)+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');$('#account-modal')?.classList.add('hidden');if(typeof window.notify==='function')window.notify('Excel file downloaded')}catch{if(typeof window.notify==='function')window.notify('Excel download failed')}};
    $('#zz-final-pdf').onclick=e=>{e.preventDefault();e.stopImmediatePropagation();$('#account-modal')?.classList.add('hidden');pdfPreview(rows,title)};
  }
  window.showUnifiedExportChooser=exportChooser;
  window.exportRows=(filename,rows)=>{const title=String(filename||'MSMS Report').replace(/\.[^.]+$/,'').replace(/[-_]/g,' ').replace(/\b\w/g,c=>c.toUpperCase());exportChooser(rows&&rows.length?rows:collectRows(),title)};
  window.styledPdf=(title,columns,rows)=>exportChooser([columns||[],...(rows||[])],title||'Report');
  /* Make direct Export clicks use this final chooser. Earlier capture handlers call showUnifiedExportChooser. */
  document.addEventListener('click',e=>{
    const b=e.target.closest?.('button,a,[role="button"]');if(!b)return;
    if(b.closest('#msms-export-pdf-preview,#msms-ultimate-document-viewer'))return;
    const text=((b.innerText||b.textContent||'')+' '+(b.id||'')).toLowerCase();if(!/\bexport\b/.test(text))return;
    if(b.closest('#account-modal'))return;
    e.preventDefault();e.stopImmediatePropagation();exportChooser(collectRows(),$('#content h2')?.textContent?.trim()||'MSMS Directory');
  },true);

  /* Defensive handlers: if any older listener is attached to the preview controls, these still win. */
  document.addEventListener('click',e=>{
    const b=e.target.closest?.('#msms-export-back,#msms-export-print');if(!b)return;
    e.preventDefault();e.stopImmediatePropagation();
    const root=b.closest('#msms-export-pdf-preview');if(!root)return;
    if(b.id==='msms-export-back'){root.remove();document.body.classList.remove('msms-export-open');return}
    const frame=root.querySelector('#msms-export-frame'),ori=root.querySelector('#msms-export-orientation')?.value||'portrait';
    try{const d=frame.contentDocument;if(d){let st=d.getElementById('msms-final-export-print-style');if(!st){st=d.createElement('style');st.id='msms-final-export-print-style';d.head.appendChild(st)}st.textContent=`@page{size:A4 ${ori};margin:10mm}`;frame.contentWindow.focus();frame.contentWindow.print()}}catch{if(typeof window.notify==='function')window.notify('Print could not be opened')}
  },true);
})();
