/* Documents & Verification: restore the original modal flow while keeping database persistence. */
(function(){
  'use strict';
  const $=s=>document.querySelector(s);
  const TYPES={
    'Drug Licence':'DRUG_LICENSE',
    'GST Certificate':'GSTIN',
    'Pharmacy Registration':'PHARMACY_REGISTRATION',
    'PAN':'OWNER_ID',
    'Other Business Documents':'OTHER'
  };
  const names=Object.keys(TYPES);
  const key=s=>String(s).replace(/\W/g,'');
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const headers=()=>({ 'Content-Type':'application/json', ...(token()?{Authorization:`Bearer ${token()}`}:{}) });
  const online=()=>location.protocol!=='file:';
  async function json(url,options={}){
    const r=await fetch(url,{...options,headers:{...headers(),...(options.headers||{})}});
    let data={}; try{data=await r.json()}catch{}
    if(!r.ok)throw new Error(data.error||`Request failed (${r.status})`);
    return data;
  }
  function readFile(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(new Error('Could not read file'));r.onload=()=>resolve(r.result);r.readAsDataURL(file)})}
  async function upload(file){
    if(!online())return {fileUrl:URL.createObjectURL(file),fileName:file.name,fileMimeType:file.type,offline:true};
    return json('/api/uploads',{method:'POST',body:JSON.stringify({fileName:file.name,mimeType:file.type,data:await readFile(file),purpose:'document'})});
  }
  function localMeta(){currentUser.documentsMeta=currentUser.documentsMeta||{};return currentUser.documentsMeta}
  function mergeRecord(name,record){
    const meta={id:record.id||null,name:record.fileName||record.name||'',url:record.fileUrl||record.url||'',mime:record.fileMimeType||record.mime||'',verified:String(record.verificationStatus||'').toUpperCase()==='VERIFIED'||record.verified===true,uploadedAt:record.uploadedAt||new Date().toISOString()};
    localMeta()[key(name)]=meta;return meta;
  }
  async function refreshFromDatabase(){
    if(!online())return;
    try{
      const out=await json('/api/documents',{method:'GET',headers:{...(token()?{Authorization:`Bearer ${token()}`}:{})}});
      const byType={};
      (out.documents||[]).forEach(r=>{if(!byType[r.documentType])byType[r.documentType]=r});
      names.forEach(name=>{const r=byType[TYPES[name]];if(r)mergeRecord(name,r)});
      saveUser({documentsMeta:localMeta()});
    }catch(e){console.warn('Documents database load skipped:',e.message)}
  }
  function download(meta){
    if(!meta?.url){notify('Document file is not available');return}
    const a=document.createElement('a');a.href=meta.url.startsWith('/')?location.origin+meta.url:meta.url;a.download=meta.name||'document';document.body.appendChild(a);a.click();a.remove();
  }
  async function view(meta){
    if(!meta?.url){notify('Document file is not available');return}
    const src=meta.url.startsWith('/')?location.origin+meta.url:meta.url;
    let blobUrl='';
    try{
      const response=await fetch(src,{cache:'no-store'});
      if(!response.ok)throw new Error('Document file is not available on the server. Please upload it again.');
      const blob=await response.blob();
      if(!blob.size)throw new Error('Document file is empty. Please upload it again.');
      blobUrl=URL.createObjectURL(blob);
      const isPdf=(meta.mime||blob.type||'').toLowerCase()==='application/pdf'||/\.pdf($|\?)/i.test(meta.name||'');
      const body=isPdf
        ? `<iframe src="${blobUrl}" title="${esc(meta.name||'Document')}" style="width:100%;height:60vh;border:1px solid #dce7e7;border-radius:8px;background:#f5f7f7"></iframe>`
        : `<div style="min-height:340px;max-height:60vh;background:#f5f7f7;border:1px solid #dce7e7;border-radius:8px;display:grid;place-items:center;overflow:auto;padding:12px"><img src="${blobUrl}" alt="${esc(meta.name||'Document')}" style="max-width:100%;max-height:56vh;object-fit:contain"></div>`;
      modal('View Document',meta.name||'Uploaded document',`${body}<div style="display:flex;justify-content:flex-end;margin-top:12px"><button id="document-preview-download" class="secondary" type="button">Download attachment</button></div>`,'Close');
      $('#document-preview-download').onclick=()=>download(meta);
      $('#modal-save').onclick=()=>{if(blobUrl)URL.revokeObjectURL(blobUrl);window.documentsModal?.()};
      $('#modal-cancel').onclick=()=>{if(blobUrl)URL.revokeObjectURL(blobUrl);window.documentsModal?.()};
    }catch(e){if(blobUrl)URL.revokeObjectURL(blobUrl);notify(e.message||'Document preview could not be opened')}
  }
  async function documentsModal(){
    await refreshFromDatabase();
    const metadata=localMeta();
    const rows=names.map(name=>{
      const meta=metadata[key(name)];
      const status=meta?`${meta.name} · ${meta.verified?'Verified':'Uploaded — pending verification'}`:'Not uploaded';
      const actions=meta?`<button class="more persistent-view" data-document="${esc(name)}" type="button">View</button><button class="more persistent-download" data-document="${esc(name)}" type="button">Download</button>${meta.verified?'':`<button class="more persistent-verify" data-document="${esc(name)}" type="button">Verify</button>`}`:'';
      return `<div class="option-row"><span><strong>${esc(name)}</strong><small>${esc(status)}</small></span><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><label class="upload-label">Upload<input class="persistent-document-upload" data-document="${esc(name)}" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label>${actions}</span></div>`;
    }).join('');
    modal('Documents & Verification','Upload and save documents. View opens the file immediately; Download saves it to your computer.',`<div class="account-section"><p>Accepted: JPG, PNG, WEBP, PDF · Maximum file size: 1 MB. Verify each uploaded document after upload.</p>${rows}</div>`,'Done');
    document.querySelectorAll('.persistent-document-upload').forEach(input=>input.onchange=async event=>{
      const file=event.target.files[0],name=event.target.dataset.document;if(!file)return;
      if(!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type)){notify('Only JPG, PNG, WEBP or PDF documents are accepted');input.value='';return}
      if(file.size<100*1024){notify('Document must be at least 100 KB');input.value='';return}
      if(file.size>1024*1024){notify('Document must be 1 MB or smaller');input.value='';return}
      try{
        notify('Uploading document...');
        const stored=await upload(file);
        let result={id:null};
        if(online()&&!stored.offline)result=await json('/api/documents',{method:'POST',body:JSON.stringify({documentType:TYPES[name],fileName:file.name,fileUrl:stored.fileUrl,fileMimeType:file.type})});
        mergeRecord(name,{id:result.id||null,fileName:file.name,fileUrl:stored.fileUrl,fileMimeType:file.type,verificationStatus:'PENDING'});
        saveUser({documentsMeta:localMeta()});
        notify(`${file.name} uploaded successfully`);documentsModal();
      }catch(e){notify(e.message||'Document upload failed')}
    });
    document.querySelectorAll('.persistent-view').forEach(button=>button.onclick=()=>view(localMeta()[key(button.dataset.document)]));
    document.querySelectorAll('.persistent-download').forEach(button=>button.onclick=()=>download(localMeta()[key(button.dataset.document)]));
    document.querySelectorAll('.persistent-verify').forEach(button=>button.onclick=async()=>{
      const name=button.dataset.document,meta=localMeta()[key(name)];if(!meta)return;
      try{
        if(meta.id&&online())await json(`/api/documents/${meta.id}`,{method:'PATCH',body:JSON.stringify({verificationStatus:'VERIFIED'})});
        mergeRecord(name,{...meta,verificationStatus:'VERIFIED',verified:true,verifiedAt:new Date().toISOString()});saveUser({documentsMeta:localMeta()});notify(`${name} verified`);documentsModal();
      }catch(e){notify(e.message||'Verification failed')}
    });
    /* Main Done/Close returns to the Administrator menu, matching the existing settings flow. */
    $('#modal-save').onclick=()=>{ $('#account-modal').classList.add('hidden'); $('#profile-menu')?.classList.remove('hidden'); };
  }
  window.documentsModal=documentsModal;
  const documentsButton=$('#documents');if(documentsButton){documentsButton.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();documentsModal()};}
})();
