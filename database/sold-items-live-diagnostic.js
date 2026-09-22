
const fs=require('fs'),path=require('path'),mysql=require('mysql2/promise'),{spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
function loadEnv(file){if(!fs.existsSync(file))return;for(const line of fs.readFileSync(file,'utf8').split(/\r?\n/)){const m=line.match(/^\s*([^#=]+)=(.*)\s*$/);if(m&&process.env[m[1]]===undefined)process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'');}}
loadEnv(path.join(ROOT,'.env'));loadEnv(path.join(process.env.USERPROFILE||process.env.HOME||'','PragatiMedicalStoreData','.env'));
const cfg={host:process.env.DB_HOST||'127.0.0.1',port:Number(process.env.DB_PORT||3306),database:process.env.DB_NAME||'pragati_medical_store',user:process.env.DB_USER||'',password:process.env.DB_PASSWORD||''};
function walk(d,o=[]){let es=[];try{es=fs.readdirSync(d,{withFileTypes:true})}catch{return o}for(const e of es){if(['node_modules','.git','uploads'].includes(e.name))continue;const f=path.join(d,e.name);e.isDirectory()?walk(f,o):/\.(js|mjs|cjs|html)$/.test(e.name)&&o.push(f)}return o}
const rel=f=>path.relative(ROOT,f).replaceAll('\\','/');
function q(sql){return sql.replace(/\s+/g,' ').trim()}
async function main(){
console.log('========================================');
console.log('SOLD ITEMS — LIVE DB + API + SOURCE DIAGNOSTIC');
console.log('========================================');
console.log('READ ONLY — NO INSERT / UPDATE / DELETE');
console.log(`Database: ${cfg.host}:${cfg.port}/${cfg.database}`);
if(!cfg.user||!cfg.password)throw new Error('DB_USER/DB_PASSWORD not loaded. This diagnostic uses the same .env loading strategy as db-preflight.');

const db=await mysql.createConnection(cfg);
try{
 const [tables]=await db.query('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME',[cfg.database]);
 const names=new Set(tables.map(x=>x.TABLE_NAME));
 console.log(`Tables found: ${names.size}`);

 console.log('\nSHOP COUNTS');
 if(names.has('shops')){const [r]=await db.query('SELECT id,name FROM shops ORDER BY id');console.table(r)}
 if(names.has('invoices')){
   const [cols]=await db.query('SHOW COLUMNS FROM invoices'); const f=cols.map(x=>x.Field);
   const shop=f.includes('shop_id')?'shop_id':f.includes('shopId')?'shopId':null;
   const id=f.includes('id')?'id':null; const no=f.includes('invoice_no')?'invoice_no':f.includes('invoice_number')?'invoice_number':f.includes('invoice')?'invoice':null;
   if(shop){
     const [r]=await db.query(`SELECT shop_id,COUNT(*) total,MIN(invoice_date) first_date,MAX(invoice_date) last_date FROM invoices GROUP BY shop_id ORDER BY shop_id`);
     console.log('Invoices by shop:'); console.table(r);
     const [r1]=await db.query(`SELECT COUNT(*) total FROM invoices WHERE ${shop}=1`); console.log(`Shop #1 invoice count: ${r1[0].total}`);
     if(Number(r1[0].total)){
       const select=[id,no,shop,'invoice_date','status','payment_mode','payment_status','customer_id'].filter(x=>f.includes(x)).map(x=>`\`${x}\``).join(',');
       const [rows]=await db.query(`SELECT ${select} FROM invoices WHERE ${shop}=1 ORDER BY ${id?`\`${id}\` DESC`:'invoice_date DESC'} LIMIT 20`);
       console.log('Latest Shop #1 invoices:'); console.table(rows);
       const targetNo=process.argv[2]||'#PMS-000007';
       if(no){
         const [t]=await db.query(`SELECT * FROM invoices WHERE ${shop}=1 AND ${no}=? LIMIT 1`,[targetNo]);
         console.log(`\nTarget ${targetNo}: ${t.length?'FOUND':'NOT FOUND'}`); if(t.length) console.dir(t[0],{depth:null});
         if(t.length && names.has('invoice_items')){
           const [ic]=await db.query('SHOW COLUMNS FROM invoice_items');const fi=ic.map(x=>x.Field);
           const fk=fi.includes('invoice_id')?'invoice_id':null;
           if(fk){const [items]=await db.query(`SELECT * FROM invoice_items WHERE ${fk}=? ORDER BY id`,[t[0].id]);console.log('Target invoice_items:');console.table(items)}
         }
       }
     }
   } else console.log('invoices has no shop_id/shopId column.');
 }
 for(const table of ['invoice_items','payment_transactions','returns','return_items','medicines','medicine_batches']){
   if(names.has(table)){const [r]=await db.query(`SELECT COUNT(*) c FROM \`${table}\``);console.log(`${table}: ${r[0].c}`)}
 }

 // Source scan focused on active Sold Items implementations.
 const files=walk(ROOT),patterns=[
  ['renderSoldItems',/\brenderSoldItems\s*\(/i],
  ['storeData().sales',/storeData\s*\(\s*\)\s*\.sales\b/i],
  ['Sold Items API',/\/api\/sold-items\b/i],
  ['Sold filter controls',/sold-(search|from|to|payment|status|filter|reset)\b/i],
  ['hardcoded PMS invoice',/#?PMS-\d{4,}/i]
 ];
 const hits=[];
 for(const file of files){let s='';try{s=fs.readFileSync(file,'utf8')}catch{continue}for(const [label,re] of patterns)if(re.test(s))hits.push({label,file:rel(file)})}
 console.log('\nSOURCE FINDINGS');hits.forEach(x=>console.log(`- ${x.label}: ${x.file}`));

 console.log('\nSERVER /api/sold-items CONTRACT CHECK');
 const serverPath=path.join(ROOT,'server.js');let server='';
try{server=fs.readFileSync(serverPath,'utf8')}catch{}
const pos=server.indexOf("url.pathname==='/api/sold-items'");
if(pos>=0){
 const block=server.slice(pos,server.indexOf("\n    if(identity",pos+20)>0?server.indexOf("\n    if(identity",pos+20):pos+15000);
 const fields=['invoice_no','invoice_date','medicine_name','batch_no','quantity','rate','discount_percent','gst_percent','amount','payment_mode','payment_status','returns','return_items'];
 console.log('API route found.');
 for(const x of fields)console.log(`${x}: ${block.includes(x)?'PRESENT':'NOT FOUND'}`);
 console.log('Filters:', ['search','from','to','payment','status'].map(x=>`${x}=${block.includes(`searchParams.get('${x}')`)?'YES':'NO'}`).join(', '));
}else console.log('API route NOT found.');

 console.log('\nPRELIMINARY VERDICT');
 const local=hits.some(x=>x.label==='storeData().sales'), api=hits.some(x=>x.label==='Sold Items API');
 if(local&&api)console.log('DUPLICATE SOURCES DETECTED: local sales source and live API both exist. Active renderer/call order must be traced.');
 else if(local)console.log('Sold Items local storeData().sales source detected.');
 else if(api)console.log('Sold Items API source detected; no local source found in scan.');
 else console.log('No Sold Items source detected.');
 console.log('NOTE: This diagnostic did not modify database data.');
}finally{await db.end()}}
main().catch(e=>{console.error('\nSOLD ITEMS DIAGNOSTIC: FAIL\n'+(e.stack||e.message));process.exitCode=1});
