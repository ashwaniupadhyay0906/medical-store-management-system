/* STAFF & USERS — reference UI + real RBAC workflow. Scoped to Staff & Users. */
(function(){
  'use strict';
  if(window.__MSMS_STAFF_REFERENCE_FINAL__)return;
  window.__MSMS_STAFF_REFERENCE_FINAL__=true;
  const permissionModules=['Dashboard','Sales & Billing','Purchases','Returns','Medicines','Inventory','Customers','Suppliers','Expenses & Income','Sales Dues','Purchase Dues','Reports'];
  const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(String(v??'')):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const api=async(url,opt={})=>{const h=new Headers(opt.headers||{});h.set('Accept','application/json');if(opt.body!==undefined&&!h.has('Content-Type'))h.set('Content-Type','application/json');const t=token();if(t)h.set('Authorization','Bearer '+t);const r=await fetch(url,{...opt,headers:h,cache:'no-store'});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||`Request failed (${r.status})`);return d};
  const initials=v=>String(v||'U').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase()||'U';
  const roleLabel=r=>String(r||'STAFF').toUpperCase()==='ADMIN'?'Admin':String(r||'').toUpperCase()==='MANAGER'?'Manager':'Staff';
  const roleClass=r=>String(r||'').toUpperCase()==='ADMIN'?'admin':String(r||'').toUpperCase()==='MANAGER'?'manager':'staff';
  const fmtDate=v=>{const s=String(v||'').slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(s)?s:'—'};
  const emptyValue=v=>v?esc(v):'<span class="msms-profile-empty">Not provided</span>';
  let staffRows=[];let shopProfile=null;let searchValue='';
  // Staff & Users already renders the reference-style profile/business card inside
  // its own page. The application's generic #account-footer contains the same
  // information, so showing both creates the duplicate dark cards seen on Staff.
  // Hide only that generic footer while Staff & Users is active; restore it on every
  // other page so no other module's UI is changed.
  // Staff & Users uses the application's existing account footer.
  // Do not render a second copy of the profile/business card inside the page.
  function syncStaffFooter(){
    const footer=document.getElementById('account-footer');
    if(!footer)return;
    footer.hidden=false;
    footer.removeAttribute('aria-hidden');
    footer.style.removeProperty('display');
  }
  function installStaffFooterGuard(){
    syncStaffFooter();
  }
  // Staff & Users must not render a second profile/business card. The existing
  // application #account-footer is the single profile/business card on this page.
  function removeDuplicateStaffProfileCards(){
    document.querySelectorAll('.msms-staff-profile-card').forEach(node=>node.remove());
  }

  function drawStaff(){
    const root=document.getElementById('content');if(!root)return;
    removeDuplicateStaffProfileCards();
    root.innerHTML=`<div class="msms-staff-page">
      <div class="page-head msms-staff-head"><div><h2>Staff &amp; Users</h2><p>Manage staff accounts, roles and module access.</p></div><button class="primary" id="msms-add-staff">+ Add Staff Member</button></div>
      <div class="toolbar msms-staff-toolbar"><input class="msms-staff-search" id="msms-staff-search" placeholder="Search staff name, username or mobile..." value="${esc(searchValue)}"><button class="secondary msms-staff-refresh" id="msms-staff-refresh">↻ Refresh</button></div>
      <div class="msms-staff-table-card"><table class="table msms-staff-table"><thead><tr><th>NAME</th><th>USERNAME</th><th>EMAIL</th><th>MOBILE</th><th>ROLE</th><th>STATUS</th><th>CREATED</th><th>ACTION</th></tr></thead><tbody id="msms-staff-body"></tbody></table></div>
    </div>`;
    renderRows();
    removeDuplicateStaffProfileCards();
    syncStaffFooter();
    document.getElementById('msms-add-staff').onclick=()=>staffForm();
    document.getElementById('msms-staff-refresh').onclick=()=>loadAll(true);
    document.getElementById('msms-staff-search').oninput=e=>{searchValue=e.target.value;renderRows()};
  }
  function renderRows(){
    const body=document.getElementById('msms-staff-body');if(!body)return;
    const q=String(document.getElementById('msms-staff-search')?.value||searchValue||'').trim().toLowerCase();
    const rows=staffRows.filter(x=>`${x.name||''} ${x.username||''} ${x.mobile||''} ${x.email||''}`.toLowerCase().includes(q));
    body.innerHTML=rows.length?rows.map(x=>{const role=roleClass(x.role),isAdmin=String(x.role).toUpperCase()==='ADMIN',self=Number(x.id)===Number(window.__MSMS_AUTH_USER?.id||0);return `<tr>
      <td><div class="msms-staff-name"><span class="msms-staff-avatar ${role} ${x.active?'':'inactive'}">${esc(initials(x.name))}</span><span><strong>${esc(x.name||'—')}</strong><small>${esc(x.email||'')}</small></span></div></td>
      <td>${esc(x.username||'—')}</td><td>${esc(x.email||'—')}</td><td>${esc(x.mobile||'—')}</td>
      <td><span class="msms-role-badge msms-role-${role}">${roleLabel(x.role)}</span></td>
      <td><span class="msms-status-badge ${x.active?'msms-status-active':'msms-status-inactive'}">${x.active?'Active':'Inactive'}</span></td>
      <td>${esc(fmtDate(x.createdAt))}</td>
      <td><button type="button" class="msms-action edit" data-staff-edit="${Number(x.id)}">Edit</button>${isAdmin&&!self?'':` <button type="button" class="msms-action ${x.active?'deactivate':'activate'}" data-staff-toggle="${Number(x.id)}" ${self?'disabled title="The current administrator cannot be deactivated here."':''}>${x.active?'Deactivate':'Activate'}</button>`}</td>
    </tr>`}).join(''):`<tr><td colspan="8"><div class="msms-staff-empty">No staff accounts found.</div></td></tr>`;
    body.querySelectorAll('[data-staff-edit]').forEach(b=>b.onclick=()=>staffForm(staffRows.find(x=>Number(x.id)===Number(b.dataset.staffEdit))));
    body.querySelectorAll('[data-staff-toggle]').forEach(b=>b.onclick=async()=>{if(b.disabled)return;const x=staffRows.find(v=>Number(v.id)===Number(b.dataset.staffToggle));if(!x)return;try{await api(`/api/staff/${x.id}`,{method:'PUT',body:JSON.stringify({active:!x.active})});await loadAll(true);window.notify?.(`Staff account ${x.active?'deactivated':'activated'}.`)}catch(e){window.notify?.(e.message)}});
  }
  function staffForm(record){
    const edit=Boolean(record?.id),isAdmin=String(record?.role||'').toUpperCase()==='ADMIN',currentPerms=new Set(Array.isArray(record?.permissions)?record.permissions:[]);
    const passwordFields=`<label>New Password<input id="sf-password" type="password" minlength="8" autocomplete="new-password" placeholder="8+ characters"></label><label>Confirm Password<input id="sf-password-confirm" type="password" minlength="8" autocomplete="new-password" placeholder="Re-enter password"></label>`;
    const permissions=permissionModules.map(p=>`<label class="msms-permission ${isAdmin?'disabled':''}"><span>${esc(p)}</span><input type="checkbox" data-staff-perm="${esc(p)}" ${isAdmin||currentPerms.has(p)?'checked':''} ${isAdmin?'disabled':''}></label>`).join('');
    window.modal(edit?'Edit Staff Member':'Add Staff Member','Create and manage a secure staff login with role-based module access.',`<form id="msms-staff-form" class="msms-staff-form">
      <div class="msms-form-section"><h3>Basic Information</h3><div class="form-grid"><label>Full Name *<input id="sf-name" value="${esc(record?.name||'')}" required></label><label>Username *<input id="sf-username" value="${esc(record?.username||'')}" required></label><label>Email *<input id="sf-email" type="email" value="${esc(record?.email||'')}" required></label><label>Mobile Number<input id="sf-mobile" inputmode="numeric" value="${esc(record?.mobile||'')}" placeholder="10-digit mobile"></label><label>Role *<select id="sf-role" ${isAdmin?'disabled':''}><option value="STAFF" ${record?.role==='STAFF'||!record?'selected':''}>Staff</option><option value="MANAGER" ${record?.role==='MANAGER'?'selected':''}>Manager</option></select></label>${edit?passwordFields:`<label>Password *<input id="sf-password" type="password" minlength="8" autocomplete="new-password" required placeholder="8+ characters"></label><label>Confirm Password *<input id="sf-password-confirm" type="password" minlength="8" autocomplete="new-password" required placeholder="Re-enter password"></label>`}</div>${isAdmin?'<div class="msms-security-note">The administrator account always has full access. Its role cannot be changed or deactivated from Staff &amp; Users.</div>':''}</div>
      <div class="msms-form-section"><div class="msms-perm-tools"><div><h3 style="margin:0">Module Permissions</h3><small>${isAdmin?'Administrator: full access':'Select only the modules this user needs.'}</small></div>${isAdmin?'':'<button type="button" class="msms-perm-button" id="msms-perm-toggle">Select All</button>'}</div><div class="msms-permissions">${permissions}</div>${!isAdmin?'<div class="msms-security-note">Permissions are saved in the database and enforced by the server. An unchecked module cannot be opened through direct API requests either.</div>':''}</div>
    </form>`,'Save');
    if(!isAdmin)document.getElementById('msms-perm-toggle').onclick=()=>{const boxes=[...document.querySelectorAll('[data-staff-perm]')],all=boxes.length&&boxes.every(x=>x.checked);boxes.forEach(x=>x.checked=!all);document.getElementById('msms-perm-toggle').textContent=all?'Select All':'Clear All'};
    const save=async()=>{
      const f=document.getElementById('msms-staff-form');if(!f?.reportValidity())return;
      const password=document.getElementById('sf-password')?.value||'',confirm=document.getElementById('sf-password-confirm')?.value||'';
      if(password&&(password!==confirm)){window.notify?.('Password mismatch. New Password and Confirm Password must be the same.');return}
      if(!edit&&!password){window.notify?.('Password is required.');return}
      if(password&&password.length<8){window.notify?.('Password must be at least 8 characters.');return}
      const permissions=isAdmin?(Array.isArray(record?.permissions)?record.permissions:permissionModules):[...document.querySelectorAll('[data-staff-perm]:checked')].map(x=>x.dataset.staffPerm);
      const payload={name:document.getElementById('sf-name').value.trim(),username:document.getElementById('sf-username').value.trim(),email:document.getElementById('sf-email').value.trim(),mobile:document.getElementById('sf-mobile').value.trim(),permissions};
      if(!isAdmin)payload.role=document.getElementById('sf-role').value;
      if(password)payload.password=password;
      const btn=document.getElementById('modal-save');btn.disabled=true;
      try{await api(edit?`/api/staff/${record.id}`:'/api/staff',{method:edit?'PUT':'POST',body:JSON.stringify(payload)});document.getElementById('account-modal')?.classList.add('hidden');await loadAll(true);window.notify?.(edit?'Staff account updated successfully.':'Staff account created successfully.')}catch(e){window.notify?.(e.message)}finally{btn.disabled=false}
    };
    document.getElementById('modal-save').onclick=save;
  }
  async function loadAll(showMessage){
    try{const results=await Promise.all([api('/api/staff'),api('/api/profile')]);staffRows=Array.isArray(results[0]?.staff)?results[0].staff:[];shopProfile=results[1]?.user||null;drawStaff();if(showMessage)window.notify?.('Staff data refreshed.')}catch(e){if(showMessage)window.notify?.(e.message);else{const root=document.getElementById('content');if(root)root.innerHTML=`<div class="msms-staff-page"><div class="msms-staff-error"><strong>Staff data could not be loaded.</strong><span>${esc(e.message)}</span><button class="primary" id="msms-staff-retry" style="margin-top:14px">Retry</button></div></div>`;document.getElementById('msms-staff-retry')?.addEventListener('click',()=>loadAll(false),{once:true})}}}
  function syncNavAccess(){
    const user=window.__MSMS_AUTH_USER||{},role=String(user.role||'').toUpperCase();if(!role||role==='ADMIN'||role==='OWNER')return;
    let perms=Array.isArray(user.permissions)?user.permissions:null;if(!perms){fetch('/api/profile',{headers:{Authorization:token()?`Bearer ${token()}`:''},cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>{const p=d?.user?.permissions;if(Array.isArray(p)){user.permissions=p;window.__MSMS_AUTH_USER=user;syncNavAccess()}}).catch(()=>{});return}
    const map={'dashboard':'Dashboard','billing':'Sales & Billing','purchases':'Purchases','returns':'Returns','medicines':'Medicines','inventory':'Inventory','customers':'Customers','suppliers':'Suppliers','expenses':'Expenses & Income','sales-dues':'Sales Dues','purchase-dues':'Purchase Dues','reports':'Reports','staff':'__ADMIN_ONLY__','settings':'__ADMIN_ONLY__','trash':'__ADMIN_ONLY__'};
    document.querySelectorAll('#nav [data-page]').forEach(b=>{const p=map[b.dataset.page];if(!p)return;b.hidden=p==='__ADMIN_ONLY__'||!perms.includes(p)});
  }
  window.__MSMS_STAFF_RENDER__=function(){installStaffFooterGuard();drawStaff();loadAll(false);};
  window.__MSMS_STAFF_SYNC_ACCESS__=syncNavAccess;
  document.addEventListener('DOMContentLoaded',()=>{installStaffFooterGuard();syncNavAccess();let last='';setInterval(()=>{const t=token();if(t!==last){last=t;syncNavAccess()}},1000)},{once:true});
})();
