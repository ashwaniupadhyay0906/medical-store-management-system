const mysql=require('mysql2/promise');
const fs=require('fs');const path=require('path');
const ROOT=path.resolve(__dirname,'..');
function loadEnv(file){if(!fs.existsSync(file))return;for(const line of fs.readFileSync(file,'utf8').split(/\r?\n/)){const m=line.match(/^\s*([^#=]+)=(.*)\s*$/);if(m&&process.env[m[1]]===undefined)process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'');}}
loadEnv(path.join(ROOT,'.env'));loadEnv(path.join(process.env.USERPROFILE||process.env.HOME||'','PragatiMedicalStoreData','.env'));
const cfg={host:process.env.DB_HOST||'127.0.0.1',port:Number(process.env.DB_PORT||3306),database:process.env.DB_NAME||'pragati_medical_store',user:process.env.DB_USER||'',password:process.env.DB_PASSWORD||''};
(async()=>{let pool;try{if(!cfg.user||!cfg.password)throw new Error('DB_USER and DB_PASSWORD are required.');pool=mysql.createPool({...cfg,waitForConnections:true,connectionLimit:2,multipleStatements:true,connectTimeout:10000});const [rows]=await pool.query('SELECT 1 AS ok');if(Number(rows[0].ok)!==1)throw new Error('MySQL SELECT 1 failed.');console.log(`MYSQL PREFLIGHT: PASS (${cfg.host}:${cfg.port}/${cfg.database})`);await pool.end();}catch(e){try{if(pool)await pool.end()}catch{}console.error('MYSQL PREFLIGHT: FAIL\n'+(e.stack||e.message));process.exitCode=1;}})();
