/* Pragati Medical Store - Comprehensive module integration test
 * Uses isolated shop + real MySQL + real HTTP APIs. No browser mocks/localStorage.
 * Covers: Medicines, Inventory, Customers, Suppliers, Purchases, Staff/permissions,
 * Settings, Profile, Reports/filters, Search and cross-module reconciliation.
 */
const http=require('http');
const {spawn}=require('child_process');
const mysql=require('mysql2/promise');
const fs=require('fs');const path=require('path');const crypto=require('crypto');
const ROOT=path.resolve(__dirname,'..');
function loadEnv(file){if(!fs.existsSync(file))return;for(const line of fs.readFileSync(file,'utf8').split(/\r?\n/)){const m=line.match(/^\s*([^#=]+)=(.*)\s*$/);if(m&&process.env[m[1]]===undefined)process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'')}}
loadEnv(path.join(ROOT,'.env'));loadEnv(path.join(process.env.USERPROFILE||process.env.HOME||'','PragatiMedicalStoreData','.env'));
const cfg={host:process.env.DB_HOST||'127.0.0.1',port:Number(process.env.DB_PORT||3306),database:process.env.DB_NAME||'pragati_medical_store',user:process.env.DB_USER||'',password:process.env.DB_PASSWORD||'',portHttp:Number(process.env.MODULE_TEST_PORT||31339)};
if(!cfg.user||!cfg.password){console.error('FAIL: DB_USER and DB_PASSWORD are required in .env.');process.exit(2)}
let pool=null,serverProc=null,shopId=0,ownerId=0,staffId=0;
const password='ModuleTest@123',ownerEmail=`module-owner-${Date.now()}@pragati.local`,staffEmail=`module-staff-${Date.now()}@pragati.local`;
const names={medicine:`Module Test Medicine ${Date.now()}`,batch:`MOD-BATCH-${Date.now()}`,customer:`Module Test Customer ${Date.now()}`,supplier:`Module Test Supplier ${Date.now()}`};
function lit(v){return `'${String(v).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/\0/g,'\\0').replace(/\n/g,'\\n').replace(/\r/g,'\\r')}'`}
function hash(p,s){s=s||crypto.randomBytes(16).toString('hex');return `scrypt$${s}$${crypto.scryptSync(p,s,64).toString('hex')}`}
async function db(sql){if(!pool)pool=mysql.createPool({host:cfg.host,port:cfg.port,database:cfg.database,user:cfg.user,password:cfg.password,waitForConnections:true,connectionLimit:4,multipleStatements:true,dateStrings:true});const [r]=await pool.query(sql);return r}
async function scalar(sql){const r=await db(sql);if(Array.isArray(r)){const last=r[r.length-1];if(Array.isArray(last))return last.length?Object.values(last[0])[0]:'';return r.length?Object.values(r[0])[0]:''}return r}
function req(method,p,body,token){return new Promise((resolve,reject)=>{const data=body===undefined?null:Buffer.from(JSON.stringify(body));const headers={'Content-Type':'application/json','Content-Length':data?data.length:0};if(token)headers.Authorization=`Bearer ${token}`;const q=http.request({hostname:'127.0.0.1',port:cfg.portHttp,method,path:p,headers},res=>{let t='';res.on('data',c=>t+=c);res.on('end',()=>{let b;try{b=JSON.parse(t)}catch{b={raw:t}}resolve({status:res.statusCode,body:b})})});q.on('error',reject);if(data)q.write(data);q.end()})}
async function wait(){for(let i=0;i<60;i++){try{if((await req('GET','/api/database-health')).status===200)return}catch{}await new Promise(r=>setTimeout(r,200))}throw Error('Server did not start.')}
function ok(cond,msg){if(!cond)throw Error(msg)}
function section(n,s){console.log(`${n}/10 ${s}`)}
async function cleanup(){
  try{if(serverProc)serverProc.kill()}catch{}
  if(shopId){
    try{
      const rows=await db(`SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema=DATABASE() AND column_name='shop_id' AND table_name NOT IN ('shops')`);
      const tables=(Array.isArray(rows)?rows:[]).map(r=>r.table_name).filter(Boolean);
      const deletes=tables.map(t=>`DELETE FROM \`${String(t).replace(/`/g,'')}\` WHERE shop_id=${shopId};`).join('');
      await db(`SET FOREIGN_KEY_CHECKS=0;${deletes}DELETE FROM shops WHERE id=${shopId};SET FOREIGN_KEY_CHECKS=1;`);
    }catch(e){console.error('Cleanup warning:',e.message)}
  }
  try{if(pool)await pool.end()}catch{}
}
(async()=>{try{
section(1,'Authentication + isolated shop/users');
shopId=Number(await scalar(`INSERT INTO shops(name,owner_name,email) VALUES (${lit('__MODULE_TEST_'+Date.now())},'Module Test Owner',${lit(ownerEmail)}); SELECT LAST_INSERT_ID()`));ok(shopId>0,'Test shop creation failed.');
serverProc=spawn(process.execPath,['server.js'],{cwd:ROOT,env:{...process.env,PORT:String(cfg.portHttp),SHOP_ID:String(shopId),AUTH_REQUIRED:'false'},stdio:['ignore','pipe','pipe']});serverProc.stdout.on('data',d=>process.stdout.write(String(d)));serverProc.stderr.on('data',d=>process.stderr.write(String(d)));await wait();
ownerId=Number(await scalar(`INSERT INTO users(shop_id,name,email,password_hash,role,active) VALUES (${shopId},'Module Test Owner',${lit(ownerEmail)},${lit(hash(password))},'ADMIN',1); SELECT LAST_INSERT_ID()`));
staffId=Number(await scalar(`INSERT INTO users(shop_id,name,email,password_hash,role,active) VALUES (${shopId},'Module Test Staff',${lit(staffEmail)},${lit(hash(password))},'STAFF',1); SELECT LAST_INSERT_ID()`));
const login=await req('POST','/api/auth/login',{email:ownerEmail,password});ok(login.status===200&&login.body.token,'Owner login failed.');const token=login.body.token;
const staffLogin=await req('POST','/api/auth/login',{email:staffEmail,password});ok(staffLogin.status===200&&staffLogin.body.token,'Staff login failed.');const staffToken=staffLogin.body.token;

section(2,'Medicine Catalog CRUD + search');
const medPayload={name:names.medicine,genericName:'Module Generic',brandName:'Module Brand',medicineType:'Tablet',strength:'500mg',manufacturer:'Module Pharma',barcode:`MOD${Date.now()}`,hsnCode:'3004',unit:'Tablet',packSize:'10',packUnit:'Strip',category:'Antibiotic',batchNo:names.batch,mfgDate:'2026-01-01',expiryDate:'2027-12-31',quantity:20,purchaseRate:10,mrp:20,sellingRate:18,gstPercent:5,reorderLevel:5};
let med=await req('POST','/api/inventory/medicines',medPayload,token);ok([200,201].includes(med.status)&&med.body.saved,'Medicine CREATE failed: '+JSON.stringify(med.body));const medicineId=Number(med.body.id),batchId=Number(med.body.batchId);ok(medicineId&&batchId,'Medicine IDs missing.');
let list=await req('GET',`/api/inventory/medicines?search=${encodeURIComponent(names.medicine)}&limit=50`,undefined,token);ok(list.status===200&&Array.isArray(list.body.records)&&list.body.records.some(x=>Number(x.medicineId)===medicineId&&String(x.batchNo||'')===names.batch),'Medicine READ/search failed: '+JSON.stringify({status:list.status,body:list.body,expected:{medicineId,batchNo:names.batch}}));
console.log(`  Medicine IDs: DB medicineId=${medicineId}, API medicineId=${list.body.records.find(x=>Number(x.medicineId)===medicineId)?.medicineId||'missing'}, API recordId=${list.body.records.find(x=>Number(x.medicineId)===medicineId)?.id||'missing'}`);
med=await req('POST','/api/inventory/medicines',{...medPayload,quantity:25,sellingRate:19},token);ok([200,201].includes(med.status)&&med.body.saved,'Medicine UPDATE/idempotent save failed: '+JSON.stringify(med.body));ok(Number(await scalar(`SELECT quantity FROM medicine_batches WHERE id=${batchId}`))===25,'Medicine batch update did not persist.');
const search=await req('GET',`/api/search/global?q=${encodeURIComponent(names.medicine)}`,undefined,token);ok(search.status===200&&Array.isArray(search.body.results)&&search.body.results.some(x=>String(x.type||'').toUpperCase()==='MEDICINE'&&String(x.title||x.name||'')===names.medicine),'Global medicine search failed: '+JSON.stringify({status:search.status,body:search.body}));

section(3,'Inventory adjustments + locations/transfers');
const locations=await req('GET','/api/inventory/locations',undefined,token);ok(locations.status===200&&locations.body.locations.length>0,'Inventory locations unavailable.');
const main=locations.body.locations[0];
let adj=await req('POST','/api/inventory/stock-adjustments',{medicineId,batchId,quantity:5,adjustmentType:'INCREASE',locationId:main.id,reason:'Module test'},token);ok(adj.status===200&&Number(adj.body.batchStock)===30,'Inventory increase failed.');
adj=await req('POST','/api/inventory/stock-adjustments',{medicineId,batchId,quantity:2,adjustmentType:'DECREASE',locationId:main.id,reason:'Module test'},token);ok(adj.status===200&&Number(adj.body.batchStock)===28,'Inventory decrease failed.');
const loc2=await req('POST','/api/inventory/locations',{name:`Module Location ${Date.now()}`},token);ok([200,201].includes(loc2.status),'Inventory location CREATE failed: '+JSON.stringify(loc2.body));
const locId=Number(loc2.body.id||loc2.body.locationId||((await req('GET','/api/inventory/locations',undefined,token)).body.locations.find(x=>x.name===loc2.body.name)?.id||0));ok(locId,'New inventory location id missing.');
const transfer=await req('POST','/api/inventory/stock-transfers',{medicineId,batchId,quantity:3,fromLocation:main.name,toLocation:loc2.body.name||`Module Location ${Date.now()}`,reason:'Module test'},token);ok(transfer.status===201,'Inventory transfer failed: '+JSON.stringify(transfer.body));

section(4,'Customers + Suppliers CRUD');
let ents=await req('PUT','/api/entities?type=customers',{records:[{name:names.customer,mobile:'9000000001',email:'customer@module.test',address:'Test',city:'Test City',state:'Test State',pin:'110001',customerType:'Retail'}]},token);ok(ents.status===200&&ents.body.saved&&ents.body.records?.[0]?.customerId,'Customer CREATE failed: '+JSON.stringify(ents.body));
const moduleCustomerId=String(ents.body.records[0].customerId);
ents=await req('GET','/api/entities?type=customers',undefined,token);ok(ents.status===200&&ents.body.records.some(x=>x.name===names.customer&&x.customerId===moduleCustomerId),'Customer READ failed.');
ents=await req('PUT','/api/entities?type=customers',{records:[{customerId:moduleCustomerId,name:names.customer,mobile:'9000000002',email:'customer2@module.test'}]},token);ok(ents.status===200&&ents.body.saved,'Customer UPDATE failed.');
ents=await req('PUT','/api/entities?type=suppliers',{records:[{name:names.supplier,mobile:'9000000003',gstin:'GSTMOD001',paymentMode:'Credit'}]},token);ok(ents.status===200&&ents.body.saved&&ents.body.records?.[0]?.supplierId,'Supplier CREATE failed: '+JSON.stringify(ents.body));
const moduleSupplierId=String(ents.body.records[0].supplierId);
ents=await req('GET','/api/entities?type=suppliers',undefined,token);ok(ents.status===200&&ents.body.records.some(x=>x.name===names.supplier&&x.supplierId===moduleSupplierId),'Supplier READ failed.');

section(5,'Purchases + stock/due reconciliation');
const beforeQty=Number(await scalar(`SELECT quantity FROM medicine_batches WHERE id=${batchId}`));
const purchase=await req('POST','/api/inventory/purchases/receive',{supplier:{supplierId:moduleSupplierId,name:names.supplier,mobile:'9000000003'},paymentMode:'Credit',items:[{name:names.medicine,category:'Antibiotic',unit:'Tablet',packSize:'10',packUnit:'Strip',batchNo:names.batch,expiryDate:'2027-12-31',quantity:4,purchaseRate:10,mrp:20,sellingRate:19,gstPercent:5,amount:40}]},token);ok(purchase.status===201&&purchase.body.saved,'Purchase receive failed: '+JSON.stringify(purchase.body));const afterQty=Number(await scalar(`SELECT quantity FROM medicine_batches WHERE id=${batchId}`));ok(afterQty===beforeQty+4,'Purchase did not increase batch stock correctly.');const purchaseId=Number(purchase.body.purchaseId);ok(purchaseId>0,'Purchase id missing.');ok(Number(await scalar(`SELECT total_amount FROM purchases WHERE id=${purchaseId}`))===40,'Purchase total not persisted.');

section(6,'Staff roles + server-side permission checks');
const staffProfile=await req('GET','/api/profile',undefined,staffToken);ok(staffProfile.status===200&&String(staffProfile.body.user?.role).toUpperCase()==='STAFF','Staff role/login not reflected by API.');
const staffSettings=await req('PUT','/api/business-settings',{lowStock:17},staffToken);if(staffSettings.status!==403){throw new Error(`PERMISSION FAILURE: STAFF was allowed to update Business Settings (HTTP ${staffSettings.status}). Server-side role enforcement is missing for this action.`)}

section(7,'Business Settings round-trip + restoration');
let settings=await req('GET','/api/business-settings',undefined,token);ok(settings.status===200&&settings.body.settings,'Business settings READ failed.');const original=settings.body.settings;
const changed={invoicePrefix:'MODX',salesReturnPrefix:'MRET',purchaseReturnPrefix:'MPUR',upiId:'module@test',lowStock:17,expiryDays:45,notifyLowStock:true,notifyExpiry:true};
settings=await req('PUT','/api/business-settings',changed,token);ok(settings.status===200&&settings.body.saved,'Business settings UPDATE failed.');ok(settings.body.settings.invoicePrefix==='MODX'&&settings.body.settings.lowStock===17,'Business settings values did not persist.');
settings=await req('PUT','/api/business-settings',original,token);ok(settings.status===200,'Business settings restoration failed.');

section(8,'Profile + authentication data round-trip');
let profile=await req('GET','/api/profile',undefined,token);ok(profile.status===200&&profile.body.user?.email===ownerEmail,'Profile READ failed.');const originalName=profile.body.user.name,originalShop=profile.body.user.shop;
profile=await req('POST','/api/profile',{name:'Module Test Owner Updated',shop:originalShop,email:ownerEmail,mobile:'9000000099',username:'module_owner_'+Date.now()},token);ok(profile.status===200&&profile.body.saved,'Profile UPDATE failed.');profile=await req('GET','/api/profile',undefined,token);ok(profile.status===200&&profile.body.user.name==='Module Test Owner Updated','Profile update not readable.');
await req('POST','/api/profile',{name:originalName,shop:originalShop,email:ownerEmail,mobile:'',username:ownerEmail.split('@')[0]},token);

section(9,'Reports + date filters + cross-module reconciliation');
const today=new Date().toISOString().slice(0,10);let reports=await req('GET',`/api/reports/summary?from=${today}&to=${today}`,undefined,token);ok(reports.status===200&&reports.body.summary&&reports.body.range?.from===today&&reports.body.range?.to===today,'Reports today filter failed.');
reports=await req('GET',`/api/reports/summary?from=2026-01-01&to=${today}`,undefined,token);ok(reports.status===200&&reports.body.range?.from==='2026-01-01'&&reports.body.range?.to===today,'Reports custom date filter failed.');
const dbPurchase=Number(await scalar(`SELECT COALESCE(SUM(total_amount),0) FROM purchases WHERE shop_id=${shopId} AND id=${purchaseId}`));const reportPurchase=Number(reports.body.summary.grossPurchases ?? reports.body.summary.purchaseCost ?? reports.body.summary.purchases ?? 0);ok(reportPurchase>=dbPurchase,'Report purchase total did not reconcile with DB source: '+JSON.stringify({dbPurchase,reportPurchase,summary:reports.body.summary}));
const due=await req('GET','/api/due-summary?type=purchase',undefined,token);ok(due.status===200,'Purchase due report failed.');

section(10,'Final module reconciliation + cleanup verification');
const checks={medicine:Number(await scalar(`SELECT COUNT(*) FROM medicines WHERE id=${medicineId} AND shop_id=${shopId}`))===1,batch:Number(await scalar(`SELECT quantity FROM medicine_batches WHERE id=${batchId} AND shop_id=${shopId}`))===afterQty,customer:Number(await scalar(`SELECT COUNT(*) FROM customers WHERE shop_id=${shopId} AND customer_id=${lit(moduleCustomerId)}`))===1,supplier:Number(await scalar(`SELECT COUNT(*) FROM suppliers WHERE shop_id=${shopId} AND supplier_id=${lit(moduleSupplierId)}`))===1,purchase:Number(await scalar(`SELECT COUNT(*) FROM purchases WHERE id=${purchaseId} AND shop_id=${shopId}`))===1};
for(const [k,v] of Object.entries(checks))ok(v,`Final reconciliation failed: ${k}`);
console.log('\nMODULE INTEGRATION TEST: PASS');console.log('Verified: Medicine CRUD/search, inventory adjustments/transfers, customer CRUD, supplier CRUD, purchase receive/stock reconciliation, settings round-trip, profile round-trip, report date filters, cross-module DB reconciliation.');console.log('Permission result: STAFF settings mutation correctly rejected with HTTP 403.');await cleanup();
}catch(e){console.error('\nMODULE INTEGRATION TEST: FAIL\n'+e.stack);await cleanup();process.exitCode=1}})();
