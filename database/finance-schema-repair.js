/* Pragati Medical Store - safe finance schema repair
 * Repairs an existing empty/legacy expenses_income table without deleting business data.
 * If rows already exist while required core columns are missing, it stops safely and reports the schema instead of guessing mappings.
 */
const mysql=require('mysql2/promise');
const fs=require('fs');const path=require('path');
const ROOT=path.resolve(__dirname,'..');
function loadEnv(file){if(!fs.existsSync(file))return;for(const line of fs.readFileSync(file,'utf8').split(/\r?\n/)){const m=line.match(/^\s*([^#=]+)=(.*)\s*$/);if(m&&process.env[m[1]]===undefined)process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'');}}
loadEnv(path.join(ROOT,'.env'));loadEnv(path.join(process.env.USERPROFILE||process.env.HOME||'','PragatiMedicalStoreData','.env'));
const cfg={host:process.env.DB_HOST||'127.0.0.1',port:Number(process.env.DB_PORT||3306),database:process.env.DB_NAME||'pragati_medical_store',user:process.env.DB_USER||'',password:process.env.DB_PASSWORD||''};
const q=async(sql,args)=>{const [r]=await pool.query(sql,args);return r};
let pool;
const required={
  shop_id:'BIGINT UNSIGNED NULL',entry_type:"ENUM('EXPENSE','INCOME') NULL",title:'VARCHAR(200) NULL',amount:'DECIMAL(12,2) NULL',entry_date:'DATE NULL',notes:'TEXT NULL',
  category:'VARCHAR(100) NULL',payment_mode:'VARCHAR(30) NULL',reference_no:'VARCHAR(80) NULL',party_name:'VARCHAR(190) NULL',party_type:'VARCHAR(20) NULL',party_id:'BIGINT UNSIGNED NULL',attachment_url:'VARCHAR(700) NULL'
};
async function columns(){const rows=await q(`SELECT column_name,data_type,column_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='expenses_income' ORDER BY ordinal_position`);return rows}
async function main(){
  if(!cfg.user||!cfg.password)throw new Error('DB_USER and DB_PASSWORD are required in .env.');
  pool=mysql.createPool({...cfg,waitForConnections:true,connectionLimit:2,multipleStatements:false,connectTimeout:10000});
  const [tables]=await pool.query(`SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='expenses_income'`);
  if(Number(tables[0].c)===0){
    await q(`CREATE TABLE expenses_income (id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,shop_id BIGINT UNSIGNED NOT NULL,entry_type ENUM('EXPENSE','INCOME') NOT NULL,title VARCHAR(200) NOT NULL,amount DECIMAL(12,2) NOT NULL,entry_date DATE NOT NULL,notes TEXT,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,category VARCHAR(100) NULL,payment_mode VARCHAR(30) NULL,reference_no VARCHAR(80) NULL,party_name VARCHAR(190) NULL,party_type VARCHAR(20) NULL,party_id BIGINT UNSIGNED NULL,attachment_url VARCHAR(700) NULL,INDEX ix_finance_date(shop_id,entry_date),CONSTRAINT fk_finance_shop_repair FOREIGN KEY(shop_id) REFERENCES shops(id))`);
    console.log('FINANCE SCHEMA REPAIR: PASS (expenses_income created)');return;
  }
  const before=await columns();const names=new Set(before.map(x=>x.COLUMN_NAME||x.column_name));
  const missing=Object.keys(required).filter(x=>!names.has(x));
  if(!missing.length){
    console.log('FINANCE SCHEMA REPAIR: PASS (required columns already present)');return;
  }
  const [cnt]=await pool.query('SELECT COUNT(*) AS c FROM expenses_income');
  const rows=Number(cnt[0].c||0);
  console.log(`expenses_income existing rows: ${rows}`);
  console.log(`Missing columns: ${missing.join(', ')}`);
  if(rows>0){
    console.error('FINANCE SCHEMA REPAIR: STOPPED');
    console.error('The table contains existing rows but required finance columns are missing. No destructive or guessed migration was performed.');
    console.error('Run: mysql -u <user> -p '+cfg.database+' -e "SHOW COLUMNS FROM expenses_income;" and provide the output for a data-preserving mapping.');
    process.exitCode=2;return;
  }
  for(const col of missing){await q(`ALTER TABLE expenses_income ADD COLUMN \`${col}\` ${required[col]}`);console.log('Added:',col)}
  // Empty table: make core fields authoritative and add the expected date index/FK where absent.
  await q(`ALTER TABLE expenses_income MODIFY shop_id BIGINT UNSIGNED NOT NULL, MODIFY entry_type ENUM('EXPENSE','INCOME') NOT NULL, MODIFY title VARCHAR(200) NOT NULL, MODIFY amount DECIMAL(12,2) NOT NULL, MODIFY entry_date DATE NOT NULL`);
  const idx=await q(`SELECT COUNT(*) AS c FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='expenses_income' AND index_name='ix_finance_date'`);
  if(Number(idx[0].c)===0)await q('ALTER TABLE expenses_income ADD INDEX ix_finance_date(shop_id,entry_date)');
  const fk=await q(`SELECT COUNT(*) AS c FROM information_schema.referential_constraints WHERE constraint_schema=DATABASE() AND table_name='expenses_income' AND referenced_table_name='shops'`);
  if(Number(fk[0].c)===0)await q('ALTER TABLE expenses_income ADD CONSTRAINT fk_finance_shop_repair FOREIGN KEY (shop_id) REFERENCES shops(id)');
  console.log('FINANCE SCHEMA REPAIR: PASS');
}
main().catch(e=>{console.error('FINANCE SCHEMA REPAIR: FAIL\n'+(e.stack||e.message));process.exitCode=1}).finally(async()=>{try{if(pool)await pool.end()}catch{}});
