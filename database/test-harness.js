const http=require('http');
const {spawn}=require('child_process');
const mysql=require('mysql2/promise');
const fs=require('fs');const path=require('path');const crypto=require('crypto');
const ROOT=path.resolve(__dirname,'..');
function loadEnv(file){if(!fs.existsSync(file))return;for(const line of fs.readFileSync(file,'utf8').split(/\r?\n/)){const m=line.match(/^\s*([^#=]+)=(.*)\s*$/);if(m&&process.env[m[1]]===undefined)process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'')}}
loadEnv(path.join(ROOT,'.env'));loadEnv(path.join(process.env.USERPROFILE||process.env.HOME||'','PragatiMedicalStoreData','.env'));
const cfg={host:process.env.DB_HOST||'127.0.0.1',port:Number(process.env.DB_PORT||3306),database:process.env.DB_NAME||'pragati_medical_store',user:process.env.DB_USER||'',password:process.env.DB_PASSWORD||''};
function lit(v){return `'${String(v).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/\0/g,'\\0').replace(/\n/g,'\\n').replace(/\r/g,'\\r')}'`}
function hash(p,s=crypto.randomBytes(16).toString('hex')){return `scrypt$${s}$${crypto.scryptSync(p,s,64).toString('hex')}`}
function req(port,method,p,body,token){return new Promise((resolve,reject)=>{const data=body===undefined?null:Buffer.from(JSON.stringify(body));const headers={'Content-Type':'application/json','Content-Length':data?data.length:0};if(token)headers.Authorization=`Bearer ${token}`;const q=http.request({hostname:'127.0.0.1',port,method,path:p,headers},res=>{let t='';res.on('data',c=>t+=c);res.on('end',()=>{let b;try{b=JSON.parse(t)}catch{b={raw:t}}resolve({status:res.statusCode,body:b})})});q.on('error',reject);if(data)q.write(data);q.end()})}
async function makeHarness(port,{authRequired=true}={}){
 if(!cfg.user||!cfg.password)throw Error('DB_USER and DB_PASSWORD are required in .env.');
 const pool=mysql.createPool({host:cfg.host,port:cfg.port,database:cfg.database,user:cfg.user,password:cfg.password,waitForConnections:true,connectionLimit:5,multipleStatements:true,dateStrings:true});
 const db=async sql=>{const [r]=await pool.query(sql);return r};
 const scalar=async sql=>{const r=await db(sql);if(Array.isArray(r)){const last=r[r.length-1];if(Array.isArray(last))return last.length?Object.values(last[0])[0]:'';return r.length?Object.values(r[0])[0]:''}return r};
 const stamp=Date.now();const ownerEmail=`suite-owner-${stamp}@pragati.local`,staffEmail=`suite-staff-${stamp}@pragati.local`;const password='SuiteTest@123';
 const shopId=Number(await scalar(`INSERT INTO shops(name,owner_name,email) VALUES (${lit('__SUITE_TEST_'+stamp)},'Suite Test Owner',${lit(ownerEmail)}); SELECT LAST_INSERT_ID()`));
 const ownerId=Number(await scalar(`INSERT INTO users(shop_id,name,email,password_hash,role,active) VALUES (${shopId},'Suite Test Owner',${lit(ownerEmail)},${lit(hash(password))},'ADMIN',1); SELECT LAST_INSERT_ID()`));
 const staffId=Number(await scalar(`INSERT INTO users(shop_id,name,email,password_hash,role,active) VALUES (${shopId},'Suite Test Staff',${lit(staffEmail)},${lit(hash(password))},'STAFF',1); SELECT LAST_INSERT_ID()`));
 const proc=spawn(process.execPath,['server.js'],{cwd:ROOT,env:{...process.env,PORT:String(port),SHOP_ID:String(shopId),AUTH_REQUIRED:authRequired?'true':'false'},stdio:['ignore','pipe','pipe']});
 proc.stdout.on('data',d=>process.stdout.write(String(d)));proc.stderr.on('data',d=>process.stderr.write(String(d)));
 for(let i=0;i<60;i++){try{if((await req(port,'GET','/api/database-health')).status===200)break}catch{}await new Promise(r=>setTimeout(r,200));if(i===59)throw Error('Server did not start.');}
 async function login(email=ownerEmail){const r=await req(port,'POST','/api/auth/login',{email,password});if(r.status!==200||!r.body.token)throw Error(`Login failed: ${JSON.stringify(r.body)}`);return r.body.token}
 async function cleanup(){try{proc.kill()}catch{}try{const rows=await db(`SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema=DATABASE() AND column_name='shop_id' AND table_name NOT IN ('shops')`);const tables=(Array.isArray(rows)?rows:[]).map(r=>r.table_name).filter(Boolean);const deletes=tables.map(t=>`DELETE FROM \`${String(t).replace(/`/g,'')}\` WHERE shop_id=${shopId};`).join('');await db(`SET FOREIGN_KEY_CHECKS=0;${deletes}DELETE FROM shops WHERE id=${shopId};SET FOREIGN_KEY_CHECKS=1;`)}catch(e){console.error('Cleanup warning:',e.message)}try{await pool.end()}catch{}}
 return {cfg,pool,db,scalar,req:(m,p,b,t)=>req(port,m,p,b,t),shopId,ownerId,staffId,ownerEmail,staffEmail,password,login,cleanup};
}
module.exports={makeHarness,lit};
