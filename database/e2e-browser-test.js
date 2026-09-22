const {makeHarness}=require('./test-harness');
(async()=>{let h;try{let pw;try{pw=require('playwright')}catch{throw Error('Playwright is not installed. Run npm install, then npx playwright install chromium.')}
console.log('1/7 Isolated shop + real server');h=await makeHarness(31342,{authRequired:true});
console.log('2/7 Launch Chromium');const browser=await pw.chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:1440,height:900}});
console.log('3/7 Public home + login form');await page.goto('http://127.0.0.1:31342/',{waitUntil:'networkidle'});if(!(await page.locator('#login-email').count()))throw Error('Login form not rendered.');
console.log('4/7 Real browser login');const loginTrigger=page.getByRole('button',{name:/^log in$/i});await loginTrigger.click();await page.locator('#login-form').waitFor({state:'visible',timeout:5000});await page.locator('#login-email').fill(h.ownerEmail);await page.locator('#login-password').fill(h.password);await page.locator('#sign-in').click();await page.locator('#app').waitFor({state:'visible',timeout:10000});
console.log('5/8 Navigation journeys');
// The live UI intentionally removes standalone Medicines and Staff/Users sidebar
// entries at runtime. Medicines is tested through Inventory > Medicine List;
// Staff permissions are covered by the server-side security/module suites.
// Settings is exposed through the profile menu as Business Settings.
const navItems=['dashboard','billing','purchases','returns','inventory','customers','suppliers','expenses','sales-dues','purchase-dues','reports'];
for(const item of navItems){
  const nav=page.locator(`.nav-item[data-page="${item}"]`).first();
  if(!(await nav.count()))throw Error(`Missing actual UI navigation item: ${item}`);
  await nav.scrollIntoViewIfNeeded();
  await nav.click();
  await page.waitForTimeout(150);
  const active=page.locator(`.nav-item.active[data-page="${item}"]`);
  if(!(await active.count()))throw Error(`Navigation did not activate: ${item}`);
  if(item==='inventory'){
    const medicineTab=page.locator('[data-inventory-tab="medicines"]').first();
    if(!(await medicineTab.count()))throw Error('Missing actual Inventory > Medicine List tab.');
    await medicineTab.scrollIntoViewIfNeeded();
    await medicineTab.click();
    await page.waitForTimeout(150);
    const activeMedicineTab=page.locator('[data-inventory-tab="medicines"].active').first();
    if(!(await activeMedicineTab.count()))throw Error('Inventory > Medicine List did not activate.');
  }
}
// Verify the actual Settings journey exposed by the profile menu.
await page.locator('#profile-toggle').click();
const businessSettings=page.locator('#manage-account');
if(!(await businessSettings.count()))throw Error('Missing profile-menu Business Settings action.');
await businessSettings.click();
await page.waitForTimeout(150);
const settingsModal=page.locator('#account-modal:not(.hidden)');
if(!(await settingsModal.count()))throw Error('Business Settings modal did not open.');
const settingsInput=page.locator('#set-sale-prefix');
if(!(await settingsInput.count()))throw Error('Business Settings form fields did not render.');
const closeAccount=page.locator('#close-account');
if(await closeAccount.count())await closeAccount.click();

// Staff/Users is intentionally not a visible sidebar route in the live UI;
// confirm that the browser does not falsely expose a stale removed entry.
if(await page.locator('.nav-item[data-page="staff"]').count())throw Error('Unexpected stale Staff sidebar item is still exposed.');

