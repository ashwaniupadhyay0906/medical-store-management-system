/* Persistent profile photo and document upload controls. */
(function(){
  const maxDocument=10*1024*1024,maxPhoto=10*1024*1024;
  const documentTypes={
    'Drug Licence':'DRUG_LICENSE','GST Certificate':'GSTIN','Pharmacy Registration':'PHARMACY_REGISTRATION','PAN':'OWNER_ID','Other Business Documents':'OTHER'
  };
  const key=name=>name.replace(/\W/g,'');
  const escape=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  function asDataUrl(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error('Could not read file'));reader.onload=()=>resolve(reader.result);reader.readAsDataURL(file)})}
  function apiReady(){return location.protocol!=='file:'}
  function apiHeaders(json=true){
    const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
    const headers={};
    if(json)headers['Content-Type']='application/json';
    if(token)headers.Authorization=`Bearer ${token}`;
    return headers;
  }
  async function apiJson(url,options={}){
    const response=await fetch(url,{...options,headers:{...apiHeaders(true),...(options.headers||{})}});
    let result={};
    try{result=await response.json()}catch{result={}}
    if(!response.ok)throw new Error(result.error||`Request failed (${response.status})`);
    return result;
  }
  async function upload(file){
    const data=await asDataUrl(file);
    if(!apiReady())return {fileUrl:data,fileName:file.name,fileMimeType:file.type,offline:true};
    try{
      const result=await apiJson('/api/uploads',{method:'POST',body:JSON.stringify({fileName:file.name,mimeType:file.type,data})});
      return result;
    }catch(error){
      // Do not silently mark a server upload as successful when the server rejected it.
      // A local fallback is only used for file:///offline mode.
      console.error('Server upload failed:',error);
      throw error;
    }
  }
  function absolute(url){return String(url||'').startsWith('/')?`${location.origin}${url}`:url}
  const originalProfile=window.openCompleteProfile||openCompleteProfile;
  function openProfileWithStorage(){
    originalProfile();
    const input=$('#photo-upload'),preview=$('#modal-photo');if(!input)return;
    input.onchange=async event=>{const file=event.target.files[0];if(!file)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type)){notify('Choose a JPG, PNG or WEBP profile photo');return}if(file.size>maxPhoto){notify('Profile photo must be 10 MB or smaller');event.target.value='';return}try{notify('Uploading profile photo...');const saved=await upload(file);currentUser.photo=saved.fileUrl;preview.src=absolute(saved.fileUrl);preview.classList.remove('hidden');if(apiReady()&&!saved.offline){await apiJson('/api/profile-photo',{method:'POST',body:JSON.stringify({fileUrl:saved.fileUrl,email:currentUser.email})})}saveUser({photo:saved.fileUrl});input.value='';notify(saved.offline?'Profile photo saved in local backup. Start localhost server to sync it to database.':'Profile photo uploaded and saved')}catch(error){notify(error.message)}};
  }
  function downloadDocument(meta){const link=document.createElement('a');link.href=absolute(meta.url);link.download=meta.name||'document';document.body.appendChild(link);link.click();link.remove()}
  function viewDocument(meta){
    if(!meta?.url){notify('Document file is not available');return}
    const source=absolute(meta.url),isPdf=(meta.mime||'').toLowerCase()==='application/pdf'||/\.pdf($|\?)/i.test(meta.name||''),body=isPdf?`<iframe src="${source}" title="${escape(meta.name||'Document')}" style="width:100%;height:62vh;border:1px solid #dce7e7;border-radius:8px;background:#f5f7f7"></iframe>`:`<div style="min-height:340px;max-height:62vh;background:#f5f7f7;border:1px solid #dce7e7;border-radius:8px;display:grid;place-items:center;overflow:auto;padding:12px"><img src="${source}" alt="${escape(meta.name||'Document')}" style="max-width:100%;max-height:57vh;object-fit:contain"></div>`;
    modal('Document Preview',meta.name||'Uploaded document',`${body}<div style="display:flex;justify-content:flex-end;margin-top:12px"><button id="preview-download" class="secondary" type="button">Download document</button></div>`,'Close');
    $('#preview-download').onclick=()=>downloadDocument(meta);
    $('#modal-save').onclick=()=>$('#account-modal').classList.add('hidden');
  }
  function documentsModal(){
    const metadata=currentUser.documentsMeta||{};
    const rows=Object.keys(documentTypes).map(name=>{const meta=metadata[key(name)],status=meta?`${meta.name} · ${meta.verified?'Verified':'Uploaded — pending verification'}`:'Not uploaded';return `<div class="option-row"><span><strong>${name}</strong><small>${escape(status)}</small></span><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><label class="upload-label">Upload<input class="persistent-document-upload" data-document="${name}" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label>${meta?`<button class="more persistent-view" data-document="${name}" type="button">View</button><button class="more persistent-download" data-document="${name}" type="button">Download</button><button class="more persistent-verify" data-document="${name}" type="button">Verify</button>`:''}</span></div>`}).join('');
    modal('Documents & Verification','Upload and save documents. View opens the file immediately; Download saves it to your computer.',`<div class="account-section"><p>Accepted: JPG, PNG, WEBP, PDF · Maximum file size: 10 MB.</p>${rows}</div>`,'Done');
    document.querySelectorAll('.persistent-document-upload').forEach(input=>input.onchange=async event=>{const file=event.target.files[0],name=event.target.dataset.document;if(!file)return;if(!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type)){notify('Only JPG, PNG, WEBP or PDF documents are accepted');return}if(file.size>maxDocument){notify('Document must be 10 MB or smaller');return}try{notify('Uploading document...');const stored=await upload(file);let result={id:null};if(apiReady()&&!stored.offline){result=await apiJson('/api/documents',{method:'POST',body:JSON.stringify({documentType:documentTypes[name],fileName:file.name,fileUrl:stored.fileUrl,fileMimeType:file.type})})}const next={...(currentUser.documentsMeta||{}),[key(name)]:{id:result.id||null,name:file.name,url:stored.fileUrl,mime:file.type,verified:false,uploadedAt:new Date().toISOString()}};saveUser({documentsMeta:next});notify(stored.offline?`${file.name} saved in local backup. Start localhost server to sync it to database.`:`${file.name} uploaded successfully`);documentsModal()}catch(error){notify(error.message)}});
    document.querySelectorAll('.persistent-view').forEach(button=>button.onclick=()=>viewDocument((currentUser.documentsMeta||{})[key(button.dataset.document)]));
    document.querySelectorAll('.persistent-download').forEach(button=>button.onclick=()=>downloadDocument((currentUser.documentsMeta||{})[key(button.dataset.document)]));
    document.querySelectorAll('.persistent-verify').forEach(button=>button.onclick=async()=>{const name=button.dataset.document,meta=(currentUser.documentsMeta||{})[key(name)];try{if(meta.id&&apiReady())await apiJson(`/api/documents/${meta.id}`,{method:'PATCH',body:JSON.stringify({verificationStatus:'VERIFIED'})});saveUser({documentsMeta:{...(currentUser.documentsMeta||{}),[key(name)]:{...meta,verified:true,verifiedAt:new Date().toISOString()}}});notify(`${name} verified`);documentsModal()}catch(error){notify(error.message)}});
    $('#modal-save').onclick=()=>{$('#account-modal').classList.add('hidden');notify('Document details saved')};
  }
  async function loadPersistentProfileAssets(){
    if(!apiReady()||!currentUser?.email)return;
    try{
      const response=await fetch('/api/documents',{headers:apiHeaders(false)});
      if(!response.ok)throw new Error('Document database load failed');
      const result=await response.json(),nameByType={DRUG_LICENSE:'Drug Licence',GSTIN:'GST Certificate',PHARMACY_REGISTRATION:'Pharmacy Registration',OWNER_ID:'PAN',OTHER:'Other Business Documents'},metadata={};
      (result.documents||[]).forEach(document=>{
        const name=nameByType[document.documentType];
        if(!name||metadata[key(name)])return;
        metadata[key(name)]={id:document.id,name:document.fileName,url:document.fileUrl,mime:document.fileMimeType,verified:document.verificationStatus==='VERIFIED',uploadedAt:document.uploadedAt};
      });
      if(Object.keys(metadata).length){
        currentUser.documentsMeta={...(currentUser.documentsMeta||{}),...metadata};
        saveUser({documentsMeta:currentUser.documentsMeta});
      }
    }catch(error){console.warn('Using saved document backup:',error.message)}
  }
  $('#view-profile').onclick=openProfileWithStorage;
  $('#documents').onclick=documentsModal;
  // Keep the persistent upload controls as the final profile/document handlers.
  // They intentionally run after the older document-enhancements.js handlers so there is
  // only one source of truth for file persistence.
  window.openCompleteProfile=openProfileWithStorage;window.documentsModal=documentsModal;window.loadPersistentProfileAssets=loadPersistentProfileAssets;
})();
