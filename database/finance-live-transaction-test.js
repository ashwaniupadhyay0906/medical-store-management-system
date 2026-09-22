/*
 * Pragati Medical Store - Finance / Reports live MySQL end-to-end test
 *
 * Uses real MySQL + real HTTP APIs. No localStorage, mocks, or frontend-only state.
 * Run: node database/finance-live-transaction-test.js
 */
const http=require('http');
const {spawn}=require('child_process');
const mysqlClient=require('mysql2/promise');
const fs=require('fs');
const path=require('path');

const ROOT=path.resolve(__dirname,'..');
function loadEnv(file){if(!fs.existsSync(file))return;for(const line of fs.readFileSync(file,'utf8').split(/\r?\n/)){const m=line.match(/^\s*([^#=]+)=(.*)\s*$/);if(m&&process.env[m[1]]===undefined)process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'');}}
loadEnv(path.join(ROOT,'.env'));
loadEnv(path.join(process.env.USERPROFILE||process.env.HOME||'','PragatiMedicalStoreData','.env'));

const host=process.env.DB_HOST||'127.0.0.1',portDb=String(process.env.DB_PORT||3306),db=process.env.DB_NAME||'pragati_medical_store',user=process.env.DB_USER||'',pass=process.env.DB_PASSWORD||'',port=Number(process.env.FINANCE_LIVE_TEST_PORT||31338);
if(!user||!pass){console.error('FAIL: DB_USER and DB_PASSWORD are required in .env.');process.exit(2)}
let pool=null;
async function mysql(sql){
  if(!pool)pool=mysqlClient.createPool({host,port:Number(portDb),database:db,user,password:pass,waitForConnections:true,connectionLimit:3,multipleStatements:true,connectTimeout:10000,dateStrings:true});
  const [results]=await pool.query(sql);
  const rows=Array.isArray(results)?results:[results];
  return rows.map(row=>{
    if(row && typeof row==='object' && !Array.isArray(row)) {
      return Object.values(row).map(v=>v==null?'':String(v).replace(/\t/g,'\\t').replace(/\r?\n/g,'\\n')).join('\t');
    }
    return row==null?'':String(row);
  }).join('\n').trim();
}

function lit(v){return `'${String(v).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/\0/g,'\\0').replace(/\n/g,'\\n').replace(/\r/g,'\\r')}'`}
async function n(sql){
  if(!pool) pool=mysqlClient.createPool({host,port:Number(portDb),database:db,user,password:pass,waitForConnections:true,connectionLimit:3,multipleStatements:true,connectTimeout:10000,dateStrings:true});
  const [results]=await pool.query(sql);
  let rows=results;
  if(Array.isArray(results) && results.length && Array.isArray(results[results.length-1])) rows=results[results.length-1];
  if(Array.isArray(rows) && rows.length){
    const row=rows[0];
    if(row && typeof row==='object' && !Array.isArray(row)){
      const values=Object.values(row);
      return Number(values[0]||0);
    }
    return Number(row||0);
  }
  return 0;
}
function req(method,pathName,body){return new Promise((resolve,reject)=>{const data=body===undefined?null:Buffer.from(JSON.stringify(body));const timeoutMs=Number(process.env.FINANCE_HTTP_TIMEOUT_MS||20000);const r=http.request({hostname:'127.0.0.1',port,method,path:pathName,headers:{'Content-Type':'application/json','Content-Length':data?data.length:0}},res=>{let t='';res.on('data',c=>t+=c);res.on('end',()=>{clearTimeout(timer);let b;try{b=JSON.parse(t)}catch{b={raw:t}}resolve({status:res.statusCode,body:b})})});const timer=setTimeout(()=>{r.destroy(new Error(`HTTP timeout after ${timeoutMs}ms: ${method} ${pathName}`))},timeoutMs);r.on('error',e=>{clearTimeout(timer);reject(e)});if(data)r.write(data);r.end()})}
function assert(ok,msg){if(!ok)throw new Error(msg)}
async function wait(){for(let i=0;i<60;i++){try{const r=await req('GET','/api/database-health');if(r.status===200)return}catch{}await new Promise(r=>setTimeout(r,200))}throw new Error('Server did not become ready.')}
let shop=0,server=null;
let today,from,to;
async function cleanup(){try{if(server){server.kill();server=null}}catch{}if(!shop){try{if(pool)await pool.end()}catch{}return;}try{const tables=(await mysql(`SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema=DATABASE() AND column_name='shop_id' AND table_name NOT IN ('shops') ORDER BY table_name`)).split(/\r?\n/).filter(Boolean);await mysql('SET FOREIGN_KEY_CHECKS=0;'+tables.map(t=>`DELETE FROM \`${t.replace(/`/g,'')}\` WHERE shop_id=${shop};`).join('')+'SET FOREIGN_KEY_CHECKS=1;');await mysql(`DELETE FROM shops WHERE id=${shop};`)}catch(e){console.error('Cleanup warning:',e.message)}try{if(pool)await pool.end()}catch{}}

(async()=>{
 try{
  console.log('1/12 MySQL connection...');
  assert((await mysql('SELECT 1'))==='1','MySQL connection failed.');
  today=String(await mysql('SELECT CURDATE()'));from=today;to=today;

  console.log('2/12 Isolated shop + real server...');
  shop=await n(`INSERT INTO shops (name,owner_name,email) VALUES (${lit('__FINANCE_LIVE_TEST_'+Date.now())},'Finance Live Test',${lit('finance-live-'+Date.now()+'@pragati.local')}); SELECT LAST_INSERT_ID()`);
  assert(shop>0,'Test shop creation failed.');
  const liveDb=String(await mysql('SELECT DATABASE()'));
  const liveFinanceCols=String(await mysql(`SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='expenses_income' ORDER BY ordinal_position`));
  console.log(`Live test DB: ${liveDb}`);
  console.log(`Live expenses_income columns: ${liveFinanceCols||'(none)'}`);
  server=spawn(process.execPath,['server.js'],{cwd:ROOT,env:{...process.env,PORT:String(port),SHOP_ID:String(shop),AUTH_REQUIRED:'false',FINANCE_LIVE_TEST_MODE:'true',FINANCE_LIVE_DB_HOST:host,FINANCE_LIVE_DB_PORT:portDb,FINANCE_LIVE_DB_NAME:db,FINANCE_LIVE_DB_USER:user,FINANCE_LIVE_DB_PASSWORD:pass},stdio:['ignore','pipe','pipe']});
  server.stdout.on('data',d=>process.stdout.write(String(d)));server.stderr.on('data',d=>process.stderr.write(String(d)));
  await wait();
  const health=await req('GET','/api/database-health');
  assert(health.status===200&&health.body.connected===true,'Live server database health check failed: '+JSON.stringify(health.body));

  console.log('3/12 Expense CREATE -> MySQL...');
  const exp=await req('POST','/api/finance',{entryType:'EXPENSE',category:'Electricity',date:today,amount:'100.00',paymentMethod:'Credit',partyName:'Live Vendor',partyType:'SUPPLIER',referenceNo:'EXP-LIVE-1',notes:'Finance live test'});
  assert(exp.status===201&&exp.body.id,'Expense create failed: '+JSON.stringify(exp.body));
  const expId=Number(exp.body.id);
  assert(await n(`SELECT COUNT(*) FROM expenses_income WHERE id=${expId} AND shop_id=${shop} AND entry_type='EXPENSE' AND amount=100`)===1,'Expense INSERT was not persisted.');

  console.log('4/12 Income CREATE -> MySQL...');
  const inc=await req('POST','/api/finance',{entryType:'INCOME',category:'Other Income',date:today,amount:'250.00',paymentMethod:'Credit',partyName:'Live Customer',partyType:'CUSTOMER',referenceNo:'INC-LIVE-1',notes:'Income live test'});
  assert(inc.status===201&&inc.body.id,'Income create failed: '+JSON.stringify(inc.body));
  const incId=Number(inc.body.id);
  assert(await n(`SELECT COUNT(*) FROM expenses_income WHERE id=${incId} AND shop_id=${shop} AND entry_type='INCOME' AND amount=250`)===1,'Income INSERT was not persisted.');

  console.log('5/12 READ -> authoritative API data...');
  let finance=await req('GET',`/api/finance?from=${from}&to=${to}`);
  assert(finance.status===200,'Finance read failed.');
  assert(finance.body.transactions.some(x=>x.id===expId&&x.type==='EXPENSE'&&Number(x.amount)===100),'Created expense missing from API read.');
  assert(finance.body.transactions.some(x=>x.id===incId&&x.type==='INCOME'&&Number(x.amount)===250),'Created income missing from API read.');

  console.log('6/12 EDIT -> MySQL UPDATE...');
  let edit=await req('PUT',`/api/finance/${expId}`,{entryType:'EXPENSE',category:'Electricity',date:today,amount:'120.00',paymentMethod:'Credit',partyName:'Live Vendor',partyType:'SUPPLIER',referenceNo:'EXP-LIVE-2',notes:'Edited'});
  assert(edit.status===200,'Expense edit failed: '+JSON.stringify(edit.body));
  edit=await req('PUT',`/api/finance/${incId}`,{entryType:'INCOME',category:'Other Income',date:today,amount:'300.00',paymentMethod:'Credit',partyName:'Live Customer',partyType:'CUSTOMER',referenceNo:'INC-LIVE-2',notes:'Edited'});
  assert(edit.status===200,'Income edit failed: '+JSON.stringify(edit.body));
  assert(await n(`SELECT amount FROM expenses_income WHERE id=${expId}`)===120,'Expense UPDATE not persisted.');
  assert(await n(`SELECT amount FROM expenses_income WHERE id=${incId}`)===300,'Income UPDATE not persisted.');

  console.log('7/12 CREDIT settlement -> partial + full...');
  let settle=await req('POST',`/api/finance/${expId}/settle`,{amount:50,paymentMode:'CASH',referenceNo:'SET-EXP-1'});
  assert(settle.status===201&&Number(settle.body.outstanding)===70,'Expense partial settlement failed: '+JSON.stringify(settle.body));
  settle=await req('POST',`/api/finance/${expId}/settle`,{amount:70,paymentMode:'UPI',referenceNo:'SET-EXP-2'});
  assert(settle.status===201&&Number(settle.body.outstanding)===0,'Expense full settlement failed: '+JSON.stringify(settle.body));
  settle=await req('POST',`/api/finance/${incId}/settle`,{amount:100,paymentMode:'BANK',referenceNo:'SET-INC-1'});
  assert(settle.status===201&&Number(settle.body.outstanding)===200,'Income partial settlement failed: '+JSON.stringify(settle.body));
  assert(await n(`SELECT COALESCE(SUM(amount),0) FROM finance_settlements WHERE finance_id=${expId}`)===120,'Expense settlement ledger mismatch.');
  assert(await n(`SELECT COALESCE(SUM(amount),0) FROM finance_settlements WHERE finance_id=${incId}`)===100,'Income settlement ledger mismatch.');

  console.log('8/12 EDIT guard -> cannot reduce below settled...');
  const badEdit=await req('PUT',`/api/finance/${expId}`,{entryType:'EXPENSE',category:'Electricity',date:today,amount:'119.99',paymentMethod:'Credit',partyName:'Live Vendor'});
  assert(badEdit.status===400,'Edit below settled amount was incorrectly accepted.');

  console.log('9/12 REPORT -> DB ↔ Report reconciliation...');
  const report=await req('GET',`/api/reports/summary?from=${from}&to=${to}`);
  assert(report.status===200,'Reports summary failed: '+JSON.stringify(report.body));
  const f=report.body.current||report.body.summary||report.body;
  const expense=Number(f.totalExpenses??f.totalExpense??0),income=Number(f.otherIncome??f.otherIncomeTotal??0),profit=Number(f.netProfit??f.profit??0);
  const dbExpense=await n(`SELECT COALESCE(SUM(amount),0) FROM expenses_income WHERE shop_id=${shop} AND entry_type='EXPENSE' AND entry_date BETWEEN ${lit(from)} AND ${lit(to)}`);
  const dbIncome=await n(`SELECT COALESCE(SUM(amount),0) FROM expenses_income WHERE shop_id=${shop} AND entry_type='INCOME' AND entry_date BETWEEN ${lit(from)} AND ${lit(to)}`);
  assert(expense===dbExpense,'Report expense total does not match MySQL: report='+expense+' db='+dbExpense);
  assert(income===dbIncome,'Report income total does not match MySQL: report='+income+' db='+dbIncome);
  const expectedProfit=dbIncome-dbExpense;
  assert(profit===expectedProfit,'P&L does not match independent DB calculation: report='+profit+' expected='+expectedProfit);

  console.log('10/12 DATE boundary -> selected-day filter...');
  const oldExp=await req('POST','/api/finance',{entryType:'EXPENSE',category:'Other Expense',date:'2020-01-01',amount:'999.00',paymentMethod:'Cash',partyName:'Old Vendor'});
  assert(oldExp.status===201,'Historical fixture create failed.');
  const day=await req('GET',`/api/finance?from=${from}&to=${to}`);
  assert(day.status===200&&!day.body.transactions.some(x=>x.id===Number(oldExp.body.id)),'Date filter leaked a historical finance record.');

  console.log('11/12 TRASH -> RESTORE preserves settlements...');
  const trash=await req('DELETE',`/api/finance/${expId}`);
  assert(trash.status===200&&trash.body.deleted,'Finance Trash failed: '+JSON.stringify(trash.body));
  assert(await n(`SELECT COUNT(*) FROM expenses_income WHERE id=${expId} AND shop_id=${shop}`)===0,'Expense still exists after Trash.');
  assert(await n(`SELECT COUNT(*) FROM finance_settlements WHERE finance_id=${expId} AND shop_id=${shop}`)===0,'Finance settlements should cascade on Trash.');
  const trashId=await n(`SELECT id FROM deleted_records WHERE shop_id=${shop} AND entity_type='EXPENSE' AND entity_id=${expId} AND restored_at IS NULL ORDER BY id DESC LIMIT 1`);
  const restore=await req('POST','/api/trash/restore',{ids:[trashId]});
  assert(restore.status===200&&restore.body.restored,'Finance restore failed: '+JSON.stringify(restore.body));
  assert(await n(`SELECT COUNT(*) FROM expenses_income WHERE id=${expId} AND shop_id=${shop}`)===1,'Expense was not restored.');
  assert(await n(`SELECT COALESCE(SUM(amount),0) FROM finance_settlements WHERE finance_id=${expId} AND shop_id=${shop}`)===120,'Settlement ledger was not restored.');

  console.log('12/14 INCOME TRASH -> RESTORE...');
  const incomeTrash=await req('DELETE',`/api/finance/${incId}`);
  assert(incomeTrash.status===200&&incomeTrash.body.deleted,'Income Trash failed: '+JSON.stringify(incomeTrash.body));
  assert(await n(`SELECT COUNT(*) FROM expenses_income WHERE id=${incId} AND shop_id=${shop}`)===0,'Income still exists after Trash.');
  const incomeTrashId=await n(`SELECT id FROM deleted_records WHERE shop_id=${shop} AND entity_type='INCOME' AND entity_id=${incId} AND restored_at IS NULL ORDER BY id DESC LIMIT 1`);
  const incomeRestore=await req('POST','/api/trash/restore',{ids:[incomeTrashId]});
  assert(incomeRestore.status===200&&incomeRestore.body.restored,'Income restore failed: '+JSON.stringify(incomeRestore.body));
  assert(await n(`SELECT COUNT(*) FROM expenses_income WHERE id=${incId} AND shop_id=${shop}`)===1,'Income was not restored.');

  console.log('13/14 FINAL report reconciliation after restore...');
  const finalReport=await req('GET',`/api/reports/summary?from=${from}&to=${to}`);
  assert(finalReport.status===200,'Final reports summary failed: '+JSON.stringify(finalReport.body));
  const finalSummary=finalReport.body.current||finalReport.body.summary||finalReport.body;
  const finalDbExpense=await n(`SELECT COALESCE(SUM(amount),0) FROM expenses_income WHERE shop_id=${shop} AND entry_type='EXPENSE' AND entry_date BETWEEN ${lit(from)} AND ${lit(to)}`);
  const finalDbIncome=await n(`SELECT COALESCE(SUM(amount),0) FROM expenses_income WHERE shop_id=${shop} AND entry_type='INCOME' AND entry_date BETWEEN ${lit(from)} AND ${lit(to)}`);
  assert(Number(finalSummary.totalExpenses??finalSummary.totalExpense??0)===finalDbExpense,'Final report expense reconciliation failed.');
  assert(Number(finalSummary.otherIncome??finalSummary.otherIncomeTotal??0)===finalDbIncome,'Final report income reconciliation failed.');
  assert(Number(finalSummary.netProfit??finalSummary.profit??0)===finalDbIncome-finalDbExpense,'Final report profit reconciliation failed.');

  console.log('14/14 FINAL finance read + restored state...');
  finance=await req('GET',`/api/finance?from=${from}&to=${to}`);
  assert(finance.status===200,'Final finance read failed.');
  const restored=finance.body.transactions.find(x=>x.id===expId);
  assert(restored&&Number(restored.settledAmount)===120&&Number(restored.outstandingAmount)===0,'Restored finance settlement/outstanding state is wrong.');
  console.log('\nFINANCE + REPORTS LIVE MYSQL TEST: PASS');
  console.log('Verified: Expense/Income CRUD, MySQL persistence, credit settlement, settlement guard, DB↔Reports reconciliation, independent P&L, date filter, Trash/Restore for both types, and settlement restoration.');
  await cleanup();
 }catch(e){console.error('\nFINANCE + REPORTS LIVE MYSQL TEST: FAIL\n'+e.stack);await cleanup();process.exitCode=1}
})();
