/*
 * Pragati Medical Store - Live MySQL transaction smoke test
 *
 * This test deliberately uses the configured MySQL database, creates an isolated
 * temporary shop, exercises the real HTTP APIs, verifies durable rows, and then
 * removes only the temporary shop's data. It does NOT use browser localStorage
 * or mocks.
 *
 * Run from this folder after MySQL is available:
 *   node database/live-transaction-test.js
 */
const http = require('http');
const {spawn} = require('child_process');
const mysqlClient=require('mysql2/promise');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
function loadEnv(file){
  if(!fs.existsSync(file)) return;
  for(const line of fs.readFileSync(file,'utf8').split(/\r?\n/)){
    const m=line.match(/^\s*([^#=]+)=(.*)\s*$/); if(!m) continue;
    if(process.env[m[1]]===undefined) process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'');
  }
}
loadEnv(path.join(ROOT,'.env'));
loadEnv(path.join(process.env.USERPROFILE||process.env.HOME||'', 'PragatiMedicalStoreData','.env'));

const dbHost=process.env.DB_HOST||'127.0.0.1';
const dbPort=String(process.env.DB_PORT||3306);
const dbName=process.env.DB_NAME||'pragati_medical_store';
const dbUser=process.env.DB_USER||'';
const dbPassword=process.env.DB_PASSWORD||'';
const port=Number(process.env.LIVE_TEST_PORT||31337);
if(!dbUser || !dbPassword){console.error('FAIL: DB_USER and DB_PASSWORD are required in .env.');process.exit(2)}

let dbPool=null;
async function mysql(sql){
  if(!dbPool)dbPool=mysqlClient.createPool({host:dbHost,port:Number(dbPort),database:dbName,user:dbUser,password:dbPassword,waitForConnections:true,connectionLimit:3,multipleStatements:true,connectTimeout:10000,dateStrings:true});
  const [results]=await dbPool.query(sql);
  let rows=results;
  // mysql2 returns an array of result sets when multipleStatements is enabled.
  // For a single SELECT it is simply the row array; for multiple statements use
  // the last row-array result set. Never stringify the outer result-set array.
  if(Array.isArray(results) && results.length && Array.isArray(results[results.length-1])) rows=results[results.length-1];
  if(!Array.isArray(rows)) rows=[rows];
  return rows.map(row=>{
    if(row && typeof row==='object' && !Array.isArray(row)) return Object.values(row).map(v=>v==null?'':String(v).replace(/\t/g,'\\t').replace(/\r?\n/g,'\\n')).join('\t');
    return row==null?'':String(row);
  }).join('\n').trim();
}
async function closeDb(){if(dbPool){await dbPool.end();dbPool=null}}
function lit(v){return `'${String(v).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/\0/g,'\\0').replace(/\n/g,'\\n').replace(/\r/g,'\\r')}'`}
function hashPassword(password,salt){const s=salt||crypto.randomBytes(16).toString('hex');return `scrypt$${s}$${crypto.scryptSync(password,s,64).toString('hex')}`}
function request(method,pathName,body,token){return new Promise((resolve,reject)=>{
  const data=body===undefined?null:Buffer.from(JSON.stringify(body));
  const req=http.request({hostname:'127.0.0.1',port,method,path:pathName,headers:{'Content-Type':'application/json','Content-Length':data?data.length:0,...(token?{Authorization:`Bearer ${token}`}:{})}},res=>{
    let text='';res.on('data',c=>text+=c);res.on('end',()=>{let json;try{json=JSON.parse(text)}catch{json={raw:text}};resolve({status:res.statusCode,body:json})});
  });req.on('error',reject);if(data)req.write(data);req.end();
})}
function assert(ok,msg){if(!ok)throw new Error(msg)}
async function sqlNum(sql){return Number(await mysql(sql)||0)}

let shopId=0, userId=0, serverProc=null;
const password='LiveTest@123';
const email=`live-test-${Date.now()}@pragati.local`;
const invoiceNo=`LIVE-${Date.now()}`;
const purchaseNo=`LIVE-PO-${Date.now()}`;

async function waitForServer(){
  for(let i=0;i<50;i++){try{const r=await request('GET','/api/database-health');if(r.status===200)return}catch{} await new Promise(r=>setTimeout(r,200))}
  throw new Error('Server did not become ready on the live-test port.');
}
async function cleanup(){
  try{if(serverProc){serverProc.kill();serverProc=null}}catch{}
  if(shopId){
    try{
      const tables=(await mysql(`SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema=DATABASE() AND column_name='shop_id' AND table_name NOT IN ('shops') ORDER BY table_name`)).split(/\r?\n/).filter(Boolean);
      await mysql('SET FOREIGN_KEY_CHECKS=0;'+tables.map(t=>`DELETE FROM \`${t.replace(/`/g,'')}\` WHERE shop_id=${shopId};`).join('')+'SET FOREIGN_KEY_CHECKS=1;');
      await mysql(`DELETE FROM shops WHERE id=${shopId};`);
    }catch(e){console.error('Cleanup warning:',e.message)}
  }
  try{await closeDb()}catch{}
}
(async()=>{
  try{
    console.log('1/9 Checking real MySQL connection...');
    const ping=await mysql('SELECT 1');
    if(ping!=='1') throw new Error(`MySQL connection failed. SELECT 1 returned: ${JSON.stringify(ping)} (DB: ${dbName}, host: ${dbHost}:${dbPort})`);

    console.log('2/9 Creating isolated test shop/user...');
    const shopName=`__LIVE_TEST_${Date.now()}`;
    shopId=await sqlNum(`INSERT INTO shops (name,owner_name,email) VALUES (${lit(shopName)},'Live Test Owner',${lit(email)}); SELECT LAST_INSERT_ID()`);
    assert(shopId>0,'Could not create test shop.');
    // Start the real server once so its schema migration code adds any missing columns.
    serverProc=spawn(process.execPath,['server.js'],{cwd:ROOT,env:{...process.env,PORT:String(port),SHOP_ID:String(shopId),AUTH_REQUIRED:'false',FINANCE_LIVE_TEST_MODE:'true',FINANCE_LIVE_DB_HOST:dbHost,FINANCE_LIVE_DB_PORT:dbPort,FINANCE_LIVE_DB_NAME:dbName,FINANCE_LIVE_DB_USER:dbUser,FINANCE_LIVE_DB_PASSWORD:dbPassword},stdio:['ignore','pipe','pipe']});
    serverProc.stdout.on('data',d=>process.stdout.write(String(d)));
    serverProc.stderr.on('data',d=>process.stderr.write(String(d)));
    await waitForServer();
    await request('GET','/api/business-settings');
    const pwdHash=hashPassword(password);
    userId=await sqlNum(`INSERT INTO users (shop_id,name,email,mobile,password_hash,role,active) VALUES (${shopId},'Live Test Owner',${lit(email)},'',${lit(pwdHash)},'ADMIN',1); SELECT LAST_INSERT_ID()`);
    assert(userId>0,'Could not create test user.');

    const authRow=await mysql(`SELECT u.id,u.shop_id,u.active,COALESCE(u.account_status,'ACTIVE'),u.password_hash,LOWER(u.email) FROM users u WHERE u.id=${userId} LIMIT 1`);
    console.log('Test user DB row: '+authRow.split('\t').map((v,i)=>i===4?'[password hash present]':v).join('\t'));
    console.log('3/9 Logging in through the real API...');
    const login=await request('POST','/api/auth/login',{email,password});
    assert(login.status===200 && login.body.token,`Login API failed: HTTP ${login.status}; response=${JSON.stringify(login.body)}; testEmail=${email}; db=${dbName}; host=${dbHost}:${dbPort}`);
    const token=login.body.token;

    console.log('4/9 Preparing durable stock/customer/supplier records...');
    const customerId=await sqlNum(`INSERT INTO customers (shop_id,name,mobile,customer_id,customer_type) VALUES (${shopId},'Live Test Customer','9999999999','LIVE-CUS-${Date.now()}','Retail'); SELECT LAST_INSERT_ID()`);
    const supplierId=await sqlNum(`INSERT INTO suppliers (shop_id,name,mobile,supplier_id) VALUES (${shopId},'Live Test Supplier','9999999998','LIVE-SUP-${Date.now()}'); SELECT LAST_INSERT_ID()`);
    const medicineId=await sqlNum(`INSERT INTO medicines (shop_id,name,unit,quantity,reorder_level,purchase_rate,mrp,selling_rate,gst_percent,active) VALUES (${shopId},'Live Test Medicine','Tablet',100,5,50,100,100,0,1); SELECT LAST_INSERT_ID()`);
    const batchId=await sqlNum(`INSERT INTO medicine_batches (shop_id,medicine_id,batch_no,mfg_date,expiry_date,purchase_rate,mrp,selling_rate,gst_percent,quantity) VALUES (${shopId},${medicineId},'LIVE-BATCH','2026-01-01','2027-01-01',50,100,100,0,100); SELECT LAST_INSERT_ID()`);
    assert(customerId&&supplierId&&medicineId&&batchId,'Durable test fixtures were not created.');

    console.log('5/9 Testing real Sale -> Sales Due -> Dashboard...');
    const sale=await request('POST','/api/inventory/sale',{items:[{medicineId,batchId,name:'Live Test Medicine',stockDeduction:2}],invoiceData:{invoiceNo,customerId:String(customerId),customerName:'Live Test Customer',customerMobile:'9999999999',paymentMode:'Credit',paymentStatus:'PARTIAL',subtotal:200,discountAmount:0,cgstAmount:0,sgstAmount:0,igstAmount:0,roundOff:0,grandTotal:200,paidAmount:0,balanceAmount:200,prescriptionNo:'',doctorName:'',invoiceDate:new Date().toISOString().slice(0,19).replace('T',' '),items:[{medicineId,medicineName:'Live Test Medicine',batchNo:'LIVE-BATCH',expiryDate:'2027-01-01',quantity:2,unit:'Tablet',mrp:100,rate:100,discountPercent:0,gstPercent:0,amount:200}]}},token);
    assert(sale.status===201 || (sale.status===200&&sale.body.saved),'Sale API failed: '+JSON.stringify(sale.body));
    let row=(await mysql(`SELECT grand_total,paid_amount,balance_amount FROM invoices WHERE shop_id=${shopId} AND invoice_no=${lit(invoiceNo)} LIMIT 1`)).split('\t');
    assert(Number(row[2])===200,'Sales due was not persisted as ₹200.');
    const dashboard=await request('GET','/api/dashboard-summary',undefined,token);assert(dashboard.status===200,'Dashboard summary failed after sale.');

    console.log('6/9 Testing Sales Return -> Due reduction -> Stock increase...');
    const ret=await request('POST','/api/returns/durable',{type:'SALE',reference:invoiceNo,referenceId:Number(sale.body.invoiceId||await sqlNum(`SELECT id FROM invoices WHERE shop_id=${shopId} AND invoice_no=${lit(invoiceNo)} LIMIT 1`)),reason:'Live test return',items:[{medicineId,batchId,batchNo:'LIVE-BATCH',name:'Live Test Medicine',quantity:1,rate:100,amount:100}],revisedAmount:100},token);
    assert(ret.status===201,'Sales return failed: '+JSON.stringify(ret.body));
    row=(await mysql(`SELECT balance_amount FROM invoices WHERE shop_id=${shopId} AND invoice_no=${lit(invoiceNo)} LIMIT 1`)).split('\t');
    assert(Number(row[0])===100,'Sales due did not reduce from ₹200 to ₹100 after return.');
    assert(await sqlNum(`SELECT quantity FROM medicine_batches WHERE id=${batchId}`)===99,'Stock did not increase by 1 after sales return.');

    console.log('7/9 Testing Due Payment -> zero outstanding...');
    const pay=await request('POST','/api/due-payments',{recordType:'SALE',reference:invoiceNo,party:'Live Test Customer',amount:100,paymentMode:'Cash'},token);
    assert(pay.status===201,'Sales due payment failed: '+JSON.stringify(pay.body));
    assert(await sqlNum(`SELECT balance_amount FROM invoices WHERE shop_id=${shopId} AND invoice_no=${lit(invoiceNo)} LIMIT 1`)===0,'Sales due did not reach zero after payment.');

    console.log('8/9 Testing Invoice Trash -> Restore...');
    const invoiceId=await sqlNum(`SELECT id FROM invoices WHERE shop_id=${shopId} AND invoice_no=${lit(invoiceNo)} LIMIT 1`);
    const trash=await request('POST','/api/transactions/trash-delete',{type:'INVOICE',ids:[invoiceId]},token);
    assert(trash.status===200 && trash.body.deleted,'Invoice Trash action failed: '+JSON.stringify(trash.body));
    assert(await sqlNum(`SELECT COUNT(*) FROM invoices WHERE id=${invoiceId} AND shop_id=${shopId}`)===0,'Invoice was not removed from live table after Trash.');
    const restore=await request('POST','/api/trash/restore',{ids:[await sqlNum(`SELECT id FROM deleted_records WHERE shop_id=${shopId} AND entity_type='INVOICE' AND entity_id=${invoiceId} AND restored_at IS NULL ORDER BY id DESC LIMIT 1`)]},token);
    assert(restore.status===200 && restore.body.restored,'Invoice Restore failed: '+JSON.stringify(restore.body));
    assert(await sqlNum(`SELECT COUNT(*) FROM invoices WHERE id=${invoiceId} AND shop_id=${shopId}`)===1,'Invoice was not restored.');

    console.log('9/9 Testing Purchase Return durable due reduction...');
    const purchaseId=await sqlNum(`INSERT INTO purchases (shop_id,supplier_id,order_no,purchase_date,payment_mode,total_amount,paid_amount,status) VALUES (${shopId},${supplierId},${lit(purchaseNo)},CURDATE(),'Credit',500,0,'RECEIVED'); SELECT LAST_INSERT_ID()`);
    const purchaseItemId=await sqlNum(`INSERT INTO purchase_items (purchase_id,medicine_id,medicine_name,batch_no,expiry_date,quantity,unit,purchase_rate,selling_rate,mrp,amount) VALUES (${purchaseId},${medicineId},'Live Test Medicine','LIVE-BATCH','2027-01-01',5,'Tablet',50,100,100,250); SELECT LAST_INSERT_ID()`);
    const pr=await request('POST','/api/returns/durable',{type:'PURCHASE',reference:purchaseNo,referenceId:purchaseId,reason:'Live purchase return',items:[{medicineId,batchId,batchNo:'LIVE-BATCH',name:'Live Test Medicine',quantity:2,rate:50,amount:100}],revisedAmount:400},token);
    assert(pr.status===201,'Purchase return failed: '+JSON.stringify(pr.body));
    assert(await sqlNum(`SELECT paid_amount FROM purchases WHERE id=${purchaseId}`)===100,'Purchase due was not reduced by purchase return.');

    console.log('\nLIVE MYSQL TRANSACTION TEST: PASS');
    console.log('Verified with real MySQL + real HTTP APIs: Sale, Sales Due, Dashboard, Sales Return, Due Payment, Trash, Restore, Purchase Return.');
    await cleanup();
  }catch(e){
    console.error('\nLIVE MYSQL TRANSACTION TEST: FAIL\n'+e.stack);
    await cleanup();
    process.exitCode=1;
  }
})();