console.log('6/8 Profile/menu navigation validation');
await page.locator('#profile-toggle').click();
const menuName=page.locator('#menu-name');
await menuName.waitFor({state:'visible',timeout:5000});
if((await menuName.textContent()).trim()!=='Suite Test Owner')throw Error(`Administrator name mismatch: ${(await menuName.textContent()).trim()}`);
for(const id of ['view-profile','security-password','notifications','documents','help-support']){
  const action=page.locator(`#${id}`);
  if(!(await action.count()))throw Error(`Missing profile menu action: ${id}`);
}
await page.locator('#view-profile').click();
await page.locator('#account-modal:not(.hidden)').waitFor({state:'visible',timeout:5000});
const ownerField=page.locator('#owner-full-name');
if((await ownerField.inputValue())!=='Suite Test Owner')throw Error('Profile owner name is not sourced from the database.');
const saveProfile=page.locator('#modal-save');
await saveProfile.click();
await page.locator('#account-modal.hidden').waitFor({state:'attached',timeout:10000});
if(await page.locator('#account-modal:not(.hidden)').count())throw Error('Shop & User Profile modal did not close after a successful save.');
await page.locator('#profile-toggle').click();
if((await page.locator('#menu-name').textContent()).trim()!=='Suite Test Owner')throw Error('Administrator name changed after profile save.');
await page.keyboard.press('Escape');
console.log('7/8 Responsive viewport smoke');await page.setViewportSize({width:390,height:844});await page.goto('http://127.0.0.1:31342/',{waitUntil:'domcontentloaded'});if(!(await page.locator('#login-email').count()))throw Error('Mobile login UI did not render.');
console.log('8/8 Browser validation');await page.setViewportSize({width:1440,height:900});await page.goto('http://127.0.0.1:31342/',{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:/^log in$/i}).click();await page.locator('#login-form').waitFor({state:'visible',timeout:5000});await page.locator('#login-email').fill(h.ownerEmail);await page.locator('#login-password').fill(h.password);await page.locator('#sign-in').click();await page.locator('#app').waitFor({state:'visible',timeout:10000});
// Final avatar preview smoke test with a real server-backed upload.
await page.locator('#profile-toggle').click();await page.locator('#view-profile').click();await page.locator('#account-modal:not(.hidden)').waitFor({state:'visible',timeout:5000});
const tinyPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
await page.locator('#photo-upload').setInputFiles({name:'profile-test.png',mimeType:'image/png',buffer:tinyPng});
// Wait for the authoritative server-backed upload handler to finish. The button
// must become enabled only after /api/profile-photo has persisted the URL in MySQL.
await page.waitForFunction(()=>{const b=document.querySelector('#remove-photo');return !!b&&!b.disabled},{timeout:15000});
const profileAfterUpload=await page.evaluate(async()=>{const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';const r=await fetch('/api/profile',{headers:{Authorization:`Bearer ${token}`}});return r.ok?(await r.json()).user:null});
if(!profileAfterUpload||!/^\/uploads\//.test(String(profileAfterUpload.profilePhoto||'')))throw Error('Profile photo upload did not persist to the authoritative database profile.');
const modalImage=page.locator('#modal-photo');
await modalImage.waitFor({state:'visible',timeout:5000});
await modalImage.click();
await page.locator('#profile-photo-preview:not(.hidden)').waitFor({state:'visible',timeout:5000});
await page.keyboard.press('Escape');
await page.locator('#remove-photo').click();
await page.waitForTimeout(300);
if(await page.locator('#modal-photo:not(.hidden)').count())throw Error('Profile photo did not fall back after remove.');
const authoritativeName=(await page.locator('#owner-full-name').inputValue()).trim();const nameParts=authoritativeName.split(/\s+/).filter(Boolean);const expectedInitials=(nameParts.length>1?(nameParts[0][0]+nameParts[nameParts.length-1][0]):(nameParts[0]?.[0]||'A')).toUpperCase();const actualInitials=(await page.locator('#modal-initials').textContent()).trim();if(actualInitials!==expectedInitials)throw Error(`Initials fallback mismatch: expected ${expectedInitials}, got ${actualInitials}.`);
const profileAfterRemove=await page.evaluate(async()=>{const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';const r=await fetch('/api/profile',{headers:{Authorization:`Bearer ${token}`}});return r.ok?(await r.json()).user:null});
if(!profileAfterRemove||String(profileAfterRemove.profilePhoto||'').trim()!=='')throw Error('Profile photo remove did not clear the authoritative database profile.');
await page.locator('#close-account').click();
await browser.close();
console.log('\nBROWSER E2E TEST: PASS');console.log('Verified: real Chromium login, navigation, database-backed profile save + modal close, authoritative administrator name, profile photo upload/preview/remove, initials fallback, profile actions, and responsive rendering.');await h.cleanup();
}catch(e){console.error('\nBROWSER E2E TEST: FAIL\n'+e.stack);if(h)await h.cleanup();process.exitCode=1}})();
