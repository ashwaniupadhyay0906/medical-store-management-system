const http=require('http');
const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const os=require('os');
const zlib=require('zlib');
const childProcess=require('child_process');
const mysql=require('mysql2/promise');

function env(name){
  if(process.env[name]!==undefined) return process.env[name];
  const aliases={
    DB_HOST:['MYSQLHOST','MYSQL_HOST'],
    DB_PORT:['MYSQLPORT','MYSQL_PORT'],
    DB_NAME:['MYSQLDATABASE','MYSQL_DATABASE'],
    DB_USER:['MYSQLUSER','MYSQL_USER'],
    DB_PASSWORD:['MYSQLPASSWORD','MYSQL_PASSWORD']
  };
  for(const alias of (aliases[name]||[])){
    if(process.env[alias]!==undefined) return process.env[alias];
  }
  return '';
}
const durableConfigDir=path.join(os.homedir(),'PragatiMedicalStoreData');
const durableEnvFile=path.join(durableConfigDir,'.env');
// In the isolated finance live test, the test runner passes an explicit DB
// configuration. It must win over any user-level durable configuration.
if(process.env.FINANCE_LIVE_TEST_MODE==='true'){
  for(const [src,dst] of [['FINANCE_LIVE_DB_HOST','DB_HOST'],['FINANCE_LIVE_DB_PORT','DB_PORT'],['FINANCE_LIVE_DB_NAME','DB_NAME'],['FINANCE_LIVE_DB_USER','DB_USER'],['FINANCE_LIVE_DB_PASSWORD','DB_PASSWORD']]){
    if(process.env[src]!==undefined)process.env[dst]=process.env[src];
  }
}
function readEnvFile(file,onlyMissing=true){
  if(!fs.existsSync(file))return;
  fs.readFileSync(file,'utf8').split(/\r?\n/).forEach(line=>{const match=line.match(/^\s*([^#=]+)=(.*)\s*$/);if(match&&(!onlyMissing||!process.env[match[1]]))process.env[match[1]]=match[2].replace(/^['"]|['"]$/g,'')});
}
/* Database configuration is kept in the durable user config for normal runs.
 * For the isolated finance live test, the ZIP-local .env is authoritative so the
 * test server uses the exact same database as db-preflight/finance-live test. */
if(process.env.FINANCE_LIVE_TEST_MODE==='true'){
  readEnvFile(path.join(__dirname,'.env'),true);
  readEnvFile(durableEnvFile,true);
}else{
  readEnvFile(durableEnvFile,true);
  readEnvFile(path.join(__dirname,'.env'),true);
}
try{
  fs.mkdirSync(durableConfigDir,{recursive:true});
  if(!fs.existsSync(durableEnvFile)){
    const lines=['DB_HOST','DB_PORT','DB_NAME','DB_USER','DB_PASSWORD','SHOP_ID'].map(k=>`${k}=${process.env[k]||''}`).join('\n')+'\n';
    fs.writeFileSync(durableEnvFile,lines,{mode:0o600});
  }
}catch(e){console.warn('Persistent database configuration could not be initialized:',e.message)}
const keyId=env('RAZORPAY_KEY_ID');
const keySecret=env('RAZORPAY_KEY_SECRET');
const resendKey=env('RESEND_API_KEY');
const emailFrom=env('EMAIL_FROM');
const emailOtpDebug=env('EMAIL_OTP_DEBUG')==='true';
const googleClientId=env('GOOGLE_CLIENT_ID');
const googleClientSecret=env('GOOGLE_CLIENT_SECRET');
const microsoftClientId=env('MICROSOFT_CLIENT_ID');
const microsoftClientSecret=env('MICROSOFT_CLIENT_SECRET');
const appleServiceId=env('APPLE_SERVICE_ID');
const appleTeamId=env('APPLE_TEAM_ID');
const appleKeyId=env('APPLE_KEY_ID');
const applePrivateKey=env('APPLE_PRIVATE_KEY');
const msg91AuthKey=env('MSG91_AUTH_KEY');
const msg91TemplateId=env('MSG91_TEMPLATE_ID');
const smsOtpDebug=env('SMS_OTP_DEBUG')==='true';
const dueSmsFlowId=env('MSG91_DUE_FLOW_ID');
const dueSmsSenderId=env('MSG91_DUE_SENDER_ID')||env('MSG91_SENDER_ID');
const dueSmsRoute=env('MSG91_DUE_ROUTE')||'4';
const whatsappAccessToken=env('WHATSAPP_ACCESS_TOKEN');
const whatsappPhoneNumberId=env('WHATSAPP_PHONE_NUMBER_ID');
const whatsappTemplateName=env('WHATSAPP_DUE_TEMPLATE_NAME');
const whatsappTemplateLanguage=env('WHATSAPP_DUE_TEMPLATE_LANGUAGE')||'hi';
const whatsappGraphVersion=env('WHATSAPP_GRAPH_VERSION')||'v23.0';
const localIdentityFallback=env('LOCAL_IDENTITY_FALLBACK')!=='false';
const emailOtps=new Map();
const phoneOtps=new Map();
const verifiedEmails=new Map();
const verifiedPhones=new Map();
const authenticationRequired=env('AUTH_REQUIRED')==='true';
const financeLiveTestMode=env('FINANCE_LIVE_TEST_MODE')==='true';
const sessionLifetimeMs=Math.max(Number(env('SESSION_DAYS')||3650),3650)*24*60*60*1000;
function databaseConfig(){return {host:env('DB_HOST')||'127.0.0.1',port:Number(env('DB_PORT')||3306),database:env('DB_NAME')||'pragati_medical_store',user:env('DB_USER'),password:env('DB_PASSWORD'),waitForConnections:true,connectionLimit:5,queueLimit:0}}
async function database(){
  if(!env('DB_USER')||!env('DB_PASSWORD'))throw new Error('Database is not configured. Add DB_HOST, DB_NAME, DB_USER and DB_PASSWORD to .env.');
  return databaseConfig();
}
function stateKey(value){const key=String(value||'').trim();if(!/^[a-zA-Z0-9:@._-]{1,255}$/.test(key))throw new Error('Invalid state key.');return key}
function sqlLiteral(value){return `'${String(value).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/\0/g,'\\0').replace(/\n/g,'\\n').replace(/\r/g,'\\r')}'`}

function sanitizeReminderHtml(input){
  return String(input??'').slice(0,20000)
    .replace(/<\s*(script|style|iframe|object|embed|form|input|textarea|select|button|link|meta)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,'')
    .replace(/<\s*(script|style|iframe|object|embed|form|input|textarea|select|button|link|meta)\b[^>]*\/?\s*>/gi,'')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,'')
    .replace(/javascript\s*:/gi,'').trim();
}
const DEFAULT_REMINDER_TEMPLATE_HTML='🙏 नमस्कार {{customer_name}} जी,<br><br>आपके बिल की भुगतान राशि अभी <strong>बकाया</strong> है।<br><br>🧾 बिल नंबर: {{invoice_no}}<br>💰 बकाया राशि: {{outstanding}}<br><br>कृपया सुविधानुसार अपना बकाया भुगतान कर दें।<br><br>आपके सहयोग के लिए धन्यवाद। 🙏<br><br>{{shop_name}}<br>स्वामी: {{owner_name}}';
const norm=v=>String(v||'').trim().toLowerCase();
let dbPool=null;
async function mysqlPool(){
  const config=await database();
  if(!dbPool){
    dbPool=mysql.createPool({
      host:config.host,port:config.port,database:config.database,user:config.user,password:config.password,
      waitForConnections:true,connectionLimit:config.connectionLimit,queueLimit:config.queueLimit,
      multipleStatements:true,decimalNumbers:false,dateStrings:true,connectTimeout:10000
    });
  }
  return dbPool;
}
function mysqlCell(value){
  if(value===null||value===undefined)return '';
  if(value instanceof Date)return value.toISOString().slice(0,19).replace('T',' ');
  if(Buffer.isBuffer(value))return value.toString('utf8');
  if(typeof value==='object')return JSON.stringify(value).replace(/\t/g,'\\t').replace(/\r?\n/g,'\\n');
  return String(value).replace(/\t/g,'\\t').replace(/\r?\n/g,'\\n');
}
async function withTransaction(work){
  const pool=await mysqlPool();
  const conn=await pool.getConnection();
  try{
    await conn.beginTransaction();
    const result=await work(conn);
    await conn.commit();
    return result;
  }catch(error){
    try{await conn.rollback()}catch(rollbackError){console.warn('MYSQL ROLLBACK FAILED:',rollbackError.message)}
    throw error;
  }finally{
    conn.release();
  }
}

async function mysqlRows(sql){
  const pool=await mysqlPool();
  const started=Date.now();
  const [results]=await pool.query(sql);
  const elapsed=Date.now()-started;
  if(elapsed>=3000){
    const oneLine=String(sql).replace(/\s+/g,' ').slice(0,500);
    console.warn(`MYSQL SLOW QUERY ${elapsed}ms: ${oneLine}`);
  }
  if(Array.isArray(results)){
    const nested=[];
    for(let i=0;i<results.length;i++) if(Array.isArray(results[i])) nested.push(results[i]);
    return nested.length ? nested[nested.length-1] : results;
  }
  if(results && typeof results==='object') return [results];
  return [];
}

async function mysqlQuery(sql){
  const pool=await mysqlPool();
  const started=Date.now();
  const [results]=await pool.query(sql);
  const elapsed=Date.now()-started;
  if(elapsed>=3000){
    const oneLine=String(sql).replace(/\s+/g,' ').slice(0,500);
    console.warn(`MYSQL SLOW QUERY ${elapsed}ms: ${oneLine}`);
  }
  // mysql2 returns a plain row-array for a single SELECT and an array of
  // result-arrays when multipleStatements=true. Distinguish those shapes
  // correctly; otherwise every single-statement SELECT incorrectly becomes
  // an empty result, which breaks finance schema checks and other reads.
  let rows=[];
  if(Array.isArray(results)){
    // With multipleStatements=true, mysql2 returns a mixed array such as
    // [ResultSetHeader, RowDataPacket[], ResultSetHeader]. A single SELECT
    // returns RowDataPacket[] directly. Always prefer the last nested row-array
    // when one exists; never treat the mixed statement-results array itself as
    // rows, because that turns INSERT/COMMIT metadata into fake query data.
    const nested=[];
    for(let i=0;i<results.length;i++) if(Array.isArray(results[i])) nested.push(results[i]);
    if(nested.length) rows=nested[nested.length-1];
    else rows=results;
  }else if(results && typeof results==='object'){
    rows=[results];
  }
  if(!rows.length)return '';
  return rows.map(row=>Object.values(row).map(mysqlCell).join('\t')).join('\n').trim();
}
async function closeMysqlPool(){if(dbPool){await dbPool.end();dbPool=null}}
async function readFinanceTrashSnapshot(sid,deletedId){
  sid=Number(sid);deletedId=Number(deletedId);
  if(!Number.isSafeInteger(sid)||sid<=0||!Number.isSafeInteger(deletedId)||deletedId<=0)return null;
  const pool=await mysqlPool();
  const [results]=await pool.query(`SELECT CAST(record_snapshot AS CHAR) AS snapshot_text FROM deleted_records WHERE id=${deletedId} AND shop_id=${sid} LIMIT 1`);
  const row=Array.isArray(results)?results[0]:null;
  if(!row)return null;
  let raw=row.snapshot_text;
  if(raw===null||raw===undefined)return null;
  if(Buffer.isBuffer(raw))raw=raw.toString('utf8');
  if(typeof raw==='object')return raw;
  try{return JSON.parse(String(raw))}catch{return null}
}
async function permanentlyDeleteMedicineFromDatabase(sid,mid){
  sid=Number(sid);mid=Number(mid);
  if(!Number.isSafeInteger(sid)||!Number.isSafeInteger(mid)||sid<=0||mid<=0)throw new Error('Invalid medicine identity.');

  // Verify that the medicine belongs to the authenticated shop before touching
  // any related rows. The medicine id is globally unique, so this also prevents
  // cross-shop deletion.
  const owner=await mysqlQuery(`SELECT id FROM medicines WHERE id=${mid} AND shop_id=${sid} LIMIT 1`);
  if(!owner)return {medicineDeleted:false,relatedDeleted:0,batchesDeleted:0};

  // Capture the batch ids first. A number of transaction tables reference the
  // batch rather than the medicine, so deleting only rows with medicine_id is
  // not sufficient for a true permanent delete.
  const batchOut=await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} ORDER BY id`);
  const batchIds=batchOut?batchOut.split(/\r?\n/).filter(Boolean).map(Number).filter(Number.isSafeInteger):[];

  // Discover every project table that directly stores medicine_id or batch_id.
  // This keeps the cleanup aligned with the actual database schema instead of
  // maintaining a fragile hard-coded list of transaction tables.
  const meta=await mysqlQuery(`SELECT DISTINCT c.table_name,c.column_name
    FROM information_schema.columns c
    JOIN information_schema.tables t ON t.table_schema=c.table_schema AND t.table_name=c.table_name
    WHERE c.table_schema=DATABASE()
      AND c.column_name IN ('medicine_id','batch_id')
      AND t.table_type='BASE TABLE'
      AND c.table_name NOT IN ('medicines','medicine_batches','deleted_records')
    ORDER BY CASE c.column_name WHEN 'batch_id' THEN 1 ELSE 2 END,c.table_name`);
  const entries=meta?meta.split(/\r?\n/).filter(Boolean).map(line=>{const [table,column]=line.split('\t');return {table,column}}):[];

  const safeTable=t=>String(t||'').replace(/`/g,'');
  const tablesByColumn=new Map();
  for(const e of entries){
    const table=safeTable(e.table),column=String(e.column||'');
    if(!/^[A-Za-z0-9_]+$/.test(table)||!/^(medicine_id|batch_id)$/.test(column))continue;
    if(!tablesByColumn.has(table))tablesByColumn.set(table,new Set());
    tablesByColumn.get(table).add(column);
  }

  const statements=[];
  let relatedDeleted=0;
  for(const [table,columns] of tablesByColumn){
    const clauses=[];
    if(columns.has('medicine_id'))clauses.push(`medicine_id=${mid}`);
    if(columns.has('batch_id')&&batchIds.length)clauses.push(`batch_id IN (${batchIds.join(',')})`);
    if(!clauses.length)continue;
    statements.push(`DELETE FROM \`${table}\` WHERE ${clauses.join(' OR ')}`);
    relatedDeleted++;
  }

  // Remove all batch rows after their dependent transaction rows. The
  // medicine master is removed last so every FK dependency has already gone.
  statements.push(`DELETE FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid}`);
  statements.push(`DELETE FROM deleted_records WHERE shop_id=${sid} AND entity_type='MEDICINE' AND entity_id=${mid}`);
  statements.push(`DELETE FROM medicines WHERE shop_id=${sid} AND id=${mid}`);

  // Execute the complete permanent delete atomically. If any FK or SQL error
  // occurs, nothing is committed and the caller receives a failure instead of
  // silently leaving a half-deleted medicine behind.
  try{
    await mysqlQuery(`START TRANSACTION; ${statements.join('; ')}; COMMIT`);
  }catch(e){
    try{await mysqlQuery('ROLLBACK')}catch{}
    throw e;
  }

  return {medicineDeleted:true,relatedDeleted,batchesDeleted:batchIds.length};
}

async function inventorySummaryForShop(sid){
  const settingsRow=await mysqlQuery(`SELECT low_stock,expiry_days FROM shop_settings WHERE shop_id=${sid} LIMIT 1`).catch(()=>null);
  const parts=String(settingsRow||'').split('\t');
  const low=Math.max(1,Number(parts[0]||10)||10),expiryDays=Math.max(1,Number(parts[1]||60)||60);
  const expiryDate=`DATE_ADD(CURDATE(),INTERVAL ${expiryDays} DAY)`;
  const sql=`SELECT
    (SELECT COUNT(*) FROM medicines WHERE shop_id=${sid} AND active=1),
    (SELECT COUNT(*) FROM medicines m WHERE m.shop_id=${sid} AND m.active=1 AND (SELECT COALESCE(SUM(b.quantity),0) FROM medicine_batches b WHERE b.shop_id=${sid} AND b.medicine_id=m.id)>0),
    (SELECT COUNT(*) FROM medicines m WHERE m.shop_id=${sid} AND m.active=1 AND (SELECT COALESCE(SUM(b.quantity),0) FROM medicine_batches b WHERE b.shop_id=${sid} AND b.medicine_id=m.id)<=${low}),
    (SELECT COUNT(DISTINCT b.medicine_id) FROM medicine_batches b JOIN medicines m ON m.id=b.medicine_id WHERE b.shop_id=${sid} AND m.active=1 AND b.quantity>0 AND b.expiry_date>=CURDATE() AND b.expiry_date<=${expiryDate}),
    (SELECT COUNT(DISTINCT b.medicine_id) FROM medicine_batches b JOIN medicines m ON m.id=b.medicine_id WHERE b.shop_id=${sid} AND m.active=1 AND b.quantity>0 AND b.expiry_date<CURDATE()),
    (SELECT COALESCE(SUM(quantity*purchase_rate),0) FROM medicine_batches WHERE shop_id=${sid} AND quantity>0)`;
  const a=(await mysqlQuery(sql)).split('\t');
  return {totalMedicines:Number(a[0]||0),inStock:Number(a[1]||0),lowStock:Number(a[2]||0),nearExpiry:Number(a[3]||0),expired:Number(a[4]||0),inventoryValue:Number(a[5]||0),lowStockLimit:low,expiryDays};
}
async function ensureInventorySchema(){
  if(ensureInventorySchema.ready)return;
  if(financeLiveTestMode){
    const required=['medicine_batches','stock_locations','medicine_batch_locations','stock_transfers','damage_stock','deleted_records','medicines','stock_movements','invoices','invoice_items','purchases','purchase_items','returns','return_items','payment_transactions'];
    const out=await mysqlQuery(`SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN (${required.map(sqlLiteral).join(',')})`);
    const present=String(out||'').split(/\r?\n/).filter(Boolean);
    const missing=required.filter(t=>!present.includes(t));
    if(missing.length)throw new Error(`Inventory/report schema incomplete. Missing tables: ${missing.join(', ')}`);
    ensureInventorySchema.ready=true;return;
  }
  if(ensureInventorySchema.promise)return ensureInventorySchema.promise;
  ensureInventorySchema.promise=(async()=>{
  await mysqlQuery(`CREATE TABLE IF NOT EXISTS medicine_batches (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL, medicine_id BIGINT UNSIGNED NOT NULL,
    batch_no VARCHAR(80) NOT NULL, mfg_date DATE NULL, expiry_date DATE NULL,
    purchase_rate DECIMAL(12,2) NOT NULL DEFAULT 0, mrp DECIMAL(12,2) NOT NULL DEFAULT 0, selling_rate DECIMAL(12,2) NOT NULL DEFAULT 0,
    gst_percent DECIMAL(5,2) NOT NULL DEFAULT 0, quantity DECIMAL(12,2) NOT NULL DEFAULT 0,
    supplier_id BIGINT UNSIGNED NULL, purchase_id BIGINT UNSIGNED NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_medicine_batch (shop_id,medicine_id,batch_no), INDEX ix_batch_expiry (shop_id,expiry_date), INDEX ix_batch_medicine (shop_id,medicine_id),
    CONSTRAINT fk_batch_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
    CONSTRAINT fk_batch_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id),
    CONSTRAINT fk_batch_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL,
    CONSTRAINT fk_batch_purchase FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE SET NULL
  )`);
  // Stock-location schema migration must run before ANY stock-location query.
  // Older project versions created stock_locations as (id,name,active) without
  // shop_id. CREATE TABLE IF NOT EXISTS cannot upgrade that table, which caused
  // the exact `Unknown column 'shop_id'` error seen in Inventory and Sales & Billing.
  const stockLocationExists=Number(await mysqlQuery(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='stock_locations'`))===1;
  if(!stockLocationExists){
    await mysqlQuery(`CREATE TABLE stock_locations (
      id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
      shop_id BIGINT UNSIGNED NULL,
      name VARCHAR(160) NOT NULL,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_stock_location (shop_id,name),
      INDEX ix_stock_location_shop (shop_id,active)
    )`);
  }else{
    const stockLocationColumns=[
      ['shop_id','BIGINT UNSIGNED NULL'],
      ['name','VARCHAR(160) NULL'],
      ['active','BOOLEAN NOT NULL DEFAULT TRUE'],
      ['created_at','TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP'],
      ['updated_at','TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP']
    ];
    for(const [column,definition] of stockLocationColumns){
      const exists=Number(await mysqlQuery(`SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='stock_locations' AND column_name=${sqlLiteral(column)}`))===1;
      if(!exists){
        try{await mysqlQuery(`ALTER TABLE stock_locations ADD COLUMN ${column} ${definition}`)}
        catch(e){if(!/duplicate column/i.test(e.message))throw e}
      }
    }
  }
  // Give legacy rows a shop owner. Do not delete or recreate existing locations.
  const fallbackShop=Number(env('SHOP_ID')||0)||Number(await mysqlQuery('SELECT id FROM shops ORDER BY id LIMIT 1')||0);
  if(fallbackShop){
    await mysqlQuery(`UPDATE stock_locations SET shop_id=${fallbackShop} WHERE shop_id IS NULL`);
  }
  // Keep the schema usable even if a legacy unique index exists on name only.
  // The application itself scopes every location operation by shop_id.
  try{await mysqlQuery(`CREATE INDEX ix_stock_location_shop_name ON stock_locations (shop_id,name)`)}catch{}
  await mysqlQuery(`CREATE TABLE IF NOT EXISTS medicine_batch_locations (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL,
    medicine_id BIGINT UNSIGNED NOT NULL, batch_id BIGINT UNSIGNED NOT NULL, location_id BIGINT UNSIGNED NOT NULL,
    quantity DECIMAL(12,2) NOT NULL DEFAULT 0, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_batch_location (shop_id,batch_id,location_id), INDEX ix_mbl_medicine (shop_id,medicine_id), INDEX ix_mbl_location (shop_id,location_id),
    CONSTRAINT fk_mbl_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
    CONSTRAINT fk_mbl_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON DELETE CASCADE,
    CONSTRAINT fk_mbl_batch FOREIGN KEY (batch_id) REFERENCES medicine_batches(id) ON DELETE CASCADE,
    CONSTRAINT fk_mbl_location FOREIGN KEY (location_id) REFERENCES stock_locations(id) ON DELETE CASCADE
  )`);
  await mysqlQuery(`INSERT IGNORE INTO stock_locations (shop_id,name,active) SELECT id,'Main Store',1 FROM shops WHERE id IS NOT NULL`);
  await mysqlQuery(`INSERT IGNORE INTO medicine_batch_locations (shop_id,medicine_id,batch_id,location_id,quantity)
    SELECT b.shop_id,b.medicine_id,b.id,l.id,b.quantity FROM medicine_batches b
    JOIN stock_locations l ON l.shop_id=b.shop_id AND l.name='Main Store'
    LEFT JOIN medicine_batch_locations x ON x.shop_id=b.shop_id AND x.batch_id=b.id
    WHERE x.id IS NULL`);

  await mysqlQuery(`CREATE TABLE IF NOT EXISTS stock_transfers (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL, reference_no VARCHAR(60) NOT NULL,
    from_location VARCHAR(160) NOT NULL, to_location VARCHAR(160) NOT NULL, transfer_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    medicine_id BIGINT UNSIGNED NOT NULL, batch_id BIGINT UNSIGNED NOT NULL, quantity DECIMAL(12,2) NOT NULL,
    reason VARCHAR(255), notes TEXT, created_by BIGINT UNSIGNED NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_transfer_ref (shop_id,reference_no), INDEX ix_transfer_shop (shop_id,transfer_date),
    CONSTRAINT fk_transfer_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
    CONSTRAINT fk_transfer_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id), CONSTRAINT fk_transfer_batch FOREIGN KEY (batch_id) REFERENCES medicine_batches(id),
    CONSTRAINT fk_transfer_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
  )`);
  await mysqlQuery(`CREATE TABLE IF NOT EXISTS damage_stock (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL, medicine_id BIGINT UNSIGNED NOT NULL,
    batch_id BIGINT UNSIGNED NOT NULL, quantity DECIMAL(12,2) NOT NULL, reason VARCHAR(255) NOT NULL, damage_date DATE NOT NULL,
    notes TEXT, created_by BIGINT UNSIGNED NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_damage_shop (shop_id,damage_date), CONSTRAINT fk_damage_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
    CONSTRAINT fk_damage_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id), CONSTRAINT fk_damage_batch FOREIGN KEY (batch_id) REFERENCES medicine_batches(id),
    CONSTRAINT fk_damage_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
  )`);
  await mysqlQuery(`CREATE TABLE IF NOT EXISTS support_tickets (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    ticket_no VARCHAR(48) NOT NULL,
    shop_id BIGINT UNSIGNED NULL,
    sender_email VARCHAR(190), subject VARCHAR(255) NOT NULL,
    problem_details TEXT NOT NULL,
    status ENUM('OPEN','IN_PROGRESS','RESOLVED','CLOSED') NOT NULL DEFAULT 'OPEN',
    resolution_notes TEXT, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at DATETIME NULL,
    UNIQUE KEY uq_ticket_number (ticket_no), INDEX ix_support_shop (shop_id,created_at)
  )`);
  await mysqlQuery(`CREATE TABLE IF NOT EXISTS pharmacy_qualifications (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    shop_id BIGINT UNSIGNED NOT NULL, user_id BIGINT UNSIGNED NOT NULL,
    qualification VARCHAR(255) NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pharmacy_qualification (shop_id,user_id,qualification),
    INDEX ix_pharmacy_qualification_user (shop_id,user_id),
    CONSTRAINT fk_pharmacy_qualification_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
    CONSTRAINT fk_pharmacy_qualification_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`);
  await mysqlQuery(`CREATE TABLE IF NOT EXISTS due_reminder_logs (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    shop_id BIGINT UNSIGNED NOT NULL,
    customer_id BIGINT UNSIGNED NULL,
    invoice_reference VARCHAR(80) NULL,
    channel ENUM('SMS','WHATSAPP') NOT NULL,
    recipient VARCHAR(32) NOT NULL,
    message TEXT NOT NULL,
    status ENUM('SENT','FAILED') NOT NULL,
    provider VARCHAR(40) NOT NULL,
    provider_reference VARCHAR(255) NULL,
    error_message TEXT NULL,
    sent_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_due_reminder_shop (shop_id,sent_at),
    INDEX ix_due_reminder_customer (shop_id,customer_id),
    CONSTRAINT fk_due_reminder_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
    CONSTRAINT fk_due_reminder_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
  )`);
  const cols=[
    ['medicines','generic_name','VARCHAR(200) NULL'],['medicines','brand_name','VARCHAR(200) NULL'],['medicines','medicine_code','VARCHAR(80) NULL'],['medicines','medicine_type','VARCHAR(80) NULL'],['medicines','strength','VARCHAR(80) NULL'],['medicines','manufacturer','VARCHAR(200) NULL'],['medicines','barcode','VARCHAR(120) NULL'],['medicines','hsn_code','VARCHAR(40) NULL'],['medicines','prescription_required','BOOLEAN NOT NULL DEFAULT FALSE'],['medicines','storage_condition','VARCHAR(160) NULL'],['medicines','default_supplier_id','BIGINT UNSIGNED NULL'],['medicines','description','TEXT NULL'],['stock_movements','batch_id','BIGINT UNSIGNED NULL'],['return_items','source_item_id','BIGINT UNSIGNED NULL']
  ];
  for(const [table,column,definition] of cols){const exists=await mysqlQuery(`SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=${sqlLiteral(table)} AND column_name=${sqlLiteral(column)}`);if(Number(exists)!==1)await mysqlQuery(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)}
  try{await mysqlQuery(`ALTER TABLE stock_movements MODIFY movement_type ENUM('OPENING','PURCHASE','SALE','SALE_RETURN','PURCHASE_RETURN','ADJUSTMENT','TRANSFER','DAMAGE','EXPIRED','DELETED') NOT NULL`)}catch{}
  // Existing installations may already have stock_transfers with an older shape.
  // CREATE TABLE IF NOT EXISTS does not upgrade an existing table, so every column
  // used by the transfer API is explicitly migrated here.
  const inventoryExtraCols=[
    ['stock_transfers','reference_no','VARCHAR(60) NULL'],
    ['stock_transfers','from_location','VARCHAR(160) NULL'],
    ['stock_transfers','to_location','VARCHAR(160) NULL'],
    ['stock_transfers','transfer_date','DATETIME NULL DEFAULT CURRENT_TIMESTAMP'],
    ['stock_transfers','medicine_id','BIGINT UNSIGNED NULL'],
    ['stock_transfers','batch_id','BIGINT UNSIGNED NULL'],
    ['stock_transfers','quantity','DECIMAL(12,2) NOT NULL DEFAULT 0'],
    ['stock_transfers','reason','VARCHAR(255) NULL'],
    ['stock_transfers','notes','TEXT NULL'],
    ['stock_transfers','created_by','BIGINT UNSIGNED NULL'],
    ['stock_transfers','created_at','TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP']
  ];
  for(const [table,column,definition] of inventoryExtraCols){
    const exists=await mysqlQuery(`SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=${sqlLiteral(table)} AND column_name=${sqlLiteral(column)}`);
    if(Number(exists)!==1){try{await mysqlQuery(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)}catch(e){if(!/duplicate column/i.test(e.message))throw e}}
  }
  // Repair legacy transfer rows so the JOIN used by the Stock Transfer screen
  // can resolve their batch without requiring a destructive migration.
  try{await mysqlQuery(`UPDATE stock_transfers st JOIN medicine_batches b ON b.shop_id=st.shop_id AND b.medicine_id=st.medicine_id AND st.batch_id IS NULL SET st.batch_id=b.id WHERE st.batch_id IS NULL`)}catch{}
  try{await mysqlQuery(`UPDATE stock_transfers SET transfer_date=COALESCE(transfer_date,created_at,NOW()) WHERE transfer_date IS NULL`)}catch{}
  try{await mysqlQuery(`CREATE INDEX ix_transfer_batch ON stock_transfers (shop_id,batch_id)`)}catch{}
  await mysqlQuery(`CREATE TABLE IF NOT EXISTS deleted_records (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL,
    entity_type ENUM('MEDICINE','CUSTOMER','SUPPLIER','INVOICE','PURCHASE','RETURN','EXPENSE','INCOME','DOCUMENT','PAYMENT','STOCK_MOVEMENT','STOCK_TRANSFER','DAMAGE') NOT NULL,
    entity_id BIGINT UNSIGNED NULL, display_name VARCHAR(255) NOT NULL, record_snapshot JSON NOT NULL,
    deleted_by BIGINT UNSIGNED NULL, deleted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL, restored_at DATETIME NULL, permanently_deleted_at DATETIME NULL,
    INDEX ix_deleted_expiry (shop_id,expires_at),
    CONSTRAINT fk_deleted_shop_inventory FOREIGN KEY (shop_id) REFERENCES shops(id),
    CONSTRAINT fk_deleted_user_inventory FOREIGN KEY (deleted_by) REFERENCES users(id)
  )`);
  for(const [column,definition] of [['deleted_from','VARCHAR(255) NULL'],['original_location','VARCHAR(255) NULL'],['deletion_batch_id','VARCHAR(80) NULL']]){
    try{const exists=await mysqlQuery(`SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='deleted_records' AND column_name=${sqlLiteral(column)}`);if(Number(exists)!==1)await mysqlQuery(`ALTER TABLE deleted_records ADD COLUMN ${column} ${definition}`)}catch(e){if(!/duplicate column/i.test(e.message))throw e}
  }
  try{await mysqlQuery(`ALTER TABLE deleted_records MODIFY entity_type ENUM('MEDICINE','CUSTOMER','SUPPLIER','INVOICE','PURCHASE','RETURN','EXPENSE','INCOME','DOCUMENT','PAYMENT','STOCK_MOVEMENT','STOCK_TRANSFER','DAMAGE') NOT NULL`)}catch{}
  try{await mysqlQuery(`UPDATE deleted_records SET original_location=CASE entity_type WHEN 'MEDICINE' THEN 'Inventory → Medicine List' WHEN 'INVOICE' THEN 'Sales' WHEN 'PURCHASE' THEN 'Purchase' WHEN 'RETURN' THEN 'Sales / Purchase Return' WHEN 'EXPENSE' THEN 'Expenses' WHEN 'INCOME' THEN 'Expenses' WHEN 'PAYMENT' THEN 'Payments' WHEN 'STOCK_MOVEMENT' THEN 'Inventory → Stock Movement' WHEN 'STOCK_TRANSFER' THEN 'Inventory → Stock Transfer' WHEN 'DAMAGE' THEN 'Inventory → Damage Stock' WHEN 'CUSTOMER' THEN 'Customers' WHEN 'SUPPLIER' THEN 'Suppliers' WHEN 'DOCUMENT' THEN 'Documents' ELSE 'System' END, deleted_from=CASE entity_type WHEN 'MEDICINE' THEN 'Inventory → Medicine List' WHEN 'INVOICE' THEN 'Sales' WHEN 'PURCHASE' THEN 'Purchase' WHEN 'RETURN' THEN 'Sales / Purchase Return' WHEN 'EXPENSE' THEN 'Expenses' WHEN 'INCOME' THEN 'Expenses' WHEN 'PAYMENT' THEN 'Payments' WHEN 'STOCK_MOVEMENT' THEN 'Inventory → Stock Movement' WHEN 'STOCK_TRANSFER' THEN 'Inventory → Stock Transfer' WHEN 'DAMAGE' THEN 'Inventory → Damage Stock' WHEN 'CUSTOMER' THEN 'Customers' WHEN 'SUPPLIER' THEN 'Suppliers' WHEN 'DOCUMENT' THEN 'Documents' ELSE 'System' END WHERE shop_id=shop_id AND (original_location IS NULL OR deleted_from IS NULL)`)}catch{}
  try{await mysqlQuery(`ALTER TABLE medicines ADD INDEX ix_medicine_barcode (shop_id,barcode)`)}catch{}
  await mysqlQuery(`INSERT INTO medicine_batches (shop_id,medicine_id,batch_no,mfg_date,expiry_date,purchase_rate,mrp,selling_rate,gst_percent,quantity)
    SELECT m.shop_id,m.id,COALESCE(NULLIF(TRIM(m.batch_no),''),CONCAT('LEGACY-',m.id)),m.mfg_date,m.expiry_date,m.purchase_rate,m.mrp,m.selling_rate,m.gst_percent,m.quantity
    FROM medicines m
    WHERE NOT EXISTS (SELECT 1 FROM medicine_batches existingb WHERE existingb.shop_id=m.shop_id AND existingb.medicine_id=m.id)`);
  // LEGACY-* rows are migration placeholders only. If a real batch now exists,
  // move any historical references from the placeholder to that real batch and
  // remove the placeholder. Never leave legacy quantity as a second stock batch.
  // The medicine master itself is deliberately preserved.
  try{await mysqlQuery(`
    UPDATE stock_movements sm
    JOIN medicine_batches legacy ON legacy.id=sm.batch_id AND legacy.batch_no LIKE 'LEGACY-%'
    JOIN (SELECT shop_id,medicine_id,MIN(id) real_id FROM medicine_batches WHERE batch_no NOT LIKE 'LEGACY-%' GROUP BY shop_id,medicine_id) realb
      ON realb.shop_id=legacy.shop_id AND realb.medicine_id=legacy.medicine_id
    SET sm.batch_id=realb.real_id;
    UPDATE stock_transfers st
    JOIN medicine_batches legacy ON legacy.id=st.batch_id AND legacy.batch_no LIKE 'LEGACY-%'
    JOIN (SELECT shop_id,medicine_id,MIN(id) real_id FROM medicine_batches WHERE batch_no NOT LIKE 'LEGACY-%' GROUP BY shop_id,medicine_id) realb
      ON realb.shop_id=legacy.shop_id AND realb.medicine_id=legacy.medicine_id
    SET st.batch_id=realb.real_id;
    UPDATE damage_stock ds
    JOIN medicine_batches legacy ON legacy.id=ds.batch_id AND legacy.batch_no LIKE 'LEGACY-%'
    JOIN (SELECT shop_id,medicine_id,MIN(id) real_id FROM medicine_batches WHERE batch_no NOT LIKE 'LEGACY-%' GROUP BY shop_id,medicine_id) realb
      ON realb.shop_id=legacy.shop_id AND realb.medicine_id=legacy.medicine_id
    SET ds.batch_id=realb.real_id;
    DELETE legacy FROM medicine_batches legacy
    JOIN medicine_batches realb ON realb.shop_id=legacy.shop_id AND realb.medicine_id=legacy.medicine_id AND realb.batch_no NOT LIKE 'LEGACY-%'
    WHERE legacy.batch_no LIKE 'LEGACY-%';
  `)}catch{}
  ensureInventorySchema.ready=true;
  })();
  try{await ensureInventorySchema.promise}catch(error){ensureInventorySchema.promise=null;throw error}
}
ensureInventorySchema.ready=false;
ensureInventorySchema.promise=null;
const uploadDirectory=path.join(__dirname,'uploads');
function safeUploadName(name,mimeType){let extension=path.extname(String(name||'')).toLowerCase();const fromMime={'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp','application/pdf':'.pdf'},allowed=['.jpg','.jpeg','.png','.webp','.pdf'];if(!allowed.includes(extension))extension=fromMime[mimeType];if(!extension)throw new Error('Only JPG, PNG, WEBP or PDF files are allowed.');return `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${extension}`}

function createOtp(email){const code=String(Math.floor(100000+Math.random()*900000));emailOtps.set(email,{code,expires:Date.now()+10*60*1000});return code}
function normalizeMobile(value){const digits=String(value||'').replace(/\D/g,'');if(!/^\d{10,15}$/.test(digits))throw new Error('Enter a valid mobile number.');return digits.length===10?`91${digits}`:digits}
async function sendPhoneOtp(mobile){
  const number=normalizeMobile(mobile);
  if(!msg91AuthKey||!msg91TemplateId){
    if(!smsOtpDebug)throw new Error('Mobile OTP service is not configured. Add MSG91_AUTH_KEY and MSG91_TEMPLATE_ID to .env.');
    const code=String(Math.floor(100000+Math.random()*900000));
    phoneOtps.set(number,{code,expires:Date.now()+10*60*1000});
    return {number,debugCode:code,local:true};
  }
  const endpoint=`https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(msg91TemplateId)}&mobile=${encodeURIComponent(number)}&authkey=${encodeURIComponent(msg91AuthKey)}`;
  const result=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'}});if(!result.ok)throw new Error('Could not send mobile OTP. Check MSG91 credentials and template.');return {number,local:false};
}
async function verifyPhoneOtp(mobile,code){
  const number=normalizeMobile(mobile);
  if(!msg91AuthKey||!msg91TemplateId){
    if(!smsOtpDebug)throw new Error('Mobile OTP service is not configured.');
    const record=phoneOtps.get(number);
    if(!record||record.expires<Date.now()||record.code!==String(code||''))throw new Error('Mobile OTP is invalid or expired.');
    phoneOtps.delete(number);return number;
  }
  const endpoint=`https://control.msg91.com/api/v5/otp/verify?mobile=${encodeURIComponent(number)}&otp=${encodeURIComponent(String(code||''))}&authkey=${encodeURIComponent(msg91AuthKey)}`;
  const result=await fetch(endpoint,{method:'GET'});if(!result.ok)throw new Error('Mobile OTP is invalid or expired.');return number;
}
function passwordHash(password,salt=crypto.randomBytes(16).toString('hex')){
  if(typeof password!=='string'||password.length<8||!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password)||!/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password))throw new Error('Password must contain 8+ characters with uppercase, lowercase, number and symbol.');
  const derived=crypto.scryptSync(password,salt,64).toString('hex');return `scrypt$${salt}$${derived}`;
}
function passwordMatches(password,stored){
  const parts=String(stored||'').split('$');if(parts.length!==3||parts[0]!=='scrypt')return false;
  const actual=Buffer.from(parts[2],'hex'),expected=Buffer.from(crypto.scryptSync(String(password||''),parts[1],64).toString('hex'),'hex');
  return actual.length===expected.length&&crypto.timingSafeEqual(actual,expected);
}
function securityAnswerHash(answer){
  const value=String(answer||'').trim().toLocaleLowerCase('en-US');
  if(!value)throw new Error('Security answer is required.');
  // Security answers are NOT passwords. Do not apply the password policy
  // (uppercase/lowercase/number/symbol) to them. Answers such as "Ashwani"
  // and "Ashwani@123" must both be valid.
  const salt=crypto.randomBytes(16).toString('hex');
  const derived=crypto.scryptSync(value,salt,64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}
function securityAnswerMatches(answer,stored){
  const value=String(answer??'').trim().toLocaleLowerCase('en-US');
  const saved=String(stored??'').trim();
  if(!value||!saved)return false;
  // Security answers are free-form recovery text. They must never be checked
  // against the password-strength policy. Support the current direct hash,
  // the previous salted '#SecurityAnswer' hash, and plain legacy values.
  if(saved===value)return true;
  if(passwordMatches(value,saved))return true;
  return passwordMatches(`${value}#SecurityAnswer`,saved);
}
function bearerToken(request){const header=String(request.headers.authorization||'');return header.startsWith('Bearer ')?header.slice(7).trim():''}
async function authenticate(request){
  const token=bearerToken(request);if(!token)return null;const tokenHash=crypto.createHash('sha256').update(token).digest('hex');
  const output=await mysqlQuery(`SELECT JSON_OBJECT('sessionId',s.id,'userId',s.user_id,'shopId',u.shop_id,'name',u.name,'email',u.email,'role',u.role,'profilePhoto',COALESCE(u.profile_photo_url,sh.profile_photo_url)) FROM auth_sessions s JOIN users u ON u.id=s.user_id JOIN shops sh ON sh.id=u.shop_id WHERE s.token_hash=${sqlLiteral(tokenHash)} AND s.expires_at>NOW() AND u.active=1 AND COALESCE(u.account_status,'ACTIVE')='ACTIVE' LIMIT 1`);
  return output?JSON.parse(output):null;
}
function sessionClientMeta(request){
  const forwarded=String(request.headers['x-forwarded-for']||'').split(',')[0].trim();
  const ip=forwarded||String(request.socket?.remoteAddress||'').replace(/^::ffff:/,'')||'Unknown';
  const ua=String(request.headers['user-agent']||'Unknown');
  let browser='Unknown browser',device='Desktop',os='Unknown OS';
  if(/Edg\//i.test(ua))browser='Microsoft Edge';
  else if(/OPR\//i.test(ua))browser='Opera';
  else if(/Chrome\//i.test(ua)&&!/Edg\//i.test(ua))browser='Google Chrome';
  else if(/Firefox\//i.test(ua))browser='Mozilla Firefox';
  else if(/Safari\//i.test(ua)&&!/Chrome\//i.test(ua))browser='Safari';
  else if(/MSIE|Trident\//i.test(ua))browser='Internet Explorer';
  if(/iPhone/i.test(ua))device='iPhone';
  else if(/iPad/i.test(ua))device='iPad';
  else if(/Android/i.test(ua)&&/Mobile/i.test(ua))device='Android phone';
  else if(/Android/i.test(ua))device='Android tablet';
  else if(/Windows/i.test(ua))device='Windows PC';
  else if(/Macintosh/i.test(ua))device='Mac';
  else if(/Linux/i.test(ua))device='Linux PC';
  if(/Windows NT/i.test(ua))os='Windows';
  else if(/Mac OS X/i.test(ua))os='macOS';
  else if(/Android/i.test(ua))os='Android';
  else if(/iPhone|iPad/i.test(ua))os='iOS/iPadOS';
  else if(/Linux/i.test(ua))os='Linux';
  return {ip,browser,device,os};
}

let extendedSchemaReady=false;
let extendedSchemaPromise=null;
async function ensureExtendedSchema(){
  if(extendedSchemaReady)return;
  if(financeLiveTestMode){
    const required=['shop_id','entry_type','title','amount','entry_date','notes','category','payment_mode','reference_no','party_name','party_type','party_id','attachment_url'];
    const presentOut=await mysqlQuery(`SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='expenses_income' AND column_name IN (${required.map(sqlLiteral).join(',')}) ORDER BY ordinal_position`);
    const present=String(presentOut||'').split(/\r?\n/).filter(Boolean);
    const missing=required.filter(c=>!present.includes(c));
    if(missing.length){
      const dbName=String(await mysqlQuery('SELECT DATABASE()')||'');
      const allCols=String(await mysqlQuery(`SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='expenses_income' ORDER BY ordinal_position`)||'').split(/\r?\n/).filter(Boolean);
      throw new Error(`Finance schema incomplete in database '${dbName}'. Missing expenses_income columns: ${missing.join(', ')}. Actual columns: ${allCols.join(', ')||'(none)'}`);
    }
    extendedSchemaReady=true;return;
  }
  if(extendedSchemaPromise)return extendedSchemaPromise;
  extendedSchemaPromise=(async()=>{
  await mysqlQuery(`CREATE TABLE IF NOT EXISTS shop_settings (
    shop_id BIGINT UNSIGNED PRIMARY KEY,
    invoice_prefix VARCHAR(20) NOT NULL DEFAULT 'INV',
    sales_return_prefix VARCHAR(20) NOT NULL DEFAULT 'SR',
    purchase_return_prefix VARCHAR(20) NOT NULL DEFAULT 'PR',
    upi_id VARCHAR(160) NULL,
    customer_id_prefix VARCHAR(5) NOT NULL DEFAULT 'PM',
    customer_id_start_number INT UNSIGNED NOT NULL DEFAULT 1,
    customer_id_next_number INT UNSIGNED NOT NULL DEFAULT 1,
    supplier_id_prefix VARCHAR(5) NOT NULL DEFAULT 'SUP',
    supplier_id_start_number INT UNSIGNED NOT NULL DEFAULT 1,
    supplier_id_next_number INT UNSIGNED NOT NULL DEFAULT 1,
    low_stock INT NOT NULL DEFAULT 10,
    expiry_days INT NOT NULL DEFAULT 60,
    notify_low_stock BOOLEAN NOT NULL DEFAULT TRUE,
    notify_expiry BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_shop_settings_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
  )`);
  await mysqlQuery(`CREATE TABLE IF NOT EXISTS pharmacy_qualifications (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    shop_id BIGINT UNSIGNED NOT NULL, user_id BIGINT UNSIGNED NOT NULL,
    qualification VARCHAR(255) NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pharmacy_qualification (shop_id,user_id,qualification),
    INDEX ix_pharmacy_qualification_user (shop_id,user_id),
    CONSTRAINT fk_pharmacy_qualification_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
    CONSTRAINT fk_pharmacy_qualification_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`);
  const cols=[
    ['users','last_login_at','DATETIME NULL'],['users','profile_photo_url','VARCHAR(700) NULL'],
    ['users','username','VARCHAR(120) NULL'],['users','account_status',"VARCHAR(32) NOT NULL DEFAULT 'ACTIVE'"],['users','deletion_requested_at','DATETIME NULL'],['users','deletion_scheduled_at','DATETIME NULL'],['users','deactivated_at','DATETIME NULL'],
    ['users','security_question_2','VARCHAR(255) NULL'],['users','security_answer_hash_2','TEXT NULL'],['users','permissions_json','TEXT NULL'],
    ['shops','profile_photo_url','VARCHAR(700) NULL'],
    ['shops','pharmacy_registration_no','VARCHAR(100) NULL'],['shops','city','VARCHAR(120) NULL'],['shops','state','VARCHAR(120) NULL'],['shops','pin','VARCHAR(12) NULL'],
    ['shops','opening_time','VARCHAR(30) NULL'],['shops','closing_time','VARCHAR(30) NULL'],['shops','weekly_holiday','VARCHAR(40) NULL'],
    ['shops','pharmacist_name','VARCHAR(160) NULL'],['shops','pharmacist_registration_no','VARCHAR(100) NULL'],['shops','pharmacist_qualification','VARCHAR(255) NULL'],['shops','license_validity','DATE NULL'],
    ['customers','customer_id','VARCHAR(32) NULL'],['customers','customer_type','VARCHAR(30) NOT NULL DEFAULT \'Retail\''],['customers','email','VARCHAR(190) NULL'],['customers','city','VARCHAR(120) NULL'],['customers','state','VARCHAR(120) NULL'],['customers','pin','VARCHAR(12) NULL'],['customers','doctor','VARCHAR(190) NULL'],['customers','prescription','TEXT NULL'],
    ['invoices','subtotal_discount_percent','DECIMAL(5,2) NOT NULL DEFAULT 0'],['invoices','subtotal_discount_amount','DECIMAL(12,2) NOT NULL DEFAULT 0'],['purchase_items','discount_received_percent','DECIMAL(5,2) NOT NULL DEFAULT 0'],['purchase_items','discount_received_amount','DECIMAL(12,2) NOT NULL DEFAULT 0'],['purchases','item_discount_amount','DECIMAL(12,2) NOT NULL DEFAULT 0'],['purchases','subtotal_discount_percent','DECIMAL(5,2) NOT NULL DEFAULT 0'],['purchases','subtotal_discount_amount','DECIMAL(12,2) NOT NULL DEFAULT 0'],['purchases','gst_amount','DECIMAL(12,2) NOT NULL DEFAULT 0'],['purchases','round_off','DECIMAL(12,2) NOT NULL DEFAULT 0'],['suppliers','supplier_id','VARCHAR(32) NULL'],['suppliers','email','VARCHAR(190) NULL'],['suppliers','city','VARCHAR(120) NULL'],['suppliers','state','VARCHAR(120) NULL'],['suppliers','pin','VARCHAR(12) NULL'],['suppliers','supplier_invoice','VARCHAR(190) NULL'],['suppliers','payment_mode','VARCHAR(40) NULL'],
    ['expenses_income','party_name','VARCHAR(190) NULL'],['expenses_income','party_type','VARCHAR(20) NULL'],['expenses_income','party_id','BIGINT UNSIGNED NULL'],['expenses_income','attachment_url','VARCHAR(700) NULL'],['support_tickets','shop_id','BIGINT UNSIGNED NULL']
  ];
  for(const [table,col,type] of cols){
    const exists=await mysqlQuery(`SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=${sqlLiteral(table)} AND column_name=${sqlLiteral(col)}`);
    if(Number(exists)!==1){try{await mysqlQuery(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`)}catch(e){if(!/duplicate column/i.test(e.message))throw e}}
  }
  /* Finance dates are database dates, never empty strings. Older releases could leave
     entry_date as VARCHAR/DATE with blank or zero-date values. Clean those values first,
     then enforce DATE so every finance/report query can compare the column directly. */
  try{
    const dateType=String(await mysqlQuery(`SELECT DATA_TYPE FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='expenses_income' AND column_name='entry_date' LIMIT 1`)||'').trim().toLowerCase();
    if(dateType && !['date','datetime','timestamp'].includes(dateType)){
      await mysqlQuery(`UPDATE expenses_income SET entry_date=NULL WHERE entry_date IS NULL OR TRIM(CAST(entry_date AS CHAR))='' OR TRIM(CAST(entry_date AS CHAR))='0000-00-00'`);
      await mysqlQuery(`UPDATE expenses_income SET entry_date=NULL WHERE TRIM(CAST(entry_date AS CHAR)) NOT REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR STR_TO_DATE(TRIM(CAST(entry_date AS CHAR)),'%Y-%m-%d') IS NULL`);
    }else if(dateType){
      await mysqlQuery(`UPDATE expenses_income SET entry_date=DATE(created_at) WHERE entry_date IS NULL OR CAST(entry_date AS CHAR)='0000-00-00'`);
    }
    await mysqlQuery(`ALTER TABLE expenses_income MODIFY entry_date DATE NULL`);
  }catch(e){console.warn('Finance date migration skipped:',e.message)}
  try{await mysqlQuery(`ALTER TABLE users MODIFY role ENUM('ADMIN','MANAGER','STAFF') NOT NULL DEFAULT 'STAFF'`)}catch(e){if(!/duplicate|already exists/i.test(String(e.message||'')))console.warn('User role migration skipped:',e.message)}
  await mysqlQuery(`CREATE TABLE IF NOT EXISTS reminder_templates (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    shop_id BIGINT UNSIGNED NOT NULL,
    channel ENUM('SMS','WHATSAPP') NOT NULL,
    template_html MEDIUMTEXT NOT NULL,
    updated_by BIGINT UNSIGNED NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_reminder_template_shop_channel (shop_id,channel),
    CONSTRAINT fk_reminder_template_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
    CONSTRAINT fk_reminder_template_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
  )`);
  // Supplier identity/ID integrity migration. Older browser-side ID generators could
  // create duplicate supplier rows or reuse a stale Supplier ID from localStorage.
  // Repair exact name+mobile duplicates, preserve relational references, and keep
  // the server-side sequence ahead of every existing ID. This runs once per server boot.
  try{await ensureSupplierIdentityIntegrity()}catch(e){console.warn('Supplier identity migration skipped:',e.message)}
  try{await ensureTransactionEntityIntegrity()}catch(e){console.warn('Transaction entity integrity migration skipped:',e.message)}
  try{await ensureEntityIdentityIntegrity()}catch(e){console.warn('Entity ID integrity migration skipped:',e.message)}
  // Migrate values from older profile column names used by previous releases.
  try{await mysqlQuery(`UPDATE shops SET pin=COALESCE(NULLIF(pin,''),NULLIF(pin_code,'')), opening_time=COALESCE(NULLIF(opening_time,''),NULLIF(opening_hours,'')), license_validity=COALESCE(license_validity,license_expiry_date) WHERE (COALESCE(pin,'')='' AND COALESCE(pin_code,'')<>'') OR (COALESCE(opening_time,'')='' AND COALESCE(opening_hours,'')<>'') OR (license_validity IS NULL AND license_expiry_date IS NOT NULL)`)}catch(e){console.warn('Shop profile migration skipped:',e.message)}
    extendedSchemaReady=true;
  })();
  try{await extendedSchemaPromise}catch(error){extendedSchemaPromise=null;throw error}
}

function parseFinanceRows(out,mapper){return String(out||'').split(/\r?\n/).filter(Boolean).map(line=>mapper(line.split('\t')))}
function financeDateFilter(params,column){const from=String(params.get('from')||'').trim(),to=String(params.get('to')||'').trim();if(from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))throw new Error('Invalid From date.');if(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))throw new Error('Invalid To date.');if(from&&to&&from>to)throw new Error('From date cannot be after To date.');/* entry_date is enforced as DATE by ensureExtendedSchema; applying DATE(NULLIF(...,'')) to a DATE column can make MySQL convert the empty string before NULLIF and raise "Incorrect DATE value: ''." */const safeDate=column==='e.entry_date'||column==='entry_date'?column:`${column}`;const c=[];if(from)c.push(`${safeDate}>=${sqlLiteral(from)}`);if(to)c.push(`${safeDate}<DATE_ADD(${sqlLiteral(to)},INTERVAL 1 DAY)`);return c.length?` AND ${c.join(' AND ')}`:''}

// Finance is a cross-module view of the real sales, purchases, returns and
// inventory data. Its schema dependencies must therefore be ready before any
// finance query runs; opening Inventory first must never be a prerequisite.
let financeSchemaPromise=null;
async function ensureFinanceSchema(){
  if(financeSchemaPromise)return financeSchemaPromise;
  financeSchemaPromise=(async()=>{
    await ensureExtendedSchema();
    await ensureInventorySchema();
    /* Repair legacy empty DATE values before any finance/report filter touches the column.
       Strict MySQL modes reject comparisons against ''. Missing dates inherit the record's
       creation date; no finance row is silently dropped. */
    try{await mysqlQuery(`UPDATE expenses_income SET entry_date=COALESCE(DATE(created_at),CURDATE()) WHERE entry_date IS NULL OR CAST(entry_date AS CHAR)='' OR CAST(entry_date AS CHAR)='0000-00-00'`)}catch(e){console.warn('Finance date repair skipped:',e.message)}
    await mysqlQuery(`CREATE TABLE IF NOT EXISTS finance_categories (
      id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL,
      entry_type ENUM('EXPENSE','INCOME') NOT NULL, name VARCHAR(100) NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_finance_category (shop_id,entry_type,name), INDEX ix_finance_category_shop (shop_id,entry_type),
      CONSTRAINT fk_finance_category_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
    )`);
    await mysqlQuery(`CREATE TABLE IF NOT EXISTS finance_settlements (
      id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL, finance_id BIGINT UNSIGNED NOT NULL,
      amount DECIMAL(12,2) NOT NULL, payment_mode ENUM('CASH','UPI','CARD','BANK','CREDIT') NOT NULL,
      settled_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, reference_no VARCHAR(80) NULL, notes TEXT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX ix_finance_settlement (shop_id,finance_id),
      CONSTRAINT fk_finance_settlement_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
      CONSTRAINT fk_finance_settlement_finance FOREIGN KEY (finance_id) REFERENCES expenses_income(id) ON DELETE CASCADE
    )`);
    const defaultCats=[
      ['EXPENSE','Shop Rent'],['EXPENSE','Electricity'],['EXPENSE','Water'],['EXPENSE','Staff Salary'],['EXPENSE','Pharmacist Salary'],['EXPENSE','Internet / Telephone'],['EXPENSE','Transport / Delivery'],['EXPENSE','Packaging Material'],['EXPENSE','Cleaning & Maintenance'],['EXPENSE','Computer / Software'],['EXPENSE','Licence / Registration'],['EXPENSE','GST / Tax Related'],['EXPENSE','Bank Charges'],['EXPENSE','Repair & Maintenance'],['EXPENSE','Other Expense'],
      ['INCOME','Other Sales'],['INCOME','Service Charges'],['INCOME','Delivery Charges'],['INCOME','Commission Received'],['INCOME','Supplier Incentive'],['INCOME','Miscellaneous Income'],['INCOME','Other Income']
    ];
    for(const [type,name] of defaultCats)await mysqlQuery(`INSERT IGNORE INTO finance_categories (shop_id,entry_type,name) SELECT id,${sqlLiteral(type)},${sqlLiteral(name)} FROM shops`);
    const required=['expenses_income','invoices','invoice_items','purchases','purchase_items','returns','return_items','payment_transactions','stock_movements','damage_stock','medicines','medicine_batches'];
    for(const table of required){
      const exists=Number(await mysqlQuery(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=${sqlLiteral(table)}`))===1;
      if(!exists)throw new Error(`Required finance database table is missing: ${table}.`);
    }
    // Payment transactions belong to an invoice and must be removable when an
    // invoice is moved to Trash. The existing production schema may have been
    // created with the legacy RESTRICT rule, so migrate that FK in-place. This
    // preserves the FK while making invoice hard-delete/restore semantics safe:
    // the Trash snapshot is the source of truth for restoring the child rows.
    try{
      const fkOut=await mysqlQuery(`SELECT DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='payment_transactions' AND CONSTRAINT_NAME='fk_payment_invoice' LIMIT 1`);
      const deleteRule=String(fkOut||'').trim().toUpperCase();
      if(deleteRule&&deleteRule!=='CASCADE'){
        await mysqlQuery(`ALTER TABLE payment_transactions DROP FOREIGN KEY fk_payment_invoice; ALTER TABLE payment_transactions ADD CONSTRAINT fk_payment_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE`);
      }else if(!deleteRule){
        await mysqlQuery(`ALTER TABLE payment_transactions ADD CONSTRAINT fk_payment_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE`);
      }
    }catch(e){
      if(!/duplicate|already exists/i.test(String(e.message||'')))throw e;
    }
  })();
  try{await financeSchemaPromise}catch(error){financeSchemaPromise=null;throw error}
}

async function financeSnapshotForShop(sid,params){
  await ensureFinanceSchema();sid=Number(sid);const from=String(params.get('from')||'').trim(),to=String(params.get('to')||'').trim();const entryFilter=financeDateFilter(params,'e.entry_date');
  const df=column=>{const c=[];if(from)c.push(`${column}>=${sqlLiteral(from)}`);if(to)c.push(`${column}<DATE_ADD(${sqlLiteral(to)},INTERVAL 1 DAY)`);return c.length?` AND ${c.join(' AND ')}`:''};
  const invoiceFilter=df('i.invoice_date'),returnFilter=df('r.return_date'),purchaseFilter=df('p.purchase_date');
  const [sales,rawSalesReturns,otherIncome,expenses,cogs,rawReturnedCogs,grossPurchases,rawPurchaseReturns,salesDiscounts,purchaseDiscounts,purchaseGst]=await Promise.all([
    mysqlQuery(`SELECT COALESCE(SUM(i.grand_total),0) FROM invoices i WHERE i.shop_id=${sid} AND i.status='COMPLETED'${invoiceFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(r.return_amount),0) FROM returns r JOIN invoices i ON i.id=r.reference_id AND i.shop_id=r.shop_id WHERE r.shop_id=${sid} AND r.return_type='SALE' AND i.status='COMPLETED'${returnFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(e.amount),0) FROM expenses_income e WHERE e.shop_id=${sid} AND e.entry_type='INCOME'${entryFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(e.amount),0) FROM expenses_income e WHERE e.shop_id=${sid} AND e.entry_type='EXPENSE'${entryFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(ii.quantity*COALESCE(NULLIF(b.purchase_rate,0),NULLIF(m.purchase_rate,0),0)),0) FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id AND i.shop_id=${sid} LEFT JOIN medicine_batches b ON b.shop_id=${sid} AND b.medicine_id=ii.medicine_id AND b.batch_no=ii.batch_no LEFT JOIN medicines m ON m.shop_id=${sid} AND m.id=ii.medicine_id WHERE i.shop_id=${sid} AND i.status='COMPLETED'${invoiceFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(ri.quantity*COALESCE(NULLIF(b.purchase_rate,0),NULLIF(m.purchase_rate,0),0)),0) FROM return_items ri JOIN returns r ON r.id=ri.return_id AND r.shop_id=${sid} JOIN invoices i ON i.id=r.reference_id AND i.shop_id=${sid} LEFT JOIN medicine_batches b ON b.shop_id=${sid} AND b.medicine_id=ri.medicine_id AND b.batch_no=ri.batch_no LEFT JOIN medicines m ON m.shop_id=${sid} AND m.id=ri.medicine_id WHERE r.shop_id=${sid} AND r.return_type='SALE' AND i.status='COMPLETED'${returnFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(p.total_amount),0) FROM purchases p WHERE p.shop_id=${sid} AND p.status<>'CANCELLED'${purchaseFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(r.return_amount),0) FROM returns r JOIN purchases p ON p.id=r.reference_id AND p.shop_id=r.shop_id WHERE r.shop_id=${sid} AND r.return_type='PURCHASE' AND p.status<>'CANCELLED'${returnFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(COALESCE(i.discount_amount,0)+COALESCE(i.subtotal_discount_amount,0)),0) FROM invoices i WHERE i.shop_id=${sid} AND i.status='COMPLETED'${invoiceFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(COALESCE(p.item_discount_amount,0)+COALESCE(p.subtotal_discount_amount,0)),0) FROM purchases p WHERE p.shop_id=${sid} AND p.status<>'CANCELLED'${purchaseFilter}`),
     mysqlQuery(`SELECT COALESCE(SUM(COALESCE(p.gst_amount,0)),0) FROM purchases p WHERE p.shop_id=${sid} AND p.status<>'CANCELLED'${purchaseFilter}`)
  ]);
  const effectiveReturns=await effectiveReturnSummaryForPeriod(sid,from,to);
  const salesReturns=effectiveReturns.salesReturns,returnedCogs=effectiveReturns.returnedCogs,purchaseReturns=effectiveReturns.purchaseReturns;
  const netSales=Number(sales||0)-Number(salesReturns||0),actualCogs=Math.max(0,Number(cogs||0)-Number(returnedCogs||0)),grossPurchaseTotal=Math.max(0,Number(grossPurchases||0)),netPurchaseTotal=Math.max(0,grossPurchaseTotal-Number(purchaseReturns||0));const profit=netSales+Number(otherIncome||0)-actualCogs-Number(expenses||0);
  const categories=parseFinanceRows(await mysqlQuery(`SELECT COALESCE(NULLIF(e.category,''),'Other Expense'),SUM(e.amount) FROM expenses_income e WHERE e.shop_id=${sid} AND e.entry_type='EXPENSE'${entryFilter} GROUP BY COALESCE(NULLIF(e.category,''),'Other Expense') ORDER BY SUM(e.amount) DESC,1 ASC`),a=>({category:a[0]||'Other Expense',amount:Number(a[1]||0)}));
  const raw=await mysqlQuery(`SELECT e.id,e.entry_type,COALESCE(e.category,''),e.title,e.amount,e.entry_date,COALESCE(e.notes,''),COALESCE(e.payment_mode,''),COALESCE(e.reference_no,''),COALESCE(e.party_name,''),COALESCE(e.party_type,''),e.party_id,COALESCE(e.attachment_url,''),e.created_at,COALESCE((SELECT SUM(fs.amount) FROM finance_settlements fs WHERE fs.finance_id=e.id AND fs.shop_id=e.shop_id),0) FROM expenses_income e WHERE e.shop_id=${sid}${entryFilter} ORDER BY e.entry_date DESC,e.id DESC`);
  const transactions=parseFinanceRows(raw,a=>({id:Number(a[0]),type:a[1]||'',category:a[2]||'',description:a[3]||'',amount:Number(a[4]||0),date:a[5]||'',notes:a[6]||'',paymentMethod:a[7]||'',referenceNo:a[8]||'',partyName:a[9]||'',partyType:a[10]||'',partyId:a[11]?Number(a[11]):null,attachmentUrl:a[12]||'',createdAt:a[13]||'',settledAmount:Number(a[14]||0),outstandingAmount:Math.max(0,Number(a[4]||0)-Number(a[14]||0))}));
  const financeReturnRows=parseFinanceRows(await mysqlQuery(`SELECT r.id,r.return_no,r.return_type,r.return_date,r.return_amount,r.reference_id,COALESCE(i.invoice_no,p.order_no,''),COALESCE(c.name,s.name,'') ,COALESCE(i.grand_total,p.total_amount,0) FROM returns r LEFT JOIN invoices i ON i.id=r.reference_id AND i.shop_id=r.shop_id LEFT JOIN customers c ON c.id=i.customer_id AND c.shop_id=r.shop_id LEFT JOIN purchases p ON p.id=r.reference_id AND p.shop_id=r.shop_id LEFT JOIN suppliers s ON s.shop_id=p.shop_id AND (s.id=p.supplier_id OR CAST(s.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) OR (CAST(p.supplier_id AS UNSIGNED)>0 AND RIGHT(CAST(s.supplier_id AS CHAR),6)=LPAD(CAST(p.supplier_id AS UNSIGNED),6,'0'))) WHERE r.shop_id=${sid}${entryFilter.replace(/e\.entry_date/g,'r.return_date')} ORDER BY r.return_date DESC,r.id DESC LIMIT 100`),a=>({id:Number(a[0]),type:'RETURN',returnType:String(a[2]||'SALE').toUpperCase(),date:a[3]||'',amount:Number(a[4]||0),referenceId:Number(a[5]||0),reference:a[6]||'',partyName:a[7]||'',originalAmount:Number(a[8]||0),category:String(a[2]||'SALE').toUpperCase()==='SALE'?'Sales Return':'Purchase Return',description:`${String(a[1]||'Return')} · ${String(a[2]||'SALE').toUpperCase()==='SALE'?'Customer return':'Supplier return'}`,paymentMethod:'—',referenceNo:a[1]||'',notes:'Return adjustment',status:'Return'}));
  const effectiveReportReturns=await effectiveReturnStatusRows(sid,from,to,'SALE');const effectiveByReturn=new Map(effectiveReportReturns.map(x=>[Number(x.id),x]));financeReturnRows.forEach(r=>{const e=effectiveByReturn.get(Number(r.id));if(e){r.amount=e.effectiveAmount;r.totalReturned=e.totalReturned;r.status=e.status}else{r.totalReturned=0;r.status='Partially Returned'}});
  const financeCategories=parseFinanceRows(await mysqlQuery(`SELECT entry_type,name FROM finance_categories WHERE shop_id=${sid} AND active=1 ORDER BY entry_type,name`),a=>({type:a[0],name:a[1]}));
  const daily=parseFinanceRows(await mysqlQuery(`SELECT DATE(e.entry_date),COALESCE(SUM(CASE WHEN e.entry_type='INCOME' THEN e.amount ELSE 0 END),0),COALESCE(SUM(CASE WHEN e.entry_type='EXPENSE' THEN e.amount ELSE 0 END),0) FROM expenses_income e WHERE e.shop_id=${sid}${entryFilter} GROUP BY DATE(e.entry_date) ORDER BY DATE(e.entry_date)`),a=>({date:a[0],income:Number(a[1]||0),expenses:Number(a[2]||0)}));
  const suppliers=parseFinanceRows(await mysqlQuery(`SELECT id,name FROM suppliers WHERE shop_id=${sid} ORDER BY name`),a=>({type:'SUPPLIER',id:Number(a[0]),name:a[1]||''}));const customers=parseFinanceRows(await mysqlQuery(`SELECT id,name FROM customers WHERE shop_id=${sid} ORDER BY name`),a=>({type:'CUSTOMER',id:Number(a[0]),name:a[1]||''}));
  return {summary:{salesIncome:Number(sales||0),salesReturns:Number(salesReturns||0),netSales,otherIncome:Number(otherIncome||0),totalExpenses:Number(expenses||0),cogs:actualCogs,purchaseCost:grossPurchaseTotal,grossPurchases:grossPurchaseTotal,profit,netPurchases:netPurchaseTotal,purchaseReturns:Number(purchaseReturns||0),discountGiven:Number(salesDiscounts||0),discountReceived:Number(purchaseDiscounts||0),purchaseGst:Number(purchaseGst||0)},categories,financeCategories,transactions,returnTransactions:financeReturnRows,savedExpenses:transactions.filter(x=>x.type==='EXPENSE'),savedIncome:transactions.filter(x=>x.type==='INCOME'),daily,parties:[...suppliers,...customers]};
}


function reportDateKey(value){
  const s=String(value||'').trim();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s))throw new Error('Invalid report date.');
  return s;
}
function shiftReportDate(key,days){
  const d=new Date(`${reportDateKey(key)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate()+Number(days||0));
  return d.toISOString().slice(0,10);
}
function reportRange(params){
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
  const from=reportDateKey(params.get('from')||today),to=reportDateKey(params.get('to')||from);
  if(from>to)throw new Error('From date cannot be after To date.');
  const days=Math.max(1,Math.round((Date.parse(`${to}T00:00:00Z`)-Date.parse(`${from}T00:00:00Z`))/86400000)+1);
  return {from,to,days,previousFrom:shiftReportDate(from,-days),previousTo:shiftReportDate(to,-days)};
}
function reportSqlDateFilter(column,from,to){
  /* Build only the bounds that are actually present. Passing an empty string
     to a MySQL DATE/DATETIME comparison (for example r.return_date >= '')
     makes strict MySQL attempt an invalid DATETIME conversion and produces
     "Incorrect DATETIME value: ''". Finance pages legitimately use an empty
     `from` when the user has not selected a start date, so never emit a bound
     for a missing value. */
  const safeDate=column==='e.entry_date'||column==='entry_date'?column:`${column}`;
  const f=String(from||'').trim(),t=String(to||'').trim(),parts=[];
  if(f)parts.push(`${safeDate}>=${sqlLiteral(f)}`);
  if(t)parts.push(`${safeDate}<DATE_ADD(${sqlLiteral(t)},INTERVAL 1 DAY)`);
  return parts.length?` AND ${parts.join(' AND ')}`:'';
}

/* Calculate effective return amounts from source-line quantities. Legacy databases
   can contain duplicate/over-return rows; reports must never count more than the
   quantity actually sold/received. New return writes are rejected server-side,
   while this reader also makes old invalid test data harmless until it is cleaned. */
async function effectiveReturnSummaryForPeriod(sid,from,to){
  const filter=reportSqlDateFilter('r.return_date',from,to);
  const out=await mysqlQuery(`SELECT r.id,r.return_type,r.reference_id,ri.medicine_id,COALESCE(ri.medicine_name,''),COALESCE(ri.batch_no,''),ri.quantity,ri.amount,
    COALESCE(ii.quantity,pi.quantity,0),COALESCE(ii.amount,pi.amount,0),COALESCE(ii.rate,pi.purchase_rate,0),COALESCE(b.purchase_rate,m.purchase_rate,0)
    FROM return_items ri JOIN returns r ON r.id=ri.return_id AND r.shop_id=${sid}
    LEFT JOIN invoice_items ii ON r.return_type='SALE' AND ii.invoice_id=r.reference_id AND ii.medicine_id=ri.medicine_id AND LOWER(TRIM(COALESCE(ii.batch_no,'')))=LOWER(TRIM(COALESCE(ri.batch_no,'')))
    LEFT JOIN purchase_items pi ON r.return_type='PURCHASE' AND pi.purchase_id=r.reference_id AND pi.medicine_id=ri.medicine_id AND LOWER(TRIM(COALESCE(pi.batch_no,'')))=LOWER(TRIM(COALESCE(ri.batch_no,'')))
    LEFT JOIN medicine_batches b ON b.shop_id=${sid} AND b.medicine_id=ri.medicine_id AND LOWER(TRIM(COALESCE(b.batch_no,'')))=LOWER(TRIM(COALESCE(ri.batch_no,'')))
    LEFT JOIN medicines m ON m.shop_id=${sid} AND m.id=ri.medicine_id
    WHERE r.shop_id=${sid}${filter}`);
  const rows=String(out||'').split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');return {id:Number(a[0]||0),type:String(a[1]||'').toUpperCase(),referenceId:Number(a[2]||0),medicineId:Number(a[3]||0),name:String(a[4]||''),batch:String(a[5]||''),qty:Number(a[6]||0),amount:Number(a[7]||0),originalQty:Number(a[8]||0),sourceAmount:Number(a[9]||0),rate:Number(a[10]||0),purchaseRate:Number(a[11]||0)}});
  const groups=new Map();
  for(const x of rows){const key=`${x.type}|${x.referenceId}|${x.medicineId}|${x.batch.toLowerCase()}`;let g=groups.get(key);if(!g){g={type:x.type,referenceId:x.referenceId,qty:0,originalQty:Math.max(0,x.originalQty),amount:0,cogs:0};groups.set(key,g)}g.qty+=Math.max(0,x.qty);g.originalQty=Math.max(g.originalQty,Math.max(0,x.originalQty));g.amount+=Math.max(0,x.amount);g.cogs+=Math.max(0,x.qty*x.purchaseRate)}
  let sales=0,purchase=0,salesCogs=0;
  for(const g of groups.values()){const factor=g.originalQty>0?Math.min(1,g.originalQty/Math.max(g.qty,1)):0;const amount=g.amount*factor,cogs=g.cogs*factor;if(g.type==='SALE'){sales+=amount;salesCogs+=cogs}else if(g.type==='PURCHASE')purchase+=amount}
  return {salesReturns:sales,purchaseReturns:purchase,returnedCogs:salesCogs};
}
async function effectiveReturnAmountsByDate(sid,from,to,type='SALE') {
  const t=String(type||'SALE').toUpperCase()==='PURCHASE'?'PURCHASE':'SALE';
  const sourceTable=t==='SALE'?'invoice_items':'purchase_items';
  const sourceIdCol=t==='SALE'?'invoice_id':'purchase_id';
  const qtyCol=t==='SALE'?'quantity':'quantity';
  const amountCol=t==='SALE'?'amount':'amount';
  const filter=reportSqlDateFilter('r.return_date',from,to);
  /* Include all history up to the requested end date so an older return consumes
     the source quantity before a newer return. This prevents duplicate test rows
     from making a daily dashboard negative. */
  const out=await mysqlQuery(`SELECT r.id,r.reference_id,r.return_date,ri.medicine_id,LOWER(TRIM(COALESCE(ri.batch_no,''))),ri.quantity,ri.amount,
    COALESCE((SELECT si.quantity FROM ${sourceTable} si WHERE si.${sourceIdCol}=r.reference_id AND si.medicine_id=ri.medicine_id AND LOWER(TRIM(COALESCE(si.batch_no,'')))=LOWER(TRIM(COALESCE(ri.batch_no,''))) ORDER BY si.id LIMIT 1),(SELECT si.quantity FROM ${sourceTable} si WHERE si.${sourceIdCol}=r.reference_id AND LOWER(TRIM(COALESCE(si.medicine_name,'')))=LOWER(TRIM(COALESCE(ri.medicine_name,''))) AND LOWER(TRIM(COALESCE(si.batch_no,'')))=LOWER(TRIM(COALESCE(ri.batch_no,''))) ORDER BY si.id LIMIT 1),0)
    FROM returns r JOIN return_items ri ON ri.return_id=r.id AND r.shop_id=${sid}
    WHERE r.shop_id=${sid} AND r.return_type=${sqlLiteral(t)} AND r.return_date<DATE_ADD(${sqlLiteral(to)},INTERVAL 1 DAY) ORDER BY r.return_date,r.id,ri.id`);
  const groups=new Map(),daily=new Map();
  for(const line of String(out||'').split(/\r?\n/).filter(Boolean)){
    const a=line.split('\t'),rid=Number(a[0]||0),referenceId=Number(a[1]||0),date=String(a[2]||'').slice(0,10),mid=Number(a[3]||0),batch=String(a[4]||''),qty=Math.max(0,Number(a[5]||0)),amount=Math.max(0,Number(a[6]||0)),srcQty=Math.max(0,Number(a[7]||0));
    const key=`${rid}|${mid}|${batch}`; /* return row grouping for exact source line */
    const sourceKey=`${referenceId}|${mid}|${batch}`;
    let g=groups.get(sourceKey); if(!g){g={originalQty:srcQty,used:0};groups.set(sourceKey,g)}
    if(srcQty>g.originalQty)g.originalQty=srcQty;
    const effectiveQty=Math.min(qty,Math.max(0,g.originalQty-g.used));
    g.used+=effectiveQty;
    if(date>=from && date<=to && effectiveQty>0){const unit=qty>0?amount/qty:0;daily.set(date,(daily.get(date)||0)+effectiveQty*unit)}
  }
  return daily;
}

async function effectiveReturnStatusRows(sid,from,to,type='SALE') {
  const t=String(type||'SALE').toUpperCase()==='PURCHASE'?'PURCHASE':'SALE';
  const sourceTable=t==='SALE'?'invoice_items':'purchase_items';
  const sourceIdCol=t==='SALE'?'invoice_id':'purchase_id';
  const filter=reportSqlDateFilter('r.return_date',from,to);
  const out=await mysqlQuery(`SELECT r.id,r.return_no,r.return_date,r.reference_id,ri.medicine_id,COALESCE(ri.medicine_name,''),LOWER(TRIM(COALESCE(ri.batch_no,''))),COALESCE(ri.quantity,0),COALESCE(ri.amount,0),
    COALESCE((SELECT CONCAT(si.medicine_id,'\\t',LOWER(TRIM(COALESCE(si.batch_no,''))),'\\t',si.quantity) FROM ${sourceTable} si WHERE si.${sourceIdCol}=r.reference_id AND si.medicine_id=ri.medicine_id AND LOWER(TRIM(COALESCE(si.batch_no,'')))=LOWER(TRIM(COALESCE(ri.batch_no,''))) ORDER BY si.id LIMIT 1),
             (SELECT CONCAT(si.medicine_id,'\\t',LOWER(TRIM(COALESCE(si.batch_no,''))),'\\t',si.quantity) FROM ${sourceTable} si WHERE si.${sourceIdCol}=r.reference_id AND LOWER(TRIM(COALESCE(si.medicine_name,'')))=LOWER(TRIM(COALESCE(ri.medicine_name,''))) AND LOWER(TRIM(COALESCE(si.batch_no,'')))=LOWER(TRIM(COALESCE(ri.batch_no,''))) ORDER BY si.id LIMIT 1),'')
    FROM returns r JOIN return_items ri ON ri.return_id=r.id AND r.shop_id=${sid}
    WHERE r.shop_id=${sid} AND r.return_type=${sqlLiteral(t)}${filter} ORDER BY r.return_date,r.id,ri.id`);
  const groups=new Map(), rows=new Map();
  for(const line of String(out||'').split(/\r?\n/).filter(Boolean)){
    const a=line.split('\t'),rid=Number(a[0]||0),returnNo=a[1]||'',date=a[2]||'',ref=Number(a[3]||0),mid=Number(a[4]||0),name=a[5]||'',batch=a[6]||'',qty=Math.max(0,Number(a[7]||0)),amount=Math.max(0,Number(a[8]||0)),meta=String(a[9]||'').split('\\t');
    const sourceMid=Number(meta[0]||mid),sourceBatch=String(meta[1]||batch).toLowerCase(),sourceQty=Math.max(0,Number(meta[2]||0));
    const key=`${ref}|${sourceMid}|${sourceBatch}`; let g=groups.get(key); if(!g){g={cap:sourceQty,used:0};groups.set(key,g)} else if(sourceQty>g.cap)g.cap=sourceQty;
    const effectiveQty=Math.min(qty,Math.max(0,g.cap-g.used)); g.used+=effectiveQty;
    let row=rows.get(rid); if(!row){row={id:rid,returnNo,date,referenceId:ref,rawAmount:0,effectiveAmount:0};rows.set(rid,row)}
    row.rawAmount+=amount; row.effectiveAmount+=qty>0?amount*(effectiveQty/qty):0;
  }
  const result=[...rows.values()];
  const refs=new Map();
  for(const r of result){let x=refs.get(r.referenceId);if(!x){x={original:0,cumulative:0};refs.set(r.referenceId,x)};const sourceTable2=t==='SALE'?'invoices':'purchases';const col=t==='SALE'?'grand_total':'total_amount';if(!x.original)x.original=Number(await mysqlQuery(`SELECT ${col} FROM ${sourceTable2} WHERE id=${r.referenceId} AND shop_id=${sid} LIMIT 1`)||0);x.cumulative+=r.effectiveAmount;r.totalReturned=x.cumulative;r.originalAmount=x.original;r.status=x.original>0&&x.cumulative>x.original+0.005?'Data Inconsistency':(x.original>0&&x.cumulative>=x.original-0.005?'Fully Returned':'Partially Returned');}
  return result;
}

async function reportPeriodFinancials(sid,from,to){
  const invoiceFilter=reportSqlDateFilter('i.invoice_date',from,to),returnFilter=reportSqlDateFilter('r.return_date',from,to),purchaseFilter=reportSqlDateFilter('p.purchase_date',from,to),expenseFilter=reportSqlDateFilter('e.entry_date',from,to);
  const [sales,rawSalesReturns,otherIncome,expenses,cogs,rawReturnedCogs,purchases,rawPurchaseReturns,salesDiscounts,purchaseDiscounts]=await Promise.all([
    mysqlQuery(`SELECT COALESCE(SUM(i.grand_total),0) FROM invoices i WHERE i.shop_id=${sid} AND i.status='COMPLETED'${invoiceFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(r.return_amount),0) FROM returns r JOIN invoices i ON i.id=r.reference_id AND i.shop_id=r.shop_id WHERE r.shop_id=${sid} AND r.return_type='SALE' AND i.status='COMPLETED'${returnFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(e.amount),0) FROM expenses_income e WHERE e.shop_id=${sid} AND e.entry_type='INCOME'${expenseFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(e.amount),0) FROM expenses_income e WHERE e.shop_id=${sid} AND e.entry_type='EXPENSE'${expenseFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(ii.quantity*COALESCE(NULLIF(b.purchase_rate,0),NULLIF(m.purchase_rate,0),0)),0) FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id AND i.shop_id=${sid} LEFT JOIN medicine_batches b ON b.shop_id=${sid} AND b.medicine_id=ii.medicine_id AND b.batch_no=ii.batch_no LEFT JOIN medicines m ON m.shop_id=${sid} AND m.id=ii.medicine_id WHERE i.shop_id=${sid} AND i.status='COMPLETED'${invoiceFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(ri.quantity*COALESCE(NULLIF(b.purchase_rate,0),NULLIF(m.purchase_rate,0),0)),0) FROM return_items ri JOIN returns r ON r.id=ri.return_id AND r.shop_id=${sid} JOIN invoices i ON i.id=r.reference_id AND i.shop_id=${sid} LEFT JOIN medicine_batches b ON b.shop_id=${sid} AND b.medicine_id=ri.medicine_id AND b.batch_no=ri.batch_no LEFT JOIN medicines m ON m.shop_id=${sid} AND m.id=ri.medicine_id WHERE r.shop_id=${sid} AND r.return_type='SALE' AND i.status='COMPLETED'${returnFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(p.total_amount),0) FROM purchases p WHERE p.shop_id=${sid} AND p.status<>'CANCELLED'${purchaseFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(r.return_amount),0) FROM returns r JOIN purchases p ON p.id=r.reference_id AND p.shop_id=r.shop_id WHERE r.shop_id=${sid} AND r.return_type='PURCHASE' AND p.status<>'CANCELLED'${returnFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(COALESCE(i.discount_amount,0)+COALESCE(i.subtotal_discount_amount,0)),0) FROM invoices i WHERE i.shop_id=${sid} AND i.status='COMPLETED'${invoiceFilter}`),
    mysqlQuery(`SELECT COALESCE(SUM(COALESCE(p.item_discount_amount,0)+COALESCE(p.subtotal_discount_amount,0)),0) FROM purchases p WHERE p.shop_id=${sid} AND p.status<>'CANCELLED'${purchaseFilter}`)
  ]);
  const effectiveReturns=await effectiveReturnSummaryForPeriod(sid,from,to);
  const totalSales=Number(sales||0),salesReturn=Number(effectiveReturns.salesReturns||0),netSales=totalSales-salesReturn,actualCogs=Math.max(0,Number(cogs||0)-Number(effectiveReturns.returnedCogs||0)),grossPurchases=Math.max(0,Number(purchases||0)),purchaseReturnAmount=Number(effectiveReturns.purchaseReturns||0),netPurchases=Math.max(0,grossPurchases-purchaseReturnAmount),grossProfit=netSales-actualCogs,netProfit=grossProfit+Number(otherIncome||0)-Number(expenses||0);
  return {totalSales,salesReturns:salesReturn,netSales,grossPurchases,purchaseCost:grossPurchases,purchaseReturns:purchaseReturnAmount,netPurchases,totalExpenses:Number(expenses||0),otherIncome:Number(otherIncome||0),cogs:actualCogs,grossProfit,netProfit,discountGiven:Number(salesDiscounts||0),discountReceived:Number(purchaseDiscounts||0)};
}
async function dueSnapshotForShop(sid,type,asOf){
  await ensureExtendedSchema();
  await ensureInventorySchema();
  try{await ensureTransactionEntityIntegrity()}catch(e){console.warn('Due transaction identity repair skipped:',e.message)}
  try{await ensureSupplierIdentityIntegrity()}catch(e){console.warn('Due supplier identity repair skipped:',e.message)}
  const isSale=String(type||'').toLowerCase()==='sale',dateKey=asOf&&/^\d{4}-\d{2}-\d{2}$/.test(String(asOf))?String(asOf):new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
  if(!isSale&&String(type||'').toLowerCase()!=='purchase')throw new Error('Due type must be sale or purchase.');
  const baseOut=await mysqlQuery(isSale
    ?`SELECT i.id,i.invoice_no,i.invoice_date,i.payment_mode,i.grand_total,i.paid_amount,i.balance_amount,COALESCE(c.name,'Walk-in Customer'),COALESCE(c.id,0),COALESCE(c.mobile,'') FROM invoices i LEFT JOIN customers c ON c.id=i.customer_id AND c.shop_id=i.shop_id WHERE i.shop_id=${sid} AND i.status='COMPLETED' AND LOWER(TRIM(i.payment_mode))='credit' AND i.invoice_date<DATE_ADD(${sqlLiteral(dateKey)},INTERVAL 1 DAY) ORDER BY i.invoice_date ASC,i.id ASC`
    :`SELECT p.id,p.order_no,p.purchase_date,p.payment_mode,p.total_amount,p.paid_amount,COALESCE(s.name,''),COALESCE(s.id,0),COALESCE(s.mobile,'') FROM purchases p LEFT JOIN suppliers s ON s.id=(SELECT sx.id FROM suppliers sx WHERE sx.shop_id=p.shop_id AND (sx.id=p.supplier_id OR CAST(sx.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) OR (CAST(p.supplier_id AS UNSIGNED)>0 AND RIGHT(CAST(sx.supplier_id AS CHAR),6)=LPAD(CAST(p.supplier_id AS UNSIGNED),6,'0'))) ORDER BY CASE WHEN CAST(sx.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) THEN 0 WHEN sx.id=p.supplier_id THEN 1 ELSE 2 END,sx.id LIMIT 1) WHERE p.shop_id=${sid} AND p.status<>'CANCELLED' AND LOWER(TRIM(p.payment_mode))='credit' AND p.purchase_date<DATE_ADD(${sqlLiteral(dateKey)},INTERVAL 1 DAY) ORDER BY p.purchase_date ASC,p.id ASC`);
  const rows=baseOut?baseOut.split(/\r?\n/).filter(Boolean):[];
  /* Resolve legacy purchase supplier references at read time as a safety net.
     Some historical purchases contain numeric/public supplier IDs (for example
     63/64) while the current supplier master uses a different canonical id.
     Recover the original supplier name/mobile from the durable app-state purchase
     snapshot when available, then resolve it against the live supplier master.
     This is deliberately server-side so Purchase Dues, Supplier Outstanding and
     payment actions all receive the same canonical party identity. */
  let purchaseSupplierResolver=new Map(),supplierMaster=[];
  if(!isSale){
    try{
      const suppliersOut=await mysqlQuery(`SELECT id,supplier_id,name,mobile FROM suppliers WHERE shop_id=${sid} ORDER BY id`);
      supplierMaster=String(suppliersOut||'').split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');return {id:Number(a[0]||0),publicId:String(a[1]||'').trim(),name:String(a[2]||'').trim(),mobile:String(a[3]||'').trim()}});
      const email=await mysqlQuery(`SELECT email FROM users WHERE id=${Number(identity?.userId||0)} AND shop_id=${sid} LIMIT 1`).catch(()=>null);
      if(email){
        const stateRaw=await mysqlQuery(`SELECT state_value FROM app_state WHERE shop_id=${sid} AND state_key=${sqlLiteral(`pragatiStoreData:${email}`)} LIMIT 1`).catch(()=>null);
        if(stateRaw){
          const state=JSON.parse(stateRaw)||{};
          for(const po of Array.isArray(state.purchases)?state.purchases:[]){
            const orderNo=String(po.orderNo||po.order_no||po.purchaseNo||po.reference||'').trim().toLowerCase();
            const sd=po.supplierDetails||{};
            const name=String(sd.name||po.supplier||po.supplierName||'').trim();
            const mobile=String(sd.mobile||po.mobile||po.supplierMobile||'').trim();
            const publicId=String(sd.supplierId||po.supplierId||'').trim();
            if(orderNo&&(name||mobile||publicId))purchaseSupplierResolver.set(orderNo,{name,mobile,publicId});
          }
        }
      }
    }catch(e){console.warn('Legacy purchase supplier resolver skipped:',e.message)}
  }
  const resolvePurchaseParty=async(a)=>{
    let party=String(a[7]||'').trim(),partyId=Number(a[8]||0),mobile=String(a[9]||'').trim();
    if(isSale||!(/^\d+$/.test(party)||!party)){return {party,partyId,mobile}}
    const ref=String(a[1]||'').trim().toLowerCase(),snap=purchaseSupplierResolver.get(ref)||{};
    const candidates=[];
    if(snap.publicId)candidates.push(...supplierMaster.filter(s=>s.publicId===snap.publicId));
    if(snap.name)candidates.push(...supplierMaster.filter(s=>s.name.toLowerCase()===snap.name.toLowerCase()));
    if(snap.mobile)candidates.push(...supplierMaster.filter(s=>s.mobile.replace(/\D/g,'')===snap.mobile.replace(/\D/g,'')));
    if(!candidates.length&&party){candidates.push(...supplierMaster.filter(s=>String(s.id)===party||s.publicId===party||s.publicId.replace(/\D/g,'')===party));}
    const s=candidates[0];
    if(s){
      party=s.name||party;partyId=s.id;mobile=s.mobile||mobile;
      if(Number(a[0]||0)&&String(a[8]||'')!==String(s.id)){await mysqlQuery(`UPDATE purchases SET supplier_id=${s.id} WHERE id=${Number(a[0])} AND shop_id=${sid}`).catch(()=>{});await mysqlQuery(`UPDATE medicine_batches SET supplier_id=${s.id} WHERE shop_id=${sid} AND purchase_id=${Number(a[0])}`).catch(()=>{});}
    }else if(snap.name){party=snap.name;}
    return {party,partyId,mobile};
  };
  const payOut=await mysqlQuery(`SELECT id,invoice_id,purchase_id,transaction_type,amount,payment_status,notes FROM payment_transactions WHERE shop_id=${sid} AND payment_status='PAID' AND amount>0 AND paid_at<DATE_ADD(${sqlLiteral(dateKey)},INTERVAL 1 DAY) AND (invoice_id IS NOT NULL OR purchase_id IS NOT NULL OR transaction_type IN ('SALE','PURCHASE','DUE_PAYMENT')) ORDER BY id ASC`);
  const payments=payOut?payOut.split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');return {id:Number(a[0]||0),invoiceId:Number(a[1]||0),purchaseId:Number(a[2]||0),transactionType:String(a[3]||''),amount:Number(a[4]||0),notes:String(a[6]||'')}}):[];
  const paidById=new Map(),groupByParty=new Map();
  for(const p of payments){const amount=Math.max(0,Number(p.amount)||0);if(!amount)continue;const linked=isSale?Number(p.invoiceId)>0:Number(p.purchaseId)>0;if(linked){const id=isSale?p.invoiceId:p.purchaseId;paidById.set(id,(paidById.get(id)||0)+amount);continue}const exact=(isSale?p.notes.match(/^SALE(?:_GROUP)? due payment \| (.*?) \|/i):p.notes.match(/^PURCHASE(?:_GROUP)? due payment \| (.*?) \|/i));if(exact&&exact[1]){const ref=String(exact[1]).trim().toLowerCase();if(ref.startsWith('group:'))groupByParty.set(ref.slice(6).trim(),(groupByParty.get(ref.slice(6).trim())||0)+amount);else groupByParty.set(`ref:${ref}`,(groupByParty.get(`ref:${ref}`)||0)+amount)}}
  const returnOut=await mysqlQuery(isSale
    ?`SELECT r.reference_id,r.return_amount,i.invoice_no FROM returns r LEFT JOIN invoices i ON i.id=r.reference_id AND i.shop_id=r.shop_id WHERE r.shop_id=${sid} AND r.return_type='SALE' AND r.return_date<DATE_ADD(${sqlLiteral(dateKey)},INTERVAL 1 DAY)`
    :`SELECT r.reference_id,r.return_amount,p.order_no FROM returns r LEFT JOIN purchases p ON p.id=r.reference_id AND p.shop_id=r.shop_id WHERE r.shop_id=${sid} AND r.return_type='PURCHASE' AND r.return_date<DATE_ADD(${sqlLiteral(dateKey)},INTERVAL 1 DAY)`);
  const returnsById=new Map(),returnsByRef=new Map();
  String(returnOut||'').split(/\r?\n/).filter(Boolean).forEach(line=>{const a=line.split('\t'),id=Number(a[0]||0),amount=Math.max(0,Number(a[1]||0)),ref=String(a[2]||'').trim().toLowerCase();if(id)returnsById.set(id,(returnsById.get(id)||0)+amount);if(ref)returnsByRef.set(ref,(returnsByRef.get(ref)||0)+amount)});
  const records=[];
  for(const line of rows){const a=line.split('\t'),id=Number(a[0]||0),reference=String(a[1]||'').trim(),date=a[2]||'',paymentMode=a[3]||'Credit',total=Math.max(0,Number(a[4]||0));const resolved=await resolvePurchaseParty(a);const party=resolved.party,partyId=resolved.partyId,mobile=resolved.mobile;const transactionPaid=Math.max(0,paidById.get(id)||0),legacyPaid=Math.max(0,Number(a[5]||0)),returned=Math.min(total,Math.max(0,returnsById.get(id)||returnsByRef.get(reference.toLowerCase())||0)),exactLegacyUnlinked=Math.max(0,Number(groupByParty.get(`ref:${reference.toLowerCase()}`)||0));const paid=Math.min(total,transactionPaid+exactLegacyUnlinked),balance=Math.max(0,total-returned-paid);records.push({id,reference,date,paymentMode,party,partyId,mobile,total,paid,legacyPaid,returned,balance,needsReconciliation:legacyPaid>0&&transactionPaid<=0})}
  if(groupByParty.size){const byParty=new Map();for(const r of records){const k=r.party.toLowerCase();if(!byParty.has(k))byParty.set(k,[]);byParty.get(k).push(r)}for(const [party,paid] of groupByParty){if(party.startsWith('ref:'))continue;let left=paid;for(const r of byParty.get(party)||[]){if(left<=0)break;const applied=Math.min(left,r.balance);r.paid+=applied;r.balance=Math.max(0,r.balance-applied);left-=applied}}}
  const financeCreditOut=await mysqlQuery(`SELECT e.id,e.entry_type,e.amount,COALESCE(e.party_name,''),COALESCE(e.party_type,''),COALESCE((SELECT SUM(fs.amount) FROM finance_settlements fs WHERE fs.finance_id=e.id AND fs.shop_id=e.shop_id AND fs.settled_at<DATE_ADD(${sqlLiteral(dateKey)},INTERVAL 1 DAY)),0) FROM expenses_income e WHERE e.shop_id=${sid} AND UPPER(TRIM(e.payment_mode))='CREDIT' AND e.entry_date<=${sqlLiteral(dateKey)} AND ((${isSale?'1':'0'}=1 AND e.entry_type='INCOME' AND (e.party_type='CUSTOMER' OR e.party_type='')) OR (${isSale?'0':'1'}=1 AND e.entry_type='EXPENSE' AND (e.party_type='SUPPLIER' OR e.party_type='')))`);
  for(const line of String(financeCreditOut||'').split(/\r?\n/).filter(Boolean)){const a=line.split('\t'),amount=Math.max(0,Number(a[2]||0)-Number(a[5]||0));if(amount<=0)continue;const typeName=String(a[1]||'').toUpperCase(),party=String(a[3]||'').trim()||'Unknown Party';records.push({id:Number(a[0]||0),reference:`FIN-${a[0]}`,date:dateKey,paymentMode:'Credit',party,total:amount,paid:Number(a[5]||0),legacyPaid:0,returned:0,balance:amount,financeEntry:true,financeType:typeName});}
  const grouped=new Map();for(const r of records){if(r.balance<=0)continue;const k=r.party.toLowerCase()|| (isSale?'walk-in customer':'unknown supplier');if(!grouped.has(k))grouped.set(k,{party:r.party||(isSale?'Walk-in Customer':'Unknown Supplier'),customerId:isSale?r.partyId:0,supplierId:isSale?0:r.partyId,mobile:r.mobile||'',records:[],total:0});const g=grouped.get(k);g.records.push(r);g.total+=r.balance;if(!g.customerId&&isSale&&r.partyId)g.customerId=r.partyId;if(!g.supplierId&&!isSale&&r.partyId)g.supplierId=r.partyId;if(!g.mobile&&r.mobile)g.mobile=r.mobile}
  return {type:isSale?'sale':'purchase',records,groups:[...grouped.values()],total:records.reduce((sum,r)=>sum+r.balance,0),legacyRecords:records.filter(r=>r.needsReconciliation).map(r=>({id:r.id,reference:r.reference,legacyPaid:r.legacyPaid,transactionPaid:r.paid}))};
}
async function stockSnapshotForShop(sid,asOf){
  const todayKey=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
  if(asOf>=todayKey){
    const [stockOut,expiredOut,damageOut,rowsOut]=await Promise.all([
      mysqlQuery(`SELECT COALESCE(SUM(quantity*purchase_rate),0) FROM medicine_batches WHERE shop_id=${sid} AND quantity>0`),
      mysqlQuery(`SELECT COALESCE(SUM(quantity*purchase_rate),0) FROM medicine_batches WHERE shop_id=${sid} AND quantity>0 AND expiry_date IS NOT NULL AND expiry_date<${sqlLiteral(asOf)}`),
      mysqlQuery(`SELECT COALESCE(SUM(d.quantity*COALESCE(NULLIF(b.purchase_rate,0),NULLIF(m.purchase_rate,0),0)),0) FROM damage_stock d JOIN medicine_batches b ON b.id=d.batch_id AND b.shop_id=d.shop_id JOIN medicines m ON m.id=d.medicine_id AND m.shop_id=d.shop_id WHERE d.shop_id=${sid} AND d.damage_date<=${sqlLiteral(asOf)}`),
      mysqlQuery(`SELECT m.name,b.batch_no,b.expiry_date,b.quantity,b.purchase_rate,(b.quantity*b.purchase_rate) FROM medicine_batches b JOIN medicines m ON m.id=b.medicine_id AND m.shop_id=b.shop_id WHERE b.shop_id=${sid} AND b.quantity>0 ORDER BY (b.quantity*b.purchase_rate) DESC LIMIT 20`)
    ]);
    return {stockValue:Number(stockOut||0),expiredStockValue:Number(expiredOut||0),damagedStockValue:Number(damageOut||0),rows:String(rowsOut||'').split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');return {medicineName:a[0]||'Unknown Medicine',batchNo:a[1]||'',expiryDate:a[2]||'',quantity:Number(a[3]||0),purchaseRate:Number(a[4]||0),stockValue:Number(a[5]||0)}}),historical:false,asOf};
  }
  const rowsOut=await mysqlQuery(`SELECT m.name,b.batch_no,b.expiry_date,b.purchase_rate, GREATEST(0,COALESCE(SUM(sm.quantity_in-sm.quantity_out),0)) qty FROM stock_movements sm JOIN medicine_batches b ON b.id=sm.batch_id AND b.shop_id=sm.shop_id JOIN medicines m ON m.id=sm.medicine_id AND m.shop_id=sm.shop_id WHERE sm.shop_id=${sid} AND sm.created_at<DATE_ADD(${sqlLiteral(asOf)},INTERVAL 1 DAY) GROUP BY sm.medicine_id,sm.batch_id,m.name,b.batch_no,b.expiry_date,b.purchase_rate HAVING qty>0 ORDER BY (qty*b.purchase_rate) DESC`);
  const rows=String(rowsOut||'').split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t'),qty=Number(a[4]||0),rate=Number(a[3]||0);return {medicineName:a[0]||'Unknown Medicine',batchNo:a[1]||'',expiryDate:a[2]||'',purchaseRate:rate,quantity:qty,stockValue:qty*rate}});
  const stockValue=rows.reduce((sum,r)=>sum+r.stockValue,0),expiredStockValue=rows.filter(r=>r.expiryDate&&r.expiryDate<=asOf).reduce((sum,r)=>sum+r.stockValue,0);
  const damageOut=await mysqlQuery(`SELECT COALESCE(SUM(d.quantity*COALESCE(NULLIF(b.purchase_rate,0),NULLIF(m.purchase_rate,0),0)),0) FROM damage_stock d JOIN medicine_batches b ON b.id=d.batch_id AND b.shop_id=d.shop_id JOIN medicines m ON m.id=d.medicine_id AND m.shop_id=d.shop_id WHERE d.shop_id=${sid} AND d.damage_date<=${sqlLiteral(asOf)}`);
  return {stockValue,expiredStockValue,damagedStockValue:Number(damageOut||0),rows,historical:true,asOf};
}

async function reportsSnapshotForShop(sid,params){
  await ensureFinanceSchema();
  const range=reportRange(params),current=await reportPeriodFinancials(sid,range.from,range.to),previous=await reportPeriodFinancials(sid,range.previousFrom,range.previousTo);
  const trendKey=range.days===1?`DATE_FORMAT(i.invoice_date,'%Y-%m-%d %H:00:00')`:`DATE(i.invoice_date)`;
  const trendGranularity=range.days===1?'hour':range.days>31?'week':'day';
  const trendExpr=(column,granularity)=>granularity==='hour'?`DATE_FORMAT(${column},'%Y-%m-%d %H:00:00')`:granularity==='week'?`DATE_SUB(DATE(${column}),INTERVAL WEEKDAY(${column}) DAY)`: `DATE(${column})`;
  const reportTrendKey=trendExpr('i.invoice_date',trendGranularity);
  const previousReportTrendKey=trendExpr('i.invoice_date',trendGranularity);
  const startOfReportWeek=key=>{const d=new Date(`${reportDateKey(key)}T00:00:00Z`),day=d.getUTCDay();d.setUTCDate(d.getUTCDate()-(day===0?6:day-1));return d.toISOString().slice(0,10)};
  const returnTrendKey=range.days===1?`DATE_FORMAT(r.return_date,'%Y-%m-%d %H:00:00')`:`DATE(r.return_date)`;
  const purchaseTrendKey=range.days===1?`DATE_FORMAT(p.purchase_date,'%Y-%m-%d %H:00:00')`:`DATE(p.purchase_date)`;
  const purchaseReturnTrendKey=range.days===1?`DATE_FORMAT(r.return_date,'%Y-%m-%d %H:00:00')`:`DATE(r.return_date)`;
  const expenseTrendKey=range.days===1?`DATE_FORMAT(e.entry_date,'%Y-%m-%d %H:00:00')`:`DATE(e.entry_date)`;
  const [paymentOut,creditSalesOut,topOut,salesTrendOut,previousSalesTrendOut,purchaseTrendOut,purchaseReturnTrendOut,expenseTrendOut,stockOut,expiredOut,damageOut,dueReceivable,duePayable,stockSnapshotOut]=await Promise.all([
    mysqlQuery(`SELECT UPPER(REPLACE(TRIM(COALESCE(payment_mode,'')),' ','_')),COALESCE(SUM(amount),0) FROM payment_transactions WHERE shop_id=${sid} AND payment_status='PAID' AND amount>0${reportSqlDateFilter('paid_at',range.from,range.to)} AND (invoice_id IS NOT NULL OR transaction_type='SALE' OR (transaction_type='DUE_PAYMENT' AND purchase_id IS NULL AND UPPER(COALESCE(notes,'')) LIKE 'SALE%')) GROUP BY UPPER(REPLACE(TRIM(COALESCE(payment_mode,'')),' ','_'))`),
    mysqlQuery(`SELECT COALESCE(SUM(i.grand_total),0) FROM invoices i WHERE i.shop_id=${sid} AND i.status='COMPLETED' AND LOWER(TRIM(i.payment_mode))='credit'${reportSqlDateFilter('i.invoice_date',range.from,range.to)}`),
    mysqlQuery(`SELECT COALESCE(ii.medicine_name,m.name,'Unknown Medicine'),COALESCE(SUM(ii.quantity),0),COALESCE(SUM(ii.amount),0) FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id AND i.shop_id=${sid} LEFT JOIN medicines m ON m.id=ii.medicine_id AND m.shop_id=${sid} WHERE i.shop_id=${sid} AND i.status='COMPLETED'${reportSqlDateFilter('i.invoice_date',range.from,range.to)} GROUP BY COALESCE(ii.medicine_id,ii.medicine_name),COALESCE(ii.medicine_name,m.name,'Unknown Medicine') ORDER BY SUM(ii.quantity) DESC,SUM(ii.amount) DESC`),
    mysqlQuery(`SELECT ${reportTrendKey},COALESCE(SUM(i.grand_total),0) FROM invoices i WHERE i.shop_id=${sid} AND i.status='COMPLETED'${reportSqlDateFilter('i.invoice_date',range.from,range.to)} GROUP BY ${reportTrendKey} ORDER BY ${reportTrendKey}`),
    mysqlQuery(`SELECT ${previousReportTrendKey},COALESCE(SUM(i.grand_total),0) FROM invoices i WHERE i.shop_id=${sid} AND i.status='COMPLETED'${reportSqlDateFilter('i.invoice_date',range.previousFrom,range.previousTo)} GROUP BY ${previousReportTrendKey} ORDER BY ${previousReportTrendKey}`),
    mysqlQuery(`SELECT ${purchaseTrendKey},COALESCE(SUM(p.total_amount),0) FROM purchases p WHERE p.shop_id=${sid} AND p.status<>'CANCELLED'${reportSqlDateFilter('p.purchase_date',range.from,range.to)} GROUP BY ${purchaseTrendKey} ORDER BY ${purchaseTrendKey}`),
    mysqlQuery(`SELECT ${purchaseReturnTrendKey},COALESCE(SUM(r.return_amount),0) FROM returns r JOIN purchases p ON p.id=r.reference_id AND p.shop_id=r.shop_id WHERE r.shop_id=${sid} AND r.return_type='PURCHASE' AND p.status<>'CANCELLED'${reportSqlDateFilter('r.return_date',range.from,range.to)} GROUP BY ${purchaseReturnTrendKey} ORDER BY ${purchaseReturnTrendKey}`),
    mysqlQuery(`SELECT ${expenseTrendKey},COALESCE(SUM(CASE WHEN e.entry_type='EXPENSE' THEN e.amount ELSE 0 END),0),COALESCE(SUM(CASE WHEN e.entry_type='INCOME' THEN e.amount ELSE 0 END),0) FROM expenses_income e WHERE e.shop_id=${sid}${reportSqlDateFilter('e.entry_date',range.from,range.to)} GROUP BY ${expenseTrendKey} ORDER BY ${expenseTrendKey}`),
    mysqlQuery(`SELECT COALESCE(SUM(quantity*purchase_rate),0) FROM medicine_batches WHERE shop_id=${sid} AND quantity>0`),
    mysqlQuery(`SELECT COALESCE(SUM(quantity*purchase_rate),0) FROM medicine_batches WHERE shop_id=${sid} AND quantity>0 AND expiry_date IS NOT NULL AND expiry_date<CURDATE()`),
    mysqlQuery(`SELECT COALESCE(SUM(d.quantity*COALESCE(NULLIF(b.purchase_rate,0),NULLIF(m.purchase_rate,0),0)),0) FROM damage_stock d JOIN medicine_batches b ON b.id=d.batch_id AND b.shop_id=d.shop_id JOIN medicines m ON m.id=d.medicine_id AND m.shop_id=d.shop_id WHERE d.shop_id=${sid}`),
    dueSnapshotForShop(sid,'sale',range.to),
    dueSnapshotForShop(sid,'purchase',range.to),
    stockSnapshotForShop(sid,range.to)
  ]);
  const payments={cash:0,upi:0,card:0,credit:Number(creditSalesOut||0),bank:0};String(paymentOut||'').split(/\r?\n/).filter(Boolean).forEach(line=>{const a=line.split('\t'),mode=String(a[0]||'').toUpperCase().replace(/\s+/g,'_'),amount=Number(a[1]||0);if(mode==='CASH')payments.cash+=amount;else if(mode==='UPI')payments.upi+=amount;else if(mode==='CARD')payments.card+=amount;else if(mode==='CREDIT')payments.credit+=amount;else if(['BANK','BANK_TRANSFER','BANKTRANSFER'].includes(mode))payments.bank+=amount});
  const parsePairs=out=>String(out||'').split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');return {date:a[0],value:Number(a[1]||0)}});
  const salesByDate=new Map(parsePairs(salesTrendOut).map(x=>[x.date,x.value])),previousSalesByDate=new Map(parsePairs(previousSalesTrendOut).map(x=>[x.date,x.value])),salesReturnsByDate=await effectiveReturnAmountsByDate(sid,range.from,range.to,'SALE'),purchasesByDate=new Map(parsePairs(purchaseTrendOut).map(x=>[x.date,x.value])),purchaseReturnsByDate=new Map(parsePairs(purchaseReturnTrendOut).map(x=>[x.date,x.value]));
  const expenseByDate=new Map(String(expenseTrendOut||'').split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');return [a[0],{expenses:Number(a[1]||0),income:Number(a[2]||0)}]}));
  const makeTrend=(from,to,map,mapReturns,mapPurchases,mapPurchaseReturns,mapExpenses,granularity)=>{
    const days=Math.max(1,Math.round((Date.parse(`${to}T00:00:00Z`)-Date.parse(`${from}T00:00:00Z`))/86400000)+1),rows=[];
    if(granularity==='hour'){
      for(let hour=0;hour<24;hour++){const date=`${from} ${String(hour).padStart(2,'0')}:00:00`,s=map.get(date)||0,sr=mapReturns.get(date)||0,p=mapPurchases.get(date)||0,pr=mapPurchaseReturns.get(date)||0,e=mapExpenses.get(date)||{expenses:0,income:0};rows.push({date,sales:s,salesReturns:sr,netSales:s-sr,purchases:p,purchaseReturns:pr,netPurchases:p-pr,expenses:e.expenses,otherIncome:e.income,label:`${String(hour).padStart(2,'0')}:00`})}
    }else if(granularity==='week'){
      const weekFrom=startOfReportWeek(from),weekTo=startOfReportWeek(to),weeks=Math.max(1,Math.floor((Date.parse(`${weekTo}T00:00:00Z`)-Date.parse(`${weekFrom}T00:00:00Z`))/604800000)+1);for(let i=0;i<weeks;i++){const date=shiftReportDate(weekFrom,i*7),s=map.get(date)||0,sr=mapReturns.get(date)||0,p=mapPurchases.get(date)||0,pr=mapPurchaseReturns.get(date)||0,e=mapExpenses.get(date)||{expenses:0,income:0};rows.push({date,sales:s,salesReturns:sr,netSales:s-sr,purchases:p,purchaseReturns:pr,netPurchases:p-pr,expenses:e.expenses,otherIncome:e.income,label:date})}
    }else{
      for(let i=0;i<days;i++){const date=shiftReportDate(from,i),s=map.get(date)||0,sr=mapReturns.get(date)||0,p=mapPurchases.get(date)||0,pr=mapPurchaseReturns.get(date)||0,e=mapExpenses.get(date)||{expenses:0,income:0};rows.push({date,sales:s,salesReturns:sr,netSales:s-sr,purchases:p,purchaseReturns:pr,netPurchases:p-pr,expenses:e.expenses,otherIncome:e.income,label:date})}
    }
    return rows;
  };
  const trend=makeTrend(range.from,range.to,salesByDate,salesReturnsByDate,purchasesByDate,purchaseReturnsByDate,expenseByDate,trendGranularity),previousSalesTrend=makeTrend(range.previousFrom,range.previousTo,previousSalesByDate,new Map(),new Map(),new Map(),new Map(),trendGranularity);
  const topSellingMedicines=String(topOut||'').split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');return {medicineName:a[0]||'Unknown Medicine',quantitySold:Number(a[1]||0),salesAmount:Number(a[2]||0)}});
  const paymentPrevious=await mysqlQuery(`SELECT UPPER(REPLACE(TRIM(COALESCE(payment_mode,'')),' ','_')),COALESCE(SUM(amount),0) FROM payment_transactions WHERE shop_id=${sid} AND payment_status='PAID' AND amount>0${reportSqlDateFilter('paid_at',range.previousFrom,range.previousTo)} AND (invoice_id IS NOT NULL OR transaction_type='SALE' OR (transaction_type='DUE_PAYMENT' AND purchase_id IS NULL AND UPPER(COALESCE(notes,'')) LIKE 'SALE%')) GROUP BY UPPER(REPLACE(TRIM(COALESCE(payment_mode,'')),' ','_'))`);
  const previousCreditSales=await mysqlQuery(`SELECT COALESCE(SUM(i.grand_total),0) FROM invoices i WHERE i.shop_id=${sid} AND i.status='COMPLETED' AND LOWER(TRIM(i.payment_mode))='credit'${reportSqlDateFilter('i.invoice_date',range.previousFrom,range.previousTo)}`);
  const prevPayments={cash:0,upi:0,card:0,credit:Number(previousCreditSales||0),bank:0};String(paymentPrevious||'').split(/\r?\n/).filter(Boolean).forEach(line=>{const a=line.split('\t'),mode=String(a[0]||'').toUpperCase().replace(/\s+/g,'_'),amount=Number(a[1]||0);if(mode==='CASH')prevPayments.cash+=amount;else if(mode==='UPI')prevPayments.upi+=amount;else if(mode==='CARD')prevPayments.card+=amount;else if(mode==='CREDIT')prevPayments.credit+=amount;else if(['BANK','BANK_TRANSFER','BANKTRANSFER'].includes(mode))prevPayments.bank+=amount});
  const reportReturnRows=parseFinanceRows(await mysqlQuery(`SELECT r.id,r.return_no,r.return_date,r.return_amount,r.reference_id,COALESCE(i.invoice_no,''),COALESCE(c.name,'Walk-in Customer'),COALESCE(i.grand_total,0) FROM returns r LEFT JOIN invoices i ON i.id=r.reference_id AND i.shop_id=r.shop_id LEFT JOIN customers c ON c.id=i.customer_id AND c.shop_id=r.shop_id WHERE r.shop_id=${sid} AND r.return_type='SALE'${reportSqlDateFilter('r.return_date',range.from,range.to)} ORDER BY r.return_date DESC,r.id DESC`),a=>({id:Number(a[0]),returnNo:a[1]||'',date:a[2]||'',amount:Number(a[3]||0),referenceId:Number(a[4]||0),invoiceNo:a[5]||'',customer:a[6]||'Walk-in Customer',originalAmount:Number(a[7]||0)}));
  const reportReturnByRef=new Map();reportReturnRows.forEach(r=>{const k=Number(r.referenceId||0)||String(r.invoiceNo||'').toLowerCase();reportReturnByRef.set(k,(reportReturnByRef.get(k)||0)+Number(r.amount||0));});
  const effectiveReturnForRefs=await effectiveReturnAmountsByDate(sid,range.from,range.to,'SALE');
  /* Status is based on actual returnable quantity, not duplicate monetary rows.
     If legacy data is genuinely over-returned, mark it for repair instead of
     pretending the dashboard is financially correct. */
  reportReturnRows.forEach(r=>{const k=Number(r.referenceId||0)||String(r.invoiceNo||'').toLowerCase(),rawTotal=Number(reportReturnByRef.get(k)||r.amount||0);r.totalReturned=Math.min(Number(r.originalAmount||0)||rawTotal,rawTotal);r.status=Number(r.originalAmount||0)>0&&rawTotal>Number(r.originalAmount||0)+0.005?'Data Inconsistency':(Number(r.originalAmount||0)>0&&rawTotal>=Number(r.originalAmount||0)-0.005?'Fully Returned':'Partially Returned');});
  const stockSnapshot=stockSnapshotOut;
  return {range:{...range,trendGranularity},summary:{...current},paymentSummary:payments,topSellingMedicines,salesTrend:trend,purchaseTrend:trend.map(x=>({date:x.date,purchases:x.purchases,purchaseReturns:x.purchaseReturns,netPurchases:x.netPurchases})),expenseTrend:trend.map(x=>({date:x.date,expenses:x.expenses,otherIncome:x.otherIncome})),previousPeriod:{from:range.previousFrom,to:range.previousTo,summary:previous,paymentSummary:prevPayments,salesTrend:previousSalesTrend},dueSummary:{receivable:dueReceivable.total,payable:duePayable.total,receivableGroups:dueReceivable.groups,payableGroups:duePayable.groups,asOf:range.to},stock:stockSnapshot,returnStatuses:reportReturnRows,incomeTransactions:parseFinanceRows(await mysqlQuery(`SELECT id,entry_date,category,title,amount,payment_mode,party_name,reference_no FROM expenses_income WHERE shop_id=${sid} AND entry_type='INCOME'${reportSqlDateFilter('entry_date',range.from,range.to)} ORDER BY entry_date DESC,id DESC`),a=>({id:Number(a[0]),date:a[1],category:a[2]||'',description:a[3]||'',amount:Number(a[4]||0),paymentMethod:a[5]||'',partyName:a[6]||'',referenceNo:a[7]||''}))};
}


let entityIdentityIntegrityReady=false;
async function ensureEntityIdentityIntegrity(){
  if(entityIdentityIntegrityReady)return;
  const shops=String(await mysqlQuery(`SELECT id FROM shops ORDER BY id`)||'').split(/\r?\n/).filter(Boolean).map(Number).filter(Boolean);
  for(const sid of shops){
    await mysqlQuery(`INSERT INTO shop_settings (shop_id) VALUES (${sid}) ON DUPLICATE KEY UPDATE shop_id=shop_id`);
    for(const cfg of [
      {type:'customers',table:'customers',idCol:'customer_id',prefixCol:'customer_id_prefix',nextCol:'customer_id_next_number',startCol:'customer_id_start_number'},
      {type:'suppliers',table:'suppliers',idCol:'supplier_id',prefixCol:'supplier_id_prefix',nextCol:'supplier_id_next_number',startCol:'supplier_id_start_number'}
    ]){
      const row=await mysqlQuery(`SELECT ${cfg.prefixCol},${cfg.nextCol},${cfg.startCol} FROM shop_settings WHERE shop_id=${sid} LIMIT 1`);
      let [prefix,next,start]=String(row||'').split('\t');
      prefix=(prefix|| (cfg.type==='customers'?'PM':'SUP')).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)||(cfg.type==='customers'?'PM':'SUP');
      next=Math.max(Number(next)||1,Number(start)||1);
      const allocate=async()=>{
        while(next<=999999){
          const candidate=prefix+String(next).padStart(6,'0');
          const used=await mysqlQuery(`SELECT id FROM ${cfg.table} WHERE shop_id=${sid} AND ${cfg.idCol}=${sqlLiteral(candidate)} LIMIT 1`);
          if(!used){await mysqlQuery(`UPDATE shop_settings SET ${cfg.nextCol}=${next+1} WHERE shop_id=${sid}`);return candidate}
          next++;
        }
        throw new Error(`${cfg.type==='customers'?'Customer':'Supplier'} ID sequence limit reached.`);
      };
      const rows=await mysqlQuery(`SELECT id,COALESCE(${cfg.idCol},'') FROM ${cfg.table} WHERE shop_id=${sid} ORDER BY id`);
      const seen=new Set();
      for(const line of String(rows||'').split(/\r?\n/).filter(Boolean)){
        const [dbIdRaw,idRaw]=line.split('\t'),dbId=Number(dbIdRaw),id=String(idRaw||'').trim();if(!dbId)continue;
        const valid=new RegExp('^'+prefix.replace(/[.*+?^${}()|[\\]\\\\]/g,'\\\\$&')+'[0-9]{6}$').test(id);
        if(valid&&!seen.has(id)){seen.add(id);continue}
        const newId=await allocate();
        await mysqlQuery(`UPDATE ${cfg.table} SET ${cfg.idCol}=${sqlLiteral(newId)} WHERE id=${dbId} AND shop_id=${sid}`);
        seen.add(newId);
      }
      const maxOut=await mysqlQuery(`SELECT COALESCE(MAX(CAST(SUBSTRING(${cfg.idCol},${prefix.length+1}) AS UNSIGNED)),0) FROM ${cfg.table} WHERE shop_id=${sid} AND ${cfg.idCol} REGEXP ${sqlLiteral('^'+prefix+'[0-9]{6}$')}`);
      const maxNum=Number(maxOut||0);if(maxNum+1>next)await mysqlQuery(`UPDATE shop_settings SET ${cfg.nextCol}=${maxNum+1} WHERE shop_id=${sid}`);
      const indexName=cfg.type==='customers'?'uq_customer_public_id':'uq_supplier_public_id';
      const indexExists=await mysqlQuery(`SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name=${sqlLiteral(cfg.table)} AND index_name=${sqlLiteral(indexName)}`);
      if(Number(indexExists)===0){try{await mysqlQuery(`ALTER TABLE ${cfg.table} ADD UNIQUE KEY ${indexName} (shop_id,${cfg.idCol})`)}catch(e){console.warn(`${cfg.table} public ID unique index skipped:`,e.message)}}
    }
  }
  entityIdentityIntegrityReady=true;
}

let transactionEntityIntegrityReady=false;
async function ensureTransactionEntityIntegrity(){
  if(transactionEntityIntegrityReady)return;
  try{
    const shops=String(await mysqlQuery(`SELECT id FROM shops ORDER BY id`)||'').split(/\r?\n/).filter(Boolean).map(Number).filter(Boolean);
    for(const sid of shops){
      /* Older builds occasionally stored the public Customer/Supplier number in the
         transaction FK instead of the real table primary key. Repair only rows whose
         FK does not resolve, so valid historical links are never changed. */
      await mysqlQuery(`UPDATE invoices i JOIN customers c ON c.shop_id=i.shop_id AND (CAST(i.customer_id AS CHAR)=c.customer_id OR (CAST(i.customer_id AS UNSIGNED)>0 AND RIGHT(c.customer_id,6)=LPAD(CAST(i.customer_id AS UNSIGNED),6,'0'))) SET i.customer_id=c.id WHERE i.shop_id=${sid} AND i.customer_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM customers c2 WHERE c2.id=i.customer_id AND c2.shop_id=i.shop_id)`).catch(()=>{});
      /* Canonical supplier FK repair: supplier_id on transactions is ALWAYS the
         suppliers.id primary key. Legacy rows may contain the public Supplier ID
         (for example VMSSU000063) or only its numeric suffix (63). Do not keep a
         coincidentally-valid numeric FK when the public ID resolves to a different
         supplier; that is the exact source of mismatched Purchase Dues. Use JOINs
         rather than a target-table subquery so this remains valid on MySQL 8. */
      await mysqlQuery(`UPDATE purchases p JOIN suppliers s ON s.shop_id=p.shop_id AND CAST(p.supplier_id AS CHAR)=CAST(s.supplier_id AS CHAR) SET p.supplier_id=s.id WHERE p.shop_id=${sid} AND p.supplier_id IS NOT NULL AND p.supplier_id<>s.id`).catch(()=>{});
      await mysqlQuery(`UPDATE purchases p JOIN suppliers s ON s.shop_id=p.shop_id AND CAST(p.supplier_id AS UNSIGNED)>0 AND RIGHT(CAST(s.supplier_id AS CHAR),6)=LPAD(CAST(p.supplier_id AS UNSIGNED),6,'0') SET p.supplier_id=s.id WHERE p.shop_id=${sid} AND p.supplier_id IS NOT NULL AND p.supplier_id<>s.id AND NOT EXISTS (SELECT 1 FROM suppliers sx WHERE sx.shop_id=p.shop_id AND CAST(p.supplier_id AS CHAR)=CAST(sx.supplier_id AS CHAR))`).catch(()=>{});
      await mysqlQuery(`UPDATE medicine_batches b JOIN suppliers s ON s.shop_id=b.shop_id AND CAST(b.supplier_id AS CHAR)=CAST(s.supplier_id AS CHAR) SET b.supplier_id=s.id WHERE b.shop_id=${sid} AND b.supplier_id IS NOT NULL AND b.supplier_id<>s.id`).catch(()=>{});
      await mysqlQuery(`UPDATE medicine_batches b JOIN suppliers s ON s.shop_id=b.shop_id AND CAST(b.supplier_id AS UNSIGNED)>0 AND RIGHT(CAST(s.supplier_id AS CHAR),6)=LPAD(CAST(b.supplier_id AS UNSIGNED),6,'0') SET b.supplier_id=s.id WHERE b.shop_id=${sid} AND b.supplier_id IS NOT NULL AND b.supplier_id<>s.id AND NOT EXISTS (SELECT 1 FROM suppliers sx WHERE sx.shop_id=b.shop_id AND CAST(b.supplier_id AS CHAR)=CAST(sx.supplier_id AS CHAR))`).catch(()=>{});
    }
  }finally{transactionEntityIntegrityReady=true}
}

let supplierIdentityIntegrityReady=false;
async function ensureSupplierIdentityIntegrity(){
  if(supplierIdentityIntegrityReady)return;
  const groups=await mysqlQuery(`SELECT shop_id,LOWER(TRIM(name)),LOWER(TRIM(COALESCE(mobile,''))),COUNT(*)
    FROM suppliers GROUP BY shop_id,LOWER(TRIM(name)),LOWER(TRIM(COALESCE(mobile,''))) HAVING COUNT(*)>1`);
  for(const line of String(groups||'').split(/\r?\n/).filter(Boolean)){
    const [shopId,name,mobile]=line.split('\t');
    const rows=await mysqlQuery(`SELECT id,supplier_id FROM suppliers WHERE shop_id=${Number(shopId)} AND LOWER(TRIM(name))=${sqlLiteral(name)} AND LOWER(TRIM(COALESCE(mobile,'')))=${sqlLiteral(mobile)} ORDER BY id ASC`);
    const parsed=String(rows||'').split(/\r?\n/).filter(Boolean).map(x=>x.split('\t'));
    if(parsed.length<2)continue;
    const keeper=Number(parsed[0][0]);
    let keeperSupplierId=String(parsed[0][1]||'').trim();
    if(!keeperSupplierId){
      const donor=parsed.find(x=>String(x[1]||'').trim());
      if(donor){keeperSupplierId=String(donor[1]).trim();await mysqlQuery(`UPDATE suppliers SET supplier_id=${sqlLiteral(keeperSupplierId)} WHERE id=${keeper} AND shop_id=${Number(shopId)}`)}
    }
    for(const row of parsed.slice(1)){
      const duplicateId=Number(row[0]);
      if(!duplicateId||duplicateId===keeper)continue;
      await mysqlQuery(`UPDATE purchases SET supplier_id=${keeper} WHERE shop_id=${Number(shopId)} AND supplier_id=${duplicateId}`);
      await mysqlQuery(`UPDATE medicine_batches SET supplier_id=${keeper} WHERE shop_id=${Number(shopId)} AND supplier_id=${duplicateId}`);
      await mysqlQuery(`UPDATE medicines SET default_supplier_id=${keeper} WHERE shop_id=${Number(shopId)} AND default_supplier_id=${duplicateId}`);
      await mysqlQuery(`UPDATE expenses_income SET party_id=${keeper} WHERE shop_id=${Number(shopId)} AND UPPER(COALESCE(party_type,''))='SUPPLIER' AND party_id=${duplicateId}`);
      await mysqlQuery(`DELETE FROM suppliers WHERE id=${duplicateId} AND shop_id=${Number(shopId)}`);
    }
  }
  const shops=await mysqlQuery(`SELECT id FROM shops ORDER BY id`);
  for(const shopLine of String(shops||'').split(/\r?\n/).filter(Boolean)){
    const sid=Number(shopLine);if(!sid)continue;
    await mysqlQuery(`INSERT INTO shop_settings (shop_id) VALUES (${sid}) ON DUPLICATE KEY UPDATE shop_id=shop_id`);
    const row=await mysqlQuery(`SELECT supplier_id_prefix,supplier_id_start_number,supplier_id_next_number FROM shop_settings WHERE shop_id=${sid} LIMIT 1`);
    const [prefixRaw,startRaw,nextRaw]=String(row||'').split('\t');
    const prefix=(String(prefixRaw||'SUP').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)||'SUP');
    const start=Math.max(1,Number(startRaw)||1), current=Math.max(start,Number(nextRaw)||start);
    const maxOut=await mysqlQuery(`SELECT COALESCE(MAX(CAST(SUBSTRING(supplier_id,${prefix.length+1}) AS UNSIGNED)),0)
      FROM suppliers WHERE shop_id=${sid} AND supplier_id REGEXP ${sqlLiteral('^'+prefix+'[0-9]{6}$')}`);
    const maxDeletedOut=await mysqlQuery(`SELECT COALESCE(MAX(CAST(SUBSTRING(JSON_UNQUOTE(JSON_EXTRACT(record_snapshot,'$.supplierId')),${prefix.length+1}) AS UNSIGNED)),0)
      FROM deleted_records WHERE shop_id=${sid} AND entity_type='SUPPLIER' AND JSON_UNQUOTE(JSON_EXTRACT(record_snapshot,'$.supplierId')) REGEXP ${sqlLiteral('^'+prefix+'[0-9]{6}$')}`).catch(()=>0);
    const maxNum=Math.max(Number(maxOut||0),Number(maxDeletedOut||0));
    const next=Math.max(current,maxNum+1,start);
    if(next!==Number(nextRaw||0))await mysqlQuery(`UPDATE shop_settings SET supplier_id_next_number=${next} WHERE shop_id=${sid}`);
  }
  supplierIdentityIntegrityReady=true;
}

async function nextEntityId(type,shopId){
  await ensureExtendedSchema();
  const sid=Number(shopId),isCustomer=type==='customers', prefixCol=isCustomer?'customer_id_prefix':'supplier_id_prefix', nextCol=isCustomer?'customer_id_next_number':'supplier_id_next_number', startCol=isCustomer?'customer_id_start_number':'supplier_id_start_number', idCol=isCustomer?'customer_id':'supplier_id';
  const lockName=`msms_${isCustomer?'customer':'supplier'}_id_allocator_${sid}`;
  const got=await mysqlQuery(`SELECT GET_LOCK(${sqlLiteral(lockName)},10)`);
  if(String(got).trim()!=='1')throw new Error('Could not allocate a unique entity ID right now.');
  try{
    await mysqlQuery(`INSERT INTO shop_settings (shop_id) VALUES (${sid}) ON DUPLICATE KEY UPDATE shop_id=shop_id`);
    const row=await mysqlQuery(`SELECT ${prefixCol},${nextCol},${startCol} FROM shop_settings WHERE shop_id=${sid} LIMIT 1`);
    let [prefix,next,start]=String(row||'').split('\t');prefix=(prefix|| (isCustomer?'PM':'SUP')).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)||(isCustomer?'PM':'SUP');next=Math.max(Number(next)||1,Number(start)||1);
    while(next<=999999){const candidate=prefix+String(next).padStart(6,'0');const exists=await mysqlQuery(`SELECT id FROM ${isCustomer?'customers':'suppliers'} WHERE shop_id=${sid} AND ${idCol}=${sqlLiteral(candidate)} LIMIT 1`);if(!exists){await mysqlQuery(`UPDATE shop_settings SET ${nextCol}=${next+1} WHERE shop_id=${sid}`);return candidate}next++}
    throw new Error(`${isCustomer?'Customer':'Supplier'} ID sequence limit reached.`);
  }finally{try{await mysqlQuery(`SELECT RELEASE_LOCK(${sqlLiteral(lockName)})`)}catch{}}
}

let sessionMetaReady=false;
async function ensureSessionMetaTable(){
  if(sessionMetaReady)return;
  await mysqlQuery(`CREATE TABLE IF NOT EXISTS auth_session_meta (
    session_id BIGINT UNSIGNED PRIMARY KEY,
    ip_address VARCHAR(64) NOT NULL,
    browser VARCHAR(80) NOT NULL,
    device VARCHAR(80) NOT NULL,
    operating_system VARCHAR(80) NOT NULL,
    timezone VARCHAR(80) NULL,
    last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_session_meta_session FOREIGN KEY (session_id) REFERENCES auth_sessions(id) ON DELETE CASCADE
  )`);
  await mysqlQuery(`CREATE TABLE IF NOT EXISTS auth_session_history (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    session_id BIGINT UNSIGNED NULL,
    started_at DATETIME NOT NULL,
    ended_at DATETIME NULL,
    end_reason VARCHAR(40) NULL,
    ip_address VARCHAR(64) NOT NULL,
    browser VARCHAR(80) NOT NULL,
    device VARCHAR(80) NOT NULL,
    operating_system VARCHAR(80) NOT NULL,
    timezone VARCHAR(80) NULL,
    INDEX ix_session_history_user (user_id,started_at),
    CONSTRAINT fk_session_history_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`);
  sessionMetaReady=true;
}
async function archiveSession(userId,sessionId,reason){
  try{
    await ensureSessionMetaTable();
    const rows=await mysqlQuery(`SELECT s.created_at,COALESCE(m.ip_address,'Unknown'),COALESCE(m.browser,'Unknown browser'),COALESCE(m.device,'Unknown device'),COALESCE(m.operating_system,'Unknown OS'),COALESCE(m.timezone,'') FROM auth_sessions s LEFT JOIN auth_session_meta m ON m.session_id=s.id WHERE s.id=${Number(sessionId)} AND s.user_id=${Number(userId)} LIMIT 1`);
    if(rows){
      const [startedAt,ip,browser,device,os,timezone]=rows.split('\t');
      await mysqlQuery(`INSERT INTO auth_session_history (user_id,session_id,started_at,ended_at,end_reason,ip_address,browser,device,operating_system,timezone) VALUES (${Number(userId)},${Number(sessionId)},${sqlLiteral(startedAt)},NOW(),${sqlLiteral(reason||'logout')},${sqlLiteral(ip)},${sqlLiteral(browser)},${sqlLiteral(device)},${sqlLiteral(os)},${sqlLiteral(timezone)})`);
    }
  }catch(error){console.warn('Session history unavailable:',error.message)}
}
async function createSession(userId,request){
  const token=crypto.randomBytes(48).toString('base64url'),hash=crypto.createHash('sha256').update(token).digest('hex'),expiresAt=new Date(Date.now()+sessionLifetimeMs).toISOString().slice(0,19).replace('T',' ');
  // Keep INSERT + LAST_INSERT_ID on the same MySQL connection. Calling
  // LAST_INSERT_ID() through a pool in a separate query can read another
  // connection's session state and produce a stale/nonexistent auth_session id,
  // which then violates fk_session_meta_session.
  const pool=await mysqlPool();
  const connection=await pool.getConnection();
  let sessionId=0;
  try{
    const [results]=await connection.query(`INSERT INTO auth_sessions (user_id,token_hash,expires_at) VALUES (${Number(userId)},${sqlLiteral(hash)},${sqlLiteral(expiresAt)}); SELECT LAST_INSERT_ID() AS id`);
    // mysql2 + multipleStatements returns one result per statement. The
    // INSERT result is a ResultSetHeader and the following SELECT result is
    // the nested row array. Read the LAST_INSERT_ID from that SELECT result.
    const selectRows=Array.isArray(results)?results.findLast?.(x=>Array.isArray(x))||results[results.length-1]:results;
    const row=Array.isArray(selectRows)?selectRows[0]:selectRows;
    sessionId=Number(row&&row.id||0);
  }finally{
    connection.release();
  }
  if(!sessionId)throw new Error('Session could not be created.');
  try{
    await ensureSessionMetaTable();
    const meta=sessionClientMeta(request);
    await mysqlQuery(`INSERT INTO auth_session_meta (session_id,ip_address,browser,device,operating_system,last_seen_at) VALUES (${sessionId},${sqlLiteral(meta.ip)},${sqlLiteral(meta.browser)},${sqlLiteral(meta.device)},${sqlLiteral(meta.os)},NOW()) ON DUPLICATE KEY UPDATE ip_address=VALUES(ip_address),browser=VALUES(browser),device=VALUES(device),operating_system=VALUES(operating_system),last_seen_at=NOW()`);
  }catch(error){console.warn('Session metadata table unavailable:',error.message)}
  return token;
}

async function sendOtpEmail(email,code,purpose){
  if(emailOtpDebug)return;
  if(!resendKey||!emailFrom)throw new Error('Email service is not configured. Add RESEND_API_KEY and EMAIL_FROM to .env.');
  const result=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${resendKey}`,'Content-Type':'application/json'},body:JSON.stringify({from:emailFrom,to:[email],subject:`Medical Store Management System - ${purpose} code`,html:`<p>Your ${purpose} code is <strong style="font-size:22px">${code}</strong>.</p><p>This code expires in 10 minutes. Do not share it with anyone.</p>`})});
  if(!result.ok){const data=await result.json();throw new Error(data.message||'Could not send verification email')}
}

function send(response,status,data){response.writeHead(status,{'Content-Type':'application/json'});response.end(JSON.stringify(data))}
function readJson(request){return new Promise((resolve,reject)=>{let body='';request.on('data',chunk=>body+=chunk);request.on('end',()=>{try{resolve(JSON.parse(body||'{}'))}catch{reject(new Error('Invalid JSON'))}})})}
async function razorpay(pathname,body){
  const auth=Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const result=await fetch(`https://api.razorpay.com/v1${pathname}`,{method:'POST',headers:{Authorization:`Basic ${auth}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await result.json();if(!result.ok)throw new Error(data.error?.description||'Razorpay order creation failed');return data;
}


async function permanentlyRemoveAccount(userId){
  const id=Number(userId);if(!Number.isSafeInteger(id)||id<=0)throw new Error('Invalid account identity.');
  const shop=await mysqlQuery(`SELECT shop_id FROM users WHERE id=${id} LIMIT 1`);if(!shop)return false;
  try{
    await mysqlQuery(`START TRANSACTION; DELETE FROM auth_session_meta WHERE session_id IN (SELECT id FROM auth_sessions WHERE user_id=${id}); DELETE FROM auth_sessions WHERE user_id=${id}; DELETE FROM pharmacy_qualifications WHERE user_id=${id}; DELETE FROM users WHERE id=${id} LIMIT 1; COMMIT`);
    return true;
  }catch(error){
    try{await mysqlQuery('ROLLBACK')}catch{}
    // Business records must never be lost merely because a historical FK points at the user.
    // If hard deletion is blocked, permanently remove authentication/PII while preserving the shop's business records.
    const stamp=Date.now();
    await mysqlQuery(`UPDATE users SET name='Deleted Account',email=${sqlLiteral(`deleted-${id}-${stamp}@invalid.local`)},username=${sqlLiteral(`deleted-${id}-${stamp}`)},mobile='',password_hash=${sqlLiteral(passwordHash(`Deleted!${id}Aa${stamp}`))},profile_photo_url=NULL,security_question=NULL,security_answer_hash=NULL,security_question_2=NULL,security_answer_hash_2=NULL,active=0,account_status='DELETED',deletion_scheduled_at=NULL,deletion_requested_at=NULL,deactivated_at=NOW() WHERE id=${id} LIMIT 1`);
    await mysqlQuery(`DELETE FROM auth_sessions WHERE user_id=${id}`);
    return false;
  }
}
async function cleanupExpiredAccounts(){
  // Account cleanup must never block or alter application startup/UI.
  // The MySQL CLI helper returns text, so cleanup normalizes the result before iterating.
  try{
    // Only run when the account lifecycle columns are available. This keeps older
    // databases compatible and avoids a startup failure before migrations finish.
    const schemaReady=await mysqlQuery(`SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name IN ('account_status','deletion_scheduled_at')`);
    if(Number(schemaReady||0)<2)return;

    const raw=await mysqlQuery(`SELECT id FROM users WHERE COALESCE(account_status,'ACTIVE')='PENDING_DELETION' AND deletion_scheduled_at IS NOT NULL AND deletion_scheduled_at<=NOW() LIMIT 100`);
    const ids=String(raw||'')
      .split(/\r?\n/)
      .map(v=>Number(String(v).trim()))
      .filter(v=>Number.isSafeInteger(v)&&v>0);

    for(const id of ids){
      try{await permanentlyRemoveAccount(id)}
      catch(error){console.error(`Expired account cleanup failed for user ${id}:`,error.message)}
    }
  }catch(error){
    // Cleanup is maintenance-only. Never let a cleanup/schema/database issue
    // prevent the web server from starting or change the application's UI.
    // Deliberately avoid the old misleading '.for is not iterable' warning.
  }
}


const server=http.createServer(async(request,response)=>{
  const url=new URL(request.url,'http://localhost');
  try{
    const unauthenticated=['/api/database-health','/api/auth/register','/api/auth/login','/api/auth/session-status','/api/auth/me','/api/auth/reset-password','/api/auth/recovery-question','/api/auth/reset-with-security-answer','/api/email-otp/send','/api/email-otp/verify','/api/phone-otp/send','/api/phone-otp/verify','/api/auth/local-identity'];
    const identity=url.pathname.startsWith('/api/')&&!unauthenticated.includes(url.pathname)?await authenticate(request):null;
    if(authenticationRequired&&url.pathname.startsWith('/api/')&&!unauthenticated.includes(url.pathname)&&!identity)return send(response,401,{error:'Please sign in to continue.'});
    const shopScope=identity?.shopId||Number(env('SHOP_ID')||1);
    const currentRole=String(identity?.role||'').trim().toUpperCase();
    const isAdminRole=['ADMIN','OWNER'].includes(currentRole);
    const modulePermissionForPath=(pathname)=>{
      if(/^\/api\/(sales|invoices|payments|invoice-payment)/.test(pathname))return 'Sales & Billing';
      if(/^\/api\/purchase-dues/.test(pathname))return 'Purchase Dues';
      if(/^\/api\/purchases/.test(pathname))return 'Purchases';
      if(/^\/api\/returns/.test(pathname))return 'Returns';
      if(/^\/api\/(medicines|medicine)/.test(pathname))return 'Medicines';
      if(/^\/api\/inventory/.test(pathname))return 'Inventory';
      if(/^\/api\/customers/.test(pathname))return 'Customers';
      if(/^\/api\/suppliers/.test(pathname))return 'Suppliers';
      if(/^\/api\/finance/.test(pathname))return 'Expenses & Income';
      if(/^\/api\/sales-dues/.test(pathname))return 'Sales Dues';
      if(/^\/api\/reports/.test(pathname))return 'Reports';
      if(/^\/api\/staff/.test(pathname))return 'Staff & Users';
      return null;
    };
    const requireModulePermission=async()=>{
      if(!identity)return false;
      if(isAdminRole)return true;
      const module=modulePermissionForPath(url.pathname);
      if(!module)return true;
      try{
        const raw=await mysqlQuery(`SELECT COALESCE(permissions_json,'[]') FROM users WHERE id=${Number(identity.userId)} AND shop_id=${Number(identity.shopId)} AND active=1 LIMIT 1`);
        let permissions=[];try{permissions=JSON.parse(String(raw||'[]'));}catch{}
        if(!Array.isArray(permissions))permissions=[];
        if(permissions.includes(module))return true;
      }catch{}
      send(response,403,{error:`You do not have permission to access ${module}.`});return false;
    };
    const requireAdminRole=()=>{
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      if(!isAdminRole){
        send(response,403,{error:'You do not have permission to perform this action.'});
        return false;
      }
      return true;
    };
    if(identity && url.pathname.startsWith('/api/') && !['/api/notifications','/api/notifications/read','/api/reminder-template'].includes(url.pathname)){
      if(!(await requireModulePermission()))return;
    }

    /* ------------------------------------------------------------------
       AUTHORITATIVE DATA-SAFETY OVERRIDES
       These handlers are deliberately placed before the legacy handlers below.
       They keep the existing UI/API contracts but make delete/restore atomic,
       preserve stock deltas, restore entity relationships, and keep uploads
       and due payments database-authoritative.
       ------------------------------------------------------------------ */
    const overrideShop=identity?Number(identity.shopId):(financeLiveTestMode?Number(env('SHOP_ID')||0):0);
    const overrideUser=identity?Number(identity.userId):0;
    const parseLines=(out)=>String(out||'').split(/\r?\n/).filter(Boolean);
    const num=v=>Number.isFinite(Number(v))?Number(v):0;
     const moneyCents=v=>{
       const s=String(v??'').trim();
       if(!/^\d+(?:\.\d{1,2})?$/.test(s))throw new Error('Amount must be a valid currency value.');
       const [whole,frac='']=s.split('.');
       const cents=BigInt(whole)*100n+BigInt((frac+'00').slice(0,2));
       if(cents<0n)throw new Error('Amount must not be negative.');
       return cents;
     };
     const centsSql=c=>{const v=BigInt(c);return `${v/100n}.${String(v%100n).padStart(2,'0')}`;};
     const configuredDueModes=new Set(['CASH','UPI','CARD','CREDIT','BANK']);
    async function setBatchLocationTotal(shopId,batchId,target){
      target=Math.max(0,Number(target)||0);
      const out=await mysqlQuery(`SELECT id,quantity FROM medicine_batch_locations WHERE shop_id=${shopId} AND batch_id=${batchId} ORDER BY quantity DESC,id`);
      const rows=parseLines(out).map(x=>{const a=x.split('\t');return {id:Number(a[0]),quantity:Math.max(0,Number(a[1]||0))}});
      if(!rows.length){
        const loc=Number(await mysqlQuery(`SELECT id FROM stock_locations WHERE shop_id=${shopId} AND active=1 ORDER BY CASE WHEN name='Main Store' THEN 0 ELSE 1 END,id LIMIT 1`)||0);
        if(loc){const med=await mysqlQuery(`SELECT medicine_id FROM medicine_batches WHERE id=${batchId} AND shop_id=${shopId} LIMIT 1`);if(med)await mysqlQuery(`INSERT INTO medicine_batch_locations (shop_id,medicine_id,batch_id,location_id,quantity) VALUES (${shopId},${Number(med)},${batchId},${loc},${target}) ON DUPLICATE KEY UPDATE quantity=VALUES(quantity)`) }
        return;
      }
      let sum=rows.reduce((a,r)=>a+r.quantity,0),diff=target-sum;
      if(Math.abs(diff)<1e-9)return;
      if(diff>0){await mysqlQuery(`UPDATE medicine_batch_locations SET quantity=quantity+${diff} WHERE id=${rows[0].id} AND shop_id=${shopId}`);return;}
      let need=-diff;
      for(const r of rows){if(need<=0)break;const take=Math.min(r.quantity,need);if(take>0){await mysqlQuery(`UPDATE medicine_batch_locations SET quantity=quantity-${take} WHERE id=${r.id} AND shop_id=${shopId}`);need-=take}}
    }
    async function refreshMedicineTotal(shopId,medicineId){
      await mysqlQuery(`UPDATE medicines m SET m.quantity=(SELECT COALESCE(SUM(quantity),0) FROM medicine_batches WHERE shop_id=${shopId} AND medicine_id=${medicineId}) WHERE m.shop_id=${shopId} AND m.id=${medicineId}`);
    }
    async function captureBatchEffects(shopId,items,type){
      const effects=[];
      for(const item of items||[]){
        const mid=Number(item.medicineId||0),qty=Math.max(0,Number(item.quantity||0));
        if(!mid||!qty)continue;
        const bid=Number(await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${shopId} AND medicine_id=${mid} AND LOWER(TRIM(batch_no))=LOWER(TRIM(${sqlLiteral(item.batchNo||'')})) ORDER BY id DESC LIMIT 1`)||0);
        if(!bid)continue;
        const before=Number(await mysqlQuery(`SELECT quantity FROM medicine_batches WHERE id=${bid} AND shop_id=${shopId} LIMIT 1`)||0);
        const after=type==='INVOICE'?before+qty:Math.max(0,before-qty);
        effects.push({batchId:bid,medicineId:mid,quantity:qty,before,after});
      }
      return effects;
    }
    async function applyRestoreEffects(shopId,effects){
      for(const e of Array.isArray(effects)?effects:[]){
        const bid=Number(e.batchId||0),mid=Number(e.medicineId||0);if(!bid||!mid)continue;
        const current=Number(await mysqlQuery(`SELECT quantity FROM medicine_batches WHERE id=${bid} AND shop_id=${shopId} AND medicine_id=${mid} LIMIT 1`)||0);
        const delta=Number(e.before||0)-Number(e.after||0);
        const next=Math.max(0,current+delta);
        await mysqlQuery(`UPDATE medicine_batches SET quantity=${next} WHERE id=${bid} AND shop_id=${shopId} AND medicine_id=${mid}`);
        await setBatchLocationTotal(shopId,bid,next);
        await refreshMedicineTotal(shopId,mid);
      }
    }
    async function applyReturnDeleteEffects(shopId,items,type){
      const effects=[];
      for(const item of items||[]){
        const mid=Number(item.medicineId||0),qty=Math.max(0,Number(item.quantity||0));if(!mid||!qty)continue;
        const bid=Number(await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${shopId} AND medicine_id=${mid} AND LOWER(TRIM(batch_no))=LOWER(TRIM(${sqlLiteral(item.batchNo||'')})) ORDER BY id DESC LIMIT 1`)||0);if(!bid)continue;
        const before=Number(await mysqlQuery(`SELECT quantity FROM medicine_batches WHERE id=${bid} AND shop_id=${shopId} LIMIT 1`)||0);
        const after=type==='SALE'?Math.max(0,before-qty):before+qty;
        effects.push({batchId:bid,medicineId:mid,quantity:qty,before,after});
      }
      return effects;
    }

    if(overrideShop && request.method==='DELETE' && /^\/api\/inventory\/medicines\/\d+$/.test(url.pathname)){
      await ensureInventorySchema();
      const sid=overrideShop,id=Number(url.pathname.split('/').pop());
      const out=await mysqlQuery(`SELECT JSON_OBJECT('id',m.id,'shopId',m.shop_id,'categoryId',m.category_id,'name',m.name,'unit',m.unit,'packagingSize',COALESCE(m.packaging_size,''),'packagingUnit',COALESCE(m.packaging_unit,''),'quantity',m.quantity,'reorderLevel',m.reorder_level,'purchaseRate',m.purchase_rate,'mrp',m.mrp,'sellingRate',m.selling_rate,'gstPercent',m.gst_percent,'active',m.active,'genericName',COALESCE(m.generic_name,''),'brandName',COALESCE(m.brand_name,''),'medicineCode',COALESCE(m.medicine_code,''),'medicineType',COALESCE(m.medicine_type,''),'strength',COALESCE(m.strength,''),'manufacturer',COALESCE(m.manufacturer,''),'barcode',COALESCE(m.barcode,''),'hsnCode',COALESCE(m.hsn_code,''),'prescriptionRequired',COALESCE(m.prescription_required,0),'storageCondition',COALESCE(m.storage_condition,''),'defaultSupplierId',m.default_supplier_id,'description',COALESCE(m.description,'')) FROM medicines m WHERE m.id=${id} AND m.shop_id=${sid} LIMIT 1`);
      if(!out)return send(response,404,{error:'Medicine not found.'});
      const medicine=JSON.parse(out),bout=await mysqlQuery(`SELECT JSON_ARRAYAGG(JSON_OBJECT('id',b.id,'medicineId',b.medicine_id,'batchNo',b.batch_no,'mfgDate',b.mfg_date,'expiryDate',b.expiry_date,'purchaseRate',b.purchase_rate,'mrp',b.mrp,'sellingRate',b.selling_rate,'gstPercent',b.gst_percent,'quantity',b.quantity,'supplierId',b.supplier_id,'purchaseId',b.purchase_id)) FROM medicine_batches b WHERE b.shop_id=${sid} AND b.medicine_id=${id}`);
      const batches=bout?JSON.parse(bout):[];const batchIds=batches.map(b=>Number(b.id)).filter(Boolean);let locations=[];
      if(batchIds.length){const lout=await mysqlQuery(`SELECT id,batch_id,medicine_id,location_id,quantity FROM medicine_batch_locations WHERE shop_id=${sid} AND batch_id IN (${batchIds.join(',')})`);locations=parseLines(lout).map(x=>{const a=x.split('\t');return {id:Number(a[0]),batchId:Number(a[1]),medicineId:Number(a[2]),locationId:Number(a[3]),quantity:Number(a[4]||0)}})}
      const snapshot={medicine,batches,locations};const expires=sqlLiteral(new Date(Date.now()+30*86400000).toISOString().slice(0,19).replace('T',' '));
      try{await mysqlQuery(`START TRANSACTION; INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,deleted_by,expires_at,deleted_from,original_location,deletion_batch_id) VALUES (${sid},'MEDICINE',${id},${sqlLiteral(medicine.name||'Medicine')},${sqlLiteral(JSON.stringify(snapshot))},${overrideUser},${expires},'Inventory → Medicine List','Inventory → Medicine List',CONCAT('MED-',${id},'-',UNIX_TIMESTAMP())); INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,notes,created_by) SELECT b.shop_id,b.medicine_id,b.id,'DELETED',0,b.quantity,0,'TRASH_DELETE','Medicine moved to Trash',${overrideUser} FROM medicine_batches b WHERE b.shop_id=${sid} AND b.medicine_id=${id} AND b.quantity>0; UPDATE medicine_batch_locations SET quantity=0 WHERE shop_id=${sid} AND medicine_id=${id}; UPDATE medicine_batches SET quantity=0 WHERE shop_id=${sid} AND medicine_id=${id}; UPDATE medicines SET quantity=0,active=0 WHERE id=${id} AND shop_id=${sid}; COMMIT`)}catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,500,{error:e.message||'Medicine could not be moved to Trash.'})}
      const deletedId=Number(await mysqlQuery(`SELECT id FROM deleted_records WHERE shop_id=${sid} AND entity_type='MEDICINE' AND entity_id=${id} ORDER BY id DESC LIMIT 1`));return send(response,200,{deleted:true,deletedId,title:medicine.name,snapshot});
    }
    if(overrideShop && request.method==='POST' && (url.pathname==='/api/inventory/medicines/delete-selected'||url.pathname==='/api/inventory/medicines/delete-all')){
      await ensureInventorySchema();const sid=overrideShop,body=await readJson(request);let ids=Array.isArray(body.ids)?body.ids.map(Number).filter(Number.isSafeInteger):[];
      if(url.pathname.endsWith('delete-all')){const o=await mysqlQuery(`SELECT id FROM medicines WHERE shop_id=${sid} AND active=1 ORDER BY id`);ids=parseLines(o).map(Number)}
      ids=[...new Set(ids)];if(!ids.length)return send(response,200,{deleted:true,count:0,summary:await inventorySummaryForShop(sid)});
      const expires=sqlLiteral(new Date(Date.now()+30*86400000).toISOString().slice(0,19).replace('T',' '));const batchId=`MED-BULK-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
      try{await mysqlQuery('START TRANSACTION');for(const id of ids){const mOut=await mysqlQuery(`SELECT JSON_OBJECT('id',m.id,'shopId',m.shop_id,'categoryId',m.category_id,'name',m.name,'unit',m.unit,'packagingSize',COALESCE(m.packaging_size,''),'packagingUnit',COALESCE(m.packaging_unit,''),'quantity',m.quantity,'reorderLevel',m.reorder_level,'purchaseRate',m.purchase_rate,'mrp',m.mrp,'sellingRate',m.selling_rate,'gstPercent',m.gst_percent,'active',m.active,'genericName',COALESCE(m.generic_name,''),'brandName',COALESCE(m.brand_name,''),'medicineCode',COALESCE(m.medicine_code,''),'medicineType',COALESCE(m.medicine_type,''),'strength',COALESCE(m.strength,''),'manufacturer',COALESCE(m.manufacturer,''),'barcode',COALESCE(m.barcode,''),'hsnCode',COALESCE(m.hsn_code,''),'prescriptionRequired',COALESCE(m.prescription_required,0),'storageCondition',COALESCE(m.storage_condition,''),'defaultSupplierId',m.default_supplier_id,'description',COALESCE(m.description,'')) FROM medicines m WHERE m.id=${id} AND m.shop_id=${sid} LIMIT 1`);if(!mOut)continue;const medicine=JSON.parse(mOut),bOut=await mysqlQuery(`SELECT JSON_ARRAYAGG(JSON_OBJECT('id',b.id,'medicineId',b.medicine_id,'batchNo',b.batch_no,'mfgDate',b.mfg_date,'expiryDate',b.expiry_date,'purchaseRate',b.purchase_rate,'mrp',b.mrp,'sellingRate',b.selling_rate,'gstPercent',b.gst_percent,'quantity',b.quantity,'supplierId',b.supplier_id,'purchaseId',b.purchase_id)) FROM medicine_batches b WHERE b.shop_id=${sid} AND b.medicine_id=${id}`);const batches=bOut?JSON.parse(bOut):[];const bids=batches.map(b=>Number(b.id)).filter(Boolean);let locations=[];if(bids.length){const lOut=await mysqlQuery(`SELECT id,batch_id,medicine_id,location_id,quantity FROM medicine_batch_locations WHERE shop_id=${sid} AND batch_id IN (${bids.join(',')})`);locations=parseLines(lOut).map(x=>{const a=x.split('\t');return {id:Number(a[0]),batchId:Number(a[1]),medicineId:Number(a[2]),locationId:Number(a[3]),quantity:Number(a[4]||0)}})}const snapshot={medicine,batches,locations};await mysqlQuery(`INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,deleted_by,expires_at,deleted_from,original_location,deletion_batch_id) VALUES (${sid},'MEDICINE',${id},${sqlLiteral(medicine.name||'Medicine')},${sqlLiteral(JSON.stringify(snapshot))},${overrideUser},${expires},'Inventory → Medicine List','Inventory → Medicine List',${sqlLiteral(batchId)})`);if(bids.length)await mysqlQuery(`UPDATE medicine_batch_locations SET quantity=0 WHERE shop_id=${sid} AND batch_id IN (${bids.join(',')})`);await mysqlQuery(`UPDATE medicine_batches SET quantity=0 WHERE shop_id=${sid} AND medicine_id=${id}`);await mysqlQuery(`UPDATE medicines SET quantity=0,active=0 WHERE id=${id} AND shop_id=${sid}`)}await mysqlQuery('COMMIT')}catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,500,{error:e.message||'Selected medicines could not be moved to Trash.'})}
      return send(response,200,{deleted:true,count:ids.length,summary:await inventorySummaryForShop(sid)});
    }
    /* Authoritative Expenses & Income: MySQL/database is the source of truth. */
    if(overrideShop && request.method==='GET' && (url.pathname==='/api/finance'||url.pathname==='/api/finance/summary'||url.pathname==='/api/finance/categories')){try{const data=await financeSnapshotForShop(overrideShop,url.searchParams);if(url.pathname==='/api/finance/summary')return send(response,200,{summary:data.summary});if(url.pathname==='/api/finance/categories')return send(response,200,{categories:data.financeCategories||[]});return send(response,200,data)}catch(e){return send(response,400,{error:e.message||'Finance data could not be loaded.'})}}
    if(overrideShop && request.method==='POST' && url.pathname==='/api/finance/categories'){try{await ensureFinanceSchema();const b=await readJson(request),type=String(b.type||b.entryType||'').toUpperCase(),name=String(b.name||'').trim();if(!['EXPENSE','INCOME'].includes(type)||!name||name.length>100)return send(response,400,{error:'Valid finance category details are required.'});await mysqlQuery(`INSERT INTO finance_categories (shop_id,entry_type,name,active) VALUES (${overrideShop},${sqlLiteral(type)},${sqlLiteral(name)},1) ON DUPLICATE KEY UPDATE active=1`);return send(response,201,{saved:true})}catch(e){return send(response,400,{error:e.message||'Finance category could not be saved.'})}}
    if(overrideShop && request.method==='DELETE' && /^\/api\/finance\/categories\/\d+$/.test(url.pathname)){try{await ensureFinanceSchema();const id=Number(url.pathname.split('/').pop());await mysqlQuery(`UPDATE finance_categories SET active=0 WHERE id=${id} AND shop_id=${overrideShop}`);return send(response,200,{deleted:true,id})}catch(e){return send(response,400,{error:e.message||'Finance category could not be disabled.'})}}
    if(overrideShop && request.method==='GET' && url.pathname==='/api/reports/summary'){try{return send(response,200,await reportsSnapshotForShop(overrideShop,url.searchParams))}catch(e){return send(response,400,{error:e.message||'Unable to load report data.'})}}
    if(overrideShop && request.method==='POST' && url.pathname==='/api/finance'){
      try{await ensureExtendedSchema();const b=await readJson(request),type=String(b.entryType||b.type||'').trim().toUpperCase(),category=String(b.category||'').trim(),title=String(b.title||b.description||'').trim(),date=String(b.date??b.entryDate??'').trim(),amountRaw=String(b.amount??'').trim(),payment=String(b.paymentMethod||b.paymentMode||'').trim().toUpperCase(),partyName=String(b.partyName||b.vendor||b.receivedFrom||'').trim(),partyType=String(b.partyType||'').trim().toUpperCase(),partyId=Number(b.partyId||0),referenceNo=String(b.referenceNo||'').trim(),notes=String(b.notes||b.description||'').trim(),attachmentUrl=String(b.attachmentUrl||'').trim();if(!['EXPENSE','INCOME'].includes(type))return send(response,400,{error:'Entry type must be EXPENSE or INCOME.'});if(!category)return send(response,400,{error:'Category is required.'});if(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))return send(response,400,{error:'A valid date is required.'});if(!/^\d+(?:\.\d{1,2})?$/.test(amountRaw)||Number(amountRaw)<=0)return send(response,400,{error:'Amount must be greater than zero.'});if(!['CASH','UPI','CARD','CREDIT','BANK','BANK TRANSFER'].includes(payment))return send(response,400,{error:'Invalid payment method.'});if(!partyName)return send(response,400,{error:type==='EXPENSE'?'Paid To / Vendor is required.':'Received From is required.'});if(partyId){const table=partyType==='SUPPLIER'?'suppliers':partyType==='CUSTOMER'?'customers':'';if(!table)return send(response,400,{error:'Invalid party type.'});if(!await mysqlQuery(`SELECT id FROM ${table} WHERE id=${partyId} AND shop_id=${overrideShop} LIMIT 1`))return send(response,403,{error:'Selected party does not belong to this shop.'})}const idOut=await mysqlQuery(`START TRANSACTION; INSERT INTO expenses_income (shop_id,entry_type,title,amount,entry_date,notes,category,payment_mode,reference_no,party_name,party_type,party_id,attachment_url) VALUES (${overrideShop},${sqlLiteral(type)},${sqlLiteral(title||category)},${Number(amountRaw)},${date?sqlLiteral(date):'NULL'},${sqlLiteral(notes)},${sqlLiteral(category)},${sqlLiteral(payment)},${sqlLiteral(referenceNo)},${sqlLiteral(partyName)},${partyType?sqlLiteral(partyType):'NULL'},${partyId||'NULL'},${attachmentUrl?sqlLiteral(attachmentUrl):'NULL'}); SELECT LAST_INSERT_ID(); COMMIT`);return send(response,201,{saved:true,id:Number(parseLines(idOut).pop()||0)})}catch(e){try{await mysqlQuery('ROLLBACK')}catch{}return send(response,400,{error:e.message||'Finance entry could not be saved.'})}
    }
    if(overrideShop && request.method==='PUT' && /^\/api\/finance\/\d+$/.test(url.pathname)){
      try{await ensureExtendedSchema();const id=Number(url.pathname.split('/').pop()),exists=await mysqlQuery(`SELECT id,entry_type FROM expenses_income WHERE id=${id} AND shop_id=${overrideShop} LIMIT 1`);if(!exists)return send(response,404,{error:'Finance record not found.'});const b=await readJson(request),type=String(b.entryType||b.type||String(exists).split('\t')[1]).trim().toUpperCase(),category=String(b.category||'').trim(),title=String(b.title||b.description||'').trim(),date=String(b.date??b.entryDate??'').trim(),amountRaw=String(b.amount??'').trim(),payment=String(b.paymentMethod||b.paymentMode||'').trim().toUpperCase(),partyName=String(b.partyName||b.vendor||b.receivedFrom||'').trim(),partyType=String(b.partyType||'').trim().toUpperCase(),partyId=Number(b.partyId||0),referenceNo=String(b.referenceNo||'').trim(),notes=String(b.notes||b.description||'').trim(),attachmentUrl=String(b.attachmentUrl||'').trim();if(!['EXPENSE','INCOME'].includes(type)||!category||(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))||!/^\d+(?:\.\d{1,2})?$/.test(amountRaw)||Number(amountRaw)<=0||!['CASH','UPI','CARD','CREDIT','BANK','BANK TRANSFER'].includes(payment)||!partyName)return send(response,400,{error:'Valid entry details are required.'});const settled=Number(await mysqlQuery(`SELECT COALESCE(SUM(amount),0) FROM finance_settlements WHERE finance_id=${id} AND shop_id=${overrideShop}`)||0);if(Number(amountRaw)<settled)return send(response,400,{error:`Amount cannot be less than already settled amount ₹${settled.toFixed(2)}.`});if(partyId){const table=partyType==='SUPPLIER'?'suppliers':partyType==='CUSTOMER'?'customers':'';if(!table||!await mysqlQuery(`SELECT id FROM ${table} WHERE id=${partyId} AND shop_id=${overrideShop} LIMIT 1`))return send(response,403,{error:'Selected party does not belong to this shop.'})}await mysqlQuery(`UPDATE expenses_income SET entry_type=${sqlLiteral(type)},title=${sqlLiteral(title||category)},amount=${Number(amountRaw)},entry_date=${date?sqlLiteral(date):'NULL'},notes=${sqlLiteral(notes)},category=${sqlLiteral(category)},payment_mode=${sqlLiteral(payment)},reference_no=${sqlLiteral(referenceNo)},party_name=${sqlLiteral(partyName)},party_type=${partyType?sqlLiteral(partyType):'NULL'},party_id=${partyId||'NULL'},attachment_url=${attachmentUrl?sqlLiteral(attachmentUrl):'NULL'} WHERE id=${id} AND shop_id=${overrideShop}`);return send(response,200,{saved:true,id})}catch(e){return send(response,400,{error:e.message||'Finance entry could not be updated.'})}
    }
    if(overrideShop && request.method==='POST' && /^\/api\/finance\/\d+\/settle$/.test(url.pathname)){try{await ensureFinanceSchema();const id=Number(url.pathname.split('/')[3]),b=await readJson(request),mode=String(b.paymentMode||'').toUpperCase(),amount=Number(b.amount||0);if(!Number.isSafeInteger(id)||id<=0||!['CASH','UPI','CARD','BANK','CREDIT'].includes(mode)||!Number.isFinite(amount)||amount<=0)return send(response,400,{error:'Valid settlement details are required.'});await mysqlQuery('START TRANSACTION');const row=await mysqlQuery(`SELECT amount,COALESCE((SELECT SUM(fs.amount) FROM finance_settlements fs WHERE fs.finance_id=${id} AND fs.shop_id=${overrideShop}),0),payment_mode FROM expenses_income WHERE id=${id} AND shop_id=${overrideShop} FOR UPDATE`);if(!row){await mysqlQuery('ROLLBACK');return send(response,404,{error:'Finance record not found.'});}const a=row.split('\t'),balance=Math.max(0,Number(a[0]||0)-Number(a[1]||0));if(amount>balance){await mysqlQuery('ROLLBACK');return send(response,400,{error:'Settlement exceeds outstanding finance balance.'});}await mysqlQuery(`INSERT INTO finance_settlements (shop_id,finance_id,amount,payment_mode,settled_at,reference_no,notes) VALUES (${overrideShop},${id},${amount},${sqlLiteral(mode)},NOW(),${sqlLiteral(String(b.referenceNo||''))},${sqlLiteral(String(b.notes||''))})`);await mysqlQuery('COMMIT');return send(response,201,{saved:true,outstanding:Math.max(0,balance-amount)})}catch(e){return send(response,400,{error:e.message||'Finance settlement could not be saved.'})}}
    if(overrideShop && request.method==='DELETE' && /^\/api\/finance\/\d+$/.test(url.pathname)){
      try{await ensureFinanceSchema();const id=Number(url.pathname.split('/').pop()),out=await mysqlQuery(`SELECT id,shop_id,entry_type,title,amount,entry_date,notes,category,payment_mode,reference_no,COALESCE(party_name,''),COALESCE(party_type,''),party_id,COALESCE(attachment_url,'') FROM expenses_income WHERE id=${id} AND shop_id=${overrideShop} LIMIT 1`);if(!out)return send(response,404,{error:'Finance record not found.'});const a=out.split('\t'),record={id:Number(a[0]),shopId:overrideShop,entryType:a[2],title:a[3]||'',amount:Number(a[4]||0),entryDate:a[5]||'',notes:a[6]||'',category:a[7]||'',paymentMode:a[8]||'',referenceNo:a[9]||'',partyName:a[10]||'',partyType:a[11]||'',partyId:a[12]?Number(a[12]):null,attachmentUrl:a[13]||''},settlements=parseFinanceRows(await mysqlQuery(`SELECT id,amount,payment_mode,settled_at,COALESCE(reference_no,''),COALESCE(notes,'') FROM finance_settlements WHERE finance_id=${id} AND shop_id=${overrideShop} ORDER BY id`),x=>({id:Number(x[0]),amount:Number(x[1]||0),paymentMode:x[2]||'',settledAt:x[3]||'',referenceNo:x[4]||'',notes:x[5]||''})),expires=sqlLiteral(new Date(Date.now()+30*86400000).toISOString().slice(0,19).replace('T',' ')),batchId=`${record.entryType}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;await mysqlQuery(`START TRANSACTION; INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,deleted_by,expires_at,deleted_from,original_location,deletion_batch_id) VALUES (${overrideShop},${sqlLiteral(record.entryType)},${id},${sqlLiteral(record.title||record.category||record.entryType)},${sqlLiteral(JSON.stringify({record,settlements}))},${financeLiveTestMode?'NULL':overrideUser},${expires},'Expenses & Income','Expenses & Income',${sqlLiteral(batchId)}); DELETE FROM expenses_income WHERE id=${id} AND shop_id=${overrideShop}; COMMIT`);return send(response,200,{deleted:true,id,batchId})}catch(e){try{await mysqlQuery('ROLLBACK')}catch{}return send(response,500,{error:e.message||'Finance entry could not be moved to Trash.'})}
    }
    if(overrideShop && request.method==='POST' && url.pathname==='/api/catalog/trash-delete'){
      await ensureExtendedSchema();const sid=overrideShop,body=await readJson(request),type=String(body.type||'').toUpperCase();if(!['CUSTOMER','SUPPLIER','EXPENSE','INCOME'].includes(type))return send(response,400,{error:'Unsupported catalogue record type.'});const table={CUSTOMER:'customers',SUPPLIER:'suppliers',EXPENSE:'expenses_income',INCOME:'expenses_income'}[type];let ids=Array.isArray(body.ids)?body.ids.map(Number).filter(Number.isSafeInteger):[];if(body.all===true){const where=(type==='EXPENSE'||type==='INCOME')?` AND entry_type=${sqlLiteral(type)}`:'';ids=parseLines(await mysqlQuery(`SELECT id FROM ${table} WHERE shop_id=${sid}${where} ORDER BY id`)).map(Number)}ids=[...new Set(ids)];if(!ids.length)return send(response,200,{deleted:true,count:0});const expires=sqlLiteral(new Date(Date.now()+30*86400000).toISOString().slice(0,19).replace('T',' '));const batchId=`${type}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
      try{await mysqlQuery('START TRANSACTION');let moved=0;for(const id of ids){let out,record,relations={};if(type==='CUSTOMER'){out=await mysqlQuery(`SELECT id,shop_id,customer_id,name,customer_type,mobile,email,address,city,state,pin,doctor,prescription,created_at,updated_at FROM customers WHERE id=${id} AND shop_id=${sid} LIMIT 1`);if(!out)continue;const a=out.split('\t');record={id:Number(a[0]),shopId:sid,customerId:a[2]||'',name:a[3]||'',customerType:a[4]||'Retail',mobile:a[5]||'',email:a[6]||'',address:a[7]||'',city:a[8]||'',state:a[9]||'',pin:a[10]||'',doctor:a[11]||'',prescription:a[12]||'',createdAt:a[13]||'',updatedAt:a[14]||''};const inv=parseLines(await mysqlQuery(`SELECT id FROM invoices WHERE shop_id=${sid} AND customer_id=${id}`)).map(Number);relations={invoiceIds:inv};if(inv.length)await mysqlQuery(`UPDATE invoices SET customer_id=NULL WHERE shop_id=${sid} AND customer_id=${id}`)}else if(type==='SUPPLIER'){out=await mysqlQuery(`SELECT id,shop_id,supplier_id,name,mobile,email,address,city,state,pin,gstin,supplier_invoice,payment_mode,created_at,updated_at FROM suppliers WHERE id=${id} AND shop_id=${sid} LIMIT 1`);if(!out)continue;const a=out.split('\t');record={id:Number(a[0]),shopId:sid,supplierId:a[2]||'',name:a[3]||'',mobile:a[4]||'',email:a[5]||'',address:a[6]||'',city:a[7]||'',state:a[8]||'',pin:a[9]||'',gstin:a[10]||'',supplierInvoice:a[11]||'',paymentMode:a[12]||'',createdAt:a[13]||'',updatedAt:a[14]||''};const p=parseLines(await mysqlQuery(`SELECT id FROM purchases WHERE shop_id=${sid} AND supplier_id=${id}`)).map(Number),b=parseLines(await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${sid} AND supplier_id=${id}`)).map(Number);relations={purchaseIds:p,batchIds:b};if(p.length)await mysqlQuery(`UPDATE purchases SET supplier_id=NULL WHERE shop_id=${sid} AND supplier_id=${id}`);if(b.length)await mysqlQuery(`UPDATE medicine_batches SET supplier_id=NULL WHERE shop_id=${sid} AND supplier_id=${id}`)}else{out=await mysqlQuery(`SELECT id,shop_id,entry_type,title,amount,entry_date,notes,category,payment_mode,reference_no,COALESCE(party_name,''),COALESCE(party_type,''),party_id,COALESCE(attachment_url,''),created_at FROM expenses_income WHERE id=${id} AND shop_id=${sid} AND entry_type=${sqlLiteral(type)} LIMIT 1`);if(!out)continue;const a=out.split('\t');record={id:Number(a[0]),shopId:sid,entryType:a[2]||type,title:a[3]||'',amount:Number(a[4]||0),entryDate:a[5]||'',notes:a[6]||'',category:a[7]||'',paymentMode:a[8]||'',referenceNo:a[9]||'',partyName:a[10]||'',partyType:a[11]||'',partyId:a[12]?Number(a[12]):null,attachmentUrl:a[13]||'',createdAt:a[14]||''}}
        const snap={record,relations};await mysqlQuery(`INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,deleted_by,expires_at,deleted_from,original_location,deletion_batch_id) VALUES (${sid},${sqlLiteral(type)},${id},${sqlLiteral(record.name||record.title||type)},${sqlLiteral(JSON.stringify(snap))},${overrideUser},${expires},${sqlLiteral(type==='CUSTOMER'?'Customers':type==='SUPPLIER'?'Suppliers':'Expenses')},${sqlLiteral(type==='CUSTOMER'?'Customers':type==='SUPPLIER'?'Suppliers':'Expenses')},${sqlLiteral(batchId)})`);await mysqlQuery(`DELETE FROM ${table} WHERE id=${id} AND shop_id=${sid}`);moved++}await mysqlQuery('COMMIT');return send(response,200,{deleted:true,count:moved,batchId})}catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,500,{error:e.message||'Record could not be moved to Trash.'})}
    }
    if(overrideShop && request.method==='POST' && url.pathname==='/api/transactions/trash-delete'){
      await ensureInventorySchema();const sid=overrideShop,body=await readJson(request),type=String(body.type||'').toUpperCase();if(!['INVOICE','PURCHASE'].includes(type))return send(response,400,{error:'Unsupported transaction type.'});let ids=Array.isArray(body.ids)?body.ids.map(Number).filter(Number.isSafeInteger):[];if(body.all===true){const table=type==='INVOICE'?'invoices':'purchases';ids=parseLines(await mysqlQuery(`SELECT id FROM ${table} WHERE shop_id=${sid} ORDER BY id`)).map(Number)}ids=[...new Set(ids)];if(!ids.length)return send(response,200,{deleted:true,count:0});const expires=sqlLiteral(new Date(Date.now()+30*86400000).toISOString().slice(0,19).replace('T',' ')),batchId=`${type}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`,location=type==='INVOICE'?'Sales → View Invoice':'Purchases → View Purchase';
      try{await mysqlQuery('START TRANSACTION');let moved=0;for(const id of ids){const base=await mysqlQuery(type==='INVOICE'?`SELECT id,shop_id,customer_id,invoice_no,invoice_date,payment_mode,payment_status,subtotal,discount_amount,cgst_amount,sgst_amount,igst_amount,round_off,grand_total,paid_amount,balance_amount,prescription_no,doctor_name,status FROM invoices WHERE id=${id} AND shop_id=${sid} LIMIT 1`:`SELECT id,shop_id,supplier_id,order_no,supplier_invoice_no,purchase_date,payment_mode,total_amount,paid_amount,item_discount_amount,subtotal_discount_percent,subtotal_discount_amount,COALESCE(gst_amount,0),COALESCE(round_off,0),status FROM purchases WHERE id=${id} AND shop_id=${sid} LIMIT 1`);if(!base)continue;const a=base.split('\t');const io=await mysqlQuery(type==='INVOICE'?`SELECT id,invoice_id,medicine_id,medicine_name,batch_no,expiry_date,quantity,unit,mrp,rate,discount_percent,gst_percent,amount FROM invoice_items WHERE invoice_id=${id} ORDER BY id`:`SELECT id,purchase_id,medicine_id,medicine_name,batch_no,expiry_date,quantity,unit,purchase_rate,selling_rate,mrp,amount FROM purchase_items WHERE purchase_id=${id} ORDER BY id`);const items=parseLines(io).map(line=>{const x=line.split('\t');return type==='INVOICE'?{id:Number(x[0]),invoiceId:Number(x[1]),medicineId:x[2]?Number(x[2]):null,medicineName:x[3]||'',batchNo:x[4]||'',expiryDate:x[5]||'',quantity:Number(x[6]||0),unit:x[7]||'',mrp:Number(x[8]||0),rate:Number(x[9]||0),discountPercent:Number(x[10]||0),gstPercent:Number(x[11]||0),amount:Number(x[12]||0)}:{id:Number(x[0]),purchaseId:Number(x[1]),medicineId:x[2]?Number(x[2]):null,medicineName:x[3]||'',batchNo:x[4]||'',expiryDate:x[5]||'',quantity:Number(x[6]||0),unit:x[7]||'',purchaseRate:Number(x[8]||0),sellingRate:Number(x[9]||0),mrp:Number(x[10]||0),amount:Number(x[11]||0)}});const record=type==='INVOICE'?{id:Number(a[0]),shopId:sid,customerId:a[2]?Number(a[2]):null,invoiceNo:a[3],invoiceDate:a[4],paymentMode:a[5],paymentStatus:a[6],subtotal:num(a[7]),discountAmount:num(a[8]),cgstAmount:num(a[9]),sgstAmount:num(a[10]),igstAmount:num(a[11]),roundOff:num(a[12]),grandTotal:num(a[13]),paidAmount:num(a[14]),balanceAmount:num(a[15]),prescriptionNo:a[16]||'',doctorName:a[17]||'',status:a[18]||''}:{id:Number(a[0]),shopId:sid,supplierId:a[2]?Number(a[2]):null,orderNo:a[3],supplierInvoiceNo:a[4]||'',purchaseDate:a[5],paymentMode:a[6],totalAmount:num(a[7]),paidAmount:num(a[8]),itemDiscountAmount:num(a[9]),subtotalDiscountPercent:num(a[10]),subtotalDiscountAmount:num(a[11]),gstAmount:num(a[12]),roundOff:num(a[13]),status:a[14]||''};const stockEffects=await captureBatchEffects(sid,items,type);const snap={record,items,stockEffects};const exists=await mysqlQuery(`SELECT id FROM deleted_records WHERE shop_id=${sid} AND entity_type=${sqlLiteral(type)} AND entity_id=${id} AND restored_at IS NULL AND permanently_deleted_at IS NULL LIMIT 1`);if(exists)continue;await mysqlQuery(`INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,deleted_by,expires_at,deleted_from,original_location,deletion_batch_id) VALUES (${sid},${sqlLiteral(type)},${id},${sqlLiteral(type==='INVOICE'?record.invoiceNo:record.orderNo)},${sqlLiteral(JSON.stringify(snap))},${overrideUser},${expires},${sqlLiteral(location)},${sqlLiteral(location)},${sqlLiteral(batchId)})`);for(const e of stockEffects){const next=e.after;await mysqlQuery(`UPDATE medicine_batches SET quantity=${next} WHERE id=${e.batchId} AND shop_id=${sid}`);await setBatchLocationTotal(sid,e.batchId,next);await refreshMedicineTotal(sid,e.medicineId)}if(type==='INVOICE'){await mysqlQuery(`DELETE FROM invoice_items WHERE invoice_id=${id}`);await mysqlQuery(`DELETE FROM invoices WHERE id=${id} AND shop_id=${sid}`)}else{await mysqlQuery(`DELETE FROM purchase_items WHERE purchase_id=${id}`);await mysqlQuery(`DELETE FROM purchases WHERE id=${id} AND shop_id=${sid}`)}moved++}await mysqlQuery('COMMIT');return send(response,200,{deleted:true,count:moved,batchId,summary:await inventorySummaryForShop(sid)})}catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,500,{error:e.message||'Transaction could not be moved to Trash.'})}
    }
    if(overrideShop && request.method==='POST' && url.pathname==='/api/returns/trash-delete'){
      await ensureInventorySchema();const sid=overrideShop,body=await readJson(request);let ids=Array.isArray(body.ids)?body.ids.map(Number).filter(Number.isSafeInteger):[];if(body.all===true)ids=parseLines(await mysqlQuery(`SELECT id FROM returns WHERE shop_id=${sid} ORDER BY id`)).map(Number);ids=[...new Set(ids)];if(!ids.length)return send(response,200,{deleted:true,count:0});const expires=sqlLiteral(new Date(Date.now()+30*86400000).toISOString().slice(0,19).replace('T',' ')),batchId=`RETURN-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
      try{await mysqlQuery('START TRANSACTION');let moved=0;for(const rid of ids){const out=await mysqlQuery(`SELECT id,return_no,return_type,reference_id,return_date,reason,return_amount,revised_amount FROM returns WHERE id=${rid} AND shop_id=${sid} LIMIT 1`);if(!out)continue;const a=out.split('\t'),type=String(a[2]||'SALE').toUpperCase(),io=await mysqlQuery(`SELECT id,medicine_id,medicine_name,batch_no,quantity,rate,amount FROM return_items WHERE return_id=${rid} ORDER BY id`),items=parseLines(io).map(x=>{const v=x.split('\t');return {id:Number(v[0]),medicineId:v[1]?Number(v[1]):null,medicineName:v[2]||'',batchNo:v[3]||'',quantity:num(v[4]),rate:num(v[5]),amount:num(v[6])}}),effects=await applyReturnDeleteEffects(sid,items,type),snap={record:{id:Number(a[0]),shopId:sid,returnNo:a[1]||'',returnType:type,referenceId:num(a[3]),returnDate:a[4]||'',reason:a[5]||'',returnAmount:num(a[6]),revisedAmount:num(a[7])},items,stockEffects:effects};await mysqlQuery(`INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,deleted_by,expires_at,deleted_from,original_location,deletion_batch_id) VALUES (${sid},'RETURN',${rid},${sqlLiteral(a[1]||'Return')},${sqlLiteral(JSON.stringify(snap))},${overrideUser},${expires},'Returns → View Returns','Returns → View Returns',${sqlLiteral(batchId)})`);for(const e of effects){await mysqlQuery(`UPDATE medicine_batches SET quantity=${e.after} WHERE id=${e.batchId} AND shop_id=${sid}`);await setBatchLocationTotal(sid,e.batchId,e.after);await refreshMedicineTotal(sid,e.medicineId)}await mysqlQuery(`DELETE FROM return_items WHERE return_id=${rid}`);await mysqlQuery(`DELETE FROM returns WHERE id=${rid} AND shop_id=${sid}`);moved++}await mysqlQuery('COMMIT');return send(response,200,{deleted:true,count:moved,batchId,summary:await inventorySummaryForShop(sid)})}catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,500,{error:e.message||'Return records could not be moved to Trash.'})}
    }

    if(request.method==='POST'&&url.pathname==='/api/auth/register'){
      await ensureExtendedSchema();
      const {storeName,name,email,password,securityQuestion,securityAnswer,securityQuestionTwo,securityAnswerTwo}=await readJson(request),normalized=String(email||'').trim().toLowerCase(),owner=String(name||'').trim(),phone='',shopName=String(storeName||'Pragati Medical Store').trim(),question=String(securityQuestion||'').trim();
      if(!owner||!/^\S+@\S+\.\S+$/.test(normalized)||!shopName)return send(response,400,{error:'Store name, owner name, valid email and password are required.'});
      if(verifiedEmails.get(normalized)<Date.now())return send(response,400,{error:'First verify your email address.'});
      const allowedSecurityQuestions=['What is your first school name?','What is your mother name?','What is your favourite/special person name?'];
      const questionTwo=String(securityQuestionTwo||'').trim(),answerTwo=String(securityAnswerTwo||'').trim();
      if(!question||!allowedSecurityQuestions.includes(question)||!String(securityAnswer??'').trim()||!questionTwo||!allowedSecurityQuestions.includes(questionTwo)||!answerTwo)return send(response,400,{error:'Choose two different security questions and enter both answers.'});
      if(question===questionTwo)return send(response,400,{error:'Choose two different security questions.'});
      const exists=await mysqlQuery(`SELECT id FROM users WHERE email=${sqlLiteral(normalized)} LIMIT 1`);if(exists)return send(response,409,{error:'Email already registered. Please choose another email ID or sign in.'});
      const created=await mysqlQuery(`INSERT INTO shops (name,owner_name,email) VALUES (${sqlLiteral(shopName)},${sqlLiteral(owner)},${sqlLiteral(normalized)}); SELECT LAST_INSERT_ID()`),shopId=Number(created.split(/\r?\n/).at(-1));
      const userCreated=await mysqlQuery(`INSERT INTO users (shop_id,name,email,mobile,password_hash,security_question,security_answer_hash,security_question_2,security_answer_hash_2,role) VALUES (${shopId},${sqlLiteral(owner)},${sqlLiteral(normalized)},${sqlLiteral(phone)},${sqlLiteral(passwordHash(password))},${sqlLiteral(question)},${sqlLiteral(securityAnswerHash(securityAnswer))},${sqlLiteral(questionTwo)},${sqlLiteral(securityAnswerHash(answerTwo))},'ADMIN'); SELECT LAST_INSERT_ID()`),userId=Number(userCreated.split(/\r?\n/).at(-1));
      verifiedEmails.delete(normalized);const token=await createSession(userId,request);return send(response,201,{token,user:{id:userId,shopId,name:owner,email:normalized,shop:shopName,role:'ADMIN',securityQuestionOne:question,securityAnswerOne:String(securityAnswer).trim().toLowerCase(),securityQuestionTwo:questionTwo,securityAnswerTwo:answerTwo.toLowerCase()}});
    }
    if(request.method==='GET'&&(url.pathname==='/api/auth/session-status'||url.pathname==='/api/auth/me')){
      /* Read-only auth probe: always returns HTTP 200 so a stale/expired browser
         token never creates a red console network error. Only a boolean and the
         already-authenticated user's basic identity are exposed. */
      const probe=await authenticate(request);
      if(!probe)return send(response,200,{authenticated:false,user:null});
      const user={id:Number(probe.userId||0),shopId:Number(probe.shopId||0),name:probe.name||'',email:probe.email||'',role:probe.role||'',profilePhoto:probe.profilePhoto||''};
      return send(response,200,{authenticated:true,user});
    }

    if(request.method==='POST'&&url.pathname==='/api/auth/login'){
      await ensureExtendedSchema();
      const {email,password}=await readJson(request),normalized=String(email||'').trim().toLowerCase();
      let output=await mysqlQuery(`SELECT JSON_OBJECT('id',u.id,'shopId',u.shop_id,'name',u.name,'email',u.email,'shop',s.name,'role',u.role,'profilePhoto',COALESCE(u.profile_photo_url,s.profile_photo_url),'passwordHash',u.password_hash,'active',u.active,'accountStatus',COALESCE(u.account_status,'ACTIVE'),'deactivatedAt',DATE_FORMAT(u.deactivated_at,'%Y-%m-%d %H:%i:%s'),'deletionScheduledAt',DATE_FORMAT(u.deletion_scheduled_at,'%Y-%m-%d %H:%i:%s')) FROM users u JOIN shops s ON s.id=u.shop_id WHERE (LOWER(u.email)=${sqlLiteral(normalized)} OR LOWER(COALESCE(u.username,''))=${sqlLiteral(normalized)}) LIMIT 1`);
      if(!output)return send(response,401,{error:'Email/username or password is incorrect.'});
      const user=JSON.parse(output);if(!passwordMatches(password,user.passwordHash))return send(response,401,{error:'Email/username or password is incorrect.'});
      const status=String(user.accountStatus||'ACTIVE').toUpperCase();
      if(status==='PENDING_DELETION'){
        if(user.deletionScheduledAt && new Date(user.deletionScheduledAt).getTime()<=Date.now()){
          await permanentlyRemoveAccount(Number(user.id));
          return send(response,410,{error:'This account has been permanently deleted.',accountStatus:'DELETED'});
        }
        return send(response,403,{error:'Account deletion is scheduled. Recover it before the 30-day deadline.',accountStatus:'PENDING_DELETION',deletionDate:user.deletionScheduledAt||null});
      }
      if(status==='DEACTIVATED'||Number(user.active)!==1)return send(response,403,{error:'Account is deactivated. Sign in again to reactivate it.',accountStatus:'DEACTIVATED',deletionDate:user.deletionScheduledAt||null});
      await mysqlQuery(`UPDATE users SET last_login_at=NOW() WHERE id=${Number(user.id)}`);
      const meta=await mysqlQuery(`SELECT DATE_FORMAT(created_at,'%Y-%m-%d %H:%i:%s'),DATE_FORMAT(last_login_at,'%Y-%m-%d %H:%i:%s'),COALESCE(NULLIF(username,''),SUBSTRING_INDEX(email,'@',1)) FROM users WHERE id=${Number(user.id)} LIMIT 1`);
      if(meta){const a=meta.split('\t');user.createdAt=a[0];user.accountCreated=a[0];user.lastLogin=a[1];user.username=a[2];}
      const token=await createSession(user.id,request);delete user.passwordHash;return send(response,200,{token,user});
    }

    if(request.method==='POST'&&url.pathname==='/api/auth/account/deactivate'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      await ensureExtendedSchema();const {password}=await readJson(request);const uid=Number(identity.userId);const stored=await mysqlQuery(`SELECT password_hash FROM users WHERE id=${uid} AND active=1 AND COALESCE(account_status,'ACTIVE')='ACTIVE' LIMIT 1`);
      if(!stored||!passwordMatches(String(password||''),stored))return send(response,400,{error:'Current password is incorrect.'});
      try{await mysqlQuery(`START TRANSACTION; UPDATE users SET active=0,account_status='DEACTIVATED',deactivated_at=NOW(),deletion_requested_at=NULL,deletion_scheduled_at=NULL WHERE id=${uid} LIMIT 1; DELETE FROM auth_sessions WHERE user_id=${uid}; COMMIT; SELECT active,account_status FROM users WHERE id=${uid} LIMIT 1`);const verify=await mysqlQuery(`SELECT active,COALESCE(account_status,'ACTIVE') FROM users WHERE id=${uid} LIMIT 1`);const vp=verify.split(/\t/);if(String(vp[0])!=='0'||String(vp[1]).toUpperCase()!=='DEACTIVATED')throw new Error('Deactivation state was not persisted.');return send(response,200,{deactivated:true,accountStatus:'DEACTIVATED'})}catch(error){try{await mysqlQuery(`UPDATE users SET active=1,account_status='ACTIVE',deactivated_at=NULL,deletion_requested_at=NULL,deletion_scheduled_at=NULL WHERE id=${uid} AND COALESCE(account_status,'ACTIVE')='DEACTIVATED' LIMIT 1`)}catch{};return send(response,500,{error:'Account could not be deactivated.'})}
    }
    if(request.method==='POST'&&url.pathname==='/api/auth/account/delete-request'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      await ensureExtendedSchema();const {password}=await readJson(request);const uid=Number(identity.userId);const stored=await mysqlQuery(`SELECT password_hash,COALESCE(account_status,'ACTIVE') FROM users WHERE id=${uid} AND active=1 LIMIT 1`);if(!stored)return send(response,400,{error:'Account is not active.'});const parts=stored.split('\t');if(!passwordMatches(String(password||''),parts[0]))return send(response,400,{error:'Current password is incorrect.'});
      const deadline=new Date(Date.now()+30*24*60*60*1000);const sqlDate=deadline.toISOString().slice(0,19).replace('T',' ');
      try{await mysqlQuery(`START TRANSACTION; UPDATE users SET active=0,account_status='PENDING_DELETION',deletion_requested_at=NOW(),deletion_scheduled_at=${sqlLiteral(sqlDate)},deactivated_at=NOW() WHERE id=${uid} LIMIT 1; DELETE FROM auth_sessions WHERE user_id=${uid}; COMMIT`);const verify=await mysqlQuery(`SELECT active,COALESCE(account_status,'ACTIVE'),deletion_scheduled_at FROM users WHERE id=${uid} LIMIT 1`);const vp=verify.split(/\t/);if(String(vp[0])!=='0'||String(vp[1]).toUpperCase()!=='PENDING_DELETION')throw new Error('Deletion state was not persisted.');return send(response,200,{scheduled:true,deletionDate:sqlDate,accountStatus:'PENDING_DELETION'})}catch(error){try{await mysqlQuery(`UPDATE users SET active=1,account_status='ACTIVE',deactivated_at=NULL,deletion_requested_at=NULL,deletion_scheduled_at=NULL WHERE id=${uid} AND COALESCE(account_status,'ACTIVE')='PENDING_DELETION' LIMIT 1`)}catch{};return send(response,500,{error:'Account deletion could not be scheduled.'})}
    }
    if(request.method==='POST'&&url.pathname==='/api/auth/account/recover'){
      await ensureExtendedSchema();const {identifier,password}=await readJson(request),key=String(identifier||'').trim().toLowerCase();if(!key||!password)return send(response,400,{error:'Email/username and password are required.'});
      const output=await mysqlQuery(`SELECT JSON_OBJECT('id',u.id,'shopId',u.shop_id,'name',u.name,'email',u.email,'role',u.role,'passwordHash',u.password_hash,'active',u.active,'accountStatus',COALESCE(u.account_status,'ACTIVE'),'deactivatedAt',DATE_FORMAT(u.deactivated_at,'%Y-%m-%d %H:%i:%s'),'deletionScheduledAt',DATE_FORMAT(u.deletion_scheduled_at,'%Y-%m-%d %H:%i:%s'),'profilePhoto',COALESCE(u.profile_photo_url,s.profile_photo_url)) FROM users u JOIN shops s ON s.id=u.shop_id WHERE (LOWER(u.email)=${sqlLiteral(key)} OR LOWER(COALESCE(u.username,''))=${sqlLiteral(key)}) LIMIT 1`);if(!output)return send(response,404,{error:'Account not found.'});const user=JSON.parse(output);const status=String(user.accountStatus||'ACTIVE').toUpperCase();const needsRecovery=status==='DEACTIVATED'||status==='PENDING_DELETION'||(Number(user.active)!==1&&Boolean(user.deactivatedAt));if(!needsRecovery)return send(response,400,{error:'This account does not need recovery.'});if(status==='PENDING_DELETION'&&user.deletionScheduledAt&&new Date(user.deletionScheduledAt).getTime()<=Date.now()){await permanentlyRemoveAccount(Number(user.id));return send(response,410,{error:'The 30-day recovery period has expired. This account is permanently deleted.'});}if(!passwordMatches(String(password),user.passwordHash))return send(response,401,{error:'Email/username or password is incorrect.'});
      await mysqlQuery(`UPDATE users SET active=1,account_status='ACTIVE',deletion_requested_at=NULL,deletion_scheduled_at=NULL,deactivated_at=NULL,last_login_at=NOW() WHERE id=${Number(user.id)} LIMIT 1`);const tok=await createSession(Number(user.id),request);delete user.passwordHash;return send(response,200,{recovered:true,token:tok,user});
    }
    if(request.method==='POST'&&url.pathname==='/api/auth/change-password'){
      const {currentPassword,newPassword}=await readJson(request);
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      const stored=await mysqlQuery(`SELECT password_hash FROM users WHERE id=${Number(identity.userId)} AND active=1 LIMIT 1`);
      if(!stored||!passwordMatches(String(currentPassword||''),stored))return send(response,400,{error:'Current password is incorrect.'});
      const hash=passwordHash(String(newPassword||''));
      await mysqlQuery(`UPDATE users SET password_hash=${sqlLiteral(hash)} WHERE id=${Number(identity.userId)} LIMIT 1`);
      return send(response,200,{updated:true});
    }
    if(request.method==='POST'&&url.pathname==='/api/auth/security-questions'){
      const body=await readJson(request);
      const questions=[String(body.questionOne||'').trim(),String(body.questionTwo||'').trim()];
      const answers=[String(body.answerOne||'').trim(),String(body.answerTwo||'').trim()];
      const allowed=[
        'What is your first school name?',
        'What is your mother name?',
        'What is your favourite/special person name?'
      ];
      if(!questions[0]||!answers[0])return send(response,400,{error:'Choose a security question and enter its answer.'});
      if(!allowed.includes(questions[0])|| (questions[1]&&!allowed.includes(questions[1])))return send(response,400,{error:'Choose a security question from the Create Account questions.'});
      if(questions[1]&&questions[0]===questions[1])return send(response,400,{error:'Please choose two different security questions.'});
      if(questions[1]&&!answers[1])return send(response,400,{error:'Enter the answer for the second security question.'});
      try{
        await mysqlQuery(`ALTER TABLE users ADD COLUMN IF NOT EXISTS security_question_2 VARCHAR(255) NULL, ADD COLUMN IF NOT EXISTS security_answer_hash_2 TEXT NULL`);
      }catch(error){
        // Older MySQL/MariaDB builds may not support ADD COLUMN IF NOT EXISTS.
        // The first question remains fully supported in that case.
      }
      const hashOne=securityAnswerHash(answers[0]);
      const hashTwo=questions[1]?securityAnswerHash(answers[1]):'';
      try{
        await mysqlQuery(`UPDATE users SET security_question=${sqlLiteral(questions[0])},security_answer_hash=${sqlLiteral(hashOne)},security_question_2=${questions[1]?sqlLiteral(questions[1]):'NULL'},security_answer_hash_2=${questions[1]?sqlLiteral(hashTwo):'NULL'} WHERE id=${Number(identity.userId)} LIMIT 1`);
      }catch(error){
        await mysqlQuery(`UPDATE users SET security_question=${sqlLiteral(questions[0])},security_answer_hash=${sqlLiteral(hashOne)} WHERE id=${Number(identity.userId)} LIMIT 1`);
      }
      return send(response,200,{saved:true,questionOne:questions[0],questionTwo:questions[1]||null});
    }
    if(request.method==='POST'&&url.pathname==='/api/auth/reset-password'){
      const {email,code,password}=await readJson(request),normalized=String(email||'').trim().toLowerCase(),record=emailOtps.get(normalized);
      if(!/^\S+@\S+\.\S+$/.test(normalized))return send(response,400,{error:'Enter a valid registered email address.'});
      if(!record||record.expires<Date.now()||record.code!==String(code||''))return send(response,400,{error:'OTP is invalid or expired.'});
      const userId=await mysqlQuery(`SELECT id FROM users WHERE email=${sqlLiteral(normalized)} AND active=1 LIMIT 1`);
      if(!userId)return send(response,404,{error:'No active account exists for this email.'});
      const hash=passwordHash(password);await mysqlQuery(`UPDATE users SET password_hash=${sqlLiteral(hash)} WHERE id=${Number(userId)}`);await mysqlQuery(`DELETE FROM auth_sessions WHERE user_id=${Number(userId)}`);emailOtps.delete(normalized);
      return send(response,200,{reset:true});
    }
    if(request.method==='POST'&&url.pathname==='/api/auth/recovery-question'){
      const {email}=await readJson(request),normalized=String(email||'').trim().toLowerCase();
      if(!/^\S+@\S+\.\S+$/.test(normalized))return send(response,400,{error:'Enter a valid registered email address.'});
      let output='';
      try{output=await mysqlQuery(`SELECT JSON_OBJECT('questionOne',security_question,'hasAnswerOne',security_answer_hash IS NOT NULL,'questionTwo',security_question_2,'hasAnswerTwo',security_answer_hash_2 IS NOT NULL) FROM users WHERE email=${sqlLiteral(normalized)} AND active=1 LIMIT 1`)}catch(error){output=await mysqlQuery(`SELECT JSON_OBJECT('questionOne',security_question,'hasAnswerOne',security_answer_hash IS NOT NULL) FROM users WHERE email=${sqlLiteral(normalized)} AND active=1 LIMIT 1`)}
      if(!output)return send(response,404,{error:'No active account exists for this email.'});
      const recovery=JSON.parse(output);return send(response,200,{available:Boolean(recovery.questionOne&&recovery.hasAnswerOne),question:recovery.questionOne||null,questionOne:recovery.questionOne||null,questionTwo:recovery.questionTwo||null,hasSecond:Boolean(recovery.questionTwo&&recovery.hasAnswerTwo)});
    }
    if(request.method==='POST'&&url.pathname==='/api/auth/reset-with-security-answer'){
      const {email,answer,answer2,password}=await readJson(request),normalized=String(email||'').trim().toLowerCase();
      if(!/^\S+@\S+\.\S+$/.test(normalized))return send(response,400,{error:'Enter a valid registered email address.'});
      let output='';
      try{output=await mysqlQuery(`SELECT JSON_OBJECT('id',id,'answerHash',security_answer_hash,'answerHash2',security_answer_hash_2,'questionTwo',security_question_2) FROM users WHERE email=${sqlLiteral(normalized)} AND active=1 LIMIT 1`)}catch(error){output=await mysqlQuery(`SELECT JSON_OBJECT('id',id,'answerHash',security_answer_hash) FROM users WHERE email=${sqlLiteral(normalized)} AND active=1 LIMIT 1`)}
      if(!output)return send(response,404,{error:'No active account exists for this email.'});
      const user=JSON.parse(output);if(!user.answerHash||!securityAnswerMatches(answer,user.answerHash))return send(response,400,{error:'Security question answer not match. Please change with email.'});if(user.answerHash2&&!securityAnswerMatches(answer2,user.answerHash2))return send(response,400,{error:'Security question answer not match. Please change with email.'});
      const hash=passwordHash(password);await mysqlQuery(`UPDATE users SET password_hash=${sqlLiteral(hash)} WHERE id=${Number(user.id)}`);await mysqlQuery(`DELETE FROM auth_sessions WHERE user_id=${Number(user.id)}`);
      return send(response,200,{reset:true});
    }
    if(request.method==='POST'&&url.pathname==='/api/auth/logout'){
      const token=bearerToken(request);if(token){
        const tokenHash=crypto.createHash('sha256').update(token).digest('hex');
        const sessionRow=await mysqlQuery(`SELECT id,user_id FROM auth_sessions WHERE token_hash=${sqlLiteral(tokenHash)} LIMIT 1`);
        if(sessionRow){
          const [sessionId,userId]=sessionRow.split('\t');
          await archiveSession(Number(userId),Number(sessionId),'logout');
        }
        const sessionIdentity=await mysqlQuery(`SELECT user_id FROM auth_sessions WHERE token_hash=${sqlLiteral(tokenHash)} LIMIT 1`); if(sessionIdentity){const uid=Number(sessionIdentity);const sid=await mysqlQuery(`SELECT shop_id FROM users WHERE id=${uid} LIMIT 1`);if(sid)await mysqlQuery(`DELETE FROM documents WHERE shop_id=${Number(sid)} AND verification_status<>'VERIFIED'`)}
        await mysqlQuery(`DELETE FROM auth_sessions WHERE token_hash=${sqlLiteral(tokenHash)}`);
      }
      return send(response,200,{loggedOut:true});
    }
    if(request.method==='GET'&&url.pathname==='/api/auth/sessions'){
      await ensureSessionMetaTable();
      // Remove stale/non-functional sessions before reporting active sessions.
      // Keep the current session and any session that has sent a recent heartbeat.
      await mysqlQuery(`DELETE s FROM auth_sessions s LEFT JOIN auth_session_meta m ON m.session_id=s.id WHERE s.user_id=${Number(identity.userId)} AND s.id<>${Number(identity.sessionId)} AND s.expires_at>NOW() AND COALESCE(m.last_seen_at,s.created_at)<DATE_SUB(NOW(),INTERVAL 90 SECOND)`);
      const activeRows=await mysqlQuery(`SELECT s.id,u.name,u.email,s.created_at,s.expires_at,
        COALESCE(m.ip_address,'Unknown') AS ip_address,
        COALESCE(m.browser,'Unknown browser') AS browser,
        COALESCE(m.device,'Unknown device') AS device,
        COALESCE(m.operating_system,'Unknown OS') AS operating_system,
        COALESCE(m.timezone,'') AS timezone,
        COALESCE(DATE_FORMAT(m.last_seen_at,'%Y-%m-%d %H:%i:%s'),DATE_FORMAT(s.created_at,'%Y-%m-%d %H:%i:%s')) AS last_seen_at,
        CASE WHEN s.expires_at>NOW() AND COALESCE(m.last_seen_at,s.created_at)>=DATE_SUB(NOW(),INTERVAL 90 SECOND) THEN 1 ELSE 0 END AS active
        FROM auth_sessions s JOIN users u ON u.id=s.user_id
        LEFT JOIN auth_session_meta m ON m.session_id=s.id
        WHERE s.user_id=${Number(identity.userId)} AND s.expires_at>NOW()
        ORDER BY active DESC,s.created_at DESC`);
      const historyRows=await mysqlQuery(`SELECT h.id,h.session_id,u.name,u.email,h.started_at,h.ended_at,h.end_reason,h.ip_address,h.browser,h.device,h.operating_system,h.timezone
        FROM auth_session_history h JOIN users u ON u.id=h.user_id
        WHERE h.user_id=${Number(identity.userId)}
        ORDER BY h.ended_at DESC LIMIT 20`);
      const activeSessions=activeRows?activeRows.split(/\r?\n/).filter(Boolean).map(line=>{
        const [id,name,email,createdAt,expiresAt,ip,browser,device,os,timezone,lastSeen,active]=line.split('\t');
        return {id:Number(id),name,email,startedAt:createdAt,expiresAt,ip,browser,device,os,timezone,lastSeen,active:Boolean(Number(active)),current:Number(id)===Number(identity.sessionId),history:false};
      }):[];
      const history=historyRows?historyRows.split(/\r?\n/).filter(Boolean).map(line=>{
        const [id,sessionId,name,email,startedAt,endedAt,reason,ip,browser,device,os,timezone]=line.split('\t');
        return {id:`h-${id}`,sessionId:Number(sessionId)||null,name,email,startedAt,endedAt,reason,ip,browser,device,os,timezone,active:false,current:false,history:true};
      }):[];
      return send(response,200,{sessions:[...activeSessions,...history]});
    }
    if(request.method==='POST'&&url.pathname==='/api/auth/session-heartbeat'){
      await ensureSessionMetaTable();
      const body=await readJson(request),timezone=String(body.timezone||'').slice(0,80);
      const meta=sessionClientMeta(request);
      await mysqlQuery(`INSERT INTO auth_session_meta (session_id,ip_address,browser,device,operating_system,timezone,last_seen_at)
        VALUES (${Number(identity.sessionId)},${sqlLiteral(meta.ip)},${sqlLiteral(meta.browser)},${sqlLiteral(meta.device)},${sqlLiteral(meta.os)},${sqlLiteral(timezone)},NOW())
        ON DUPLICATE KEY UPDATE ip_address=VALUES(ip_address),browser=VALUES(browser),device=VALUES(device),operating_system=VALUES(operating_system),timezone=VALUES(timezone),last_seen_at=NOW()`);
      return send(response,200,{active:true});
    }
    if(request.method==='POST'&&url.pathname==='/api/auth/sessions/logout'){
      const body=await readJson(request),sessionId=Number(body.sessionId);
      if(!sessionId)return send(response,400,{error:'Session id is required.'});
      const owned=await mysqlQuery(`SELECT id FROM auth_sessions WHERE id=${sessionId} AND user_id=${Number(identity.userId)} LIMIT 1`);
      if(!owned)return send(response,404,{error:'That session is no longer available.'});
      await archiveSession(identity.userId,sessionId,'logout');
      await mysqlQuery(`DELETE FROM auth_sessions WHERE id=${sessionId} AND user_id=${Number(identity.userId)}`);
      return send(response,200,{loggedOut:true,current:Number(sessionId)===Number(identity.sessionId)});
    }
    if(request.method==='DELETE'&&url.pathname==='/api/auth/session-history'){
      await ensureSessionMetaTable();
      await mysqlQuery(`DELETE FROM auth_session_history WHERE user_id=${Number(identity.userId)}`);
      return send(response,200,{deleted:true,all:true});
    }
    if(request.method==='DELETE'&&/^\/api\/auth\/session-history\/[^/]+$/.test(url.pathname)){
      const raw=decodeURIComponent(url.pathname.split('/').pop()||'');
      if(!/^h-\d+$/.test(raw))return send(response,400,{error:'Invalid session history id.'});
      const historyId=Number(raw.slice(2));
      if(!Number.isSafeInteger(historyId)||historyId<=0)return send(response,400,{error:'Invalid session history id.'});
      const owned=await mysqlQuery(`SELECT id FROM auth_session_history WHERE id=${historyId} AND user_id=${Number(identity.userId)} LIMIT 1`);
      if(!owned)return send(response,404,{error:'Session history entry not found.'});
      await mysqlQuery(`DELETE FROM auth_session_history WHERE id=${historyId} AND user_id=${Number(identity.userId)}`);
      return send(response,200,{deleted:true,id:`h-${historyId}`});
    }

    if(request.method==='GET'&&url.pathname==='/api/support/tickets'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      await ensureExtendedSchema();
      const out=await mysqlQuery(`SELECT JSON_OBJECT('id',id,'ticketNo',ticket_no,'subject',subject,'problemDetails',problem_details,'status',status,'resolutionNotes',COALESCE(resolution_notes,''),'createdAt',created_at,'resolvedAt',resolved_at) FROM support_tickets WHERE shop_id=${shopScope} ORDER BY created_at DESC,id DESC LIMIT 100`);
      return send(response,200,{tickets:out?String(out).split(/\r?\n/).filter(Boolean).map(x=>JSON.parse(x)):[]});
    }
    if(request.method==='POST'&&url.pathname==='/api/support/tickets'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      await ensureExtendedSchema();
      const b=await readJson(request),subject=String(b.subject||'').trim(),details=String(b.problemDetails||b.details||'').trim();
      if(!subject||!details)return send(response,400,{error:'Ticket subject and problem details are required.'});
      if(subject.length>255||details.length>10000)return send(response,400,{error:'Support ticket content is too long.'});
      const ticketNo=`TKT-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      await mysqlQuery(`INSERT INTO support_tickets (ticket_no,shop_id,sender_email,subject,problem_details) VALUES (${sqlLiteral(ticketNo)},${shopScope},${sqlLiteral(String(identity.email||''))},${sqlLiteral(subject)},${sqlLiteral(details)})`);
      return send(response,201,{saved:true,ticketNo});
    }
    if(request.method==='GET'&&url.pathname==='/api/payment-config')return send(response,200,{keyId:keyId||null,enabled:Boolean(keyId&&keySecret)});
    if(request.method==='GET'&&url.pathname==='/api/auth/providers')return send(response,200,{providers:{
      google:{enabled:Boolean(googleClientId&&googleClientSecret),startUrl:'/api/auth/google/start'},
      microsoft:{enabled:Boolean(microsoftClientId&&microsoftClientSecret),startUrl:'/api/auth/microsoft/start'},
      apple:{enabled:Boolean(appleServiceId&&appleTeamId&&appleKeyId&&applePrivateKey),startUrl:'/api/auth/apple/start'},
      phone:{enabled:Boolean(msg91AuthKey&&msg91TemplateId),startUrl:'/api/auth/phone/start'}
    },localIdentityFallback});
    if(request.method==='GET'&&url.pathname==='/api/database-health'){
      await mysqlQuery('SELECT 1');return send(response,200,{connected:true,shopId:Number(env('SHOP_ID')||1)});
    }

    if(request.method==='GET'&&url.pathname==='/api/business-settings'){
      await ensureExtendedSchema();
      await mysqlQuery(`INSERT INTO shop_settings (shop_id) VALUES (${shopScope}) ON DUPLICATE KEY UPDATE shop_id=shop_id`);
      const row=await mysqlQuery(`SELECT invoice_prefix,sales_return_prefix,purchase_return_prefix,upi_id,customer_id_prefix,customer_id_start_number,customer_id_next_number,supplier_id_prefix,supplier_id_start_number,supplier_id_next_number,low_stock,expiry_days,notify_low_stock,notify_expiry FROM shop_settings WHERE shop_id=${shopScope} LIMIT 1`);
      const [invoicePrefix,salesReturnPrefix,purchaseReturnPrefix,upiId,customerIdPrefix,customerIdStartNumber,customerIdNextNumber,supplierIdPrefix,supplierIdStartNumber,supplierIdNextNumber,lowStock,expiryDays,notifyLowStock,notifyExpiry]=(row||'').split('\t');
      return send(response,200,{configured:Boolean(row),settings:{invoicePrefix,salesReturnPrefix,purchaseReturnPrefix,upiId,customerIdPrefix,customerIdStartNumber:Number(customerIdStartNumber||1),customerIdNextNumber:Number(customerIdNextNumber||1),supplierIdPrefix,supplierIdStartNumber:Number(supplierIdStartNumber||1),supplierIdNextNumber:Number(supplierIdNextNumber||1),lowStock:Number(lowStock||10),expiryDays:Number(expiryDays||60),notifyLowStock:Boolean(Number(notifyLowStock)),notifyExpiry:Boolean(Number(notifyExpiry))}});
    }
    if(request.method==='PUT'&&url.pathname==='/api/business-settings'){
      if(!requireAdminRole())return;
      await ensureExtendedSchema();const body=await readJson(request);await mysqlQuery(`INSERT INTO shop_settings (shop_id) VALUES (${shopScope}) ON DUPLICATE KEY UPDATE shop_id=shop_id`);
      const allowed=['invoicePrefix','salesReturnPrefix','purchaseReturnPrefix','upiId','customerIdPrefix','customerIdStartNumber','customerIdNextNumber','supplierIdPrefix','supplierIdStartNumber','supplierIdNextNumber','lowStock','expiryDays','notifyLowStock','notifyExpiry'];
      const cols={invoicePrefix:'invoice_prefix',salesReturnPrefix:'sales_return_prefix',purchaseReturnPrefix:'purchase_return_prefix',upiId:'upi_id',customerIdPrefix:'customer_id_prefix',customerIdStartNumber:'customer_id_start_number',customerIdNextNumber:'customer_id_next_number',supplierIdPrefix:'supplier_id_prefix',supplierIdStartNumber:'supplier_id_start_number',supplierIdNextNumber:'supplier_id_next_number',lowStock:'low_stock',expiryDays:'expiry_days',notifyLowStock:'notify_low_stock',notifyExpiry:'notify_expiry'};
      for(const k of allowed)if(Object.prototype.hasOwnProperty.call(body,k)){let v=body[k];if(/Prefix$/.test(k)){v=String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);if(v.length<2)continue}if(['customerIdStartNumber','customerIdNextNumber','supplierIdStartNumber','supplierIdNextNumber','lowStock','expiryDays'].includes(k))v=Math.max(1,Math.min(999999,Number(v)||1));if(['notifyLowStock','notifyExpiry'].includes(k))v=v?1:0;await mysqlQuery(`UPDATE shop_settings SET ${cols[k]}=${['notifyLowStock','notifyExpiry'].includes(k)?v:sqlLiteral(v)} WHERE shop_id=${shopScope}`)}
      const saved=await mysqlQuery(`SELECT invoice_prefix,sales_return_prefix,purchase_return_prefix,upi_id,customer_id_prefix,customer_id_start_number,customer_id_next_number,supplier_id_prefix,supplier_id_start_number,supplier_id_next_number,low_stock,expiry_days,notify_low_stock,notify_expiry FROM shop_settings WHERE shop_id=${shopScope} LIMIT 1`);
      const [invoicePrefix,salesReturnPrefix,purchaseReturnPrefix,upiId,customerIdPrefix,customerIdStartNumber,customerIdNextNumber,supplierIdPrefix,supplierIdStartNumber,supplierIdNextNumber,lowStock,expiryDays,notifyLowStock,notifyExpiry]=(saved||'').split('\t');
      return send(response,200,{saved:true,settings:{invoicePrefix,salesReturnPrefix,purchaseReturnPrefix,upiId,customerIdPrefix,customerIdStartNumber:Number(customerIdStartNumber||1),customerIdNextNumber:Number(customerIdNextNumber||1),supplierIdPrefix,supplierIdStartNumber:Number(supplierIdStartNumber||1),supplierIdNextNumber:Number(supplierIdNextNumber||1),lowStock:Number(lowStock||10),expiryDays:Number(expiryDays||60),notifyLowStock:Boolean(Number(notifyLowStock)),notifyExpiry:Boolean(Number(notifyExpiry))}});
    }
    if(request.method==='POST'&&url.pathname==='/api/entities/next-id'){
      await ensureExtendedSchema();
      const body=await readJson(request),type=String(body.type||'').toLowerCase();
      if(!['customers','suppliers'].includes(type))return send(response,400,{error:'Entity type must be customers or suppliers.'});
      const customer=type==='customers',prefixCol=customer?'customer_id_prefix':'supplier_id_prefix',nextCol=customer?'customer_id_next_number':'supplier_id_next_number',startCol=customer?'customer_id_start_number':'supplier_id_start_number',idCol=customer?'customer_id':'supplier_id';
      const lockName=`msms_${customer?'customer':'supplier'}_id_${Number(shopScope)}`;
      const lockResult=await mysqlQuery(`SELECT GET_LOCK(${sqlLiteral(lockName)},10)`);
      if(String(lockResult).trim()!=='1')return send(response,503,{error:'Could not allocate a unique ID right now. Please try again.'});
      try{
        await mysqlQuery(`INSERT INTO shop_settings (shop_id) VALUES (${shopScope}) ON DUPLICATE KEY UPDATE shop_id=shop_id`);
        const row=await mysqlQuery(`SELECT ${prefixCol},${nextCol},${startCol} FROM shop_settings WHERE shop_id=${shopScope} LIMIT 1`);
        let [prefix,next,start]=(row||'').split('\t');prefix=(prefix|| (customer?'PM':'SUP')).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);next=Math.max(Number(next)||1,Number(start)||1);
        if(prefix.length<2)prefix=customer?'PM':'SUP';
        let id='';
        while(next<=999999){const candidate=prefix+String(next).padStart(6,'0');const exists=await mysqlQuery(`SELECT id FROM ${customer?'customers':'suppliers'} WHERE shop_id=${shopScope} AND ${idCol}=${sqlLiteral(candidate)} LIMIT 1`);if(!exists){id=candidate;break}next++}
        if(!id)throw new Error(`${customer?'Customer':'Supplier'} ID sequence limit reached.`);
        await mysqlQuery(`UPDATE shop_settings SET ${nextCol}=${next+1} WHERE shop_id=${shopScope}`);
        return send(response,200,{id,prefix,number:next});
      }finally{try{await mysqlQuery(`SELECT RELEASE_LOCK(${sqlLiteral(lockName)})`)}catch{}}
    }
    if(request.method==='POST'&&url.pathname==='/api/entities/resolve-id'){
      await ensureExtendedSchema();
      const body=await readJson(request),type=String(body.type||'').toLowerCase();
      if(!['customers','suppliers'].includes(type))return send(response,400,{error:'Entity type must be customers or suppliers.'});
      const name=String(body.name||'').trim(),mobile=String(body.mobile||'').trim();
      if(!name)return send(response,400,{error:'Entity name is required.'});
      const customer=type==='customers',table=customer?'customers':'suppliers',idCol=customer?'customer_id':'supplier_id';
      let existing=mobile
        ? await mysqlQuery(`SELECT id,${idCol} FROM ${table} WHERE shop_id=${shopScope} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(name)})) AND mobile=${sqlLiteral(mobile)} ORDER BY id LIMIT 1`)
        : '';
      if(!existing)existing=await mysqlQuery(`SELECT id,${idCol} FROM ${table} WHERE shop_id=${shopScope} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(name)})) ORDER BY id LIMIT 1`);
      if(existing){const a=String(existing).split('\t');if(String(a[1]||'').trim())return send(response,200,{id:String(a[1]).trim(),existing:true,dbId:Number(a[0])});}
      const lockName=`msms_entity_resolve_${shopScope}_${type}`;
      const got=await mysqlQuery(`SELECT GET_LOCK(${sqlLiteral(lockName)},10)`);
      if(String(got).trim()!=='1')return send(response,503,{error:'Could not allocate a unique ID right now.'});
      try{
        const prefixCol=customer?'customer_id_prefix':'supplier_id_prefix',nextCol=customer?'customer_id_next_number':'supplier_id_next_number',startCol=customer?'customer_id_start_number':'supplier_id_start_number';
        await mysqlQuery(`INSERT INTO shop_settings (shop_id) VALUES (${shopScope}) ON DUPLICATE KEY UPDATE shop_id=shop_id`);
        const row=await mysqlQuery(`SELECT ${prefixCol},${nextCol},${startCol} FROM shop_settings WHERE shop_id=${shopScope} LIMIT 1`);
        let [prefix,next,start]=String(row||'').split('\t');prefix=(prefix|| (customer?'PM':'SUP')).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)||(customer?'PM':'SUP');next=Math.max(Number(next)||1,Number(start)||1);
        let id='';while(next<=999999){const candidate=prefix+String(next).padStart(6,'0');const used=await mysqlQuery(`SELECT id FROM ${table} WHERE shop_id=${shopScope} AND ${idCol}=${sqlLiteral(candidate)} LIMIT 1`);if(!used){id=candidate;break}next++}
        if(!id)throw new Error(`${customer?'Customer':'Supplier'} ID sequence limit reached.`);
        /* resolve-id is a preview/read operation. It must not consume the next
           sequence number before the business record is actually saved. The save
           transaction allocates the number atomically with nextEntityId(). */
        return send(response,200,{id,existing:false,dbId:null,preview:true});
      }finally{try{await mysqlQuery(`SELECT RELEASE_LOCK(${sqlLiteral(lockName)})`)}catch{}}
    }

    if((request.method==='GET'||request.method==='PUT')&&url.pathname==='/api/entities'){
      await ensureExtendedSchema();await ensureSupplierIdentityIntegrity();
      /* GET keeps the query-string contract. PUT also accepts `type` in the
         JSON body because the frontend durable-sync clients send the entity
         type there. This avoids a false 400 when the URL has no ?type=... . */
      let type=String(url.searchParams.get('type')||'').toLowerCase();
      let body=null;
      if(request.method==='PUT'){
        body=await readJson(request);
        if(!type) type=String(body?.type||'').toLowerCase();
      }
      if(!['customers','suppliers'].includes(type))return send(response,400,{error:'Entity type must be customers or suppliers.'});
      const customer=type==='customers',table=customer?'customers':'suppliers',idCol=customer?'customer_id':'supplier_id';
      if(request.method==='GET' && (url.pathname==='/health' || url.pathname==='/api/health')){
      return send(response,200,{ok:true,service:'medical-store-management-system'});
    }

    if(request.method==='GET'){
        const output=await mysqlQuery(customer?`SELECT id,customer_id,name,customer_type,mobile,email,address,city,state,pin,doctor,prescription FROM customers WHERE shop_id=${shopScope} ORDER BY id DESC`:`SELECT id,supplier_id,name,mobile,email,address,city,state,pin,gstin,supplier_invoice,payment_mode FROM suppliers WHERE shop_id=${shopScope} ORDER BY id DESC`);
        const records=output?output.split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');return customer?{id:Number(a[0]),customerId:a[1],name:a[2],customerType:a[3],mobile:a[4],email:a[5],address:a[6],city:a[7],state:a[8],pin:a[9],doctor:a[10],prescription:a[11]}:{id:Number(a[0]),supplierId:a[1],name:a[2],mobile:a[3],email:a[4],address:a[5],city:a[6],state:a[7],pin:a[8],gstin:a[9],supplierInvoice:a[10],paymentMode:a[11]}}):[];
        /* Financial fields are derived from the same relational transactions used by
           Dues. They are returned with every row so the entity table never falls
           back to hard-coded zero/blank values. */
        const due=await dueSnapshotForShop(Number(shopScope),customer?'sale':'purchase');
        const dueById=new Map(),dueByParty=new Map();
        for(const r of (due.records||[])){
          const key=customer?Number(r.partyId||0):Number(r.partyId||0);
          if(key>0)dueById.set(key,(dueById.get(key)||0)+Math.max(0,Number(r.balance||0)));
          const partyKey=String(r.party||'').trim().toLowerCase();
          if(partyKey)dueByParty.set(partyKey,(dueByParty.get(partyKey)||0)+Math.max(0,Number(r.balance||0)));
        }
        const aggregate=await mysqlQuery(customer
          ?`SELECT c.id,COALESCE(SUM(i.grand_total),0),MAX(i.invoice_date) FROM customers c LEFT JOIN invoices i ON i.customer_id=c.id AND i.shop_id=c.shop_id AND i.status='COMPLETED' WHERE c.shop_id=${shopScope} GROUP BY c.id`
          :`SELECT s.id,COALESCE(SUM(p.total_amount),0),MAX(p.purchase_date) FROM suppliers s LEFT JOIN purchases p ON p.supplier_id=s.id AND p.shop_id=s.shop_id AND p.status<>'CANCELLED' WHERE s.shop_id=${shopScope} GROUP BY s.id`);
        const financial=new Map();
        String(aggregate||'').split(/\r?\n/).filter(Boolean).forEach(line=>{const a=line.split('\t');financial.set(Number(a[0]||0),{totalPurchase:Number(a[1]||0),lastPurchase:a[2]||''})});
        for(const r of records){
          const f=financial.get(Number(r.id))||{totalPurchase:0,lastPurchase:''};
          r.totalPurchase=f.totalPurchase;r.lastPurchase=f.lastPurchase;
          r.outstanding=Number(dueById.get(Number(r.id))||0);
          if(!customer && !r.outstanding) r.outstanding=Number(dueByParty.get(String(r.name||'').trim().toLowerCase())||0);
          /* Final supplier fallback: calculate the payable directly from the
             supplier's credit purchases, subtracting recorded purchase payments
             and purchase returns. This keeps the Suppliers table aligned with
             Purchase Dues even when a legacy due row has an unresolved party id. */
          if(!customer && !r.outstanding){
            const supplierDue=await mysqlQuery(`SELECT COALESCE(SUM(GREATEST(0,p.total_amount-COALESCE(p.paid_amount,0)-COALESCE((SELECT SUM(rr.return_amount) FROM returns rr WHERE rr.shop_id=p.shop_id AND rr.return_type='PURCHASE' AND rr.reference_id=p.id),0))),0) FROM purchases p WHERE p.shop_id=${shopScope} AND p.supplier_id=${Number(r.id)} AND p.status<>'CANCELLED' AND LOWER(TRIM(COALESCE(p.payment_mode,'')))='credit'`);
            r.outstanding=Number(supplierDue||0);
          }
          r.credit=r.outstanding>0;
        }
        return send(response,200,{records});
      }
      const records=Array.isArray(body?.records)?body.records:[],saved=[];
      for(const raw of records){
        const name=String(raw.name||'').trim();if(!name)continue;
        const mobile=String(raw.mobile||'').trim();
        let existingRow=null;
        const rawDbId=Number(raw.id||0);
        if(rawDbId>0)existingRow=await mysqlQuery(`SELECT id,${idCol} FROM ${table} WHERE id=${rawDbId} AND shop_id=${shopScope} LIMIT 1`);
        // If the browser sends an ID that already exists in this shop, treat it
        // as an UPDATE target. This is safe because a supplied ID can never
        // create a new row; new rows still receive IDs only from nextEntityId().
        const rawEntityId=String(raw[customer?'customerId':'supplierId']||'').trim();
        if(!existingRow&&rawEntityId)existingRow=await mysqlQuery(`SELECT id,${idCol} FROM ${table} WHERE shop_id=${shopScope} AND ${idCol}=${sqlLiteral(rawEntityId)} LIMIT 1`);
        if(!existingRow&&mobile)existingRow=await mysqlQuery(`SELECT id,${idCol} FROM ${table} WHERE shop_id=${shopScope} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(name)})) AND mobile=${sqlLiteral(mobile)} ORDER BY id LIMIT 1`);
        if(!existingRow)existingRow=await mysqlQuery(`SELECT id,${idCol} FROM ${table} WHERE shop_id=${shopScope} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(name)})) AND COALESCE(mobile,'')='' AND ${sqlLiteral(mobile)}='' ORDER BY id LIMIT 1`);
        let dbId=0,id='';
        if(existingRow){
          const a=String(existingRow).split('\t');dbId=Number(a[0]);id=String(a[1]||'').trim();
          if(!id){id=await nextEntityId(type,shopScope)}
        }else{
          /* A browser may send an ID previously allocated by /api/entities/next-id.
             Accept it only when it has the configured shape and is still unused.
             Arbitrary/stale IDs are rejected by falling back to the DB allocator. */
          const supplied=String(raw[customer?'customerId':'supplierId']||'').trim().toUpperCase();
          const prefixRow=await mysqlQuery(`SELECT ${customer?'customer_id_prefix':'supplier_id_prefix'} FROM shop_settings WHERE shop_id=${shopScope} LIMIT 1`);
          const configuredPrefix=String(prefixRow|| (customer?'PM':'SUP')).split('\t')[0].toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)||(customer?'PM':'SUP');
          const validShape=new RegExp('^'+configuredPrefix.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'[0-9]{6}$').test(supplied);
          const alreadyUsed=validShape?await mysqlQuery(`SELECT id FROM ${table} WHERE shop_id=${shopScope} AND ${idCol}=${sqlLiteral(supplied)} LIMIT 1`):'';
          id=validShape&&!alreadyUsed?supplied:await nextEntityId(type,shopScope);
        }
        if(customer){
          if(dbId)await mysqlQuery(`UPDATE customers SET name=${sqlLiteral(name)},customer_id=${sqlLiteral(id)},customer_type=${sqlLiteral(String(raw.customerType||'Retail'))},mobile=${sqlLiteral(mobile)},email=${sqlLiteral(raw.email||'')},address=${sqlLiteral(raw.address||'')},city=${sqlLiteral(raw.city||'')},state=${sqlLiteral(raw.state||'')},pin=${sqlLiteral(raw.pin||'')},doctor=${sqlLiteral(raw.doctor||'')},prescription=${sqlLiteral(raw.prescription||'')} WHERE id=${dbId} AND shop_id=${shopScope}`);
          else await mysqlQuery(`INSERT INTO customers (shop_id,name,mobile,address,customer_id,customer_type,email,city,state,pin,doctor,prescription) VALUES (${shopScope},${sqlLiteral(name)},${sqlLiteral(mobile)},${sqlLiteral(raw.address||'')},${sqlLiteral(id)},${sqlLiteral(String(raw.customerType||'Retail'))},${sqlLiteral(raw.email||'')},${sqlLiteral(raw.city||'')},${sqlLiteral(raw.state||'')},${sqlLiteral(raw.pin||'')},${sqlLiteral(raw.doctor||'')},${sqlLiteral(raw.prescription||'')})`);
        }else{
          if(dbId)await mysqlQuery(`UPDATE suppliers SET name=${sqlLiteral(name)},supplier_id=${sqlLiteral(id)},mobile=${sqlLiteral(mobile)},email=${sqlLiteral(raw.email||'')},address=${sqlLiteral(raw.address||'')},city=${sqlLiteral(raw.city||'')},state=${sqlLiteral(raw.state||'')},pin=${sqlLiteral(raw.pin||'')},gstin=${sqlLiteral(raw.gstin||'')},supplier_invoice=${sqlLiteral(raw.supplierInvoice||'')},payment_mode=${sqlLiteral(raw.paymentMode||'')} WHERE id=${dbId} AND shop_id=${shopScope}`);
          else await mysqlQuery(`INSERT INTO suppliers (shop_id,name,mobile,address,supplier_id,email,city,state,pin,gstin,supplier_invoice,payment_mode) VALUES (${shopScope},${sqlLiteral(name)},${sqlLiteral(mobile)},${sqlLiteral(raw.address||'')},${sqlLiteral(id)},${sqlLiteral(raw.email||'')},${sqlLiteral(raw.city||'')},${sqlLiteral(raw.state||'')},${sqlLiteral(raw.pin||'')},${sqlLiteral(raw.gstin||'')},${sqlLiteral(raw.supplierInvoice||'')},${sqlLiteral(raw.paymentMode||'')})`);
        }
        saved.push({...raw,id:dbId||undefined,[customer?'customerId':'supplierId']:id,name,mobile,email:String(raw.email||''),address:String(raw.address||''),city:String(raw.city||''),state:String(raw.state||''),pin:String(raw.pin||''),...(customer?{customerType:String(raw.customerType||'Retail'),doctor:String(raw.doctor||''),prescription:String(raw.prescription||'')}:{gstin:String(raw.gstin||''),supplierInvoice:String(raw.supplierInvoice||''),paymentMode:String(raw.paymentMode||'')})});
      }
      return send(response,200,{saved:true,records:saved});
    }

    /* Authoritative Dues source: both Sales Dues and Purchase Dues read the
       same relational records and the same successful payment ledger. The
       browser app-state cache is intentionally excluded from this calculation. */
    if(request.method==='GET'&&url.pathname==='/api/purchases'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      await ensureExtendedSchema();
      try{await ensureTransactionEntityIntegrity()}catch(e){console.warn('Purchase list identity repair skipped:',e.message)}
      try{await ensureSupplierIdentityIntegrity()}catch(e){console.warn('Purchase list supplier identity repair skipped:',e.message)}
      const sid=Number(identity.shopId);
      const out=await mysqlQuery(`SELECT p.id,p.order_no,p.purchase_date,p.payment_mode,p.total_amount,p.paid_amount,p.item_discount_amount,p.subtotal_discount_percent,p.subtotal_discount_amount,COALESCE(p.gst_amount,0),COALESCE(p.round_off,0),p.status,COALESCE(s.name,'') FROM purchases p LEFT JOIN suppliers s ON s.id=(SELECT sx.id FROM suppliers sx WHERE sx.shop_id=p.shop_id AND (sx.id=p.supplier_id OR CAST(sx.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) OR (CAST(p.supplier_id AS UNSIGNED)>0 AND RIGHT(CAST(sx.supplier_id AS CHAR),6)=LPAD(CAST(p.supplier_id AS UNSIGNED),6,'0'))) ORDER BY CASE WHEN CAST(sx.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) THEN 0 WHEN sx.id=p.supplier_id THEN 1 ELSE 2 END,sx.id LIMIT 1) WHERE p.shop_id=${sid} AND p.status<>'CANCELLED' ORDER BY p.purchase_date DESC,p.id DESC LIMIT 500`);
      const purchases=String(out||'').split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');return {id:Number(a[0]||0),orderNo:a[1]||'',date:a[2]||'',payment:a[3]||'',total:Number(a[4]||0),paidAmount:Number(a[5]||0),itemDiscountAmount:Number(a[6]||0),subtotalDiscountPercent:Number(a[7]||0),subtotalDiscountAmount:Number(a[8]||0),gstAmount:Number(a[9]||0),roundOff:Number(a[10]||0),status:a[11]||'',supplier:a[12]||'Supplier unavailable',balance:Math.max(0,Number(a[4]||0)-Number(a[5]||0))};});
      return send(response,200,{purchases});
    }
    if(request.method==='GET'&&url.pathname==='/api/purchases/persistent'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      await ensureExtendedSchema();
      const id=Number(url.searchParams.get('id')||0); if(!id)return send(response,400,{error:'Purchase ID is required.'});
      const sid=Number(identity.shopId);
      const row=await mysqlQuery(`SELECT p.id,p.order_no,p.purchase_date,p.payment_mode,p.total_amount,p.paid_amount,p.item_discount_amount,p.subtotal_discount_percent,p.subtotal_discount_amount,COALESCE(p.gst_amount,0),COALESCE(p.round_off,0),p.status,COALESCE(s.name,''),COALESCE(s.mobile,''),COALESCE(s.email,''),COALESCE(s.address,''),COALESCE(s.city,''),COALESCE(s.state,''),COALESCE(s.pin,''),COALESCE(s.gstin,'') FROM purchases p LEFT JOIN suppliers s ON s.id=(SELECT sx.id FROM suppliers sx WHERE sx.shop_id=p.shop_id AND (sx.id=p.supplier_id OR CAST(sx.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) OR (CAST(p.supplier_id AS UNSIGNED)>0 AND RIGHT(CAST(sx.supplier_id AS CHAR),6)=LPAD(CAST(p.supplier_id AS UNSIGNED),6,'0'))) ORDER BY CASE WHEN CAST(sx.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) THEN 0 WHEN sx.id=p.supplier_id THEN 1 ELSE 2 END,sx.id LIMIT 1) WHERE p.id=${id} AND p.shop_id=${sid} LIMIT 1`);
      if(!row)return send(response,404,{error:'Purchase order not found.'});
      const a=row.split('\t');
      const itemsOut=await mysqlQuery(`SELECT id,medicine_id,medicine_name,batch_no,expiry_date,quantity,unit,purchase_rate,selling_rate,mrp,discount_received_percent,discount_received_amount,amount FROM purchase_items WHERE purchase_id=${id} ORDER BY id`);
      const items=String(itemsOut||'').split(/\r?\n/).filter(Boolean).map(line=>{const x=line.split('\t');return {id:Number(x[0]),medicineId:x[1]?Number(x[1]):null,name:x[2]||'',batch:x[3]||'',expiry:x[4]||'',qty:Number(x[5]||0),unit:x[6]||'',purchaseRate:Number(x[7]||0),sellingRate:Number(x[8]||0),mrp:Number(x[9]||0),discountReceivedPercent:Number(x[10]||0),discountReceivedAmount:Number(x[11]||0),amount:Number(x[12]||0)}});
      const paymentsOut=await mysqlQuery(`SELECT id,payment_mode,amount,payment_status,paid_at,notes FROM payment_transactions WHERE shop_id=${sid} AND purchase_id=${id} ORDER BY paid_at ASC,id ASC`);
      const payments=String(paymentsOut||'').split(/\r?\n/).filter(Boolean).map(line=>{const x=line.split('\t');return {id:Number(x[0]),paymentMode:x[1]||'',amount:Number(x[2]||0),paymentStatus:x[3]||'',paidAt:x[4]||'',notes:x[5]||''}});
      return send(response,200,{purchase:{id:Number(a[0]),orderNo:a[1],purchaseDate:a[2],paymentMode:a[3],totalAmount:Number(a[4]||0),paidAmount:Number(a[5]||0),itemDiscountAmount:Number(a[6]||0),subtotalDiscountPercent:Number(a[7]||0),subtotalDiscountAmount:Number(a[8]||0),gstAmount:Number(a[9]||0),roundOff:Number(a[10]||0),status:a[11]||'',supplier:a[12]||'',supplierMobile:a[13]||'',supplierEmail:a[14]||'',supplierAddress:a[15]||'',city:a[16]||'',state:a[17]||'',pin:a[18]||'',gstin:a[19]||'',items,payments,balance:Math.max(0,Number(a[4]||0)-Number(a[5]||0))}});
    }
    /* Historical purchase supplier-reference repair. The canonical value stored
       in purchases.supplier_id is always suppliers.id. Older browser builds could
       persist a public Supplier ID / numeric legacy ID instead. The browser sends
       only an order number plus the supplier master details it already displayed;
       the server resolves that name against the live supplier table and updates the
       purchase FK. This is a data migration, not a display-only workaround. */
    if(request.method==='POST'&&url.pathname==='/api/supplier-reference-repair'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      try{
        await ensureExtendedSchema();
        await ensureInventorySchema();
        const sid=Number(identity.shopId),body=await readJson(request),rows=Array.isArray(body.purchases)?body.purchases:[];
        let repaired=0,unresolved=0,matched=0;
        for(const raw of rows.slice(0,5000)){
          const orderNo=String(raw.orderNo||'').trim(),name=String(raw.supplier||'').trim(),mobile=String(raw.mobile||'').trim(),publicId=String(raw.supplierId||'').trim();
          if(!orderNo)continue;
          const purchaseOut=await mysqlQuery(`SELECT id,supplier_id FROM purchases WHERE shop_id=${sid} AND order_no=${sqlLiteral(orderNo)} LIMIT 1`);
          if(!purchaseOut){unresolved++;continue;}
          const pa=String(purchaseOut).split('\t'),purchaseId=Number(pa[0]||0),current=String(pa[1]||'').trim();
          if(!purchaseId)continue;
          let supplierOut='';
          if(publicId)supplierOut=await mysqlQuery(`SELECT id,supplier_id FROM suppliers WHERE shop_id=${sid} AND supplier_id=${sqlLiteral(publicId)} LIMIT 1`);
          if(!supplierOut&&name&&mobile)supplierOut=await mysqlQuery(`SELECT id,supplier_id FROM suppliers WHERE shop_id=${sid} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(name)})) AND REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(mobile,''),' ',''),'-',''),'+91',''),'(', '') LIKE CONCAT('%',REPLACE(REPLACE(REPLACE(REPLACE(${sqlLiteral(mobile)},' ',''),'-',''),'+91',''),'(', ''),'%') ORDER BY id LIMIT 1`);
          if(!supplierOut&&name)supplierOut=await mysqlQuery(`SELECT id,supplier_id FROM suppliers WHERE shop_id=${sid} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(name)})) ORDER BY id LIMIT 1`);
          if(!supplierOut)continue;
          matched++;
          const sa=String(supplierOut).split('\t'),canonicalId=Number(sa[0]||0);
          if(!canonicalId)continue;
          if(String(current)!==String(canonicalId)){
            await mysqlQuery(`UPDATE purchases SET supplier_id=${canonicalId} WHERE id=${purchaseId} AND shop_id=${sid}`);
            await mysqlQuery(`UPDATE medicine_batches SET supplier_id=${canonicalId} WHERE shop_id=${sid} AND purchase_id=${purchaseId}`).catch(()=>{});
            repaired++;
          }
        }
        return send(response,200,{repaired,matched,unresolved,canonical:'suppliers.id'});
      }catch(e){return send(response,400,{error:e.message||'Supplier reference repair failed.'})}
    }

    if(request.method==='GET'&&url.pathname==='/api/due-summary'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      try{return send(response,200,await dueSnapshotForShop(Number(identity.shopId),url.searchParams.get('type')))}catch(e){return send(response,400,{error:e.message||'Due data could not be loaded.'})}
    }

    if(request.method==='POST'&&url.pathname==='/api/whatsapp/native-reminder-text'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      try{
        if(process.platform!=='win32')return send(response,501,{error:'Native WhatsApp Desktop text handoff is supported on Windows installations.'});
        const b=await readJson(request),phone=String(b.phone||'').replace(/\D/g,''),message=String(b.message||'');
        if(!/^91\d{10}$/.test(phone))return send(response,400,{error:'Customer mobile number is not valid.'});
        if(!message.trim())return send(response,400,{error:'Reminder text is empty.'});
        const stamp=Date.now(),textFile=path.join(os.tmpdir(),`pragati-whatsapp-text-${process.pid}-${stamp}.txt`);
        fs.writeFileSync(textFile,message,'utf8');
        const escapedTextFile=textFile.replace(/'/g,"''");
        const ps=`
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class NativeWhatsAppFocus {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  public const uint MOUSEEVENTF_LEFTDOWN=0x0002; public const uint MOUSEEVENTF_LEFTUP=0x0004;
}
'@
$ws=New-Object -ComObject WScript.Shell
function Set-ClipboardText([string]$Value){
  for($i=0;$i-lt 40;$i++){ try{ [System.Windows.Forms.Clipboard]::SetText($Value,[System.Windows.Forms.TextDataFormat]::UnicodeText); return $true }catch{ Start-Sleep -Milliseconds 150 } }
  return $false
}
function Get-WAProcess(){
  try{
    $p=Get-Process | Where-Object { $_.ProcessName -match '^(WhatsApp|WhatsAppBeta)$' -and $_.MainWindowHandle -ne 0 -and [NativeWhatsAppFocus]::IsWindowVisible($_.MainWindowHandle) } | Sort-Object MainWindowTitle -Descending | Select-Object -First 1
    return $p
  }catch{return $null}
}
function Activate-WA(){
  for($i=0;$i-lt 40;$i++){
    try{ if($ws.AppActivate('WhatsApp')){Start-Sleep -Milliseconds 500;return $true} }catch{}
    $p=Get-WAProcess
    if($p){ try{[NativeWhatsAppFocus]::ShowWindow($p.MainWindowHandle,9)|Out-Null;[NativeWhatsAppFocus]::SetForegroundWindow($p.MainWindowHandle)|Out-Null;Start-Sleep -Milliseconds 500;return $true}catch{} }
    Start-Sleep -Milliseconds 250
  }
  return $false
}
function Find-MessageEditor(){
  try{
    $root=[System.Windows.Automation.AutomationElement]::RootElement
    $wc=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Window)
    $wins=$root.FindAll([System.Windows.Automation.TreeScope]::Children,$wc)
    foreach($w in $wins){
      $name=[string]$w.Current.Name
      if($name -notmatch 'WhatsApp'){ continue }
      $all=$w.FindAll([System.Windows.Automation.TreeScope]::Descendants,(New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::IsEnabledProperty,$true)))
      $fallback=$null
      foreach($el in $all){
        try{
          if($el.Current.IsOffscreen){ continue }
          $ct=$el.Current.ControlType.ProgrammaticName
          $n=[string]$el.Current.Name
          if($ct -match 'Edit|Document|Text' -and ($n -match 'Type a message|message|संदेश|chat' -or $ct -match 'Document|Edit')){return $el}
          if($ct -match 'Edit|Document'){$fallback=$el}
        }catch{}
      }
      if($fallback){return $fallback}
    }
  }catch{}
  return $null
}
function Focus-Editor(){
  $el=Find-MessageEditor
  if($null -eq $el){return $false}
  try{$el.SetFocus();Start-Sleep -Milliseconds 250}catch{}
  try{
    $vp=$el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
    if($vp){return 'VALUE'}
  }catch{}
  return $true
}
function Click-MessageComposer(){
  $p=Get-WAProcess
  if($null -eq $p){ return $false }
  try{
    [NativeWhatsAppFocus]::ShowWindow($p.MainWindowHandle,9)|Out-Null
    [NativeWhatsAppFocus]::SetForegroundWindow($p.MainWindowHandle)|Out-Null
    Start-Sleep -Milliseconds 350
    $r=New-Object NativeWhatsAppFocus+RECT
    if(-not [NativeWhatsAppFocus]::GetWindowRect($p.MainWindowHandle,[ref]$r)){return $false}
    # WhatsApp Desktop composer is at the bottom of the conversation pane.
    # Click safely inside the composer, away from the microphone/send controls.
    $x=[int]($r.Right-420); $y=[int]($r.Bottom-58)
    if($x -lt $r.Left+300){$x=[int](($r.Left+$r.Right)/2)}
    if($y -lt $r.Top+150){$y=[int]($r.Bottom-80)}
    [NativeWhatsAppFocus]::SetCursorPos($x,$y)|Out-Null
    Start-Sleep -Milliseconds 100
    [NativeWhatsAppFocus]::mouse_event([NativeWhatsAppFocus]::MOUSEEVENTF_LEFTDOWN,0,0,0,[UIntPtr]::Zero)
    [NativeWhatsAppFocus]::mouse_event([NativeWhatsAppFocus]::MOUSEEVENTF_LEFTUP,0,0,0,[UIntPtr]::Zero)
    Start-Sleep -Milliseconds 200
    return $true
  }catch{return $false}
}
$message=[System.IO.File]::ReadAllText('${escapedTextFile}',[System.Text.Encoding]::UTF8)
if(-not (Set-ClipboardText $message)){throw 'Could not place reminder text on the Windows clipboard.'}
Start-Process 'whatsapp://send?phone=${phone}'
Start-Sleep -Milliseconds 1200
if(-not (Activate-WA)){throw 'WhatsApp Desktop could not be activated.'}
$done=$false
for($round=0;$round-lt 3 -and -not $done;$round++){
  Start-Sleep -Milliseconds (800 + ($round*700))
  $clicked=Click-MessageComposer
  $focus=Focus-Editor
  if($clicked -and $focus -ne 'VALUE'){$ws.SendKeys('^v');Start-Sleep -Milliseconds 900;$done=$true;continue}
  if($focus -eq 'VALUE'){
    try{
      $el=Find-MessageEditor
      $vp=$el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
      $vp.SetValue($message)
      Start-Sleep -Milliseconds 400
      $done=$true
    }catch{}
  } elseif($focus){
    $ws.SendKeys('^v');Start-Sleep -Milliseconds 900
    $done=$true
  }
  if(-not $done){
    try{[NativeWhatsAppFocus]::SetForegroundWindow((Get-WAProcess).MainWindowHandle)|Out-Null}catch{}
  }
}
if(-not $done){
  # Final deterministic keyboard fallback after WhatsApp has had time to load the selected chat.
  Activate-WA|Out-Null
  Start-Sleep -Milliseconds 700
  if(Click-MessageComposer){$ws.SendKeys('^v');Start-Sleep -Milliseconds 900}
  $done=$true
}
`;
        await new Promise((resolve,reject)=>{const p=childProcess.spawn('powershell.exe',['-NoProfile','-NonInteractive','-STA','-ExecutionPolicy','Bypass','-Command',ps],{windowsHide:true,stdio:['ignore','ignore','pipe']});let err='';p.stderr.on('data',d=>err+=d);p.on('error',reject);p.on('close',code=>code===0?resolve():reject(new Error(err.trim()||`Windows WhatsApp text handoff failed (exit ${code}).`))) });
        setTimeout(()=>{try{fs.unlinkSync(textFile)}catch{}},30000);
        return send(response,200,{opened:true,pasted:true,textPasted:true,imageSent:false,channel:'WHATSAPP',recipient:phone});
      }catch(e){return send(response,400,{error:e.message||'Native WhatsApp text handoff failed.'})}
    }

    if(request.method==='POST'&&url.pathname==='/api/whatsapp/native-reminder-image'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      try{
        if(process.platform!=='win32')return send(response,501,{error:'Native WhatsApp image handoff is supported on Windows installations.'});
        const b=await readJson(request),phone=String(b.phone||'').replace(/\D/g,''),data=String(b.imageBase64||'').replace(/^data:image\/png;base64,/i,''),message=String(b.message||'');
        if(!/^91\d{10}$/.test(phone))return send(response,400,{error:'Customer mobile number is not valid.'});
        if(!data||data.length<100)return send(response,400,{error:'Reminder image data is empty.'});
        if(!message.trim())return send(response,400,{error:'Reminder text is empty.'});
        const image=Buffer.from(data,'base64');
        if(image.length>5*1024*1024)return send(response,400,{error:'Reminder image is too large.'});
        const stamp=Date.now(),file=path.join(os.tmpdir(),`pragati-whatsapp-reminder-${process.pid}-${stamp}.png`),textFile=path.join(os.tmpdir(),`pragati-whatsapp-reminder-${process.pid}-${stamp}.txt`);
        fs.writeFileSync(file,image);fs.writeFileSync(textFile,message,'utf8');
        const escapedFile=file.replace(/'/g,"''"),escapedTextFile=textFile.replace(/'/g,"''");
        const ps=`
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class NativeWindowFocus {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
}
'@
function Set-ClipboardImage {
  param([string]$Path)
  for($i=0;$i -lt 8;$i++){
    try {
      $img=[System.Drawing.Image]::FromFile($Path)
      try { [System.Windows.Forms.Clipboard]::SetDataObject($img, $true) } finally { $img.Dispose() }
      return $true
    } catch { Start-Sleep -Milliseconds 250 }
  }
  return $false
}
function Set-ClipboardText {
  param([string]$Value)
  for($i=0;$i -lt 8;$i++){
    try { [System.Windows.Forms.Clipboard]::SetText($Value,[System.Windows.Forms.TextDataFormat]::UnicodeText); return $true } catch { Start-Sleep -Milliseconds 250 }
  }
  return $false
}
function Focus-WhatsAppCaption {
  try {
    $root=[System.Windows.Automation.AutomationElement]::RootElement
    $cond=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Window)
    $wins=$root.FindAll([System.Windows.Automation.TreeScope]::Children,$cond)
    foreach($w in $wins){
      $name=[string]$w.Current.Name
      if($name -match 'WhatsApp'){
        $edCond=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Edit)
        $eds=$w.FindAll([System.Windows.Automation.TreeScope]::Descendants,$edCond)
        $best=$null
        foreach($ed in $eds){
          try {
            if(-not $ed.Current.IsEnabled -or -not $ed.Current.IsOffscreen){
              $n=[string]$ed.Current.Name
              if($n -match 'caption|कैप्शन|message|संदेश|Type a message|Add a caption'){$best=$ed;break}
              if(-not $best){$best=$ed}
            }
          } catch {}
        }
        if($best){ try {$best.SetFocus();Start-Sleep -Milliseconds 250;return $true}catch{} }
      }
    }
  } catch {}
  return $false
}
if(-not (Set-ClipboardImage '${escapedFile}')) { throw 'Could not place reminder image on the Windows clipboard.' }
Start-Process 'whatsapp://send?phone=${phone}'
$ws=New-Object -ComObject WScript.Shell
$activated=$false
for($try=0;$try -lt 12 -and -not $activated;$try++){
  Start-Sleep -Milliseconds 500
  try { $activated=$ws.AppActivate('WhatsApp') } catch {}
  if(-not $activated){
    $proc=Get-Process | Where-Object { $_.ProcessName -match '^WhatsApp$' -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
    if($proc){ [NativeWindowFocus]::ShowWindow($proc.MainWindowHandle,5) | Out-Null; [NativeWindowFocus]::SetForegroundWindow($proc.MainWindowHandle) | Out-Null; $activated=$true }
  }
}
if(-not $activated){ throw 'WhatsApp Desktop could not be activated.' }
Start-Sleep -Milliseconds 1200
$ws.SendKeys('^v')
Start-Sleep -Milliseconds 3500
$caption=[System.IO.File]::ReadAllText('${escapedTextFile}',[System.Text.Encoding]::UTF8)
if(-not (Set-ClipboardText $caption)){ throw 'Could not place reminder text on the Windows clipboard.' }
Start-Sleep -Milliseconds 350
$focused=Focus-WhatsAppCaption
if(-not $focused){
  # WhatsApp's attachment preview normally places the caption field in the tab order.
  # Use a small fallback sequence only when UI Automation cannot expose the field.
  $ws.SendKeys('{TAB}')
  Start-Sleep -Milliseconds 250
}
$ws.SendKeys('^v')
Start-Sleep -Milliseconds 1200
`;
        await new Promise((resolve,reject)=>{const p=childProcess.spawn('powershell.exe',['-NoProfile','-NonInteractive','-STA','-ExecutionPolicy','Bypass','-Command',ps],{windowsHide:true,stdio:['ignore','ignore','pipe']});let err='';p.stderr.on('data',d=>err+=d);p.on('error',reject);p.on('close',code=>code===0?resolve():reject(new Error(err.trim()||`Windows handoff failed (exit ${code}).`)))});
        setTimeout(()=>{try{fs.unlinkSync(file)}catch{}try{fs.unlinkSync(textFile)}catch{}},60000);
        return send(response,200,{opened:true,pasted:true,textPasted:true,channel:'WHATSAPP',recipient:phone});
      }catch(e){return send(response,400,{error:e.message||'Native WhatsApp handoff failed.'})}
    }

    if(request.method==='POST'&&url.pathname==='/api/sales-dues/reminder'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      try{
        await ensureExtendedSchema();
        const b=await readJson(request),channel=String(b.channel||'').toUpperCase(),customerId=Number(b.customerId||0),reference=String(b.reference||'').trim(),customMessage=String(b.message||'').trim();
        if(!['SMS','WHATSAPP'].includes(channel))return send(response,400,{error:'Choose SMS or WhatsApp.'});
        if(!Number.isSafeInteger(customerId)||customerId<=0)return send(response,400,{error:'Customer contact is not available for this due.'});
        const customerOut=await mysqlQuery(`SELECT id,name,mobile FROM customers WHERE id=${customerId} AND shop_id=${Number(identity.shopId)} LIMIT 1`);if(!customerOut)return send(response,404,{error:'Customer not found.'});
        const ca=customerOut.split('\t'),name=String(ca[1]||'Customer').trim(),mobile=String(ca[2]||'').replace(/\D/g,'');
        if(!/^\d{10}$/.test(mobile)&&!/^91\d{10}$/.test(mobile))return send(response,400,{error:'Customer mobile number is not valid.'});
        const normalized=mobile.length===10?'91'+mobile:mobile;
        const dueSnapshot=await dueSnapshotForShop(Number(identity.shopId),'sale');
        const rec=(dueSnapshot.records||[]).find(x=>Number(x.partyId)===customerId&&(!reference||String(x.reference)===reference));
        const group=(dueSnapshot.groups||[]).find(x=>Number(x.customerId)===customerId);
        const due=reference&&rec?Number(rec.balance||0):Number(group?.total||0);
        if(due<=0)return send(response,400,{error:'This customer has no outstanding sales due.'});
        const shopOut=await mysqlQuery(`SELECT name,mobile,owner_name FROM shops WHERE id=${Number(identity.shopId)} LIMIT 1`),sa=String(shopOut||'').split('\t'),shopName=String(sa[0]||'Medical Store Management System').trim(),shopMobile=String(sa[1]||'').trim(),ownerName=String(sa[2]||'Registered Owner').trim();
        const invoice=reference||'सभी बकाया बिल';
        const dueAmount=`₹${due.toLocaleString('en-IN',{minimumFractionDigits:0,maximumFractionDigits:2})}`;
        const defaultMessage=`🙏 नमस्कार ${name} जी,\n\nआपके बिल की भुगतान राशि अभी बकाया है।\n\n🧾 बिल नंबर: ${invoice}\n💰 बकाया राशि: ${dueAmount}\n\nकृपया सुविधानुसार अपना बकाया भुगतान कर दें।\n\nआपके सहयोग के लिए धन्यवाद। 🙏\n\n${shopName}\nस्वामी: ${ownerName}`;
        const message=customMessage||defaultMessage;
        if(message.length>4000)return send(response,400,{error:'Reminder message is too long. Please keep it within 4000 characters.'});
        let provider='',providerReference='',result;
        if(channel==='SMS'){
          if(!msg91AuthKey)return send(response,503,{error:'SMS service configured नहीं है। .env में MSG91_AUTH_KEY जोड़ें।'});
          provider='MSG91';
          if(dueSmsFlowId){
            const r=await fetch('https://control.msg91.com/api/v5/flow/',{method:'POST',headers:{accept:'application/json','authkey':msg91AuthKey,'content-type':'application/json'},body:JSON.stringify({flow_id:dueSmsFlowId,sender:dueSmsSenderId,recipients:[{mobiles:normalized,name,amount:dueAmount,invoice,shop:shopName,owner:ownerName}]})});
            result=await r.json().catch(()=>({}));
          }else{
            const form=new URLSearchParams({authkey:msg91AuthKey,mobiles:normalized,message,sender:dueSmsSenderId||'MSG91',route:dueSmsRoute,country:'91',unicode:'1',response:'json'});
            const r=await fetch('https://api.msg91.com/api/v2/sendsms',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:form});result=await r.json().catch(()=>({}));
          }
          if(String(result?.type||'').toLowerCase()!=='success' && !result?.message)throw new Error(result?.message||'SMS provider rejected the request.');
          providerReference=String(result?.message||result?.request_id||'');
        }else{
          if(!whatsappAccessToken||!whatsappPhoneNumberId||!whatsappTemplateName)return send(response,503,{error:'WhatsApp service configured नहीं है। .env में WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID और WHATSAPP_DUE_TEMPLATE_NAME जोड़ें।'});
          provider='META_WHATSAPP';
          const payload=customMessage
            ? {messaging_product:'whatsapp',to:normalized,type:'text',text:{preview_url:false,body:message}}
            : {messaging_product:'whatsapp',to:normalized,type:'template',template:{name:whatsappTemplateName,language:{code:whatsappTemplateLanguage},components:[{type:'body',parameters:[{type:'text',text:name},{type:'text',text:invoice},{type:'text',text:dueAmount},{type:'text',text:shopName},{type:'text',text:ownerName}]}]}};
          const r=await fetch(`https://graph.facebook.com/${encodeURIComponent(whatsappGraphVersion)}/${encodeURIComponent(whatsappPhoneNumberId)}/messages`,{method:'POST',headers:{Authorization:`Bearer ${whatsappAccessToken}`,'Content-Type':'application/json'},body:JSON.stringify(payload)});result=await r.json().catch(()=>({}));
          if(!r.ok||!result?.messages?.[0]?.id)throw new Error(result?.error?.message||'WhatsApp provider rejected the request.');
          providerReference=String(result.messages[0].id);
        }
        await mysqlQuery(`INSERT INTO due_reminder_logs (shop_id,customer_id,invoice_reference,channel,recipient,message,status,provider,provider_reference) VALUES (${Number(identity.shopId)},${customerId},${sqlLiteral(invoice)},${sqlLiteral(channel)},${sqlLiteral(normalized)},${sqlLiteral(message)},'SENT',${sqlLiteral(provider)},${providerReference?sqlLiteral(providerReference):'NULL'})`);
        return send(response,200,{sent:true,channel,recipient:normalized,message,provider,providerReference});
      }catch(e){return send(response,400,{error:e.message||'Reminder could not be sent.'})}
    }

    if(request.method==='GET'&&url.pathname==='/api/invoice-payment-audit'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      const invoice=String(url.searchParams.get('invoice')||'').trim();if(!invoice)return send(response,400,{error:'Invoice number is required.'});
      const sid=Number(identity.shopId);
      const row=await mysqlQuery(`SELECT id,invoice_no,invoice_date,grand_total,paid_amount,balance_amount,payment_mode,payment_status FROM invoices WHERE shop_id=${sid} AND invoice_no=${sqlLiteral(invoice)} LIMIT 1`);
      if(!row)return send(response,404,{error:'Invoice not found.'});
      const a=row.split('\t'),id=Number(a[0]);
      const tx=await mysqlQuery(`SELECT id,invoice_id,purchase_id,transaction_type,payment_mode,amount,payment_status,provider_reference,paid_at,notes FROM payment_transactions WHERE shop_id=${sid} AND (invoice_id=${id} OR notes LIKE ${sqlLiteral('%'+invoice+'%')}) ORDER BY paid_at ASC,id ASC`);
      const transactions=tx?tx.split(/\r?\n/).filter(Boolean).map(line=>{const x=line.split('\t');return {id:Number(x[0]),invoiceId:x[1]?Number(x[1]):null,purchaseId:x[2]?Number(x[2]):null,transactionType:x[3],paymentMode:x[4],amount:Number(x[5]||0),paymentStatus:x[6],providerReference:x[7]||'',paidAt:x[8]||'',notes:x[9]||''}}):[];
      const successful=transactions.filter(x=>String(x.paymentStatus).toUpperCase()==='PAID').reduce((s,x)=>s+Math.max(0,x.amount),0);
      return send(response,200,{invoice:{id,invoiceNo:a[1],invoiceDate:a[2],grandTotal:Number(a[3]||0),storedPaidAmount:Number(a[4]||0),storedBalance:Number(a[5]||0),paymentMode:a[6],paymentStatus:a[7]},successfulPaymentTotal:successful,transactions});
    }

    /* Live Purchase Dues source. The dashboard and Purchase Dues page must
       read the same durable purchase records. Local app-state is only a cache,
       so this endpoint returns the authoritative purchase rows, purchase-return
       adjustments and grouped supplier due payments from MySQL. */
    if(request.method==='GET'&&url.pathname==='/api/purchase-dues-live'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      await ensureInventorySchema();
      const sid=Number(identity.shopId);
      const purOut=await mysqlQuery(`SELECT p.id,p.order_no,p.purchase_date,p.payment_mode,p.total_amount,p.paid_amount,p.status,COALESCE(NULLIF(TRIM(s.name),''),(SELECT ss.name FROM suppliers ss WHERE ss.shop_id=p.shop_id AND (CAST(ss.id AS CHAR)=CAST(p.supplier_id AS CHAR) OR CAST(ss.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) OR (CAST(p.supplier_id AS UNSIGNED)>0 AND RIGHT(CAST(ss.supplier_id AS CHAR),6)=LPAD(CAST(p.supplier_id AS UNSIGNED),6,'0'))) ORDER BY ss.id DESC LIMIT 1),CONCAT('Supplier #',CAST(p.supplier_id AS CHAR))) FROM purchases p LEFT JOIN suppliers s ON s.shop_id=p.shop_id AND (s.id=p.supplier_id OR CAST(s.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) OR (CAST(p.supplier_id AS UNSIGNED)>0 AND RIGHT(CAST(s.supplier_id AS CHAR),6)=LPAD(CAST(p.supplier_id AS UNSIGNED),6,'0'))) WHERE p.shop_id=${sid} AND p.status<>'CANCELLED' ORDER BY p.purchase_date DESC,p.id DESC LIMIT 5000`);
      const purchases=purOut?purOut.split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');return {id:Number(a[0]||0),orderNo:a[1]||'',date:a[2]||'',payment:a[3]||'Cash',total:Number(a[4]||0),amountPaid:Number(a[5]||0),paymentStatus:Number(a[4]||0)-Number(a[5]||0)<=0?'Paid':'Pending',supplier:a[7]||''}}):[];
      const returnOut=await mysqlQuery(`SELECT r.id,r.reference_id,r.return_amount,p.order_no FROM returns r LEFT JOIN purchases p ON p.id=r.reference_id AND p.shop_id=r.shop_id WHERE r.shop_id=${sid} AND r.return_type='PURCHASE'`);
      const returns=returnOut?returnOut.split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');return {id:Number(a[0]||0),referenceId:Number(a[1]||0),amount:Number(a[2]||0),reference:a[3]||''}}):[];
      const paymentOut=await mysqlQuery(`SELECT id,amount,DATE_FORMAT(paid_at,'%Y-%m-%d'),DATE_FORMAT(paid_at,'%h:%i %p'),notes FROM payment_transactions WHERE shop_id=${sid} AND transaction_type='DUE_PAYMENT' AND payment_status='PAID' AND notes LIKE 'PURCHASE%' ORDER BY paid_at ASC,id ASC`);
      const payments=[];
      (paymentOut||'').split(/\r?\n/).filter(Boolean).forEach(line=>{
        const a=line.split('\t'),notes=String(a[4]||''),m=notes.match(/^PURCHASE(?:_GROUP)? due payment \| (.*?) \| (.*?) \| Remaining:/i),gm=notes.match(/^PURCHASE_GROUP \| (.*?) \| Remaining:/i);
        let reference='',party='';
        if(m){reference=String(m[1]||'').trim();party=String(m[2]||'').trim()}
        else if(gm){party=String(gm[1]||'').trim();reference=`GROUP:${party}`}
        else return;
        payments.push({id:Number(a[0]||0),type:'purchase',party,amount:Number(a[1]||0),date:a[2]||'',time:a[3]||'',reference});
      });
      const returnById=new Map(),returnByRef=new Map();
      returns.forEach(r=>{const amount=Math.max(0,Number(r.amount||0));if(r.referenceId)returnById.set(r.referenceId,(returnById.get(r.referenceId)||0)+amount);if(r.reference)returnByRef.set(String(r.reference).trim().toLowerCase(),(returnByRef.get(String(r.reference).trim().toLowerCase())||0)+amount)});
      const exactPaymentByRef=new Map(),groupPaymentByParty=new Map();
      payments.forEach(p=>{
        if(String(p.reference||'').toUpperCase().startsWith('GROUP:')){const k=String(p.party||'').trim().toLowerCase();groupPaymentByParty.set(k,(groupPaymentByParty.get(k)||0)+Math.max(0,Number(p.amount||0)))}
        else {const k=String(p.reference||'').trim().toLowerCase();exactPaymentByRef.set(k,(exactPaymentByRef.get(k)||0)+Math.max(0,Number(p.amount||0)))}
      });
      const live=purchases.map(p=>{
        const returned=Math.max(0,returnById.get(p.id)||returnByRef.get(String(p.orderNo||'').trim().toLowerCase())||0);
        const due=Math.max(0,Number(p.total||0)-Number(p.amountPaid||0)-Math.min(Number(p.total||0)-Number(p.amountPaid||0),returned));
        return {...p,returned,balance:due};
      }).filter(p=>p.balance>0 && String(p.payment||'').trim().toLowerCase()==='credit');
      return send(response,200,{purchases:live,groupPayments:payments.filter(p=>String(p.reference||'').toUpperCase().startsWith('GROUP:')),payments});
    }

    if(request.method==='GET'&&url.pathname==='/api/dashboard-summary'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      await ensureInventorySchema();
      const sid=Number(identity.shopId);
      const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
      const escSql=v=>sqlLiteral(v);
      const invOut=await mysqlQuery(`SELECT i.id,i.invoice_no,i.invoice_date,i.payment_mode,i.grand_total,i.paid_amount,i.balance_amount,COALESCE(c.name,'Walk-in Customer'),DATE_FORMAT(i.invoice_date,'%h:%i %p') FROM invoices i LEFT JOIN customers c ON c.id=i.customer_id WHERE i.shop_id=${sid} AND i.status='COMPLETED' ORDER BY i.invoice_date DESC LIMIT 1000`);
      const invoices=invOut?invOut.split(/\r?\n/).filter(Boolean).map(r=>{const a=r.split('\t');return {id:Number(a[0]),invoiceNo:a[1],date:a[2],paymentMode:a[3],amount:Number(a[4]||0),paid:Number(a[5]||0),balance:Number(a[6]||0),customer:a[7],time:a[8]}}):[];
      const retOut=await mysqlQuery(`SELECT r.id,r.return_no,r.return_date,r.return_amount,r.reference_id,i.invoice_no,DATE_FORMAT(r.return_date,'%h:%i %p') FROM returns r LEFT JOIN invoices i ON i.id=r.reference_id AND i.shop_id=r.shop_id WHERE r.shop_id=${sid} AND r.return_type='SALE' ORDER BY r.return_date DESC LIMIT 1000`);
      const returns=retOut?retOut.split(/\r?\n/).filter(Boolean).map(r=>{const a=r.split('\t');return {id:Number(a[0]),returnNo:a[1],date:a[2],amount:Number(a[3]||0),referenceId:Number(a[4]||0),invoiceNo:a[5]||'',time:a[6],type:'SALE'}}):[];
      let stateReturns=[];
      const purOut=await mysqlQuery(`SELECT p.id,p.total_amount,p.paid_amount,p.order_no,COALESCE(s.name,''),p.payment_mode FROM purchases p LEFT JOIN suppliers s ON s.shop_id=p.shop_id AND (s.id=p.supplier_id OR CAST(s.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) OR (CAST(p.supplier_id AS UNSIGNED)>0 AND RIGHT(CAST(s.supplier_id AS CHAR),6)=LPAD(CAST(p.supplier_id AS UNSIGNED),6,'0'))) WHERE p.shop_id=${sid} AND p.status<>'CANCELLED'`);
      const purchases=purOut?purOut.split(/\r?\n/).filter(Boolean).map(r=>{const a=r.split('\t');return {id:Number(a[0]||0),total:Number(a[1]||0),paid:Number(a[2]||0),orderNo:String(a[3]||''),supplier:String(a[4]||''),payment:String(a[5]||'Cash')}}):[];
      /* Billing, purchase and return screens persist their live records in the
         app-state cache. Use that same authoritative state here as a fallback/
         supplement to relational records, so the dashboard cannot show zeros
         merely because the relational mirror is one step behind. */
      try{
        const email=await mysqlQuery(`SELECT email FROM users WHERE id=${Number(identity.userId)} AND shop_id=${sid} LIMIT 1`);
        if(email){
          const stateRaw=await mysqlQuery(`SELECT state_value FROM app_state WHERE shop_id=${sid} AND state_key=${sqlLiteral(`pragatiStoreData:${email}`)} LIMIT 1`);
          if(stateRaw){
            const state=JSON.parse(stateRaw)||{};
            if(Array.isArray(state.sales)&&state.sales.length){
              const known=new Set(invoices.map(x=>String(x.invoiceNo||'').trim().toLowerCase()).filter(Boolean));
              state.sales.forEach(x=>{const invoiceNo=String(x.invoice||x.invoiceNo||'').trim();if(invoiceNo&&!known.has(invoiceNo.toLowerCase())){invoices.push({id:Number(x.id||0),invoiceNo,date:String(x.date||''),paymentMode:String(x.payment||x.paymentMode||'Cash'),amount:Number(x.amount||0),paid:Number(x.amountPaid||x.paid||0),balance:Number(x.balance||0),customer:String(x.customer||'Walk-in Customer'),time:String(x.time||'')});known.add(invoiceNo.toLowerCase())}});
            }
            if(Array.isArray(state.purchases)&&state.purchases.length){
              const known=new Set(purchases.map(x=>String(x.orderNo||'').trim().toLowerCase()).filter(Boolean));
              state.purchases.forEach(x=>{const orderNo=String(x.orderNo||x.purchaseNo||x.reference||'').trim();if(orderNo&&!known.has(orderNo.toLowerCase())){purchases.push({id:Number(x.id||0),total:Number(x.total||x.totalAmount||0),paid:Number(x.amountPaid||x.paid||0),date:String(x.date||x.purchaseDate||''),orderNo,supplier:String(x.supplier||''),payment:String(x.payment||x.paymentMode||'Cash')});known.add(orderNo.toLowerCase())}});
            }
            if(Array.isArray(state.returns)&&state.returns.length){
              stateReturns=state.returns.slice();
              const known=new Set(returns.map(x=>String(x.returnNo||'').trim().toLowerCase()).filter(Boolean));
              stateReturns.forEach(x=>{const returnNo=String(x.returnNo||'').trim();if(returnNo&&!known.has(returnNo.toLowerCase())){returns.push({id:Number(x.id||0),returnNo,date:String(x.date||x.returnDate||''),amount:Number(x.amount||x.returnAmount||0),referenceId:Number(x.referenceId||0),invoiceNo:String(x.reference||x.invoiceNo||x.orderNo||''),time:String(x.time||''),type:String(x.type||x.returnType||'').toUpperCase()});known.add(returnNo.toLowerCase())}});
            }
          }
        }
      }catch(e){console.warn('Dashboard state mirror unavailable:',e.message)}
      const settingsOut=await mysqlQuery(`SELECT low_stock,expiry_days,notify_low_stock,notify_expiry FROM shop_settings WHERE shop_id=${sid} LIMIT 1`).catch(()=>null);
      const settingsParts=String(settingsOut||'').split('\t');
      const dashboardLowLimit=Math.max(1,Number(settingsParts[0]||10)||10),dashboardExpiryDays=Math.max(1,Number(settingsParts[1]||60)||60),dashboardNotifyLow=Boolean(Number(settingsParts[2]||0)),dashboardNotifyExpiry=Boolean(Number(settingsParts[3]||0));
      const dashboardExpirySql=`DATE_ADD(CURDATE(),INTERVAL ${dashboardExpiryDays} DAY)`;
      const stockOut=await mysqlQuery(`SELECT m.id,m.name,b.batch_no,b.quantity,b.purchase_rate,b.expiry_date,COALESCE((SELECT SUM(b2.quantity) FROM medicine_batches b2 WHERE b2.shop_id=${sid} AND b2.medicine_id=m.id),0) FROM medicine_batches b JOIN medicines m ON m.id=b.medicine_id WHERE b.shop_id=${sid} AND m.shop_id=${sid} AND m.active=1 ORDER BY b.quantity ASC,m.name ASC,b.expiry_date`);
      const stock=stockOut?stockOut.split(/\r?\n/).filter(Boolean).map(r=>{const a=r.split('\t');const qty=Number(a[3]||0),medicineStock=Number(a[6]||0),expiry=a[5]||'',expiryTime=expiry?new Date(`${expiry}T00:00:00`).getTime():NaN,todayTime=new Date(`${today}T00:00:00`).getTime(),daysRemaining=Number.isFinite(expiryTime)?Math.ceil((expiryTime-todayTime)/86400000):null;const outOfStock=medicineStock<=0,lowStock=!outOfStock&&medicineStock<=dashboardLowLimit,expired=qty>0&&daysRemaining!==null&&daysRemaining<0,nearExpiry=qty>0&&daysRemaining!==null&&daysRemaining>=0&&daysRemaining<=dashboardExpiryDays;return {medicineId:Number(a[0]||0),name:a[1],batch:a[2],qty,medicineStock,rate:Number(a[4]||0),expiryDate:expiry,daysRemaining,outOfStock,lowStock,nearExpiry,expired,alert:outOfStock||lowStock,alertType:outOfStock?'Out of Stock':lowStock?'Low Stock':'',expiryAlert:nearExpiry||expired,expiryStatus:expired?'Expired':nearExpiry?'Near Expiry':''}}):[];
      const stockValue=stock.reduce((s,x)=>s+x.qty*x.rate,0);
      const dedupeByMedicine=(rows)=>{const map=new Map();for(const x of rows){const k=String(x.medicineId||x.name);const prev=map.get(k);if(!prev||Number(x.qty)>Number(prev.qty))map.set(k,x)}return [...map.values()]};
      const stockAlerts=dedupeByMedicine(stock.filter(x=>x.alert)).sort((a,b)=>Number(a.medicineStock)-Number(b.medicineStock));
      const expiryAlerts=dedupeByMedicine(stock.filter(x=>x.expiryAlert)).sort((a,b)=>Number(a.daysRemaining)-Number(b.daysRemaining));
      const medicineCount=Number(await mysqlQuery(`SELECT COUNT(*) FROM medicines WHERE shop_id=${sid} AND active=1`)||0);
      const start=new Date();start.setHours(0,0,0,0);const end=new Date(start);end.setDate(end.getDate()+1);
      const toDateKey=d=>{const raw=String(d||'').trim();if(/^\d{2}\/\d{2}\/\d{4}/.test(raw)){const [dd,mm,yyyy]=raw.slice(0,10).split('/');return `${yyyy}-${mm}-${dd}`;}if(/^\d{1,2}\/\d{1,2}\/\d{4}/.test(raw)){const parts=raw.split(/[\/ ]/);return `${parts[2]}-${String(parts[1]).padStart(2,'0')}-${String(parts[0]).padStart(2,'0')}`;}const parsed=new Date(raw);if(!Number.isNaN(parsed.valueOf()))return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(parsed);return raw.slice(0,10)};
      const todayInvoices=invoices.filter(x=>toDateKey(x.date)===today);
      const todayReturns=returns.filter(x=>String(x.type||'SALE').toUpperCase()==='SALE'&&toDateKey(x.date)===today);
      const effectiveTodayReturnMap=await effectiveReturnAmountsByDate(sid,today,today,'SALE');
      /* Render the same effective return amounts used by cards/reports. */
      let effectiveReturnRows=[];
      try{
        const statusRows=await effectiveReturnStatusRows(sid,'2000-01-01',today,'SALE');
        const effectiveById=new Map(statusRows.map(x=>[Number(x.id),x]));
        effectiveReturnRows=returns
          .filter(x=>String(x.type||'SALE').toUpperCase()==='SALE'&&toDateKey(x.date)===today)
          .map(x=>({...x,amount:Number(effectiveById.get(Number(x.id))?.effectiveAmount||0)}))
          .filter(x=>x.amount>0);
      }catch(e){effectiveReturnRows=todayReturns}
      const todaySales=todayInvoices.reduce((s,x)=>s+x.amount,0),todayReturned=Number(effectiveTodayReturnMap.get(today)||0);
      /* Dashboard dues are calculated from the live transaction totals, not from a
         stale cached balance. Returns are subtracted from the matching invoice/order
         so the Outstanding dues figures update immediately after every return. */
      const saleReturnById=new Map();
      const saleReturnByRef=new Map();
      const purchaseReturnById=new Map();
      const purchaseReturnByRef=new Map();
      (returns||[]).forEach(r=>{
        const amount=Math.max(0,Number(r.amount||0));
        const refId=Number(r.referenceId||0);
        const ref=String(r.invoiceNo||'').trim().toLowerCase();
        if(refId)saleReturnById.set(refId,(saleReturnById.get(refId)||0)+amount);
        if(ref)saleReturnByRef.set(ref,(saleReturnByRef.get(ref)||0)+amount);
      });
      /* Purchase returns are read from the durable relational returns table first.
         The app-state mirror is only a compatibility fallback for legacy returns. */
      try{
        const prOut=await mysqlQuery(`SELECT r.reference_id,r.return_amount,p.order_no FROM returns r LEFT JOIN purchases p ON p.id=r.reference_id AND p.shop_id=r.shop_id WHERE r.shop_id=${sid} AND r.return_type='PURCHASE'`);
        if(prOut)prOut.split(/\r?\n/).filter(Boolean).forEach(line=>{const a=line.split('\t'),refId=Number(a[0]||0),amount=Math.max(0,Number(a[1]||0)),ref=String(a[2]||'').trim().toLowerCase();if(refId)purchaseReturnById.set(refId,(purchaseReturnById.get(refId)||0)+amount);if(ref)purchaseReturnByRef.set(ref,(purchaseReturnByRef.get(ref)||0)+amount);});
      }catch(e){console.warn('Purchase return dashboard query:',e.message)}
      (stateReturns||[]).forEach(r=>{
        const t=String(r.type||r.returnType||'').trim().toLowerCase();
        if(!t.includes('purchase'))return;
        const amount=Math.max(0,Number(r.amount||r.returnAmount||0));
        const ref=String(r.reference||r.orderNo||'').trim().toLowerCase();
        if(ref&&!purchaseReturnByRef.has(ref))purchaseReturnByRef.set(ref,amount);
      });
      /* Grouped party payments are used only for payments that intentionally do
         not settle a single invoice/order. They reduce the customer's/supplier's
         aggregate due without deleting any invoice/order row. */
      const groupPaymentOut=await mysqlQuery(`SELECT transaction_type,amount,notes FROM payment_transactions WHERE shop_id=${sid} AND transaction_type='DUE_PAYMENT' AND payment_status='PAID'`);
      const groupSalePayments=new Map(),groupPurchasePayments=new Map();
      (groupPaymentOut||'').split(/\r?\n/).filter(Boolean).forEach(line=>{
        const a=line.split('\t'),amount=Math.max(0,Number(a[1]||0)),notes=String(a[2]||'');
        const m=notes.match(/^(SALE|PURCHASE)_GROUP \| (.*?) \| Remaining:/);
        if(!m||!amount)return;
        const map=m[1]==='SALE'?groupSalePayments:groupPurchasePayments,party=String(m[2]||'').trim().toLowerCase();
        map.set(party,(map.get(party)||0)+amount);
      });
      const salesByParty=new Map();
      invoices.forEach(x=>{
        const returned=Math.max(0,saleReturnById.get(Number(x.id||0))||saleReturnByRef.get(String(x.invoiceNo||'').trim().toLowerCase())||0);
        /* Never trust the persisted balance_amount here: older invoices can contain
           a stale zero balance even when total > paid. Recompute from authoritative
           invoice totals and then subtract the effective return. */
        const base=Math.max(0,Number(x.amount||0)-Number(x.paid||0));
        const due=Math.max(0,base-returned),party=String(x.customer||'Walk-in Customer').trim().toLowerCase();
        salesByParty.set(party,(salesByParty.get(party)||0)+due);
      });
      groupSalePayments.forEach((paid,party)=>salesByParty.set(party,Math.max(0,(salesByParty.get(party)||0)-paid)));
      const salesDue=[...salesByParty.values()].reduce((s,v)=>s+Math.max(0,v),0);
      const purchasesByParty=new Map();
      purchases.filter(x=>String(x.payment||'').trim().toLowerCase()==='credit').forEach(x=>{
        const returned=Math.max(0,purchaseReturnById.get(Number(x.id||0))||purchaseReturnByRef.get(String(x.orderNo||'').trim().toLowerCase())||0);
        const base=Math.max(0,Number(x.total||0)-Number(x.paid||0));
        const due=Math.max(0,base-returned),party=String(x.supplier||'').trim().toLowerCase();
        purchasesByParty.set(party,(purchasesByParty.get(party)||0)+due);
      });
      groupPurchasePayments.forEach((paid,party)=>purchasesByParty.set(party,Math.max(0,(purchasesByParty.get(party)||0)-paid)));
      const purchaseDue=[...purchasesByParty.values()].reduce((s,v)=>s+Math.max(0,v),0);
      const nowIndia=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Kolkata'}));
      const dashboardRange=String(url.searchParams.get('range')||'week').toLowerCase()==='month'?'month':'week';
      const dashboardDayCount=dashboardRange==='month'?30:7;
      const dashboardFrom=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(nowIndia.getTime()-((dashboardDayCount-1)*86400000)));
      const effectiveDailyReturns=await effectiveReturnAmountsByDate(sid,dashboardFrom,today,'SALE');
      const days=[];for(let i=dashboardDayCount-1;i>=0;i--){const d=new Date(nowIndia);d.setHours(0,0,0,0);d.setDate(d.getDate()-i);const key=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(d);const sold=invoices.filter(x=>toDateKey(x.date)===key).reduce((s,x)=>s+x.amount,0);const returned=Number(effectiveDailyReturns.get(key)||0);days.push({label:d.toLocaleDateString('en-IN',{weekday:'short'}),net:Math.max(0,sold-returned),sales:sold,returns:returned});}
      const effectiveDashboardReturns=await effectiveReturnStatusRows(sid,'1970-01-01',today,'SALE');const effectiveDashboardById=new Map(effectiveDashboardReturns.map(x=>[Number(x.id),x]));
      const returnStatuses=(returns||[]).filter(r=>String(r.type||'SALE').toUpperCase()==='SALE').slice(0,20).map(r=>{const original=(invoices.find(i=>Number(i.id||0)===Number(r.referenceId||0))||invoices.find(i=>String(i.invoiceNo||'').trim().toLowerCase()===String(r.invoiceNo||'').trim().toLowerCase())||{}),e=effectiveDashboardById.get(Number(r.id||0)),gross=Number(original.amount||0),returned=Number(e?.totalReturned||0),status=e?.status||'Partially Returned';return {...r,customer:String(original.customer||'Walk-in Customer'),originalAmount:gross,totalReturned:returned,status,effectiveAmount:Number(e?.effectiveAmount||0)};});
      const customerCount=Number(await mysqlQuery(`SELECT COUNT(*) FROM customers WHERE shop_id=${sid}`)||0);
      const supplierCount=Number(await mysqlQuery(`SELECT COUNT(*) FROM suppliers WHERE shop_id=${sid}`)||0);
      return send(response,200,{cards:{todaySales,todayReturns:todayReturned,netSales:todaySales-todayReturned,todayBills:todayInvoices.length,todayReturnCount:effectiveReturnRows.length,stockValue,medicineCount,batchCount:stock.length,customerCount,supplierCount,outstanding:salesDue+purchaseDue,salesDue,purchaseDue,lowStock:stockAlerts.length,nearExpiry:expiryAlerts.filter(x=>x.nearExpiry).length,expired:expiryAlerts.filter(x=>x.expired).length},salesOverview:days,range:dashboardRange,todayReturns:effectiveReturnRows.slice(0,10),returnStatuses:returnStatuses.filter(x=>Number(x.effectiveAmount||0)>0).slice(0,20),recentTransactions:invoices.slice(0,5),stockAlerts:stockAlerts.slice(0,50),expiryAlerts:expiryAlerts.slice(0,50),alertSettings:{lowStockLimit:dashboardLowLimit,expiryDays:dashboardExpiryDays,notifyLowStock:dashboardNotifyLow,notifyExpiry:dashboardNotifyExpiry}});
    }

    if(url.pathname.startsWith('/api/inventory') || url.pathname.startsWith('/api/returns/')){
      await ensureInventorySchema();
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      const sid=Number(identity.shopId),uid=Number(identity.userId),today=new Date().toISOString().slice(0,10);
      const movementType=(type)=>String(type||'').toUpperCase();
      const settingsRow=await mysqlQuery(`SELECT low_stock,expiry_days,notify_low_stock,notify_expiry FROM shop_settings WHERE shop_id=${sid} LIMIT 1`).catch(()=>null);
      const settingsParts=String(settingsRow||'').split('\t');
      const lowStockLimit=Math.max(1,Number(settingsParts[0]||10)||10),expiryDays=Math.max(1,Number(settingsParts[1]||60)||60),notifyLowStock=Boolean(Number(settingsParts[2]||0)),notifyExpiry=Boolean(Number(settingsParts[3]||0));
      const expirySqlDate=`DATE_ADD(CURDATE(),INTERVAL ${expiryDays} DAY)`;
      const summarySql=`SELECT
        (SELECT COUNT(*) FROM medicines WHERE shop_id=${sid} AND active=1) totalMedicines,
        (SELECT COUNT(*) FROM medicines m WHERE m.shop_id=${sid} AND m.active=1 AND (SELECT COALESCE(SUM(b.quantity),0) FROM medicine_batches b WHERE b.shop_id=${sid} AND b.medicine_id=m.id)>0) inStock,
        (SELECT COUNT(*) FROM medicines m WHERE m.shop_id=${sid} AND m.active=1 AND (SELECT COALESCE(SUM(b.quantity),0) FROM medicine_batches b WHERE b.shop_id=${sid} AND b.medicine_id=m.id)<=${lowStockLimit}) lowStock,
        (SELECT COUNT(DISTINCT b.medicine_id) FROM medicine_batches b JOIN medicines m ON m.id=b.medicine_id WHERE b.shop_id=${sid} AND m.active=1 AND b.quantity>0 AND b.expiry_date>=CURDATE() AND b.expiry_date<=${expirySqlDate}) nearExpiry,
        (SELECT COUNT(DISTINCT b.medicine_id) FROM medicine_batches b JOIN medicines m ON m.id=b.medicine_id WHERE b.shop_id=${sid} AND m.active=1 AND b.quantity>0 AND b.expiry_date<CURDATE()) expired,
        (SELECT COALESCE(SUM(quantity*purchase_rate),0) FROM medicine_batches WHERE shop_id=${sid} AND quantity>0) inventoryValue`;
      async function getSummary(){const a=(await mysqlQuery(summarySql)).split('\t');return {totalMedicines:Number(a[0]||0),inStock:Number(a[1]||0),lowStock:Number(a[2]||0),nearExpiry:Number(a[3]||0),expired:Number(a[4]||0),inventoryValue:Number(a[5]||0),lowStockLimit,expiryDays}}
      async function ensureLocation(name='Main Store'){
        const clean=String(name||'Main Store').trim()||'Main Store';
        const existing=await mysqlQuery(`SELECT id FROM stock_locations WHERE shop_id=${sid} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(clean)})) LIMIT 1`);
        if(existing)return Number(existing);
        const inserted=await mysqlQuery(`INSERT INTO stock_locations (shop_id,name,active) VALUES (${sid},${sqlLiteral(clean)},1); SELECT LAST_INSERT_ID()`);
        const lines=String(inserted||'').split(/\r?\n/).filter(Boolean);
        const id=Number(lines[lines.length-1]||0);
        if(id>0 && await mysqlQuery(`SELECT id FROM stock_locations WHERE id=${id} AND shop_id=${sid} AND active=1 LIMIT 1`))return id;
        const fallback=await mysqlQuery(`SELECT id FROM stock_locations WHERE shop_id=${sid} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(clean)})) AND active=1 ORDER BY id LIMIT 1`);
        if(fallback)return Number(fallback);
        throw new Error('Unable to create or resolve a valid stock location.');
      }
      async function validLocationId(candidate=0){
        const id=Number(candidate||0);
        if(id>0){
          const valid=await mysqlQuery(`SELECT id FROM stock_locations WHERE id=${id} AND shop_id=${sid} AND active=1 LIMIT 1`);
          if(valid)return Number(valid);
        }
        return Number(await ensureLocation('Main Store'));
      }
      async function firstLocationId(mid,bid=0){
        const q=bid?`SELECT mbl.location_id FROM medicine_batch_locations mbl JOIN stock_locations sl ON sl.id=mbl.location_id AND sl.shop_id=mbl.shop_id AND sl.active=1 WHERE mbl.shop_id=${sid} AND mbl.batch_id=${bid} AND mbl.quantity>0 ORDER BY mbl.id LIMIT 1`:`SELECT mbl.location_id FROM medicine_batch_locations mbl JOIN stock_locations sl ON sl.id=mbl.location_id AND sl.shop_id=mbl.shop_id AND sl.active=1 WHERE mbl.shop_id=${sid} AND mbl.medicine_id=${mid} AND mbl.quantity>0 ORDER BY mbl.id LIMIT 1`;
        const existing=await mysqlQuery(q);return existing?Number(existing):await validLocationId(0);
      }
      async function ensureBatchLocation(mid,bid,qty,requested=''){
        const existingBatchLocation=await mysqlQuery(`SELECT mbl.location_id FROM medicine_batch_locations mbl JOIN stock_locations sl ON sl.id=mbl.location_id AND sl.shop_id=mbl.shop_id AND sl.active=1 WHERE mbl.shop_id=${sid} AND mbl.batch_id=${bid} AND mbl.quantity>0 ORDER BY mbl.id LIMIT 1`);
        const requestedClean=String(requested||'').trim();
        let locationId=existingBatchLocation?Number(existingBatchLocation):0;
        if(!locationId){
          /* Keep every new batch of an existing medicine at that medicine's
             previously assigned location, even when its old stock has reached 0.
             A requested location is used only for a brand-new medicine with no
             historical location. */
          const medicineLocation=await mysqlQuery(`SELECT mbl.location_id FROM medicine_batch_locations mbl JOIN stock_locations sl ON sl.id=mbl.location_id AND sl.shop_id=mbl.shop_id AND sl.active=1 WHERE mbl.shop_id=${sid} AND mbl.medicine_id=${mid} ORDER BY CASE WHEN mbl.quantity>0 THEN 0 ELSE 1 END,mbl.id LIMIT 1`);
          locationId=medicineLocation?Number(medicineLocation):(requestedClean?await ensureLocation(requestedClean):await ensureLocation('Main Store'));
        }
        locationId=await validLocationId(locationId);
        const existing=await mysqlQuery(`SELECT id FROM medicine_batch_locations WHERE shop_id=${sid} AND batch_id=${bid} AND location_id=${locationId} LIMIT 1`);
        if(existing)await mysqlQuery(`UPDATE medicine_batch_locations SET quantity=${Number(qty||0)} WHERE id=${Number(existing)} AND shop_id=${sid}`);
        else await mysqlQuery(`INSERT INTO medicine_batch_locations (shop_id,medicine_id,batch_id,location_id,quantity) VALUES (${sid},${mid},${bid},${locationId},${Number(qty||0)})`);
        return locationId;
      }
      async function syncBatchLocations(mid,bid){
        const total=Number(await mysqlQuery(`SELECT quantity FROM medicine_batches WHERE id=${bid} AND shop_id=${sid} LIMIT 1`)||0);
        const locSum=Number(await mysqlQuery(`SELECT COALESCE(SUM(quantity),0) FROM medicine_batch_locations WHERE shop_id=${sid} AND batch_id=${bid}`)||0);
        if(locSum===0 && total!==0)await ensureBatchLocation(mid,bid,total,'');
        return total;
      }
      async function movement(sql){await mysqlQuery(sql)}
      if(request.method==='POST'&&url.pathname==='/api/inventory/purchases/receive'){
        const body=await readJson(request),supplier=body.supplier&&typeof body.supplier==='object'?body.supplier:{},items=Array.isArray(body.items)?body.items:[];
        const supplierName=String(supplier.name||'').trim();
        if(!supplierName)return send(response,400,{error:'Supplier name is required.'});
        if(!items.length)return send(response,400,{error:'Add at least one medicine to the purchase.'});
        await ensureExtendedSchema();
        const cleanNum=(v,min=0)=>{const n=Number(v??0);if(!Number.isFinite(n)||n<min)throw new Error('Invalid numeric value.');return n};
        const cleanDate=v=>v&&/^\d{4}-\d{2}-\d{2}$/.test(String(v))?sqlLiteral(v):'NULL';
        const text=v=>String(v??'').trim();
        const mobile=text(supplier.mobile),email=text(supplier.email),address=text(supplier.address),city=text(supplier.city),state=text(supplier.state),pin=text(supplier.pin),gstin=text(supplier.gstin),supplierInvoice=text(supplier.invoice||supplier.supplierInvoice),paymentMode=text(body.paymentMode||supplier.paymentMode||'Cash')||'Cash';
        const allowedPayment=['Cash','UPI','Card','Credit','Bank'];
        if(!allowedPayment.includes(paymentMode))return send(response,400,{error:'Invalid payment mode.'});
        let supplierIdText=text(supplier.supplierId);
        let supplierDbId=0;
        /* Supplier identity is authoritative by shop + supplier name/mobile.
           Never allow a stale/foreign supplierId from the browser cache to bind
           a purchase to another supplier. The ID is only a fallback when the
           exact supplier cannot be resolved by business identity. */
        const supplierByDetails=await mysqlQuery(`SELECT id,supplier_id FROM suppliers WHERE shop_id=${sid} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(supplierName)})) AND (${sqlLiteral(mobile)}='' OR COALESCE(mobile,'')=${sqlLiteral(mobile)}) ORDER BY id LIMIT 1`);
        if(supplierByDetails){const a=String(supplierByDetails).split('\t');supplierDbId=Number(a[0]);supplierIdText=String(a[1]||'').trim()}
        if(!supplierDbId){
          /* New suppliers MUST receive the next ID from the server-side business
             setting. Never trust a browser/localStorage supplied ID for a new row. */
          supplierIdText=await nextEntityId('suppliers',sid);
        }
        const supplierSql=supplierDbId
          ? `UPDATE suppliers SET name=${sqlLiteral(supplierName)},supplier_id=${sqlLiteral(supplierIdText)},mobile=${sqlLiteral(mobile)},email=${sqlLiteral(email)},address=${sqlLiteral(address)},city=${sqlLiteral(city)},state=${sqlLiteral(state)},pin=${sqlLiteral(pin)},gstin=${sqlLiteral(gstin)},supplier_invoice=${sqlLiteral(supplierInvoice)},payment_mode=${sqlLiteral(paymentMode)} WHERE id=${supplierDbId} AND shop_id=${sid};`
          : `INSERT INTO suppliers (shop_id,name,mobile,address,supplier_id,email,city,state,pin,gstin,supplier_invoice,payment_mode) VALUES (${sid},${sqlLiteral(supplierName)},${sqlLiteral(mobile)},${sqlLiteral(address)},${sqlLiteral(supplierIdText)},${sqlLiteral(email)},${sqlLiteral(city)},${sqlLiteral(state)},${sqlLiteral(pin)},${sqlLiteral(gstin)},${sqlLiteral(supplierInvoice)},${sqlLiteral(paymentMode)}); SET @supplier_db_id=LAST_INSERT_ID();`;
        const categoryCache=new Map();
        const normalized=[];
        for(const raw of items){
          const name=text(raw.name); if(!name)throw new Error('Medicine name is required.');
          const qty=cleanNum(raw.quantity??raw.qty,0); if(qty<=0)throw new Error(`Purchase quantity must be greater than 0 for ${name}.`);
          const purchaseRate=cleanNum(raw.purchaseRate,0),mrp=cleanNum(raw.mrp,0),sellingRate=cleanNum(raw.sellingRate,0),gst=cleanNum(raw.gstPercent,0);
          if(purchaseRate<=0||sellingRate<=0)throw new Error(`Purchase rate and sale rate are required for ${name}.`);
          const category=text(raw.category); if(!category)throw new Error(`Category is required for ${name}.`);
          const unit=text(raw.unit)||'Tablet',packSize=text(raw.packSize),packUnit=text(raw.packUnit),batchNo=text(raw.batchNo)||`PUR-${Date.now()}`;
          if(!packSize||!packUnit)throw new Error(`Packaging size and packaging unit are required for ${name}.`);
          let categoryId=categoryCache.get(category.toLowerCase());
          if(!categoryId){
            const found=await mysqlQuery(`SELECT id FROM medicine_categories WHERE shop_id=${sid} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(category)})) LIMIT 1`);
            if(found)categoryId=Number(found);else categoryId=Number(await mysqlQuery(`INSERT INTO medicine_categories (shop_id,name) VALUES (${sid},${sqlLiteral(category)}); SELECT LAST_INSERT_ID()`));
            categoryCache.set(category.toLowerCase(),categoryId);
          }
          const discountPercent=Math.min(100,Math.max(0,Number(raw.discountReceivedPercent||raw.discountPercent||0)||0)); normalized.push({raw,name,qty,purchaseRate,mrp,sellingRate,gst,category,categoryId,unit,packSize,packUnit,genericName:text(raw.genericName),brandName:text(raw.brandName),medicineType:text(raw.medicineType),strength:text(raw.strength),manufacturer:text(raw.manufacturer),barcode:text(raw.barcode),hsnCode:text(raw.hsnCode),mfgDate:text(raw.mfgDate),expiryDate:text(raw.expiryDate),location:text(raw.location),prescriptionRequired:Number(raw.prescriptionRequired)?1:0,storageCondition:text(raw.storageCondition),description:text(raw.description),amount:qty*purchaseRate,discountPercent,batchNo});
        }
        const purchaseDate=body.purchaseDate&&/^\d{4}-\d{2}-\d{2}$/.test(String(body.purchaseDate))?String(body.purchaseDate):new Date().toISOString().slice(0,10);
        const itemDiscountTotal=normalized.reduce((sum,x)=>sum+x.amount*x.discountPercent/100,0),grossTotal=normalized.reduce((sum,x)=>sum+x.amount,0),subtotalAfterItemDiscount=Math.max(0,grossTotal-itemDiscountTotal),gstAmount=Math.round(normalized.reduce((sum,x)=>{const lineNet=Math.max(0,x.amount-x.amount*x.discountPercent/100),r=Math.max(0,Math.min(100,Number(x.gst)||0));return sum+lineNet*r/100},0)*100)/100,gstInclusiveTotal=Math.max(0,subtotalAfterItemDiscount+gstAmount),subtotalDiscountPercent=Math.min(100,Math.max(0,Number(body.subtotalDiscountPercent||0)||0)),subtotalDiscountAmount=Math.round(gstInclusiveTotal*subtotalDiscountPercent)/100,afterSubtotalDiscount=Math.max(0,gstInclusiveTotal-subtotalDiscountAmount),roundOff=Math.round(afterSubtotalDiscount)-afterSubtotalDiscount,total=Math.round(afterSubtotalDiscount),paid=Math.min(total,Math.max(0,Number(body.paidAmount??(paymentMode==='Credit'?0:total))||0)),status='RECEIVED';
        const orderNo=String(await mysqlQuery(`SELECT CONCAT('PO-',LPAD(COALESCE(MAX(CAST(SUBSTRING_INDEX(order_no,'-',-1) AS UNSIGNED)),0)+1,6,'0')) FROM purchases WHERE shop_id=${sid} AND order_no LIKE 'PO-%'`));
        const statements=['START TRANSACTION;'];
        statements.push(supplierSql);
        if(supplierDbId)statements.push(`SET @supplier_id_real=${supplierDbId};`);else statements.push(`SET @supplier_id_real=@supplier_db_id;`);
        statements.push(`INSERT INTO purchases (shop_id,supplier_id,order_no,supplier_invoice_no,purchase_date,payment_mode,total_amount,paid_amount,item_discount_amount,subtotal_discount_percent,subtotal_discount_amount,gst_amount,round_off,status) VALUES (${sid},@supplier_id_real,${sqlLiteral(orderNo)},${sqlLiteral(supplierInvoice)},${sqlLiteral(purchaseDate)},${sqlLiteral(paymentMode)},${total},${paid},${itemDiscountTotal},${subtotalDiscountPercent},${subtotalDiscountAmount},${gstAmount},${roundOff},'${status}'); SET @purchase_id=LAST_INSERT_ID();`);
        if(paid>0)statements.push(`INSERT INTO payment_transactions (shop_id,invoice_id,purchase_id,transaction_type,payment_mode,amount,payment_status,paid_at,notes) VALUES (${sid},NULL,@purchase_id,'PURCHASE',${sqlLiteral(paymentMode.toUpperCase())},${paid},'PAID',NOW(),${sqlLiteral(`Initial purchase payment | ${orderNo}`)})`);
        const resultItems=[];
        for(const x of normalized){
          const existingMed=await mysqlQuery(`SELECT id FROM medicines WHERE shop_id=${sid} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(x.name)})) AND active=1 ORDER BY id LIMIT 1`);
          const medId=existingMed?Number(existingMed):0;
          const updateMedicine=`category_id=${x.categoryId},generic_name=${sqlLiteral(x.genericName)},brand_name=${sqlLiteral(x.brandName)},medicine_type=${sqlLiteral(x.medicineType)},strength=${sqlLiteral(x.strength)},packaging_size=${sqlLiteral(x.packSize)},packaging_unit=${sqlLiteral(x.packUnit)},unit=${sqlLiteral(x.unit)},manufacturer=${sqlLiteral(x.manufacturer)},barcode=${sqlLiteral(x.barcode)},hsn_code=${sqlLiteral(x.hsnCode)},gst_percent=${x.gst},prescription_required=${x.prescriptionRequired},storage_condition=${sqlLiteral(x.storageCondition)},description=${sqlLiteral(x.description)},purchase_rate=${x.purchaseRate},mrp=${x.mrp},selling_rate=${x.sellingRate},active=1`;
          if(medId){
            statements.push(`UPDATE medicines SET ${updateMedicine} WHERE id=${medId} AND shop_id=${sid};`);
            const existingBatch=await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${medId} AND LOWER(TRIM(batch_no))=LOWER(TRIM(${sqlLiteral(x.batchNo)})) LIMIT 1`);
            if(existingBatch){
              const bid=Number(existingBatch);
              statements.push(`UPDATE medicine_batches SET mfg_date=${cleanDate(x.mfgDate)},expiry_date=${cleanDate(x.expiryDate)},purchase_rate=${x.purchaseRate},mrp=${x.mrp},selling_rate=${x.sellingRate},gst_percent=${x.gst},quantity=quantity+${x.qty},supplier_id=@supplier_id_real,purchase_id=@purchase_id WHERE id=${bid} AND shop_id=${sid} AND medicine_id=${medId};`);
              statements.push(`INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,reference_id,notes,created_by) SELECT ${sid},${medId},${bid},'PURCHASE',${x.qty},0,quantity,'PURCHASE',@purchase_id,${sqlLiteral('Purchase '+orderNo)},${uid} FROM medicine_batches WHERE id=${bid};`);
              resultItems.push({medicineId:medId,batchId:bid,batchNo:x.batchNo,quantity:x.qty,existingMedicine:true});
            }else{
              statements.push(`INSERT INTO medicine_batches (shop_id,medicine_id,batch_no,mfg_date,expiry_date,purchase_rate,mrp,selling_rate,gst_percent,quantity,supplier_id,purchase_id) VALUES (${sid},${medId},${sqlLiteral(x.batchNo)},${cleanDate(x.mfgDate)},${cleanDate(x.expiryDate)},${x.purchaseRate},${x.mrp},${x.sellingRate},${x.gst},${x.qty},@supplier_id_real,@purchase_id); SET @batch_id=LAST_INSERT_ID();`);
              statements.push(`INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,reference_id,notes,created_by) VALUES (${sid},${medId},@batch_id,'PURCHASE',${x.qty},0,${x.qty},'PURCHASE',@purchase_id,${sqlLiteral('Purchase '+orderNo)},${uid});`);
              resultItems.push({medicineId:medId,batchNo:x.batchNo,quantity:x.qty,existingMedicine:true});
            }
            statements.push(`UPDATE medicines SET quantity=(SELECT COALESCE(SUM(quantity),0) FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${medId}) WHERE id=${medId} AND shop_id=${sid};`);
          }else{
            statements.push(`INSERT INTO medicines (shop_id,category_id,name,unit,packaging_size,packaging_unit,quantity,reorder_level,purchase_rate,mrp,selling_rate,gst_percent,active,generic_name,brand_name,medicine_code,medicine_type,strength,manufacturer,barcode,hsn_code,prescription_required,storage_condition,description) VALUES (${sid},${x.categoryId},${sqlLiteral(x.name)},${sqlLiteral(x.unit)},${sqlLiteral(x.packSize)},${sqlLiteral(x.packUnit)},0,0,${x.purchaseRate},${x.mrp},${x.sellingRate},${x.gst},1,${sqlLiteral(x.genericName)},${sqlLiteral(x.brandName)},'',${sqlLiteral(x.medicineType)},${sqlLiteral(x.strength)},${sqlLiteral(x.manufacturer)},${sqlLiteral(x.barcode)},${sqlLiteral(x.hsnCode)},${x.prescriptionRequired},${sqlLiteral(x.storageCondition)},${sqlLiteral(x.description)}); SET @medicine_id=LAST_INSERT_ID();`);
            statements.push(`INSERT INTO medicine_batches (shop_id,medicine_id,batch_no,mfg_date,expiry_date,purchase_rate,mrp,selling_rate,gst_percent,quantity,supplier_id,purchase_id) VALUES (${sid},@medicine_id,${sqlLiteral(x.batchNo)},${cleanDate(x.mfgDate)},${cleanDate(x.expiryDate)},${x.purchaseRate},${x.mrp},${x.sellingRate},${x.gst},${x.qty},@supplier_id_real,@purchase_id); SET @batch_id=LAST_INSERT_ID();`);
            statements.push(`UPDATE medicines SET quantity=${x.qty} WHERE id=@medicine_id AND shop_id=${sid};`);
            statements.push(`INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,reference_id,notes,created_by) VALUES (${sid},@medicine_id,@batch_id,'PURCHASE',${x.qty},0,${x.qty},'PURCHASE',@purchase_id,${sqlLiteral('Purchase '+orderNo)},${uid});`);
            resultItems.push({medicineName:x.name,batchNo:x.batchNo,quantity:x.qty,existingMedicine:false});
          }
          statements.push(`INSERT INTO purchase_items (purchase_id,medicine_id,medicine_name,batch_no,expiry_date,quantity,unit,purchase_rate,selling_rate,mrp,discount_received_percent,discount_received_amount,amount) VALUES (@purchase_id,${medId ? medId : '@medicine_id'},${sqlLiteral(x.name)},${sqlLiteral(x.batchNo)},${cleanDate(x.expiryDate)},${x.qty},${sqlLiteral(x.unit)},${x.purchaseRate},${x.sellingRate},${x.mrp},${x.discountPercent},${x.amount*x.discountPercent/100},${x.amount-x.amount*x.discountPercent/100});`);
        }
        statements.push('COMMIT;');
        try{await withTransaction(async conn=>{await conn.query(statements.slice(1).join(' '))})}catch(e){return send(response,400,{error:e.message||'Purchase could not be saved.'})}
        // Ensure each received batch is visible in Stock Location / Inventory.
        for(const x of normalized){
          try{
            const med=await mysqlQuery(`SELECT id FROM medicines WHERE shop_id=${sid} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(x.name)})) ORDER BY id DESC LIMIT 1`);if(!med)continue;
            const mid=Number(med),bid=Number(await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} AND batch_no=${sqlLiteral(x.batchNo)} LIMIT 1`));if(bid)await ensureBatchLocation(mid,bid,Number(await mysqlQuery(`SELECT quantity FROM medicine_batches WHERE id=${bid} AND shop_id=${sid}`)),x.location);
          }catch(e){console.warn('Purchase location sync:',e.message)}
        }
        return send(response,201,{saved:true,orderNo,purchaseId:Number(await mysqlQuery(`SELECT id FROM purchases WHERE shop_id=${sid} AND order_no=${sqlLiteral(orderNo)} LIMIT 1`)),supplier:{supplierId:supplierIdText,name:supplierName,mobile,email,address,city,state,pin,gstin,supplierInvoice,paymentMode},items:resultItems,total,grossTotal,itemDiscountAmount:itemDiscountTotal,subtotalDiscountPercent,subtotalDiscountAmount,gstAmount,roundOff,paidAmount:paid,balance:Math.max(0,total-paid)});
      }
      if(request.method==='GET'&&url.pathname==='/api/inventory/locations'){
        const locationsOut=await mysqlQuery(`SELECT l.id,l.name,COALESCE(SUM(mbl.quantity),0),COUNT(DISTINCT CASE WHEN mbl.quantity>0 THEN mbl.medicine_id END) FROM stock_locations l LEFT JOIN medicine_batch_locations mbl ON mbl.location_id=l.id AND mbl.shop_id=${sid} WHERE l.shop_id=${sid} AND l.active=1 GROUP BY l.id,l.name ORDER BY l.name`);
        const locations=locationsOut?locationsOut.split(/\r?\n/).filter(Boolean).map(r=>{const a=r.split('\t');return {id:Number(a[0]),name:a[1],stock:Number(a[2]||0),medicineCount:Number(a[3]||0)}}):[];
        return send(response,200,{locations});
      }
      if(request.method==='POST'&&url.pathname==='/api/inventory/locations'){
        const b=await readJson(request),name=String(b.name||'').trim();if(!name)return send(response,400,{error:'Stock location name is required.'});const existing=await mysqlQuery(`SELECT id FROM stock_locations WHERE shop_id=${sid} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(name)})) LIMIT 1`);if(existing)return send(response,200,{saved:true,id:Number(existing),name,reused:true});const id=Number(await mysqlQuery(`INSERT INTO stock_locations (shop_id,name,active) VALUES (${sid},${sqlLiteral(name)},1); SELECT LAST_INSERT_ID()`));return send(response,201,{saved:true,id,name});
      }
      if(request.method==='GET'&&url.pathname==='/api/inventory/location-stock'){
        const locationId=Number(url.searchParams.get('locationId')||0);const where=locationId?` AND sl.id=${locationId}`:'';const out=await mysqlQuery(`SELECT sl.id,sl.name,m.id,m.name,b.id,b.batch_no,m.unit,m.packaging_size,m.packaging_unit,mbl.quantity,b.mrp,b.selling_rate FROM medicine_batch_locations mbl JOIN stock_locations sl ON sl.id=mbl.location_id JOIN medicines m ON m.id=mbl.medicine_id JOIN medicine_batches b ON b.id=mbl.batch_id WHERE mbl.shop_id=${sid} AND mbl.quantity>0${where} ORDER BY sl.name,m.name,b.expiry_date IS NULL,b.expiry_date,b.id`);const records=out?out.split(/\r?\n/).filter(Boolean).map(r=>{const a=r.split('\t');return {locationId:Number(a[0]),location:a[1],medicineId:Number(a[2]),medicineName:a[3],batchId:Number(a[4]),batchNo:a[5],unit:a[6],packSize:a[7],packUnit:a[8],quantity:Number(a[9]),mrp:Number(a[10]),saleRate:Number(a[11])}}):[];return send(response,200,{records});
      }
      if(request.method==='GET'&&url.pathname==='/api/inventory/summary')return send(response,200,{summary:await getSummary()});
      if(request.method==='POST'&&url.pathname==='/api/inventory/clear-all-transactions'){
        const expires=sqlLiteral(new Date(Date.now()+30*86400000).toISOString().slice(0,19).replace('T',' '));
        const batchId=`TX-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
        const location='Dashboard → Delete All Transactions';
        const countsOut=await mysqlQuery(`SELECT
          (SELECT COUNT(*) FROM invoices WHERE shop_id=${sid}),
          (SELECT COUNT(*) FROM purchases WHERE shop_id=${sid}),
          (SELECT COUNT(*) FROM returns WHERE shop_id=${sid}),
          (SELECT COUNT(*) FROM expenses_income WHERE shop_id=${sid}),
          (SELECT COUNT(*) FROM payment_transactions WHERE shop_id=${sid}),
          (SELECT COUNT(*) FROM stock_movements WHERE shop_id=${sid}),
          (SELECT COUNT(*) FROM stock_transfers WHERE shop_id=${sid}),
          (SELECT COUNT(*) FROM damage_stock WHERE shop_id=${sid})`);
        const counts=(countsOut||'').split('\t').map(Number),hasAny=counts.some(n=>n>0);
        if(!hasAny)return send(response,200,{cleared:true,deletedRecords:[],summary:await getSummary()});
        const statements=[];
        const archive=(type,table,id,display,snapshot,where)=>statements.push(`INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,deleted_by,expires_at,deleted_from,original_location,deletion_batch_id) SELECT shop_id,${sqlLiteral(type)},${id},${display},${snapshot},${uid},${expires},${sqlLiteral(location)},${sqlLiteral(location)},${sqlLiteral(batchId)} FROM ${table} WHERE ${where}`);
        archive('INVOICE','invoices','id','invoice_no',`JSON_OBJECT('record',JSON_OBJECT('id',id,'shopId',shop_id,'customerId',customer_id,'invoiceNo',invoice_no,'invoiceDate',invoice_date,'paymentMode',payment_mode,'paymentStatus',payment_status,'subtotal',subtotal,'discountAmount',discount_amount,'subtotalDiscountPercent',COALESCE(subtotal_discount_percent,0),'subtotalDiscountAmount',COALESCE(subtotal_discount_amount,0),'cgstAmount',cgst_amount,'sgstAmount',sgst_amount,'igstAmount',igst_amount,'roundOff',round_off,'grandTotal',grand_total,'paidAmount',paid_amount,'balanceAmount',balance_amount,'prescriptionNo',prescription_no,'doctorName',doctor_name,'status',status),'items',COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id',ii.id,'invoiceId',ii.invoice_id,'medicineId',ii.medicine_id,'medicineName',ii.medicine_name,'batchNo',ii.batch_no,'expiryDate',ii.expiry_date,'quantity',ii.quantity,'unit',ii.unit,'mrp',ii.mrp,'rate',ii.rate,'discountPercent',ii.discount_percent,'gstPercent',ii.gst_percent,'amount',ii.amount)) FROM invoice_items ii WHERE ii.invoice_id=invoices.id),JSON_ARRAY()))`,`shop_id=${sid}`);
        archive('PURCHASE','purchases','id','order_no',`JSON_OBJECT('record',JSON_OBJECT('id',id,'shopId',shop_id,'supplierId',supplier_id,'orderNo',order_no,'supplierInvoiceNo',supplier_invoice_no,'purchaseDate',purchase_date,'paymentMode',payment_mode,'totalAmount',total_amount,'paidAmount',paid_amount,'itemDiscountAmount',COALESCE(item_discount_amount,0),'subtotalDiscountPercent',COALESCE(subtotal_discount_percent,0),'subtotalDiscountAmount',COALESCE(subtotal_discount_amount,0),'gstAmount',COALESCE(gst_amount,0),'roundOff',COALESCE(round_off,0),'status',status),'items',COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id',pi.id,'purchaseId',pi.purchase_id,'medicineId',pi.medicine_id,'medicineName',pi.medicine_name,'batchNo',pi.batch_no,'expiryDate',pi.expiry_date,'quantity',pi.quantity,'unit',pi.unit,'purchaseRate',pi.purchase_rate,'sellingRate',pi.selling_rate,'mrp',pi.mrp,'discountReceivedPercent',COALESCE(pi.discount_received_percent,0),'discountReceivedAmount',COALESCE(pi.discount_received_amount,0),'amount',pi.amount)) FROM purchase_items pi WHERE pi.purchase_id=purchases.id),JSON_ARRAY()))`,`shop_id=${sid}`);
        archive('RETURN','returns','id','return_no',`JSON_OBJECT('record',JSON_OBJECT('id',id,'shopId',shop_id,'returnNo',return_no,'returnType',return_type,'referenceId',reference_id,'returnDate',return_date,'reason',reason,'returnAmount',return_amount,'revisedAmount',revised_amount),'items',COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id',ri.id,'returnId',ri.return_id,'medicineId',ri.medicine_id,'medicineName',ri.medicine_name,'batchNo',ri.batch_no,'quantity',ri.quantity,'rate',ri.rate,'amount',ri.amount)) FROM return_items ri WHERE ri.return_id=returns.id),JSON_ARRAY()))`,`shop_id=${sid}`);
        archive('EXPENSE','expenses_income','id','title',`JSON_OBJECT('record',JSON_OBJECT('id',id,'shopId',shop_id,'entryType',entry_type,'title',title,'amount',amount,'entryDate',entry_date,'notes',notes))`,`shop_id=${sid}`);
        archive('PAYMENT','payment_transactions','id',`CONCAT(transaction_type,' #',id)`,`JSON_OBJECT('record',JSON_OBJECT('id',id,'shopId',shop_id,'invoiceId',invoice_id,'purchaseId',purchase_id,'transactionType',transaction_type,'paymentMode',payment_mode,'amount',amount,'paymentStatus',payment_status,'providerReference',provider_reference,'paidAt',paid_at,'notes',notes))`,`shop_id=${sid}`);
        archive('STOCK_MOVEMENT','stock_movements','id',`CONCAT(movement_type,' #',id)`,`JSON_OBJECT('record',JSON_OBJECT('id',id,'shopId',shop_id,'medicineId',medicine_id,'batchId',batch_id,'movementType',movement_type,'quantityIn',quantity_in,'quantityOut',quantity_out,'balanceAfter',balance_after,'referenceType',reference_type,'referenceId',reference_id,'notes',notes,'createdBy',created_by,'createdAt',created_at))`,`shop_id=${sid}`);
        archive('STOCK_TRANSFER','stock_transfers','id','reference_no',`JSON_OBJECT('record',JSON_OBJECT('id',id,'shopId',shop_id,'referenceNo',reference_no,'fromLocation',from_location,'toLocation',to_location,'transferDate',transfer_date,'medicineId',medicine_id,'batchId',batch_id,'quantity',quantity,'reason',reason,'notes',notes,'createdBy',created_by,'createdAt',created_at))`,`shop_id=${sid}`);
        archive('DAMAGE','damage_stock','id',`CONCAT('Damage #',id)`,`JSON_OBJECT('record',JSON_OBJECT('id',id,'shopId',shop_id,'medicineId',medicine_id,'batchId',batch_id,'quantity',quantity,'reason',reason,'damageDate',damage_date,'notes',notes,'createdBy',created_by,'createdAt',created_at))`,`shop_id=${sid}`);
        statements.push(`DELETE FROM payment_transactions WHERE shop_id=${sid}`);
        statements.push(`DELETE ii FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id WHERE i.shop_id=${sid}`);
        statements.push(`DELETE pi FROM purchase_items pi JOIN purchases p ON p.id=pi.purchase_id WHERE p.shop_id=${sid}`);
        statements.push(`DELETE ri FROM return_items ri JOIN returns r ON r.id=ri.return_id WHERE r.shop_id=${sid}`);
        statements.push(`DELETE FROM invoices WHERE shop_id=${sid}`);
        statements.push(`DELETE FROM purchases WHERE shop_id=${sid}`);
        statements.push(`DELETE FROM returns WHERE shop_id=${sid}`);
        statements.push(`DELETE FROM expenses_income WHERE shop_id=${sid}`);
        statements.push(`DELETE FROM damage_stock WHERE shop_id=${sid}`);
        statements.push(`DELETE FROM stock_transfers WHERE shop_id=${sid}`);
        statements.push(`DELETE FROM stock_movements WHERE shop_id=${sid}`);
        statements.push(`UPDATE medicine_batches SET quantity=0,purchase_id=NULL WHERE shop_id=${sid}`);
        statements.push(`UPDATE medicines SET quantity=0 WHERE shop_id=${sid}`);
        try{await mysqlQuery(`START TRANSACTION; ${statements.join('; ')}; COMMIT`)}catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,500,{error:'Could not move all transactions to Trash. No changes were committed.'})}
        const deletedOut=await mysqlQuery(`SELECT id,entity_type,entity_id,display_name,deleted_at,expires_at,deleted_from,original_location,deletion_batch_id FROM deleted_records WHERE shop_id=${sid} AND deletion_batch_id=${sqlLiteral(batchId)} ORDER BY id DESC`);
        const deletedRecords=deletedOut?deletedOut.split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');return {deletedId:Number(a[0]),entityType:a[1],entityId:a[2]?Number(a[2]):null,title:a[3],deletedAt:a[4],expiresAt:a[5],deletedFrom:a[6],originalLocation:a[7],deletionBatchId:a[8]}}):[];
        return send(response,200,{cleared:true,deletedRecords,summary:await getSummary()});
      }
      if(request.method==='POST'&&url.pathname==='/api/inventory/clear-stock'){
        const medicineOut=await mysqlQuery(`SELECT JSON_OBJECT(
          'id',m.id,'name',m.name,'categoryId',m.category_id,'unit',m.unit,'packagingSize',COALESCE(m.packaging_size,''),'packagingUnit',COALESCE(m.packaging_unit,''),
          'reorderLevel',m.reorder_level,'purchaseRate',m.purchase_rate,'mrp',m.mrp,'sellingRate',m.selling_rate,'gstPercent',m.gst_percent,'active',m.active,
          'genericName',COALESCE(m.generic_name,''),'brandName',COALESCE(m.brand_name,''),'medicineCode',COALESCE(m.medicine_code,''),'medicineType',COALESCE(m.medicine_type,''),
          'strength',COALESCE(m.strength,''),'manufacturer',COALESCE(m.manufacturer,''),'barcode',COALESCE(m.barcode,''),'hsnCode',COALESCE(m.hsn_code,''),
          'prescriptionRequired',COALESCE(m.prescription_required,0),'storageCondition',COALESCE(m.storage_condition,''),'description',COALESCE(m.description,''))
          FROM medicines m WHERE m.shop_id=${sid} AND m.active=1 AND EXISTS(SELECT 1 FROM medicine_batches b WHERE b.shop_id=${sid} AND b.medicine_id=m.id AND b.quantity>0)`);
        const medicines=medicineOut?medicineOut.split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line)):[];
        if(!medicines.length)return send(response,200,{cleared:true,deletedRecords:[],summary:await getSummary()});
        const ids=medicines.map(m=>Number(m.id)).filter(Number.isSafeInteger);
        const batchOut=await mysqlQuery(`SELECT JSON_OBJECT('id',b.id,'medicineId',b.medicine_id,'batchNo',b.batch_no,'mfgDate',b.mfg_date,'expiryDate',b.expiry_date,'purchaseRate',b.purchase_rate,'mrp',b.mrp,'sellingRate',b.selling_rate,'gstPercent',b.gst_percent,'quantity',b.quantity,'supplierId',b.supplier_id,'purchaseId',b.purchase_id) FROM medicine_batches b WHERE b.shop_id=${sid} AND b.medicine_id IN (${ids.join(',')}) AND b.quantity>0 ORDER BY b.id`);
        const batches=batchOut?batchOut.split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line)):[];
        const byMedicine=new Map(medicines.map(m=>[Number(m.id),{medicine:m,batches:[]} ]));
        for(const b of batches)byMedicine.get(Number(b.medicineId))?.batches.push(b);
        const now=Date.now(),expires=sqlLiteral(new Date(now+30*86400000).toISOString().slice(0,19).replace('T',' '));
        const statements=[];
        for(const entry of byMedicine.values()){
          const snapshot=JSON.stringify({medicine:entry.medicine,batches:entry.batches});
          statements.push(`INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,deleted_by,expires_at,deleted_from,original_location,deletion_batch_id) VALUES (${sid},'MEDICINE',${Number(entry.medicine.id)},${sqlLiteral(entry.medicine.name||'Medicine')},${sqlLiteral(snapshot)},${uid},${expires},'Dashboard → Delete All Transactions','Dashboard → Delete All Transactions',CONCAT('TX-STOCK-',${sid},'-',UNIX_TIMESTAMP()))`);
        }
        statements.push(`INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,notes,created_by) SELECT b.shop_id,b.medicine_id,b.id,'DELETED',0,b.quantity,0,'BULK_DELETE','Stock moved to Trash',${uid} FROM medicine_batches b WHERE b.shop_id=${sid} AND b.medicine_id IN (${ids.join(',')}) AND b.quantity>0`);
        statements.push(`UPDATE medicine_batches SET quantity=0 WHERE shop_id=${sid} AND medicine_id IN (${ids.join(',')}) AND quantity>0`);
        statements.push(`UPDATE medicines SET quantity=0,active=0 WHERE shop_id=${sid} AND id IN (${ids.join(',')})`);
        await mysqlQuery(`START TRANSACTION; ${statements.join('; ')}; COMMIT`);
        const saved=await mysqlQuery(`SELECT id,entity_id,display_name,record_snapshot,deleted_at,expires_at FROM deleted_records WHERE shop_id=${sid} AND entity_type='MEDICINE' AND deleted_at>=DATE_SUB(NOW(),INTERVAL 2 MINUTE) AND entity_id IN (${ids.join(',')}) ORDER BY id DESC LIMIT ${ids.length}`);
        const deletedRecords=saved?saved.split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');return {deletedId:Number(a[0]),medicineId:Number(a[1]),title:a[2],snapshot:JSON.parse(a[3]),deletedAt:a[4],expiresAt:a[5]}}):[];
        return send(response,200,{cleared:true,deletedRecords,summary:await getSummary()});
      }
      if(request.method==='POST'&&url.pathname==='/api/inventory/purge-trash'){
        const body=await readJson(request),deletedId=Number(body.deletedId);if(!deletedId)return send(response,400,{error:'Deleted inventory record id is required.'});
        const row=await mysqlQuery(`SELECT id,entity_id FROM deleted_records WHERE id=${deletedId} AND shop_id=${sid} AND entity_type='MEDICINE' AND restored_at IS NULL AND permanently_deleted_at IS NULL LIMIT 1`);if(!row)return send(response,404,{error:'Deleted inventory record not found.'});
        const parts=row.split('\t'),mid=Number(parts[1]);if(!mid)return send(response,400,{error:'Invalid deleted medicine identity.'});
        try{const result=await permanentlyDeleteMedicineFromDatabase(sid,mid);return send(response,200,{deleted:true,medicineId:mid,...result,summary:await getSummary()})}catch(e){return send(response,500,{error:'The medicine and its related database records could not be permanently deleted.'})}
      }
      if(request.method==='POST'&&url.pathname==='/api/inventory/restore-stock'){
        const body=await readJson(request),deletedId=Number(body.deletedId);if(!deletedId)return send(response,400,{error:'Deleted inventory record id is required.'});
        const row=await mysqlQuery(`SELECT id,record_snapshot,restored_at FROM deleted_records WHERE id=${deletedId} AND shop_id=${sid} AND entity_type='MEDICINE' AND permanently_deleted_at IS NULL LIMIT 1`);if(!row)return send(response,404,{error:'Deleted inventory record not found.'});
        const parts=row.split('\t');if(parts[2])return send(response,409,{error:'This inventory record has already been restored.'});
        const snapshot=JSON.parse(parts[1]);const medicine=snapshot.medicine||{},batches=Array.isArray(snapshot.batches)?snapshot.batches:[],mid=Number(medicine.id);if(!mid)return send(response,400,{error:'Invalid inventory snapshot.'});
        const exists=await mysqlQuery(`SELECT id FROM medicines WHERE id=${mid} AND shop_id=${sid} LIMIT 1`);
        const statements=[];
        if(!exists){
          const categoryId=medicine.categoryId?Number(medicine.categoryId):'NULL';
          statements.push(`INSERT INTO medicines (id,shop_id,category_id,name,unit,packaging_size,packaging_unit,quantity,reorder_level,purchase_rate,mrp,selling_rate,gst_percent,active,generic_name,brand_name,medicine_code,medicine_type,strength,manufacturer,barcode,hsn_code,prescription_required,storage_condition,description) VALUES (${mid},${sid},${categoryId},${sqlLiteral(medicine.name||'Medicine')},${sqlLiteral(medicine.unit||'Tablet')},${sqlLiteral(medicine.packagingSize||'')},${sqlLiteral(medicine.packagingUnit||medicine.unit||'')},0,${Number(medicine.reorderLevel||0)},${Number(medicine.purchaseRate||0)},${Number(medicine.mrp||0)},${Number(medicine.sellingRate||0)},${Number(medicine.gstPercent||0)},1,${sqlLiteral(medicine.genericName||'')},${sqlLiteral(medicine.brandName||'')},${sqlLiteral(medicine.medicineCode||'')},${sqlLiteral(medicine.medicineType||'')},${sqlLiteral(medicine.strength||'')},${sqlLiteral(medicine.manufacturer||'')},${sqlLiteral(medicine.barcode||'')},${sqlLiteral(medicine.hsnCode||'')},${Number(medicine.prescriptionRequired)?1:0},${sqlLiteral(medicine.storageCondition||'')},${sqlLiteral(medicine.description||'')})`);
        }else{
          statements.push(`UPDATE medicines SET quantity=0,active=1 WHERE id=${mid} AND shop_id=${sid}`);
        }
        for(const b of batches){
          const bid=Number(b.id),qty=Math.max(0,Number(b.quantity||0));if(!bid)continue;
          const batchExists=await mysqlQuery(`SELECT id FROM medicine_batches WHERE id=${bid} AND medicine_id=${mid} AND shop_id=${sid} LIMIT 1`);
          if(batchExists){
            statements.push(`UPDATE medicine_batches SET quantity=${qty},batch_no=${sqlLiteral(b.batchNo||'')},mfg_date=${b.mfgDate?sqlLiteral(b.mfgDate):'NULL'},expiry_date=${b.expiryDate?sqlLiteral(b.expiryDate):'NULL'},purchase_rate=${Number(b.purchaseRate||0)},mrp=${Number(b.mrp||0)},selling_rate=${Number(b.sellingRate||0)},gst_percent=${Number(b.gstPercent||0)},supplier_id=${b.supplierId?Number(b.supplierId):'NULL'},purchase_id=${b.purchaseId?Number(b.purchaseId):'NULL'} WHERE id=${bid} AND medicine_id=${mid} AND shop_id=${sid}`);
          }else{
            statements.push(`INSERT INTO medicine_batches (id,shop_id,medicine_id,batch_no,mfg_date,expiry_date,purchase_rate,mrp,selling_rate,gst_percent,quantity,supplier_id,purchase_id) VALUES (${bid},${sid},${mid},${sqlLiteral(b.batchNo||'')},${b.mfgDate?sqlLiteral(b.mfgDate):'NULL'},${b.expiryDate?sqlLiteral(b.expiryDate):'NULL'},${Number(b.purchaseRate||0)},${Number(b.mrp||0)},${Number(b.sellingRate||0)},${Number(b.gstPercent||0)},${qty},${b.supplierId?Number(b.supplierId):'NULL'},${b.purchaseId?Number(b.purchaseId):'NULL'})`);
          }
        }
        statements.push(`UPDATE medicines SET quantity=(SELECT COALESCE(SUM(quantity),0) FROM medicine_batches WHERE medicine_id=${mid} AND shop_id=${sid}),active=1 WHERE id=${mid} AND shop_id=${sid}`);
        statements.push(`UPDATE deleted_records SET restored_at=NOW() WHERE id=${deletedId} AND shop_id=${sid}`);
        await mysqlQuery(`START TRANSACTION; ${statements.join('; ')}; COMMIT`);
        return send(response,200,{restored:true,medicineId:mid,summary:await getSummary()});
      }
      if(request.method==='GET'&&url.pathname==='/api/inventory/medicines'){
        const q=String(url.searchParams.get('search')||'').trim(),cat=String(url.searchParams.get('category')||'').trim(),status=String(url.searchParams.get('status')||'').trim(),page=Math.max(1,Number(url.searchParams.get('page')||1)),limit=Math.min(5000,Math.max(1,Number(url.searchParams.get('limit')||50))),offset=(page-1)*limit;
        const search=q?` AND (m.name LIKE ${sqlLiteral('%'+q+'%')} OR COALESCE(m.generic_name,'') LIKE ${sqlLiteral('%'+q+'%')} OR COALESCE(m.brand_name,'') LIKE ${sqlLiteral('%'+q+'%')} OR COALESCE(m.medicine_code,'') LIKE ${sqlLiteral('%'+q+'%')} OR COALESCE(c.name,'') LIKE ${sqlLiteral('%'+q+'%')} OR COALESCE(m.medicine_type,'') LIKE ${sqlLiteral('%'+q+'%')} OR COALESCE(m.strength,'') LIKE ${sqlLiteral('%'+q+'%')} OR COALESCE(m.barcode,'') LIKE ${sqlLiteral('%'+q+'%')} OR b.batch_no LIKE ${sqlLiteral('%'+q+'%')})`:'';
        const category=cat?` AND COALESCE(c.name,'')=${sqlLiteral(cat)}`:'';
        const sql=`SELECT JSON_ARRAYAGG(JSON_OBJECT('id',b.id,'medicineId',m.id,'name',m.name,'genericName',COALESCE(m.generic_name,''),'brandName',COALESCE(m.brand_name,''),'category',COALESCE(c.name,''),'medicineType',COALESCE(m.medicine_type,''),'strength',COALESCE(m.strength,''),'packSize',COALESCE(m.packaging_size,''),'packUnit',COALESCE(m.packaging_unit,m.unit,''),'unit',COALESCE(m.unit,'Unit'),'manufacturer',COALESCE(m.manufacturer,''),'barcode',COALESCE(m.barcode,''),'hsnCode',COALESCE(m.hsn_code,''),'batchNo',b.batch_no,'expiryDate',b.expiry_date,'stock',b.quantity,'medicineStock',COALESCE((SELECT SUM(b2.quantity) FROM medicine_batches b2 WHERE b2.shop_id=${sid} AND b2.medicine_id=m.id),0),'mrp',b.mrp,'purchaseRate',b.purchase_rate,'saleRate',b.selling_rate,'gst',b.gst_percent,'reorderLevel',m.reorder_level,'active',m.active,'mfgDate',b.mfg_date,'prescriptionRequired',COALESCE(m.prescription_required,0),'storageCondition',COALESCE(m.storage_condition,''),'description',COALESCE(m.description,''),'defaultSupplierId',m.default_supplier_id,'locationData',COALESCE((SELECT GROUP_CONCAT(CONCAT(sl.id,'|',sl.name,'|',mbl.quantity) ORDER BY sl.name SEPARATOR ';;') FROM medicine_batch_locations mbl JOIN stock_locations sl ON sl.id=mbl.location_id WHERE mbl.shop_id=${sid} AND mbl.batch_id=b.id AND mbl.quantity>0),'Main Store'))) FROM medicine_batches b JOIN medicines m ON m.id=b.medicine_id LEFT JOIN medicine_categories c ON c.id=m.category_id WHERE b.shop_id=${sid} AND m.shop_id=${sid} AND m.active=1 AND NOT (b.batch_no LIKE 'LEGACY-%' AND b.quantity<=0) ${search}${category} ORDER BY m.name,b.expiry_date IS NULL,b.expiry_date,b.id LIMIT ${limit} OFFSET ${offset}`;
        const out=await mysqlQuery(sql);
        let recordsRaw=[];
        try{recordsRaw=out?JSON.parse(out):[]}catch{recordsRaw=[]}
        recordsRaw=Array.isArray(recordsRaw)?recordsRaw.map(x=>{const qty=Number(x.stock||0),medicineStock=Number(x.medicineStock||0),expiry=x.expiryDate||'',reorder=Number(x.reorderLevel||0),expiryTime=expiry?new Date(`${expiry}T00:00:00`).getTime():NaN,todayTime=new Date(`${today}T00:00:00`).getTime(),daysRemaining=Number.isFinite(expiryTime)?Math.ceil((expiryTime-todayTime)/86400000):null;const outOfStock=medicineStock<=0,lowStock=!outOfStock&&medicineStock<=lowStockLimit,expired=qty>0&&daysRemaining!==null&&daysRemaining<0,nearExpiry=qty>0&&daysRemaining!==null&&daysRemaining>=0&&daysRemaining<=expiryDays;const flags={outOfStock,lowStock,nearExpiry,expired};const statuses=[];if(outOfStock)statuses.push('Out of Stock');if(lowStock)statuses.push('Low Stock');if(nearExpiry)statuses.push('Near Expiry');if(expired)statuses.push('Expired');const st=statuses[0]||'In Stock';const locations=String(x.locationData||'Main Store').split(';;').filter(Boolean).map(v=>{const [id,name,q]=v.split('|');return {id:Number(id||0),name:name||'Main Store',quantity:Number(q||0)}});return {...x,id:Number(x.id),medicineId:Number(x.medicineId),stock:qty,medicineStock,mrp:Number(x.mrp||0),purchaseRate:Number(x.purchaseRate||0),saleRate:Number(x.saleRate||0),gst:Number(x.gst||0),reorderLevel:reorder,status:st,statuses,flags,daysRemaining,lowStockLimit,expiryDays,locations,location:locations.map(v=>v.name).join(', ')||'Main Store'};}):[];
        const records=recordsRaw.filter(x=>status==='Expired'?x.flags.expired:status==='Near Expiry'?x.flags.nearExpiry:status==='Low Stock'?(x.flags.lowStock||x.flags.outOfStock):status==='Out of Stock'?x.flags.outOfStock:status==='In Stock'?(!x.flags.outOfStock&&!x.flags.lowStock&&!x.flags.nearExpiry&&!x.flags.expired):true);
        const categoryOut=await mysqlQuery(`SELECT name FROM medicine_categories WHERE shop_id=${sid} ORDER BY name`);const categories=String(categoryOut||'').split(/\r?\n/).filter(Boolean);
        return send(response,200,{records,categories,summary:await getSummary(),settings:{lowStockLimit,expiryDays,notifyLowStock,notifyExpiry},page,limit});
      }
      if(request.method==='POST'&&url.pathname==='/api/inventory/medicines'){
        const b=await readJson(request),name=String(b.name||'').trim();if(!name)return send(response,400,{error:'Medicine name is required.'});
        const num=(v,min=0)=>{const n=Number(v||0);if(!Number.isFinite(n)||n<min)throw new Error('Invalid numeric value.');return n};
        const qty=num(b.quantity),purchaseRate=num(b.purchaseRate),mrp=num(b.mrp),sellingRate=num(b.sellingRate),gst=num(b.gstPercent),reorder=num(b.reorderLevel);
        const escVal=v=>sqlLiteral(String(v??'').trim());
        const genericName=String(b.genericName||'').trim(),brandName=String(b.brandName||'').trim(),medicineCode=String(b.medicineCode||'').trim(),
          medicineType=String(b.medicineType||'').trim(),strength=String(b.strength||'').trim(),manufacturer=String(b.manufacturer||'').trim(),
          barcode=String(b.barcode||'').trim(),unit=String(b.unit||'Tablet').trim()||'Tablet',packSize=String(b.packSize||'').trim(),
          packUnit=String(b.packUnit||b.unit||'').trim(),category=String(b.category||'').trim(),batchNoInput=String(b.batchNo||'').trim(),requestedLocation=String(b.location||'').trim();
        let categoryId='NULL';
        try{
          if(category){
            const existingCategory=await mysqlQuery(`SELECT id FROM medicine_categories WHERE shop_id=${sid} AND name=${escVal(category)} LIMIT 1`);
            if(existingCategory)categoryId=String(Number(existingCategory));
            else categoryId=(await mysqlQuery(`INSERT INTO medicine_categories (shop_id,name) VALUES (${sid},${escVal(category)}); SELECT LAST_INSERT_ID()`)).split(/\r?\n/).at(-1);
          }

          /* Prevent one Add-Medicine click/double-submit from creating duplicate masters.
             A medicine master is identified by its stable business fields. A new batch may still
             be added to the existing master, but the same batch is never inserted twice. */
          const identityWhere=`m.shop_id=${sid}
            AND (${categoryId} IS NULL OR m.category_id=${categoryId})
            AND (${escVal(medicineCode)}='' OR LOWER(TRIM(COALESCE(m.medicine_code,'')))=LOWER(TRIM(${escVal(medicineCode)})))
            AND LOWER(TRIM(m.name))=LOWER(TRIM(${escVal(name)}))
            AND LOWER(TRIM(COALESCE(m.generic_name,'')))=LOWER(TRIM(${escVal(genericName)}))
            AND LOWER(TRIM(COALESCE(m.brand_name,'')))=LOWER(TRIM(${escVal(brandName)}))
            AND LOWER(TRIM(COALESCE(m.medicine_type,'')))=LOWER(TRIM(${escVal(medicineType)}))
            AND LOWER(TRIM(COALESCE(m.strength,'')))=LOWER(TRIM(${escVal(strength)}))
            AND LOWER(TRIM(COALESCE(m.manufacturer,'')))=LOWER(TRIM(${escVal(manufacturer)}))
            AND LOWER(TRIM(COALESCE(m.barcode,'')))=LOWER(TRIM(${escVal(barcode)}))
            AND LOWER(TRIM(COALESCE(m.unit,'')))=LOWER(TRIM(${escVal(unit)}))
            AND LOWER(TRIM(COALESCE(m.packaging_size,'')))=LOWER(TRIM(${escVal(packSize)}))
            AND LOWER(TRIM(COALESCE(m.packaging_unit,'')))=LOWER(TRIM(${escVal(packUnit)}))
            AND m.active=1`;
          const existingMedicine=await mysqlQuery(`SELECT m.id FROM medicines m WHERE ${identityWhere.replace('AND m.active=1','')} ORDER BY m.active DESC,m.id LIMIT 1`);
          let mid=existingMedicine?Number(existingMedicine):0;

          if(mid){
            const batchNo=batchNoInput||`OPEN-${mid}`;
            const existingBatch=await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} AND LOWER(TRIM(batch_no))=LOWER(TRIM(${escVal(batchNo)})) LIMIT 1`);
            if(existingBatch){
              /* Idempotent save: browser retries/double submits must never show a duplicate error. */
              const existingBatchId=Number(existingBatch);
              await mysqlQuery(`START TRANSACTION;
                UPDATE medicines SET category_id=${categoryId},generic_name=${escVal(genericName)},brand_name=${escVal(brandName)},
                  medicine_type=${escVal(medicineType)},strength=${escVal(strength)},manufacturer=${escVal(manufacturer)},barcode=${escVal(barcode)},
                  hsn_code=${escVal(b.hsnCode||'')},prescription_required=${Number(b.prescriptionRequired)?1:0},storage_condition=${escVal(b.storageCondition)},
                  description=${escVal(b.description)},reorder_level=${reorder},purchase_rate=${purchaseRate},mrp=${mrp},selling_rate=${sellingRate},gst_percent=${gst},active=1
                WHERE id=${mid} AND shop_id=${sid};
                UPDATE medicine_batches SET batch_no=${escVal(batchNo)},mfg_date=${b.mfgDate?escVal(b.mfgDate):'NULL'},expiry_date=${b.expiryDate?escVal(b.expiryDate):'NULL'},
                  purchase_rate=${purchaseRate},mrp=${mrp},selling_rate=${sellingRate},gst_percent=${gst},quantity=${qty}
                WHERE id=${existingBatchId} AND shop_id=${sid} AND medicine_id=${mid};
                UPDATE stock_movements sm JOIN medicine_batches legacy ON legacy.id=sm.batch_id AND legacy.shop_id=${sid} AND legacy.medicine_id=${mid} AND legacy.batch_no LIKE 'LEGACY-%' SET sm.batch_id=${existingBatchId};
                UPDATE stock_transfers st JOIN medicine_batches legacy ON legacy.id=st.batch_id AND legacy.shop_id=${sid} AND legacy.medicine_id=${mid} AND legacy.batch_no LIKE 'LEGACY-%' SET st.batch_id=${existingBatchId};
                UPDATE damage_stock ds JOIN medicine_batches legacy ON legacy.id=ds.batch_id AND legacy.shop_id=${sid} AND legacy.medicine_id=${mid} AND legacy.batch_no LIKE 'LEGACY-%' SET ds.batch_id=${existingBatchId};
                DELETE FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} AND batch_no LIKE 'LEGACY-%' AND id<>${existingBatchId};
                UPDATE medicines SET quantity=(SELECT COALESCE(SUM(quantity),0) FROM medicine_batches WHERE medicine_id=${mid} AND shop_id=${sid}) WHERE id=${mid} AND shop_id=${sid};
                COMMIT`);
              await ensureBatchLocation(mid,existingBatchId,qty,requestedLocation); return send(response,200,{saved:true,id:mid,batchId:existingBatchId,reusedExisting:true,summary:await getSummary()});
            }
            /* If an old medicine master was migrated from the legacy single-batch
               columns, ensureInventorySchema creates a zero/stock legacy batch.
               Reuse that legacy batch for a new Add-Medicine submission instead of
               leaving two rows for the same newly created medicine. */
            const legacyBatch=await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} AND batch_no LIKE 'LEGACY-%' ORDER BY id LIMIT 1`);
            const targetBatchId=legacyBatch?Number(legacyBatch):0;
            await mysqlQuery(`START TRANSACTION;
              UPDATE medicines SET category_id=${categoryId},generic_name=${escVal(genericName)},brand_name=${escVal(brandName)},
                medicine_type=${escVal(medicineType)},strength=${escVal(strength)},manufacturer=${escVal(manufacturer)},barcode=${escVal(barcode)},
                hsn_code=${escVal(b.hsnCode||'')},prescription_required=${Number(b.prescriptionRequired)?1:0},storage_condition=${escVal(b.storageCondition)},
                description=${escVal(b.description)},reorder_level=${reorder},purchase_rate=${purchaseRate},mrp=${mrp},selling_rate=${sellingRate},gst_percent=${gst}
              WHERE id=${mid} AND shop_id=${sid};
              ${targetBatchId?`UPDATE medicine_batches SET batch_no=${escVal(batchNo)},mfg_date=${b.mfgDate?escVal(b.mfgDate):'NULL'},expiry_date=${b.expiryDate?escVal(b.expiryDate):'NULL'},purchase_rate=${purchaseRate},mrp=${mrp},selling_rate=${sellingRate},gst_percent=${gst},quantity=${qty} WHERE id=${targetBatchId} AND shop_id=${sid} AND medicine_id=${mid}`:`INSERT INTO medicine_batches (shop_id,medicine_id,batch_no,mfg_date,expiry_date,purchase_rate,mrp,selling_rate,gst_percent,quantity) VALUES (${sid},${mid},${escVal(batchNo)},${b.mfgDate?escVal(b.mfgDate):'NULL'},${b.expiryDate?escVal(b.expiryDate):'NULL'},${purchaseRate},${mrp},${sellingRate},${gst},${qty})`};
              ${targetBatchId?`UPDATE stock_movements sm JOIN medicine_batches legacy ON legacy.id=sm.batch_id AND legacy.shop_id=${sid} AND legacy.medicine_id=${mid} AND legacy.batch_no LIKE 'LEGACY-%' AND legacy.id<>${targetBatchId} SET sm.batch_id=${targetBatchId};
              UPDATE stock_transfers st JOIN medicine_batches legacy ON legacy.id=st.batch_id AND legacy.shop_id=${sid} AND legacy.medicine_id=${mid} AND legacy.batch_no LIKE 'LEGACY-%' AND legacy.id<>${targetBatchId} SET st.batch_id=${targetBatchId};
              UPDATE damage_stock ds JOIN medicine_batches legacy ON legacy.id=ds.batch_id AND legacy.shop_id=${sid} AND legacy.medicine_id=${mid} AND legacy.batch_no LIKE 'LEGACY-%' AND legacy.id<>${targetBatchId} SET ds.batch_id=${targetBatchId};
              DELETE FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} AND batch_no LIKE 'LEGACY-%' AND id<>${targetBatchId};`:'UPDATE medicines SET quantity=quantity WHERE id='+mid+' AND shop_id='+sid+';'}
              UPDATE medicines SET quantity=(SELECT COALESCE(SUM(quantity),0) FROM medicine_batches WHERE medicine_id=${mid} AND shop_id=${sid}) WHERE id=${mid} AND shop_id=${sid};
              COMMIT`);
            const batchId=Number(await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} AND batch_no=${escVal(batchNo)} LIMIT 1`));
            if(qty>0)await movement(`INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,notes,created_by) SELECT ${sid},${mid},${batchId},'OPENING',${qty},0,${qty},'MEDICINE','Opening stock',${uid}`);
            await ensureBatchLocation(mid,batchId,qty,requestedLocation); return send(response,201,{saved:true,id:mid,batchId,existingMedicine:true,summary:await getSummary()});
          }

          /* Fresh medicine creation must use ONE MySQL connection for the entire
             transaction. The previous implementation started a transaction in one
             mysql CLI process, then inserted the batch in a second process; the first
             connection rolled back when it exited, leaving the batch insert without
             a valid medicine and producing the generic "Medicine could not be saved"
             error. Keep master + batch + opening movement + COMMIT in one statement. */
          const batchNo=batchNoInput||'__OPENING__';
          const createSql=`START TRANSACTION;
            INSERT INTO medicines (shop_id,category_id,name,unit,packaging_size,packaging_unit,quantity,reorder_level,purchase_rate,mrp,selling_rate,gst_percent,active,generic_name,brand_name,medicine_code,medicine_type,strength,manufacturer,barcode,hsn_code,prescription_required,storage_condition,description)
            VALUES (${sid},${categoryId},${escVal(name)},${escVal(unit)},${escVal(packSize)},${escVal(packUnit)},0,${reorder},${purchaseRate},${mrp},${sellingRate},${gst},1,${escVal(genericName)},${escVal(brandName)},${escVal(medicineCode)},${escVal(medicineType)},${escVal(strength)},${escVal(manufacturer)},${escVal(barcode)},${escVal(b.hsnCode||'')},${Number(b.prescriptionRequired)?1:0},${escVal(b.storageCondition)},${escVal(b.description)});
            SET @new_medicine_id=LAST_INSERT_ID();
            INSERT INTO medicine_batches (shop_id,medicine_id,batch_no,mfg_date,expiry_date,purchase_rate,mrp,selling_rate,gst_percent,quantity)
            VALUES (${sid},@new_medicine_id,${escVal(batchNo)},${b.mfgDate?escVal(b.mfgDate):'NULL'},${b.expiryDate?escVal(b.expiryDate):'NULL'},${purchaseRate},${mrp},${sellingRate},${gst},${qty});
            SET @new_batch_id=LAST_INSERT_ID();
            UPDATE medicines SET quantity=(SELECT COALESCE(SUM(quantity),0) FROM medicine_batches WHERE medicine_id=@new_medicine_id AND shop_id=${sid}) WHERE id=@new_medicine_id AND shop_id=${sid};
            ${qty>0?`INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,notes,created_by)
            VALUES (${sid},@new_medicine_id,@new_batch_id,'OPENING',${qty},0,${qty},'MEDICINE','Opening stock',${uid});`:''}
            COMMIT;
            SELECT @new_medicine_id,@new_batch_id;`;
          const created=await mysqlQuery(createSql);
          const createdParts=created.split(/\r?\n/).filter(Boolean).at(-1).split('\t');
          mid=Number(createdParts[0]||0);
          const batchId=Number(createdParts[1]||0);
          if(!mid||!batchId)throw new Error('Medicine was created but its batch could not be finalized.');
          await ensureBatchLocation(mid,batchId,qty,requestedLocation); return send(response,201,{saved:true,id:mid,batchId,summary:await getSummary()});
        }catch(e){
          try{await mysqlQuery('ROLLBACK')}catch{}
          const duplicateText=/Duplicate entry|uq_medicine_batch|medicine_batches/i.test(String(e&&e.message||e));
          if(duplicateText){
            /* The same Add request can race with another request (double click, browser retry,
               or two handlers firing). The unique key is the final authority. Treat an already
               persisted medicine+batch as an idempotent success instead of showing a database
               error. Never create a second master or batch. */
            try{
              const batchNo=batchNoInput||'';
              if(batchNo){
                const existing=await mysqlQuery(`SELECT m.id,b.id FROM medicines m JOIN medicine_batches b ON b.medicine_id=m.id AND b.shop_id=m.shop_id WHERE m.shop_id=${sid} AND LOWER(TRIM(m.name))=LOWER(TRIM(${escVal(name)})) AND b.batch_no=${escVal(batchNo)} LIMIT 1`);
                if(existing){
                  const parts=String(existing).split(/\t/);
                  await ensureBatchLocation(Number(parts[0]),Number(parts[1]),qty,requestedLocation); return send(response,200,{saved:true,id:Number(parts[0]),batchId:Number(parts[1]),reusedExisting:true,summary:await getSummary()});
                }
              }
            }catch{}
          }
          if(duplicateText){
            /* Final recovery path for a stale/legacy database constraint. Resolve the
               already-created medicine instead of exposing a duplicate error to Add Medicine. */
            try{
              const recovered=await mysqlQuery(`SELECT m.id,COALESCE((SELECT b.id FROM medicine_batches b WHERE b.shop_id=m.shop_id AND b.medicine_id=m.id ORDER BY b.id LIMIT 1),0) FROM medicines m WHERE m.shop_id=${sid} AND LOWER(TRIM(m.name))=LOWER(TRIM(${escVal(name)})) ORDER BY m.active DESC,m.id DESC LIMIT 1`);
              if(recovered){const parts=String(recovered).split(/\t/);await ensureBatchLocation(Number(parts[0]),Number(parts[1]||0),qty,requestedLocation); return send(response,200,{saved:true,id:Number(parts[0]),batchId:Number(parts[1]||0),recoveredExisting:true,summary:await getSummary()})}
            }catch{}
          }
          /* Final medicine-save recovery. Some older installations can retain an inactive
             medicine master after an earlier Trash/delete workflow. Treat that master as the
             canonical record and safely reuse it instead of failing the Add form. This is
             deliberately scoped to the current shop and the requested medicine name/batch. */
          try{
            const recoverName=String(name||'').trim();
            const recover=await mysqlQuery(`SELECT id FROM medicines WHERE shop_id=${sid} AND LOWER(TRIM(name))=LOWER(TRIM(${escVal(recoverName)})) ORDER BY active DESC,id DESC LIMIT 1`);
            if(recover){
              const rid=Number(recover),recoverBatchNo=batchNoInput||`OPEN-${rid}`;
              const existingRecoverBatch=await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${rid} AND LOWER(TRIM(batch_no))=LOWER(TRIM(${escVal(recoverBatchNo)})) LIMIT 1`);
              await mysqlQuery(`START TRANSACTION;
                UPDATE medicines SET category_id=${categoryId},unit=${escVal(unit)},packaging_size=${escVal(packSize)},packaging_unit=${escVal(packUnit)},quantity=0,reorder_level=${reorder},purchase_rate=${purchaseRate},mrp=${mrp},selling_rate=${sellingRate},gst_percent=${gst},active=1,generic_name=${escVal(genericName)},brand_name=${escVal(brandName)},medicine_code=${escVal(medicineCode)},medicine_type=${escVal(medicineType)},strength=${escVal(strength)},manufacturer=${escVal(manufacturer)},barcode=${escVal(barcode)},hsn_code=${escVal(b.hsnCode||'')},prescription_required=${Number(b.prescriptionRequired)?1:0},storage_condition=${escVal(b.storageCondition)},description=${escVal(b.description)} WHERE id=${rid} AND shop_id=${sid};
                ${existingRecoverBatch?`UPDATE medicine_batches SET batch_no=${escVal(recoverBatchNo)},mfg_date=${b.mfgDate?escVal(b.mfgDate):'NULL'},expiry_date=${b.expiryDate?escVal(b.expiryDate):'NULL'},purchase_rate=${purchaseRate},mrp=${mrp},selling_rate=${sellingRate},gst_percent=${gst},quantity=${qty} WHERE id=${Number(existingRecoverBatch)} AND shop_id=${sid} AND medicine_id=${rid}`:`INSERT INTO medicine_batches (shop_id,medicine_id,batch_no,mfg_date,expiry_date,purchase_rate,mrp,selling_rate,gst_percent,quantity) VALUES (${sid},${rid},${escVal(recoverBatchNo)},${b.mfgDate?escVal(b.mfgDate):'NULL'},${b.expiryDate?escVal(b.expiryDate):'NULL'},${purchaseRate},${mrp},${sellingRate},${gst},${qty})`};
                UPDATE medicines SET quantity=(SELECT COALESCE(SUM(quantity),0) FROM medicine_batches WHERE medicine_id=${rid} AND shop_id=${sid}) WHERE id=${rid} AND shop_id=${sid};
                COMMIT`);
              const finalBatch=Number(await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${rid} AND batch_no=${escVal(recoverBatchNo)} LIMIT 1`));
              await ensureBatchLocation(rid,finalBatch,qty,requestedLocation); return send(response,200,{saved:true,id:rid,batchId:finalBatch,recoveredExisting:true,summary:await getSummary()});
            }
          }catch(recoveryError){console.error('Medicine save recovery failed:',recoveryError.message)}
          /* Last-resort clean insert for legacy schemas. The core medicine columns are
             present in every supported schema; optional descriptive columns are applied
             afterwards when available. This path is only reached after the normal
             transaction failed, and it still uses the authenticated shop. */
          try{
            const cleanCreated=await mysqlQuery(`START TRANSACTION;
              INSERT INTO medicines (shop_id,category_id,name,unit,packaging_size,packaging_unit,quantity,reorder_level,purchase_rate,mrp,selling_rate,gst_percent,active)
              VALUES (${sid},${categoryId},${escVal(name)},${escVal(unit)},${escVal(packSize)},${escVal(packUnit)},0,${reorder},${purchaseRate},${mrp},${sellingRate},${gst},1);
              SELECT LAST_INSERT_ID();`);
            const cleanId=Number(String(cleanCreated).split(/\r?\n/).filter(Boolean).at(-1));
            if(!Number.isSafeInteger(cleanId)||cleanId<=0)throw new Error('Medicine id was not returned.');
            try{await mysqlQuery(`UPDATE medicines SET generic_name=${escVal(genericName)},brand_name=${escVal(brandName)},medicine_code=${escVal(medicineCode)},medicine_type=${escVal(medicineType)},strength=${escVal(strength)},manufacturer=${escVal(manufacturer)},barcode=${escVal(barcode)},hsn_code=${escVal(b.hsnCode||'')},prescription_required=${Number(b.prescriptionRequired)?1:0},storage_condition=${escVal(b.storageCondition)},description=${escVal(b.description)} WHERE id=${cleanId} AND shop_id=${sid}`)}catch(optionalError){console.warn('Optional medicine fields skipped during recovery:',optionalError.message)}
            const cleanBatch=batchNoInput||`OPEN-${cleanId}`;
            const cleanBatchOut=await mysqlQuery(`INSERT INTO medicine_batches (shop_id,medicine_id,batch_no,mfg_date,expiry_date,purchase_rate,mrp,selling_rate,gst_percent,quantity) VALUES (${sid},${cleanId},${escVal(cleanBatch)},${b.mfgDate?escVal(b.mfgDate):'NULL'},${b.expiryDate?escVal(b.expiryDate):'NULL'},${purchaseRate},${mrp},${sellingRate},${gst},${qty}); SELECT LAST_INSERT_ID()`);
            const cleanBatchId=Number(String(cleanBatchOut).split(/\r?\n/).filter(Boolean).at(-1));
            await mysqlQuery(`UPDATE medicines SET quantity=${qty} WHERE id=${cleanId} AND shop_id=${sid}; COMMIT`);
            if(qty>0)await movement(`INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,notes,created_by) VALUES (${sid},${cleanId},${cleanBatchId},'OPENING',${qty},0,${qty},'MEDICINE','Opening stock',${uid})`);
            await ensureBatchLocation(cleanId,cleanBatchId,qty,requestedLocation); return send(response,201,{saved:true,id:cleanId,batchId:cleanBatchId,recoveredFresh:true,summary:await getSummary()});
          }catch(cleanError){try{await mysqlQuery('ROLLBACK')}catch{};console.error('Medicine clean insert failed:',cleanError.message)}
          return send(response,500,{error:'Medicine could not be saved.'});
        }
      }
      const detailMatch=url.pathname.match(/^\/api\/inventory\/medicines\/(\d+)$/);if(detailMatch){const id=Number(detailMatch[1]);const med=await mysqlQuery(`SELECT m.id,m.name,COALESCE(m.generic_name,''),COALESCE(m.brand_name,''),COALESCE(c.name,''),COALESCE(m.medicine_type,''),COALESCE(m.strength,''),COALESCE(m.packaging_size,''),COALESCE(m.unit,''),COALESCE(m.manufacturer,''),COALESCE(m.barcode,''),COALESCE(m.hsn_code,''),m.gst_percent,m.reorder_level,m.active,COALESCE(m.storage_condition,''),COALESCE(m.description,''),COALESCE(SUM(b.quantity),0),COALESCE(MAX(b.mrp),0),COALESCE(MAX(b.purchase_rate),0),COALESCE(MAX(b.selling_rate),0),COALESCE(s.name,'') FROM medicines m LEFT JOIN medicine_categories c ON c.id=m.category_id LEFT JOIN medicine_batches b ON b.medicine_id=m.id AND b.shop_id=${sid} LEFT JOIN suppliers s ON s.id=m.default_supplier_id WHERE m.id=${id} AND m.shop_id=${sid} GROUP BY m.id LIMIT 1`);if(!med)return send(response,404,{error:'Medicine not found.'});
        const a=med.split('\t');const batches=(await mysqlQuery(`SELECT b.id,b.batch_no,b.mfg_date,b.expiry_date,b.quantity,b.purchase_rate,b.mrp,b.selling_rate,COALESCE(s.name,'') FROM medicine_batches b LEFT JOIN suppliers s ON s.id=b.supplier_id AND s.shop_id=b.shop_id WHERE b.shop_id=${sid} AND b.medicine_id=${id} ORDER BY b.expiry_date IS NULL,b.expiry_date,b.id`)).split(/\r?\n/).filter(Boolean).map(r=>{const x=r.split('\t'),q=Number(x[4]||0),e=x[3];let st=q<=0?'Out of Stock':e&&e<today?'Expired':e&&e<=new Date(Date.now()+30*86400000).toISOString().slice(0,10)?'Near Expiry':'In Stock';return {id:Number(x[0]),batchNo:x[1],mfgDate:x[2],expiryDate:x[3],quantity:q,purchaseRate:Number(x[5]),mrp:Number(x[6]),sellingRate:Number(x[7]),supplier:x[8],status:st}});
        const mov=(await mysqlQuery(`SELECT sm.created_at,sm.movement_type,COALESCE(b.batch_no,''),sm.quantity_in,sm.quantity_out,sm.balance_after,CONCAT(COALESCE(sm.reference_type,''),CASE WHEN sm.reference_id IS NULL THEN '' ELSE CONCAT('#',sm.reference_id) END),COALESCE(u.name,''),COALESCE(sm.notes,'') FROM stock_movements sm LEFT JOIN medicine_batches b ON b.id=sm.batch_id LEFT JOIN users u ON u.id=sm.created_by WHERE sm.shop_id=${sid} AND sm.medicine_id=${id} ORDER BY sm.created_at DESC LIMIT 200`)).split(/\r?\n/).filter(Boolean).map(r=>{const x=r.split('\t');return {createdAt:x[0],type:x[1],batchNo:x[2],quantityIn:Number(x[3]||0),quantityOut:Number(x[4]||0),balanceAfter:Number(x[5]||0),reference:x[6],user:x[7],notes:x[8]}});
        if(request.method==='GET')return send(response,200,{medicine:{id:Number(a[0]),name:a[1],genericName:a[2],brandName:a[3],category:a[4],medicineType:a[5],strength:a[6],packSize:a[7],unit:a[8],manufacturer:a[9],barcode:a[10],hsnCode:a[11],gst:Number(a[12]),reorderLevel:Number(a[13]),active:Boolean(Number(a[14])),storageCondition:a[15],description:a[16],totalStock:Number(a[17]),mrp:Number(a[18]),purchaseRate:Number(a[19]),saleRate:Number(a[20]),supplier:a[21]},batches,movements:mov});
        const body=await readJson(request);if(request.method==='PUT'){const name=String(body.name||'').trim();if(!name)return send(response,400,{error:'Medicine name is required.'});let categoryId='NULL';const category=String(body.category||'').trim();if(category){const existingCategory=await mysqlQuery(`SELECT id FROM medicine_categories WHERE shop_id=${sid} AND name=${sqlLiteral(category)} LIMIT 1`);if(existingCategory)categoryId=String(Number(existingCategory));else categoryId=(await mysqlQuery(`INSERT INTO medicine_categories (shop_id,name) VALUES (${sid},${sqlLiteral(category)}); SELECT LAST_INSERT_ID()`)).split(/\r?\n/).at(-1)}const statements=[`UPDATE medicines SET name=${sqlLiteral(name)},category_id=${categoryId},generic_name=${sqlLiteral(body.genericName||'')},brand_name=${sqlLiteral(body.brandName||'')},medicine_code=${sqlLiteral(body.medicineCode||'')},medicine_type=${sqlLiteral(body.medicineType||'')},strength=${sqlLiteral(body.strength||'')},packaging_size=${sqlLiteral(body.packSize||'')},packaging_unit=${sqlLiteral(body.packUnit||body.unit||'')},unit=${sqlLiteral(body.unit||'Tablet')},manufacturer=${sqlLiteral(body.manufacturer||'')},barcode=${sqlLiteral(body.barcode||'')},hsn_code=${sqlLiteral(body.hsnCode||'')},gst_percent=${Number(body.gstPercent||0)},reorder_level=${Number(body.reorderLevel||0)},purchase_rate=${Number(body.purchaseRate||0)},mrp=${Number(body.mrp||0)},selling_rate=${Number(body.sellingRate||0)},prescription_required=${Number(body.prescriptionRequired)?1:0},storage_condition=${sqlLiteral(body.storageCondition||'')},default_supplier_id=${body.defaultSupplierId?Number(body.defaultSupplierId):'NULL'},description=${sqlLiteral(body.description||'')},active=${Number(body.active)?1:0} WHERE id=${id} AND shop_id=${sid}`];const batchId=Number(body.batchId||0);if(batchId){const qty=Math.max(0,Number(body.quantity||0)),purchaseRate=Math.max(0,Number(body.purchaseRate||0)),mrp=Math.max(0,Number(body.mrp||0)),sellingRate=Math.max(0,Number(body.sellingRate||0)),gst=Math.max(0,Number(body.gstPercent||0));const batchExists=await mysqlQuery(`SELECT id FROM medicine_batches WHERE id=${batchId} AND medicine_id=${id} AND shop_id=${sid} LIMIT 1`);if(!batchExists)return send(response,404,{error:'Selected medicine batch not found.'});statements.push(`UPDATE medicine_batches SET batch_no=${sqlLiteral(body.batchNo||'')},mfg_date=${body.mfgDate?sqlLiteral(body.mfgDate):'NULL'},expiry_date=${body.expiryDate?sqlLiteral(body.expiryDate):'NULL'},purchase_rate=${purchaseRate},mrp=${mrp},selling_rate=${sellingRate},gst_percent=${gst},quantity=${qty} WHERE id=${batchId} AND medicine_id=${id} AND shop_id=${sid}`);statements.push(`UPDATE medicines SET quantity=(SELECT COALESCE(SUM(quantity),0) FROM medicine_batches WHERE medicine_id=${id} AND shop_id=${sid}) WHERE id=${id} AND shop_id=${sid}`)}await mysqlQuery(`START TRANSACTION; ${statements.join('; ')}; COMMIT`);return send(response,200,{updated:true,medicineId:id,batchId:batchId||null})}}
      if(request.method==='DELETE'&&/^\/api\/inventory\/batches\/\d+$/.test(url.pathname)){
        const batchId=Number(url.pathname.split('/').pop());
        const row=await mysqlQuery(`SELECT b.id,b.medicine_id,b.batch_no,m.name FROM medicine_batches b JOIN medicines m ON m.id=b.medicine_id WHERE b.id=${batchId} AND b.shop_id=${sid} AND m.shop_id=${sid} LIMIT 1`);
        if(!row)return send(response,404,{error:'Batch not found.'});
        const a=row.split('\t'),mid=Number(a[1]),batchNo=a[2]||'',name=a[3]||'Medicine';
        if(!batchNo.toUpperCase().startsWith('LEGACY-'))return send(response,400,{error:'Only legacy batches can be removed with this action.'});
        const real=await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} AND batch_no NOT LIKE 'LEGACY-%' ORDER BY id LIMIT 1`);
        const realId=real?Number(real):0;
        try{
          const statements=[];
          if(realId){
            statements.push(`UPDATE stock_movements SET batch_id=${realId} WHERE batch_id=${batchId} AND shop_id=${sid}`);
            statements.push(`UPDATE stock_transfers SET batch_id=${realId} WHERE batch_id=${batchId} AND shop_id=${sid}`);
            statements.push(`UPDATE damage_stock SET batch_id=${realId} WHERE batch_id=${batchId} AND shop_id=${sid}`);
          }
          statements.push(`DELETE FROM medicine_batches WHERE id=${batchId} AND shop_id=${sid} AND medicine_id=${mid} AND batch_no LIKE 'LEGACY-%'`);
          statements.push(`UPDATE medicines SET quantity=(SELECT COALESCE(SUM(quantity),0) FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid}),active=1 WHERE id=${mid} AND shop_id=${sid}`);
          await mysqlQuery(`START TRANSACTION; ${statements.join('; ')}; COMMIT`);
          return send(response,200,{deleted:true,batchId,medicineId:mid,medicineName:name,legacyBatchRemoved:true,summary:await getSummary()});
        }catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,500,{error:'Legacy batch could not be removed.'})}
      }
      if(request.method==='DELETE'&&/^\/api\/inventory\/medicines\/\d+$/.test(url.pathname)){const id=Number(url.pathname.split('/').pop());const med=await mysqlQuery(`SELECT m.id,m.category_id,m.name,m.unit,m.packaging_size,m.packaging_unit,m.quantity,m.reorder_level,m.purchase_rate,m.mrp,m.selling_rate,m.gst_percent,m.active,COALESCE(m.generic_name,''),COALESCE(m.brand_name,''),COALESCE(m.medicine_code,''),COALESCE(m.medicine_type,''),COALESCE(m.strength,''),COALESCE(m.manufacturer,''),COALESCE(m.barcode,''),COALESCE(m.hsn_code,''),COALESCE(m.prescription_required,0),COALESCE(m.storage_condition,''),COALESCE(m.description,''),COALESCE(c.name,'') FROM medicines m LEFT JOIN medicine_categories c ON c.id=m.category_id WHERE m.id=${id} AND m.shop_id=${sid} LIMIT 1`);if(!med)return send(response,404,{error:'Medicine not found.'});const a=med.split('\t');const batchOut=await mysqlQuery(`SELECT id,batch_no,mfg_date,expiry_date,purchase_rate,mrp,selling_rate,gst_percent,quantity,supplier_id,purchase_id FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${id} ORDER BY id`);const batches=batchOut?batchOut.split(/\r?\n/).filter(Boolean).map(r=>{const b=r.split('\t');return {id:Number(b[0]),batchNo:b[1],mfgDate:b[2],expiryDate:b[3],purchaseRate:Number(b[4]||0),mrp:Number(b[5]||0),sellingRate:Number(b[6]||0),gstPercent:Number(b[7]||0),quantity:Number(b[8]||0),supplierId:b[9]?Number(b[9]):null,purchaseId:b[10]?Number(b[10]):null}}):[];const snapshot={medicine:{id:Number(a[0]),categoryId:a[1]?Number(a[1]):null,name:a[2],unit:a[3],packagingSize:a[4],packagingUnit:a[5],quantity:Number(a[6]||0),reorderLevel:Number(a[7]||0),purchaseRate:Number(a[8]||0),mrp:Number(a[9]||0),sellingRate:Number(a[10]||0),gstPercent:Number(a[11]||0),active:Boolean(Number(a[12]||0)),genericName:a[13],brandName:a[14],medicineCode:a[15],medicineType:a[16],strength:a[17],manufacturer:a[18],barcode:a[19],hsnCode:a[20],prescriptionRequired:Number(a[21]||0),storageCondition:a[22],description:a[23],category:a[24]},batches};const expires=sqlLiteral(new Date(Date.now()+30*86400000).toISOString().slice(0,19).replace('T',' '));await mysqlQuery(`START TRANSACTION; INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,deleted_by,expires_at,deleted_from,original_location,deletion_batch_id) VALUES (${sid},'MEDICINE',${id},${sqlLiteral(snapshot.medicine.name||'Medicine')},${sqlLiteral(JSON.stringify(snapshot))},${uid},${expires},'Inventory → Medicine List','Inventory → Medicine List',CONCAT('MED-',${id},'-',UNIX_TIMESTAMP())); INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,notes,created_by) SELECT b.shop_id,b.medicine_id,b.id,'DELETED',0,b.quantity,0,'TRASH_DELETE','Medicine moved to Trash',${uid} FROM medicine_batches b WHERE b.shop_id=${sid} AND b.medicine_id=${id} AND b.quantity>0; UPDATE medicine_batches SET quantity=0 WHERE shop_id=${sid} AND medicine_id=${id}; UPDATE medicines SET quantity=0,active=0 WHERE id=${id} AND shop_id=${sid}; COMMIT`);const deletedId=Number(await mysqlQuery(`SELECT id FROM deleted_records WHERE shop_id=${sid} AND entity_type='MEDICINE' AND entity_id=${id} ORDER BY id DESC LIMIT 1`));return send(response,200,{deleted:true,deletedId,title:snapshot.medicine.name,snapshot})}
      if(request.method==='POST'&&url.pathname==='/api/inventory/medicines/delete-selected'){
        const body=await readJson(request),ids=[...new Set((Array.isArray(body.ids)?body.ids:[]).map(Number).filter(Number.isSafeInteger))];if(!ids.length)return send(response,400,{error:'Select at least one medicine.'});
        const valid=await mysqlQuery(`SELECT id FROM medicines WHERE shop_id=${sid} AND id IN (${ids.join(',')})`);const validIds=valid?valid.split(/\r?\n/).filter(Boolean).map(Number):[];if(validIds.length!==ids.length)return send(response,400,{error:'One or more selected medicines no longer exist.'});
        const batchId=`MED-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`,expires=sqlLiteral(new Date(Date.now()+30*86400000).toISOString().slice(0,19).replace('T',' ')),location='Inventory → Medicine List',statements=[];
        for(const id of validIds){const med=await mysqlQuery(`SELECT JSON_OBJECT('id',m.id,'shopId',m.shop_id,'categoryId',m.category_id,'name',m.name,'unit',m.unit,'packagingSize',COALESCE(m.packaging_size,''),'packagingUnit',COALESCE(m.packaging_unit,''),'quantity',m.quantity,'reorderLevel',m.reorder_level,'purchaseRate',m.purchase_rate,'mrp',m.mrp,'sellingRate',m.selling_rate,'gstPercent',m.gst_percent,'active',m.active,'genericName',COALESCE(m.generic_name,''),'brandName',COALESCE(m.brand_name,''),'medicineCode',COALESCE(m.medicine_code,''),'medicineType',COALESCE(m.medicine_type,''),'strength',COALESCE(m.strength,''),'manufacturer',COALESCE(m.manufacturer,''),'barcode',COALESCE(m.barcode,''),'hsnCode',COALESCE(m.hsn_code,''),'prescriptionRequired',COALESCE(m.prescription_required,0),'storageCondition',COALESCE(m.storage_condition,''),'defaultSupplierId',m.default_supplier_id,'description',COALESCE(m.description,''),'category',COALESCE(c.name,'')) FROM medicines m LEFT JOIN medicine_categories c ON c.id=m.category_id WHERE m.id=${id} AND m.shop_id=${sid} LIMIT 1`);const batches=await mysqlQuery(`SELECT JSON_ARRAYAGG(JSON_OBJECT('id',b.id,'medicineId',b.medicine_id,'batchNo',b.batch_no,'mfgDate',b.mfg_date,'expiryDate',b.expiry_date,'purchaseRate',b.purchase_rate,'mrp',b.mrp,'sellingRate',b.selling_rate,'gstPercent',b.gst_percent,'quantity',b.quantity,'supplierId',b.supplier_id,'purchaseId',b.purchase_id)) FROM medicine_batches b WHERE b.shop_id=${sid} AND b.medicine_id=${id}`);const snapshot=JSON.stringify({medicine:JSON.parse(med),batches:batches?JSON.parse(batches):[]});statements.push(`INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,deleted_by,expires_at,deleted_from,original_location,deletion_batch_id) VALUES (${sid},'MEDICINE',${id},${sqlLiteral(JSON.parse(med).name)},${sqlLiteral(snapshot)},${uid},${expires},${sqlLiteral(location)},${sqlLiteral(location)},${sqlLiteral(batchId)})`);}
        statements.push(`INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,notes,created_by) SELECT b.shop_id,b.medicine_id,b.id,'DELETED',0,b.quantity,0,'TRASH_DELETE','Medicine moved to Trash',${uid} FROM medicine_batches b WHERE b.shop_id=${sid} AND b.medicine_id IN (${validIds.join(',')}) AND b.quantity>0`);statements.push(`UPDATE medicine_batches SET quantity=0 WHERE shop_id=${sid} AND medicine_id IN (${validIds.join(',')})`);statements.push(`UPDATE medicines SET quantity=0,active=0 WHERE shop_id=${sid} AND id IN (${validIds.join(',')})`);try{await mysqlQuery(`START TRANSACTION; ${statements.join('; ')}; COMMIT`)}catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,500,{error:'Selected medicines could not be moved to Trash.'})}return send(response,200,{deleted:true,count:validIds.length,summary:await getSummary()});
      }
      if(request.method==='POST'&&url.pathname==='/api/inventory/medicines/delete-all'){
        const out=await mysqlQuery(`SELECT id FROM medicines WHERE shop_id=${sid} AND active=1 ORDER BY id`);const ids=out?out.split(/\r?\n/).filter(Boolean).map(Number):[];if(!ids.length)return send(response,200,{deleted:true,count:0,summary:await getSummary()});return await (async()=>{const batchId=`MED-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`,expires=sqlLiteral(new Date(Date.now()+30*86400000).toISOString().slice(0,19).replace('T',' ')),location='Inventory → Medicine List',statements=[];for(const id of ids){const med=await mysqlQuery(`SELECT JSON_OBJECT('id',m.id,'shopId',m.shop_id,'categoryId',m.category_id,'name',m.name,'unit',m.unit,'packagingSize',COALESCE(m.packaging_size,''),'packagingUnit',COALESCE(m.packaging_unit,''),'quantity',m.quantity,'reorderLevel',m.reorder_level,'purchaseRate',m.purchase_rate,'mrp',m.mrp,'sellingRate',m.selling_rate,'gstPercent',m.gst_percent,'active',m.active,'genericName',COALESCE(m.generic_name,''),'brandName',COALESCE(m.brand_name,''),'medicineCode',COALESCE(m.medicine_code,''),'medicineType',COALESCE(m.medicine_type,''),'strength',COALESCE(m.strength,''),'manufacturer',COALESCE(m.manufacturer,''),'barcode',COALESCE(m.barcode,''),'hsnCode',COALESCE(m.hsn_code,''),'prescriptionRequired',COALESCE(m.prescription_required,0),'storageCondition',COALESCE(m.storage_condition,''),'defaultSupplierId',m.default_supplier_id,'description',COALESCE(m.description,''),'category',COALESCE(c.name,'')) FROM medicines m LEFT JOIN medicine_categories c ON c.id=m.category_id WHERE m.id=${id} AND m.shop_id=${sid} LIMIT 1`);const batches=await mysqlQuery(`SELECT JSON_ARRAYAGG(JSON_OBJECT('id',b.id,'medicineId',b.medicine_id,'batchNo',b.batch_no,'mfgDate',b.mfg_date,'expiryDate',b.expiry_date,'purchaseRate',b.purchase_rate,'mrp',b.mrp,'sellingRate',b.selling_rate,'gstPercent',b.gst_percent,'quantity',b.quantity,'supplierId',b.supplier_id,'purchaseId',b.purchase_id)) FROM medicine_batches b WHERE b.shop_id=${sid} AND b.medicine_id=${id}`);const m=JSON.parse(med);statements.push(`INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,deleted_by,expires_at,deleted_from,original_location,deletion_batch_id) VALUES (${sid},'MEDICINE',${id},${sqlLiteral(m.name)},${sqlLiteral(JSON.stringify({medicine:m,batches:batches?JSON.parse(batches):[]}))},${uid},${expires},${sqlLiteral(location)},${sqlLiteral(location)},${sqlLiteral(batchId)})`)}statements.push(`INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,notes,created_by) SELECT b.shop_id,b.medicine_id,b.id,'DELETED',0,b.quantity,0,'TRASH_DELETE','Medicine moved to Trash',${uid} FROM medicine_batches b WHERE b.shop_id=${sid} AND b.medicine_id IN (${ids.join(',')}) AND b.quantity>0`);statements.push(`UPDATE medicine_batches SET quantity=0 WHERE shop_id=${sid} AND medicine_id IN (${ids.join(',')})`);statements.push(`UPDATE medicines SET quantity=0,active=0 WHERE shop_id=${sid} AND id IN (${ids.join(',')})`);try{await mysqlQuery(`START TRANSACTION; ${statements.join('; ')}; COMMIT`)}catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,500,{error:'All medicines could not be moved to Trash.'})}return send(response,200,{deleted:true,count:ids.length,summary:await getSummary()})})();
      }
      if(request.method==='POST'&&url.pathname==='/api/inventory/stock-adjustments'){
        const b=await readJson(request),mid=Number(b.medicineId),bid=Number(b.batchId),qty=Number(b.quantity),type=movementType(b.adjustmentType),locationId=Number(b.locationId||0);if(!mid||!bid||!Number.isFinite(qty)||qty<=0||!['INCREASE','DECREASE'].includes(type))return send(response,400,{error:'Valid adjustment details are required.'});
        const loc=await validLocationId(locationId||await firstLocationId(mid,bid));const prev=await mysqlQuery(`SELECT COALESCE(mbl.quantity,0) FROM medicine_batch_locations mbl WHERE mbl.shop_id=${sid} AND mbl.medicine_id=${mid} AND mbl.batch_id=${bid} AND mbl.location_id=${loc} LIMIT 1`);const old=Number(prev||0);if(type==='DECREASE'&&qty>old)return send(response,400,{error:'Decrease quantity cannot exceed available stock at this location.'});
        const batchTotal=Number(await mysqlQuery(`SELECT quantity FROM medicine_batches WHERE id=${bid} AND medicine_id=${mid} AND shop_id=${sid} LIMIT 1`)||0);const nextLocation=type==='INCREASE'?old+qty:old-qty;const nextBatch=type==='INCREASE'?batchTotal+qty:batchTotal-qty;const reason=sqlLiteral(String(b.reason||'Correction')),notes=sqlLiteral(String(b.notes||'')),deltaIn=type==='INCREASE'?qty:0,deltaOut=type==='DECREASE'?qty:0;
        await mysqlQuery(`START TRANSACTION; INSERT INTO medicine_batch_locations (shop_id,medicine_id,batch_id,location_id,quantity) VALUES (${sid},${mid},${bid},${loc},${nextLocation}) ON DUPLICATE KEY UPDATE quantity=VALUES(quantity); UPDATE medicine_batches SET quantity=${nextBatch} WHERE id=${bid} AND shop_id=${sid}; UPDATE medicines m JOIN (SELECT medicine_id,SUM(quantity) q FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} GROUP BY medicine_id) x ON x.medicine_id=m.id SET m.quantity=x.q WHERE m.id=${mid} AND m.shop_id=${sid}; INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,notes,created_by) VALUES (${sid},${mid},${bid},'ADJUSTMENT',${deltaIn},${deltaOut},${nextBatch},'ADJUSTMENT',CONCAT(${reason},' @ location ',${loc},CASE WHEN ${notes}='' THEN '' ELSE CONCAT(' | ',${notes}) END),${uid}); COMMIT`);return send(response,200,{saved:true,previousStock:old,newStock:nextLocation,batchStock:nextBatch,summary:await getSummary()});
      }

      if(request.method==='GET'&&url.pathname==='/api/inventory/stock-transfers'){const out=await mysqlQuery(`SELECT st.reference_no,st.from_location,st.to_location,st.transfer_date,st.quantity,COALESCE(m.name,''),COALESCE(b.batch_no,'') FROM stock_transfers st LEFT JOIN medicines m ON m.id=st.medicine_id LEFT JOIN medicine_batches b ON b.id=st.batch_id WHERE st.shop_id=${sid} ORDER BY st.created_at DESC LIMIT 200`);const transfers=out?out.split(/\r?\n/).filter(Boolean).map(r=>{const a=r.split('\t');return {referenceNo:a[0],fromLocation:a[1],toLocation:a[2],transferDate:a[3],quantity:Number(a[4]),medicineName:a[5],batchNo:a[6]}}):[];return send(response,200,{transfers})}
      if(request.method==='POST'&&url.pathname==='/api/inventory/stock-transfers'){
        const b=await readJson(request),mid=Number(b.medicineId),bid=Number(b.batchId),qty=Number(b.quantity),from=String(b.fromLocation||'').trim(),to=String(b.toLocation||'').trim();if(!mid||!bid||!Number.isFinite(qty)||qty<=0||!from||!to||from===to)return send(response,400,{error:'Valid source, destination, batch and quantity are required.'});
        const fromId=await ensureLocation(from),toId=await ensureLocation(to);const available=Number(await mysqlQuery(`SELECT COALESCE(quantity,0) FROM medicine_batch_locations WHERE shop_id=${sid} AND medicine_id=${mid} AND batch_id=${bid} AND location_id=${fromId} LIMIT 1`)||0);if(qty>available)return send(response,400,{error:`Transfer quantity exceeds available stock at ${from}.`});
        const toAvailable=Number(await mysqlQuery(`SELECT COALESCE(quantity,0) FROM medicine_batch_locations WHERE shop_id=${sid} AND medicine_id=${mid} AND batch_id=${bid} AND location_id=${toId} LIMIT 1`)||0);const ref=`TR-${Date.now()}-${Math.floor(Math.random()*900+100)}`,notes=sqlLiteral(String(b.notes||'')),reason=sqlLiteral(String(b.reason||'Transfer'));const newFrom=available-qty,newTo=toAvailable+qty;
        await mysqlQuery(`START TRANSACTION; INSERT INTO medicine_batch_locations (shop_id,medicine_id,batch_id,location_id,quantity) VALUES (${sid},${mid},${bid},${fromId},${newFrom}) ON DUPLICATE KEY UPDATE quantity=VALUES(quantity); INSERT INTO medicine_batch_locations (shop_id,medicine_id,batch_id,location_id,quantity) VALUES (${sid},${mid},${bid},${toId},${newTo}) ON DUPLICATE KEY UPDATE quantity=VALUES(quantity); INSERT INTO stock_transfers (shop_id,reference_no,from_location,to_location,transfer_date,medicine_id,batch_id,quantity,reason,notes,created_by) VALUES (${sid},${sqlLiteral(ref)},${sqlLiteral(from)},${sqlLiteral(to)},${b.transferDate?sqlLiteral(b.transferDate):'NOW()'},${mid},${bid},${qty},${reason},${notes},${uid}); INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,reference_id,notes,created_by) VALUES (${sid},${mid},${bid},'TRANSFER',${qty},${qty},(SELECT quantity FROM medicine_batches WHERE id=${bid}),'TRANSFER',LAST_INSERT_ID(),CONCAT(${reason},' ',${sqlLiteral(from)},' → ',${sqlLiteral(to)},CASE WHEN ${notes}='' THEN '' ELSE CONCAT(' | ',${notes}) END),${uid}); COMMIT`);return send(response,201,{saved:true,referenceNo:ref,summary:await getSummary()});
      }

      if(request.method==='POST'&&url.pathname==='/api/inventory/sale'){
        const b=await readJson(request),items=Array.isArray(b.items)?b.items:[],invoiceData=b.invoiceData&&typeof b.invoiceData==='object'?b.invoiceData:null;if(!items.length)return send(response,400,{error:'Sale items are required.'});
        /* When Billing sends invoiceData, this endpoint becomes the single durable
           transaction boundary: invoice + invoice items + stock deduction commit
           together. The browser app_state remains only a cache/compatibility mirror. */
        let durableInvoice=null,durableCustomerId=null;
        if(invoiceData){
          const invoiceNo=String(invoiceData.invoiceNo||b.invoice||'').trim();
          if(!invoiceNo)return send(response,400,{error:'Invoice number is required.'});
          durableInvoice=await mysqlQuery(`SELECT id FROM invoices WHERE shop_id=${sid} AND invoice_no=${sqlLiteral(invoiceNo)} LIMIT 1`);
          if(durableInvoice)return send(response,200,{saved:true,persisted:true,invoiceId:Number(durableInvoice),alreadySaved:true});
          const customerName=String(invoiceData.customerName||'').trim();
          const customerMobile=String(invoiceData.customerMobile||'').trim();
          if(customerName && !/^walk-in customer$/i.test(customerName)){
            const suppliedId=String(invoiceData.customerId||'').trim();
            /* Business identity wins over any browser-supplied ID. This prevents
               an old/local Customer ID from attaching a sale to the wrong customer. */
            if(customerMobile)durableCustomerId=await mysqlQuery(`SELECT id FROM customers WHERE shop_id=${sid} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(customerName)})) AND mobile=${sqlLiteral(customerMobile)} LIMIT 1`);
            if(!durableCustomerId)durableCustomerId=await mysqlQuery(`SELECT id FROM customers WHERE shop_id=${sid} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(customerName)})) LIMIT 1`);
            if(!durableCustomerId && /^\d+$/.test(suppliedId))durableCustomerId=await mysqlQuery(`SELECT id FROM customers WHERE id=${Number(suppliedId)} AND shop_id=${sid} LIMIT 1`);
            if(!durableCustomerId && suppliedId)durableCustomerId=await mysqlQuery(`SELECT id FROM customers WHERE shop_id=${sid} AND customer_id=${sqlLiteral(suppliedId)} LIMIT 1`);
            if(!durableCustomerId){
              /* New customers MUST receive the next ID from the server-side
                 Business Settings sequence. A stale browser ID is never accepted. */
              const generatedCustomerId=await nextEntityId('customers',sid);
              await mysqlQuery(`INSERT INTO customers (shop_id,name,mobile,address,customer_id,customer_type,email,city,state,pin,doctor,prescription) VALUES (${sid},${sqlLiteral(customerName)},${sqlLiteral(customerMobile)},${sqlLiteral(invoiceData.customerAddress||'')},${sqlLiteral(generatedCustomerId)},${sqlLiteral(invoiceData.customerType||'Retail')},${sqlLiteral(invoiceData.customerEmail||'')},${sqlLiteral(invoiceData.customerCity||'')},${sqlLiteral(invoiceData.customerState||'')},${sqlLiteral(invoiceData.customerPin||'')},${sqlLiteral(invoiceData.doctorName||'')},${sqlLiteral(invoiceData.prescriptionNo||'')})`);
              durableCustomerId=await mysqlQuery(`SELECT id FROM customers WHERE shop_id=${sid} AND customer_id=${sqlLiteral(generatedCustomerId)} LIMIT 1`);
            }
          }
        }
        const prepared=[];for(const raw of items){
          const mid=Number(raw.medicineId),bid=Number(raw.batchId),deduction=Number(raw.stockDeduction);
          if(!mid||!bid||!Number.isFinite(deduction)||deduction<=0)throw new Error('Invalid sale item.');
          const batchTotal=Number(await mysqlQuery(`SELECT quantity FROM medicine_batches WHERE id=${bid} AND medicine_id=${mid} AND shop_id=${sid} LIMIT 1`)||0);
          if(batchTotal<=0)throw new Error(`Insufficient stock for ${raw.name||'medicine'}.`);
          /* The batch quantity is authoritative for Sales & Billing. The
             medicine_batch_locations table is only a location mirror. Older
             databases may still have its location_id foreign key pointing at
             inventory_locations instead of stock_locations; attempting to create
             a new mirror row in that case causes MySQL 1452 and blocks a valid sale.
             Therefore Sales never creates a location row. If a valid mirror row
             already exists, it is used/updated; otherwise the sale is validated
             solely against medicine_batches.quantity. */
          const existingLocationRow=await mysqlQuery(`SELECT mbl.id,mbl.location_id,mbl.quantity FROM medicine_batch_locations mbl WHERE mbl.shop_id=${sid} AND mbl.medicine_id=${mid} AND mbl.batch_id=${bid} ORDER BY mbl.quantity DESC,mbl.id LIMIT 1`);
          let loc=existingLocationRow?Number(String(existingLocationRow).split(/\t/)[1]||0):0;
          let available=existingLocationRow?Number(String(existingLocationRow).split(/\t/)[2]||0):batchTotal;
          if(existingLocationRow){
            /* Never insert a new location mirror from the Sale endpoint. A stale
               existing row can safely be synchronized because UPDATE does not
               validate the foreign-key parent value. */
            if(Math.abs(available-batchTotal)>1e-9){
              await mysqlQuery(`UPDATE medicine_batch_locations SET quantity=${batchTotal} WHERE id=${Number(String(existingLocationRow).split(/\t/)[0]||0)} AND shop_id=${sid}`);
              available=batchTotal;
            }
          } else {
            available=batchTotal;
          }
          if(deduction>batchTotal+1e-9 || deduction>available+1e-9)throw new Error(`Insufficient stock for ${raw.name||'medicine'}.`);
          prepared.push({raw,mid,bid,loc,available,deduction});
        }
        /*
         * Durable Sale transaction.
         *
         * Do not send START/INSERT/SET/UPDATE/COMMIT as one multi-statement
         * query. Some MySQL environments disable multiple statements and that
         * makes a valid sale fail with "near '; INSERT INTO invoices'".
         * Keep the whole sale on ONE dedicated connection instead.
         */
        const pool=await mysqlPool();
        const connection=await pool.getConnection();
        let createdInvoiceId=0;
        try{
          await connection.beginTransaction();

          if(invoiceData){
            const invNo=String(invoiceData.invoiceNo||b.invoice||'').trim();
            const paymentMode=String(invoiceData.paymentMode||'Cash');
            const paymentStatus=String(invoiceData.paymentStatus||'Paid').toUpperCase()==='PAID'
              ?'PAID'
              :(Number(invoiceData.balanceAmount||0)>0?'PARTIAL':'PAID');
            const safeDate=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(String(invoiceData.invoiceDate||''))
              ? String(invoiceData.invoiceDate)
              : new Date().toISOString().slice(0,19).replace('T',' ');

            const [invoiceResult]=await connection.query(
              `INSERT INTO invoices
               (shop_id,customer_id,invoice_no,invoice_date,payment_mode,payment_status,
                subtotal,discount_amount,subtotal_discount_percent,subtotal_discount_amount,cgst_amount,sgst_amount,igst_amount,round_off,
                grand_total,paid_amount,balance_amount,prescription_no,doctor_name,status)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
              [
                sid,
                durableCustomerId?Number(durableCustomerId):null,
                invNo,
                safeDate,
                paymentMode,
                paymentStatus,
                Number(invoiceData.subtotal||0),
                Number(invoiceData.itemDiscountAmount ?? invoiceData.discountAmount ?? 0),
                Number(invoiceData.subtotalDiscountPercent||0),
                Number(invoiceData.subtotalDiscountAmount||0),
                Number(invoiceData.cgstAmount||0),
                Number(invoiceData.sgstAmount||0),
                Number(invoiceData.igstAmount||0),
                Number(invoiceData.roundOff||0),
                Number(invoiceData.grandTotal||0),
                Number(invoiceData.paidAmount||0),
                Number(invoiceData.balanceAmount||0),
                String(invoiceData.prescriptionNo||''),
                String(invoiceData.doctorName||''),
                'COMPLETED'
              ]
            );
            createdInvoiceId=Number(invoiceResult.insertId||0);
            if(!createdInvoiceId)throw new Error('Sale invoice could not be created.');

            if(Number(invoiceData.paidAmount||0)>0){
              await connection.query(
                `INSERT INTO payment_transactions
                 (shop_id,invoice_id,purchase_id,transaction_type,payment_mode,amount,
                  payment_status,paid_at,notes)
                 VALUES (?,?,?,?,?,?,?,?,?)`,
                [
                  sid,createdInvoiceId,null,'SALE',paymentMode.toUpperCase(),
                  Number(invoiceData.paidAmount||0),'PAID',new Date(),
                  `Initial sale payment | ${invNo}`
                ]
              );
            }

            for(const line of (Array.isArray(invoiceData.items)?invoiceData.items:[])){
              const mid=Number(line.medicineId||0);
              let validMedicine=null;
              if(mid){
                const [rows]=await connection.query(
                  `SELECT id FROM medicines WHERE id=? AND shop_id=? LIMIT 1`,
                  [mid,sid]
                );
                validMedicine=rows[0]?.id||null;
              }
              await connection.query(
                `INSERT INTO invoice_items
                 (invoice_id,medicine_id,medicine_name,batch_no,expiry_date,quantity,unit,
                  mrp,rate,discount_percent,gst_percent,amount)
                 VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
                [
                  createdInvoiceId,
                  validMedicine?Number(validMedicine):null,
                  String(line.medicineName||line.name||''),
                  String(line.batchNo||line.batch||''),
                  line.expiryDate&&/^\d{4}-\d{2}-\d{2}$/.test(String(line.expiryDate))
                    ? String(line.expiryDate):null,
                  Number(line.quantity||0),
                  String(line.unit||''),
                  Number(line.mrp||0),
                  Number(line.rate||0),
                  Number(line.discountPercent||0),
                  Number(line.gstPercent||0),
                  Number(line.amount||0)
                ]
              );
            }
          }

          for(const x of prepared){
            const nextLoc=Math.max(0,x.available-x.deduction);
            if(x.loc>0){
              await connection.query(
                `UPDATE medicine_batch_locations
                 SET quantity=?
                 WHERE shop_id=? AND batch_id=? AND location_id=?`,
                [nextLoc,sid,x.bid,x.loc]
              );
            }

            const [updateResult]=await connection.query(
              `UPDATE medicine_batches
               SET quantity=GREATEST(0,quantity-?)
               WHERE id=? AND shop_id=? AND quantity>=?`,
              [x.deduction,x.bid,sid,x.deduction]
            );
            if(Number(updateResult.affectedRows)!==1){
              throw new Error(`Insufficient stock for ${x.raw.name||'medicine'}.`);
            }

            const [balanceRows]=await connection.query(
              `SELECT quantity FROM medicine_batches WHERE id=? AND shop_id=? LIMIT 1`,
              [x.bid,sid]
            );
            const balanceAfter=Number(balanceRows[0]?.quantity||0);

            await connection.query(
              `INSERT INTO stock_movements
               (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,
                balance_after,reference_type,reference_id,notes,created_by)
               VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
              [
                sid,x.mid,x.bid,'SALE',0,x.deduction,balanceAfter,'SALE',
                invoiceData?createdInvoiceId:null,
                `Sale ${String(b.invoice||'')} · ${String(x.raw.saleUnit||x.raw.unit||'Unit')}`,
                uid
              ]
            );
          }

          const updatedMedicineIds=[...new Set(prepared.map(x=>x.mid))];
          for(const mid of updatedMedicineIds){
            await connection.query(
              `UPDATE medicines m
               JOIN (
                 SELECT medicine_id,SUM(quantity) q
                 FROM medicine_batches
                 WHERE shop_id=? AND medicine_id=?
                 GROUP BY medicine_id
               ) z ON z.medicine_id=m.id
               SET m.quantity=z.q
               WHERE m.id=? AND m.shop_id=?`,
              [sid,mid,mid,sid]
            );
          }

          await connection.commit();
        }catch(e){
          try{await connection.rollback()}catch{}
          return send(response,400,{error:e.message||'Sale could not update stock.'});
        }finally{
          connection.release();
        }

        return send(response,200,{
          saved:true,
          persisted:Boolean(createdInvoiceId),
          invoiceId:createdInvoiceId||null
        });
      }
      if(request.method==='POST'&&url.pathname==='/api/inventory/sale-return'){
        const b=await readJson(request),items=Array.isArray(b.items)?b.items:[];if(!items.length)return send(response,400,{error:'Return items are required.'});
        const prepared=[];for(const raw of items){
          const mid=Number(raw.medicineId),addition=Number(raw.stockAddition);
          let bid=Number(raw.batchId||0);
          const batchNo=String(raw.batchNo||raw.batch||'').trim();
          if(!mid||!Number.isFinite(addition)||addition<=0)throw new Error('Invalid return item.');
          let owned=bid?await mysqlQuery(`SELECT id FROM medicine_batches WHERE id=${bid} AND medicine_id=${mid} AND shop_id=${sid} LIMIT 1`):'';
          if(!owned&&batchNo){bid=Number(await mysqlQuery(`SELECT id FROM medicine_batches WHERE medicine_id=${mid} AND shop_id=${sid} AND batch_no=${sqlLiteral(batchNo)} ORDER BY id DESC LIMIT 1`)||0);owned=bid?String(bid):'';}
          if(!owned)throw new Error(`Batch not found for ${raw.name||'medicine'}.`);
          const batch=Number(await mysqlQuery(`SELECT quantity FROM medicine_batches WHERE id=${bid} AND medicine_id=${mid} AND shop_id=${sid} LIMIT 1`)||0);
          /* medicine_batches is authoritative for the return. Do not invent a
             location_id here: older databases may have medicine_batch_locations
             pointing to legacy inventory_locations while the current app uses
             stock_locations. A new location mirror would therefore trigger FK
             1452 and block an otherwise valid sales return. If a valid mirror
             already exists, update that row; otherwise stock remains batch-level. */
          const existingRow=await mysqlQuery(`SELECT id,location_id,quantity FROM medicine_batch_locations WHERE shop_id=${sid} AND medicine_id=${mid} AND batch_id=${bid} ORDER BY quantity DESC,id LIMIT 1`);
          let mirror=null;
          if(existingRow){const a=String(existingRow).split(/\t/);mirror={id:Number(a[0]||0),locationId:Number(a[1]||0),quantity:Number(a[2]||0)};}
          prepared.push({raw,mid,bid,batch,addition,mirror});
        }
        const statements=['START TRANSACTION;'];
        for(const x of prepared){
          if(x.mirror?.id)statements.push(`UPDATE medicine_batch_locations SET quantity=quantity+${x.addition} WHERE id=${x.mirror.id} AND shop_id=${sid}`);
          statements.push(`UPDATE medicine_batches SET quantity=quantity+${x.addition} WHERE id=${x.bid} AND medicine_id=${x.mid} AND shop_id=${sid}`);
          statements.push(`INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,reference_id,notes,created_by) VALUES (${sid},${x.mid},${x.bid},'SALE_RETURN',${x.addition},0,(SELECT quantity FROM medicine_batches WHERE id=${x.bid}),'SALE_RETURN',NULL,CONCAT('Sales return ',${sqlLiteral(String(b.returnNo||''))},' · ',${sqlLiteral(String(x.raw.saleUnit||x.raw.unit||'Unit'))}),${uid})`);
          statements.push(`UPDATE medicines m JOIN (SELECT medicine_id,SUM(quantity) q FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${x.mid} GROUP BY medicine_id) z ON z.medicine_id=m.id SET m.quantity=z.q WHERE m.id=${x.mid} AND m.shop_id=${sid}`);
        }
        statements.push('COMMIT');
        try{await mysqlQuery(statements.join('; '))}catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,400,{error:e.message||'Sale return could not update stock.'})}
        return send(response,200,{saved:true});
      }
      if(request.method==='POST'&&url.pathname==='/api/returns/durable'){
        await ensureInventorySchema();
        const b=await readJson(request),type=String(b.type||'').trim().toUpperCase()==='SALE'?'SALE':'PURCHASE';
        const rawReference=String(b.reference||'').trim(),reference=type==='SALE'?rawReference.replace(/^#+/,''):rawReference,reason=String(b.reason||'').trim();
        const requestedNo=String(b.returnNo||'').trim();
        const stockAlreadyApplied=Boolean(b.stockAlreadyApplied);
        const items=Array.isArray(b.items)?b.items:[];
        if(!reference||!items.length)return send(response,400,{error:'Return reference and items are required.'});
        const referenceId=Number(b.referenceId||0);
        let resolvedReferenceId=0;
        if(referenceId){
          resolvedReferenceId=Number(await mysqlQuery(type==='SALE'
            ?`SELECT id FROM invoices WHERE id=${referenceId} AND shop_id=${sid} LIMIT 1`
            :`SELECT id FROM purchases WHERE id=${referenceId} AND shop_id=${sid} LIMIT 1`)||0);
        }
        if(!resolvedReferenceId){
          resolvedReferenceId=Number(await mysqlQuery(type==='SALE'
            ?`SELECT id FROM invoices WHERE shop_id=${sid} AND invoice_no=${sqlLiteral(reference)} LIMIT 1`
            :`SELECT id FROM purchases WHERE shop_id=${sid} AND order_no=${sqlLiteral(reference)} LIMIT 1`)||0);
        }
        if(!resolvedReferenceId)return send(response,404,{error:'Original invoice/order was not found in database.'});
        await mysqlQuery(`INSERT INTO shop_settings (shop_id) VALUES (${sid}) ON DUPLICATE KEY UPDATE shop_id=shop_id`);
        const prefixRow=await mysqlQuery(`SELECT sales_return_prefix,purchase_return_prefix FROM shop_settings WHERE shop_id=${sid} LIMIT 1`);
        const [salesPrefixRaw,purchasePrefixRaw]=String(prefixRow||'').split('\t');
        const prefix=String(type==='SALE'?salesPrefixRaw:purchasePrefixRaw||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'')|| (type==='SALE'?'SR':'PR');
        const existingOut=await mysqlQuery(`SELECT return_no FROM returns WHERE shop_id=${sid} AND return_type=${sqlLiteral(type)} ORDER BY id DESC LIMIT 5000`);
        let maxNo=0;
        if(existingOut){for(const line of existingOut.split(/\r?\n/)){const m=String(line).match(/(\d+)\s*$/);if(m)maxNo=Math.max(maxNo,Number(m[1])||0)}}
        let chosen=requestedNo;
        const validRequested=new RegExp(`^${prefix}[-\\s]?\\d+$`,'i').test(chosen);
        const requestedNum=validRequested?Number((chosen.match(/(\d+)\s*$/)||[])[1]||0):0;
        if(!validRequested||requestedNum<=maxNo||await mysqlQuery(`SELECT id FROM returns WHERE shop_id=${sid} AND return_no=${sqlLiteral(chosen)} LIMIT 1`))chosen=`${prefix}-${String(maxNo+1).padStart(6,'0')}`;
        const duplicate=await mysqlQuery(`SELECT id FROM returns WHERE shop_id=${sid} AND return_no=${sqlLiteral(chosen)} LIMIT 1`);
        if(duplicate)return send(response,200,{saved:true,returnId:Number(duplicate),returnNo:chosen,alreadySaved:true});
        const prepared=[];let total=0;
        for(const raw of items){
          let medicineId=Number(raw.medicineId||raw.id||0),batchId=Number(raw.batchId||0),qty=Number(raw.quantity??raw.qty??raw.stockAddition??0),rate=Number(raw.rate??raw.price??raw.purchaseRate??0),amount=Number(raw.amount??(qty*rate));
          if(!qty||qty<=0)throw new Error(`Invalid return item: ${raw.name||'medicine'}`);
          let batch=String(raw.batch||raw.batchNo||'').trim();
          /* Legacy/local sale lines can carry an invoice-item id in medicineId or
             a missing medicineId. Resolve the real medicine from the exact
             medicine name + batch before attempting the batch lookup. */
          if(batchId && medicineId){
            const ownedMedicine=await mysqlQuery(`SELECT id FROM medicines WHERE id=${medicineId} AND shop_id=${sid} LIMIT 1`);
            if(!ownedMedicine)medicineId=0;
          }
          /* Resolve the real medicine/batch from the exact visible pair first.
             Legacy invoice rows can carry an invoice-item id in medicineId or a
             stale batchId, so those ids must never prevent an exact name+batch match. */
          if(raw.name && batch){
            const exact=await mysqlQuery(`SELECT m.id,b.id,b.batch_no FROM medicines m JOIN medicine_batches b ON b.medicine_id=m.id WHERE m.shop_id=${sid} AND b.shop_id=${sid} AND LOWER(TRIM(m.name))=LOWER(TRIM(${sqlLiteral(String(raw.name).trim())})) AND b.batch_no=${sqlLiteral(batch)} ORDER BY b.id DESC LIMIT 1`);
            if(exact){const a=String(exact).split('	');medicineId=Number(a[0]||0);batchId=Number(a[1]||0);batch=a[2]||batch;}
          }
          if(!medicineId && raw.name){
            medicineId=Number(await mysqlQuery(`SELECT id FROM medicines WHERE shop_id=${sid} AND LOWER(TRIM(name))=LOWER(TRIM(${sqlLiteral(String(raw.name).trim())})) ORDER BY id DESC LIMIT 1`)||0);
          }
          if(!medicineId)return send(response,400,{error:`Medicine not found for ${raw.name||'return item'}.`});
          if(batchId)batch=await mysqlQuery(`SELECT batch_no FROM medicine_batches WHERE id=${batchId} AND medicine_id=${medicineId} AND shop_id=${sid} LIMIT 1`)||batch;
          let resolvedBatchId=0;
          /* Resolve the stock identity from the batch itself first. The batch
             belongs to the authenticated shop and already carries its canonical
             medicine_id, so a stale/missing medicineId from an older UI payload
             must never prevent a valid return. */
          if(batchId){
            const ownedBatch=await mysqlQuery(`SELECT id,medicine_id,batch_no FROM medicine_batches WHERE id=${batchId} AND shop_id=${sid} LIMIT 1`);
            if(ownedBatch){
              const parts=String(ownedBatch).split('\t');
              resolvedBatchId=Number(parts[0]||0);
              const canonicalMedicineId=Number(parts[1]||0);
              if(canonicalMedicineId)medicineId=canonicalMedicineId;
              if(parts[2])batch=parts[2];
            }
          }
          /* If the supplied id is stale, resolve by batch number within this shop.
             Do not require the incoming medicineId because legacy clients can send
             an invoice-item id in that field. */
          if(!resolvedBatchId&&batch){
            const byBatch=await mysqlQuery(`SELECT id,medicine_id,batch_no FROM medicine_batches WHERE shop_id=${sid} AND LOWER(TRIM(batch_no))=LOWER(TRIM(${sqlLiteral(batch)})) ORDER BY id DESC LIMIT 1`);
            if(byBatch){
              const parts=String(byBatch).split('\t');
              resolvedBatchId=Number(parts[0]||0);
              const canonicalMedicineId=Number(parts[1]||0);
              if(canonicalMedicineId)medicineId=canonicalMedicineId;
              if(parts[2])batch=parts[2];
            }
          }
          /* Final fallback: exact visible medicine name + batch pair. */
          if(!resolvedBatchId&&raw.name&&batch){
            const exact=await mysqlQuery(`SELECT b.id,b.medicine_id,b.batch_no FROM medicine_batches b JOIN medicines m ON m.id=b.medicine_id WHERE b.shop_id=${sid} AND m.shop_id=${sid} AND LOWER(TRIM(m.name))=LOWER(TRIM(${sqlLiteral(String(raw.name).trim())})) AND LOWER(TRIM(b.batch_no))=LOWER(TRIM(${sqlLiteral(batch)})) ORDER BY b.id DESC LIMIT 1`);
            if(exact){
              const parts=String(exact).split('\t');
              resolvedBatchId=Number(parts[0]||0);
              const canonicalMedicineId=Number(parts[1]||0);
              if(canonicalMedicineId)medicineId=canonicalMedicineId;
              if(parts[2])batch=parts[2];
            }
          }
          if(!resolvedBatchId)return send(response,400,{error:`Batch not found for ${raw.name||'medicine'}${batch?` (${batch})`:''}. shop=${sid}, batchId=${batchId||0}, medicineId=${medicineId||0}`});
          const available=Number(await mysqlQuery(`SELECT quantity FROM medicine_batches WHERE id=${resolvedBatchId} AND medicine_id=${medicineId} AND shop_id=${sid} LIMIT 1`)||0);
          if(type==='PURCHASE'&&!stockAlreadyApplied&&qty>available+1e-9)return send(response,400,{error:`Insufficient stock for ${raw.name||'medicine'} (${batch||'no batch'}).`});

          /* REAL RETURN INTEGRITY: every return line must point to an actual line
             of the original invoice/order. Never trust a browser-supplied medicineId
             or quantity. Previous returns are summed by the canonical medicine+batch
             pair, and the requested quantity can never exceed the remaining quantity. */
          let sourceIdOut=await mysqlQuery(type==='SALE'
            ?`SELECT ii.id,ii.quantity,ii.rate,ii.amount,COALESCE(ii.discount_percent,0),COALESCE(ii.gst_percent,0),COALESCE(i.subtotal_discount_amount,0),COALESCE(i.subtotal,0),COALESCE(i.discount_amount,0) FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id AND i.shop_id=${sid} WHERE ii.invoice_id=${resolvedReferenceId} AND ii.medicine_id=${medicineId} AND LOWER(TRIM(COALESCE(ii.batch_no,'')))=LOWER(TRIM(${sqlLiteral(batch)})) ORDER BY ii.id LIMIT 1`
            :`SELECT pi.id,pi.quantity,pi.purchase_rate,pi.amount,COALESCE(pi.discount_received_percent,0),0,COALESCE(p.subtotal_discount_amount,0),COALESCE(p.total_amount,0),COALESCE(p.item_discount_amount,0) FROM purchase_items pi JOIN purchases p ON p.id=pi.purchase_id AND p.shop_id=${sid} WHERE pi.purchase_id=${resolvedReferenceId} AND pi.medicine_id=${medicineId} AND LOWER(TRIM(COALESCE(pi.batch_no,'')))=LOWER(TRIM(${sqlLiteral(batch)})) ORDER BY pi.id LIMIT 1`);
          if(!sourceIdOut){
            const sourceName=String(raw.name||raw.medicineName||'').trim();
            const byName=sourceName?await mysqlQuery(type==='SALE'
              ?`SELECT ii.id,ii.quantity,ii.rate,ii.amount,COALESCE(ii.discount_percent,0),COALESCE(ii.gst_percent,0),COALESCE(i.subtotal_discount_amount,0),COALESCE(i.subtotal,0),COALESCE(i.discount_amount,0) FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id AND i.shop_id=${sid} WHERE ii.invoice_id=${resolvedReferenceId} AND LOWER(TRIM(ii.medicine_name))=LOWER(TRIM(${sqlLiteral(sourceName)})) AND LOWER(TRIM(COALESCE(ii.batch_no,'')))=LOWER(TRIM(${sqlLiteral(batch)})) ORDER BY ii.id LIMIT 1`
              :`SELECT pi.id,pi.quantity,pi.purchase_rate,pi.amount,COALESCE(pi.discount_received_percent,0),0,COALESCE(p.subtotal_discount_amount,0),COALESCE(p.total_amount,0),COALESCE(p.item_discount_amount,0) FROM purchase_items pi JOIN purchases p ON p.id=pi.purchase_id AND p.shop_id=${sid} WHERE pi.purchase_id=${resolvedReferenceId} AND LOWER(TRIM(pi.medicine_name))=LOWER(TRIM(${sqlLiteral(sourceName)})) AND LOWER(TRIM(COALESCE(pi.batch_no,'')))=LOWER(TRIM(${sqlLiteral(batch)})) ORDER BY pi.id LIMIT 1`):'';
            if(!byName)return send(response,400,{error:`${sourceName||'Medicine'} (${batch||'no batch'}) was not part of the original ${type==='SALE'?'sale':'purchase'}.`});
            sourceIdOut=byName;
          }
          const sourceParts=String(sourceIdOut).split('\t');
          const sourceItemId=Number(sourceParts[0]||0),originalQty=Number(sourceParts[1]||0),sourceRate=Number(sourceParts[2]||0),sourceLineAmount=Number(sourceParts[3]||0),sourceDiscountPercent=Number(sourceParts[4]||0),sourceGstPercent=Number(sourceParts[5]||0),sourceSubtotalDiscount=Number(sourceParts[6]||0),sourceSubtotal=Number(sourceParts[7]||0),sourceItemDiscountTotal=Number(sourceParts[8]||0);
          const returnedBefore=Number(await mysqlQuery(`SELECT COALESCE(SUM(ri.quantity),0) FROM return_items ri JOIN returns rr ON rr.id=ri.return_id AND rr.shop_id=${sid} WHERE rr.shop_id=${sid} AND rr.return_type=${sqlLiteral(type)} AND rr.reference_id=${resolvedReferenceId} AND ri.medicine_id=${medicineId} AND LOWER(TRIM(COALESCE(ri.batch_no,'')))=LOWER(TRIM(${sqlLiteral(batch)}))`)||0);
          const remainingQty=Math.max(0,originalQty-returnedBefore);
          if(qty>remainingQty+1e-9){
            return send(response,409,{error:`Return quantity for ${raw.name||'medicine'} (${batch||'no batch'}) exceeds the remaining returnable quantity. Sold/received: ${originalQty}, already returned: ${returnedBefore}, available to return: ${remainingQty}.`});
          }
          /* Return value is authoritative from the original saved line. The client
             cannot bypass either individual or subtotal discounts. Sales returns also
             carry the source line's GST proportion; purchase returns use the discounted
             purchase value without adding a second tax. */
          rate=sourceRate>0?sourceRate:rate;
          const lineNetBeforeSubtotal=Math.max(0,sourceLineAmount||originalQty*sourceRate*(1-sourceDiscountPercent/100));
          const afterItemSubtotal=Math.max(0,sourceSubtotal-sourceItemDiscountTotal);
          const share=afterItemSubtotal>0?lineNetBeforeSubtotal/afterItemSubtotal:0;
          const lineSubtotalDiscount=sourceSubtotalDiscount*share;
          const effectiveLineNet=Math.max(0,lineNetBeforeSubtotal-lineSubtotalDiscount);
          const effectiveUnit=originalQty>0?effectiveLineNet/originalQty:0;
          const authoritativeUnit=type==='SALE'?effectiveUnit*(1+Math.max(0,sourceGstPercent)/100):effectiveUnit;
          amount=qty*authoritativeUnit;
          prepared.push({medicineId,batchId:resolvedBatchId,batch,qty,rate,amount,name:String(raw.name||raw.medicineName||''),unit:String(raw.unit||'Unit'),sourceItemId,originalQty,returnedBefore});total+=amount;
        }
        const returnDate=String(b.date||'').match(/^\d{4}-\d{2}-\d{2}/)?sqlLiteral(String(b.date).slice(0,10)):'CURDATE()';
        /* Revised amount is calculated by the server from the original source
           transaction and all previous returns. Never trust a browser-calculated
           revised amount. */
        const originalTotal=Number(await mysqlQuery(type==='SALE'
          ?`SELECT grand_total FROM invoices WHERE id=${resolvedReferenceId} AND shop_id=${sid} LIMIT 1`
          :`SELECT total_amount FROM purchases WHERE id=${resolvedReferenceId} AND shop_id=${sid} LIMIT 1`)||0);
        const previousReturns=Number(await mysqlQuery(`SELECT COALESCE(SUM(return_amount),0) FROM returns WHERE shop_id=${sid} AND return_type=${sqlLiteral(type)} AND reference_id=${resolvedReferenceId}`)||0);
        const revised=Math.max(0,originalTotal-previousReturns-total),statements=['START TRANSACTION'];
        statements.push(`INSERT INTO returns (shop_id,return_no,return_type,reference_id,return_date,reason,return_amount,revised_amount) VALUES (${sid},${sqlLiteral(chosen)},${sqlLiteral(type)},${resolvedReferenceId},${returnDate},${sqlLiteral(reason)},${total},${revised})`);
        statements.push(`SET @msms_return_id=LAST_INSERT_ID()`);
        for(const x of prepared){
          statements.push(`INSERT INTO return_items (return_id,medicine_id,source_item_id,medicine_name,batch_no,quantity,rate,amount) VALUES (@msms_return_id,${x.medicineId},${x.sourceItemId||'NULL'},${sqlLiteral(x.name)},${sqlLiteral(x.batch)},${x.qty},${x.rate},${x.amount})`);
          if(!stockAlreadyApplied){
            if(type==='SALE'){
              statements.push(`UPDATE medicine_batches SET quantity=quantity+${x.qty} WHERE id=${x.batchId} AND medicine_id=${x.medicineId} AND shop_id=${sid}`);
              statements.push(`UPDATE medicines m JOIN (SELECT medicine_id,SUM(quantity) q FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${x.medicineId} GROUP BY medicine_id) z ON z.medicine_id=m.id SET m.quantity=z.q WHERE m.id=${x.medicineId} AND m.shop_id=${sid}`);
              statements.push(`INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,reference_id,notes,created_by) VALUES (${sid},${x.medicineId},${x.batchId},'SALE_RETURN',${x.qty},0,(SELECT quantity FROM medicine_batches WHERE id=${x.batchId}),'SALE_RETURN',@msms_return_id,${sqlLiteral(`Sales return ${chosen}`)},${uid})`);
            }else{
              statements.push(`UPDATE medicine_batches SET quantity=GREATEST(0,quantity-${x.qty}) WHERE id=${x.batchId} AND medicine_id=${x.medicineId} AND shop_id=${sid}`);
              statements.push(`UPDATE medicines m JOIN (SELECT medicine_id,SUM(quantity) q FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${x.medicineId} GROUP BY medicine_id) z ON z.medicine_id=m.id SET m.quantity=z.q WHERE m.id=${x.medicineId} AND m.shop_id=${sid}`);
              statements.push(`INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,reference_id,notes,created_by) VALUES (${sid},${x.medicineId},${x.batchId},'PURCHASE_RETURN',0,${x.qty},(SELECT quantity FROM medicine_batches WHERE id=${x.batchId}), 'PURCHASE_RETURN',@msms_return_id,${sqlLiteral(`Purchase return ${chosen}`)},${uid})`);
            }
          }
        }
        /* Keep the original transaction authoritative while reducing its outstanding
           balance by the returned amount. A sales return reduces customer due; a
           purchase return reduces the supplier payable. Never allow a balance to
           become negative. The invoice/order total remains the original source
           amount so reports can separately account for returns. */
        if(type==='SALE'){
          statements.push(`UPDATE invoices SET balance_amount=GREATEST(0,balance_amount-${total}),payment_status=CASE WHEN GREATEST(0,balance_amount-${total})=0 THEN 'PAID' ELSE 'PARTIAL' END WHERE id=${resolvedReferenceId} AND shop_id=${sid}`);
        }else{
          statements.push(`UPDATE purchases SET paid_amount=LEAST(total_amount,GREATEST(0,paid_amount+${total})) WHERE id=${resolvedReferenceId} AND shop_id=${sid}`);
        }
        statements.push('COMMIT');
        try{await withTransaction(async conn=>{await conn.query(statements.slice(1).join('; '))})}catch(e){return send(response,400,{error:e.message||'Return could not be saved permanently.'})}
        const savedReturnId=Number(await mysqlQuery(`SELECT id FROM returns WHERE shop_id=${sid} AND return_no=${sqlLiteral(chosen)} LIMIT 1`)||0);
        return send(response,201,{saved:true,returnId:savedReturnId,returnNo:chosen,total,stockPersisted:type==='PURCHASE'});
      }
      /* Authoritative customer/supplier/finance deletion.  These records must
         never be removed only from browser storage: archive a snapshot first,
         then remove the live row and let Trash/Restore own the lifecycle. */
      if(request.method==='POST'&&url.pathname==='/api/catalog/trash-delete'){
        await ensureExtendedSchema();
        const body=await readJson(request), type=String(body.type||'').toUpperCase();
        if(!['CUSTOMER','SUPPLIER','EXPENSE','INCOME'].includes(type))return send(response,400,{error:'Unsupported catalogue record type.'});
        const table={CUSTOMER:'customers',SUPPLIER:'suppliers',EXPENSE:'expenses_income',INCOME:'expenses_income'}[type];
        let ids=Array.isArray(body.ids)?body.ids.map(Number).filter(Number.isSafeInteger):[];
        const names=Array.isArray(body.names)?body.names.map(x=>String(x||'').trim()).filter(Boolean):[];
        const mobiles=Array.isArray(body.mobiles)?body.mobiles.map(x=>String(x||'').trim()).filter(Boolean):[];
        if(body.all===true){
          const where=(type==='EXPENSE'||type==='INCOME')?` AND entry_type=${sqlLiteral(type)}`:'';
          const out=await mysqlQuery(`SELECT id FROM ${table} WHERE shop_id=${sid}${where} ORDER BY id`);
          ids=out?out.split(/\r?\n/).filter(Boolean).map(Number):[];
        }else if((type==='CUSTOMER'||type==='SUPPLIER')&&(names.length||mobiles.length)){
          const clauses=[];
          if(names.length)clauses.push(`name IN (${names.map(sqlLiteral).join(',')})`);
          if(mobiles.length)clauses.push(`mobile IN (${mobiles.map(sqlLiteral).join(',')})`);
          const out=await mysqlQuery(`SELECT id FROM ${table} WHERE shop_id=${sid} AND (${clauses.join(' OR ')}) ORDER BY id`);
          if(out)ids.push(...out.split(/\r?\n/).filter(Boolean).map(Number));
        }
        ids=[...new Set(ids)];
        if(!ids.length)return send(response,200,{deleted:true,count:0,summary:await inventorySummaryForShop(sid)});
        const expires=sqlLiteral(new Date(Date.now()+30*86400000).toISOString().slice(0,19).replace('T',' '));
        const batchId=`${type}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
        try{
          await mysqlQuery('START TRANSACTION'); let moved=0;
          for(const id of ids){
            let out;
            if(type==='CUSTOMER')out=await mysqlQuery(`SELECT id,shop_id,name,mobile,address,doctor_name FROM customers WHERE id=${id} AND shop_id=${sid} LIMIT 1`);
            else if(type==='SUPPLIER')out=await mysqlQuery(`SELECT id,shop_id,name,mobile,address,gstin FROM suppliers WHERE id=${id} AND shop_id=${sid} LIMIT 1`);
            else out=await mysqlQuery(`SELECT id,shop_id,entry_type,title,amount,entry_date,notes,category,payment_mode,reference_no,COALESCE(party_name,''),COALESCE(party_type,''),party_id,COALESCE(attachment_url,'') FROM expenses_income WHERE id=${id} AND shop_id=${sid} AND entry_type=${sqlLiteral(type)} LIMIT 1`);
            if(!out)continue;
            const a=out.split('\t');
            let record;
            if(type==='CUSTOMER')record={id:Number(a[0]),shopId:sid,name:a[2]||'',mobile:a[3]||'',address:a[4]||'',doctor:a[5]||''};
            else if(type==='SUPPLIER')record={id:Number(a[0]),shopId:sid,name:a[2]||'',mobile:a[3]||'',address:a[4]||'',gstin:a[5]||''};
            else record={id:Number(a[0]),shopId:sid,entryType:a[2]||type,title:a[3]||'',amount:Number(a[4]||0),entryDate:a[5]||'',notes:a[6]||'',category:a[7]||'',paymentMode:a[8]||'',referenceNo:a[9]||'',partyName:a[10]||'',partyType:a[11]||'',partyId:a[12]?Number(a[12]):null,attachmentUrl:a[13]||''};
            const display=record.name||record.title||type;
            const snap={record};
            if(type==='CUSTOMER'){
              /* Preserve historical invoices while allowing the customer master
                 to be restored independently. */
              await mysqlQuery(`UPDATE invoices SET customer_id=NULL WHERE shop_id=${sid} AND customer_id=${id}`);
            }
            if(type==='SUPPLIER'){
              await mysqlQuery(`UPDATE purchases SET supplier_id=NULL WHERE shop_id=${sid} AND supplier_id=${id}`);
              await mysqlQuery(`UPDATE medicine_batches SET supplier_id=NULL WHERE shop_id=${sid} AND supplier_id=${id}`);
            }
            await mysqlQuery(`INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,deleted_by,expires_at,deleted_from,original_location,deletion_batch_id) VALUES (${sid},${sqlLiteral(type)},${id},${sqlLiteral(display)},${sqlLiteral(JSON.stringify(snap))},${uid},${expires},${sqlLiteral(type==='CUSTOMER'?'Customers':type==='SUPPLIER'?'Suppliers':'Expenses')},${sqlLiteral(type==='CUSTOMER'?'Customers':type==='SUPPLIER'?'Suppliers':'Expenses')},${sqlLiteral(batchId)})`);
            await mysqlQuery(`DELETE FROM ${table} WHERE id=${id} AND shop_id=${sid}`);
            moved++;
          }
          await mysqlQuery('COMMIT');
          const summary=await inventorySummaryForShop(sid).catch(()=>({})); return send(response,200,{deleted:true,count:moved,batchId,summary});
        }catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,500,{error:e.message||'Record could not be moved to Trash.'})}
      }
      /* Trash-aware invoice/purchase deletion used by the history screens. */
      if(request.method==='POST'&&url.pathname==='/api/transactions/trash-delete'){
        await ensureInventorySchema();
        const body=await readJson(request),type=String(body.type||'').toUpperCase();
        if(!['INVOICE','PURCHASE'].includes(type))return send(response,400,{error:'Unsupported transaction type.'});
        let ids=Array.isArray(body.ids)?body.ids.map(Number).filter(Number.isSafeInteger):[];
        const invoiceNos=Array.isArray(body.invoiceNos)?body.invoiceNos.map(x=>String(x||'').trim()).filter(Boolean):[];
        const orderNos=Array.isArray(body.orderNos)?body.orderNos.map(x=>String(x||'').trim()).filter(Boolean):[];
        if(body.all===true){
          const table=type==='INVOICE'?'invoices':'purchases';
          const out=await mysqlQuery(`SELECT id FROM ${table} WHERE shop_id=${sid} ORDER BY id`);
          ids=out?out.split(/\r?\n/).filter(Boolean).map(Number):[];
        }else if(invoiceNos.length && type==='INVOICE'){
          const lits=invoiceNos.map(sqlLiteral).join(',');
          const out=await mysqlQuery(`SELECT id FROM invoices WHERE shop_id=${sid} AND invoice_no IN (${lits}) ORDER BY id`);
          if(out)ids.push(...out.split(/\r?\n/).filter(Boolean).map(Number));
        }else if(orderNos.length && type==='PURCHASE'){
          const lits=orderNos.map(sqlLiteral).join(',');
          const out=await mysqlQuery(`SELECT id FROM purchases WHERE shop_id=${sid} AND order_no IN (${lits}) ORDER BY id`);
          if(out)ids.push(...out.split(/\r?\n/).filter(Boolean).map(Number));
        }
        ids=[...new Set(ids)];if(!ids.length)return send(response,200,{deleted:true,count:0,summary:await inventorySummaryForShop(sid)});
        const expires=sqlLiteral(new Date(Date.now()+30*86400000).toISOString().slice(0,19).replace('T',' '));
        const batchId=`${type}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
        const location=type==='INVOICE'?'Sales → View Invoice':'Purchases → View Purchase';
        try{
          await mysqlQuery('START TRANSACTION');let moved=0;
          for(const id of ids){
            const base=await mysqlQuery(type==='INVOICE'
              ?`SELECT id,shop_id,customer_id,invoice_no,invoice_date,payment_mode,payment_status,subtotal,discount_amount,cgst_amount,sgst_amount,igst_amount,round_off,grand_total,paid_amount,balance_amount,prescription_no,doctor_name,status FROM invoices WHERE id=${id} AND shop_id=${sid} LIMIT 1`
              :`SELECT id,shop_id,supplier_id,order_no,supplier_invoice_no,purchase_date,payment_mode,total_amount,paid_amount,status FROM purchases WHERE id=${id} AND shop_id=${sid} LIMIT 1`);
            if(!base)continue;
            const a=base.split('\t');
            const itemsOut=await mysqlQuery(type==='INVOICE'
              ?`SELECT id,invoice_id,medicine_id,medicine_name,batch_no,expiry_date,quantity,unit,mrp,rate,discount_percent,gst_percent,amount FROM invoice_items WHERE invoice_id=${id} ORDER BY id`
              :`SELECT id,purchase_id,medicine_id,medicine_name,batch_no,expiry_date,quantity,unit,purchase_rate,selling_rate,mrp,amount FROM purchase_items WHERE purchase_id=${id} ORDER BY id`);
            const items=itemsOut?itemsOut.split(/\r?\n/).filter(Boolean).map(line=>{const x=line.split('\t');return type==='INVOICE'
              ?{id:Number(x[0]),invoiceId:Number(x[1]),medicineId:x[2]?Number(x[2]):null,medicineName:x[3]||'',batchNo:x[4]||'',expiryDate:x[5]||'',quantity:Number(x[6]||0),unit:x[7]||'',mrp:Number(x[8]||0),rate:Number(x[9]||0),discountPercent:Number(x[10]||0),gstPercent:Number(x[11]||0),amount:Number(x[12]||0)}
              :{id:Number(x[0]),purchaseId:Number(x[1]),medicineId:x[2]?Number(x[2]):null,medicineName:x[3]||'',batchNo:x[4]||'',expiryDate:x[5]||'',quantity:Number(x[6]||0),unit:x[7]||'',purchaseRate:Number(x[8]||0),sellingRate:Number(x[9]||0),mrp:Number(x[10]||0),amount:Number(x[11]||0)} }):[];
            let record;
            if(type==='INVOICE')record={id:Number(a[0]),shopId:sid,customerId:a[2]?Number(a[2]):null,invoiceNo:a[3],invoiceDate:a[4],paymentMode:a[5],paymentStatus:a[6],subtotal:Number(a[7]||0),discountAmount:Number(a[8]||0),cgstAmount:Number(a[9]||0),sgstAmount:Number(a[10]||0),igstAmount:Number(a[11]||0),roundOff:Number(a[12]||0),grandTotal:Number(a[13]||0),paidAmount:Number(a[14]||0),balanceAmount:Number(a[15]||0),prescriptionNo:a[16]||'',doctorName:a[17]||'',status:a[18]||''};
            else record={id:Number(a[0]),shopId:sid,supplierId:a[2]?Number(a[2]):null,orderNo:a[3],supplierInvoiceNo:a[4]||'',purchaseDate:a[5],paymentMode:a[6],totalAmount:Number(a[7]||0),paidAmount:Number(a[8]||0),status:a[9]||''};
            let payments=[];
            if(type==='INVOICE'){
              const paymentsOut=await mysqlQuery(`SELECT id,invoice_id,purchase_id,transaction_type,payment_mode,amount,payment_status,provider_reference,paid_at,notes FROM payment_transactions WHERE shop_id=${sid} AND invoice_id=${id} ORDER BY id`);
              payments=paymentsOut?paymentsOut.split(/\r?\n/).filter(Boolean).map(line=>{const x=line.split('\t');return {id:Number(x[0]),invoiceId:x[1]?Number(x[1]):null,purchaseId:x[2]?Number(x[2]):null,transactionType:x[3]||'DUE_PAYMENT',paymentMode:x[4]||'CASH',amount:Number(x[5]||0),paymentStatus:x[6]||'PAID',providerReference:x[7]||'',paidAt:x[8]||null,notes:x[9]||''}}):[];
            }
            const snap={record,items,payments};
            const exists=await mysqlQuery(`SELECT id FROM deleted_records WHERE shop_id=${sid} AND entity_type=${sqlLiteral(type)} AND entity_id=${id} AND restored_at IS NULL AND permanently_deleted_at IS NULL LIMIT 1`);
            if(exists)continue;
            await mysqlQuery(`INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,deleted_by,expires_at,deleted_from,original_location,deletion_batch_id) VALUES (${sid},${sqlLiteral(type)},${id},${sqlLiteral(type==='INVOICE'?record.invoiceNo:record.orderNo)},${sqlLiteral(JSON.stringify(snap))},${uid},${expires},${sqlLiteral(location)},${sqlLiteral(location)},${sqlLiteral(batchId)})`);
            for(const item of items){
              const mid=Number(item.medicineId||0),qty=Math.max(0,Number(item.quantity||0));if(!mid||!qty)continue;
              const bid=Number(await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} AND batch_no=${sqlLiteral(item.batchNo||'')} ORDER BY id DESC LIMIT 1`)||0);if(!bid)continue;
              if(type==='INVOICE')await mysqlQuery(`UPDATE medicine_batches SET quantity=quantity+${qty} WHERE id=${bid} AND medicine_id=${mid} AND shop_id=${sid}`);
              else await mysqlQuery(`UPDATE medicine_batches SET quantity=GREATEST(0,quantity-${qty}) WHERE id=${bid} AND medicine_id=${mid} AND shop_id=${sid}`);
              await mysqlQuery(`UPDATE medicines m JOIN (SELECT medicine_id,SUM(quantity) q FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} GROUP BY medicine_id) z ON z.medicine_id=m.id SET m.quantity=z.q WHERE m.id=${mid} AND m.shop_id=${sid}`);
            }
            if(type==='INVOICE'){
              // Use one dedicated MySQL connection for the child/parent delete sequence.
              // mysqlQuery() uses a pool and each call may land on a different connection,
              // so START TRANSACTION/DELETE/COMMIT are not guaranteed to share a session.
              // The payment FK must be satisfied before the invoice parent is deleted.
              const conn=await (await mysqlPool()).getConnection();
              try{
                await conn.beginTransaction();
                await conn.query(`DELETE FROM payment_transactions WHERE invoice_id=?`,[id]);
                await conn.query(`DELETE FROM invoice_items WHERE invoice_id=?`,[id]);
                const [childRows]=await conn.query(`SELECT COUNT(*) AS c FROM payment_transactions WHERE invoice_id=?`,[id]);
                const remaining=Number(childRows&&childRows[0]&&childRows[0].c||0);
                if(remaining!==0)throw new Error(`Invoice payment rows could not be removed before Trash (invoice_id=${id}, remaining=${remaining}).`);
                const [invoiceDelete]=await conn.query(`DELETE FROM invoices WHERE id=? AND shop_id=?`,[id,sid]);
                if(Number(invoiceDelete&&invoiceDelete.affectedRows||0)!==1)throw new Error(`Invoice could not be removed during Trash (invoice_id=${id}).`);
                await conn.commit();
              }catch(e){try{await conn.rollback()}catch{};throw e}
              finally{conn.release()}
            } else {
              await mysqlQuery(`DELETE FROM purchase_items WHERE purchase_id=${id}`);
              await mysqlQuery(`DELETE FROM purchases WHERE id=${id} AND shop_id=${sid}`)
            }
            moved++;
          }
          await mysqlQuery('COMMIT');
          const summary=await inventorySummaryForShop(sid).catch(()=>({})); return send(response,200,{deleted:true,count:moved,batchId,summary});
        }catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,500,{error:e.message||'Transaction could not be moved to Trash.'})}
      }
      /* Trash-aware return deletion: archive the complete return snapshot, reverse
         the stock effect, then remove the live return. Restore reverses this operation. */
      if(request.method==='POST'&&url.pathname==='/api/returns/trash-delete'){
        await ensureInventorySchema();
        const body=await readJson(request);
        let ids=Array.isArray(body.ids)?body.ids.map(Number).filter(Number.isSafeInteger):[];
        const returnNos=Array.isArray(body.returnNos)?body.returnNos.map(x=>String(x||'').trim()).filter(Boolean):[];
        if(body.all===true){
          const out=await mysqlQuery(`SELECT id FROM returns WHERE shop_id=${sid} ORDER BY id`);
          ids=out?out.split(/\r?\n/).filter(Boolean).map(Number):[];
        }else if(returnNos.length){
          const literals=returnNos.map(x=>sqlLiteral(x)).join(',');
          const out=await mysqlQuery(`SELECT id FROM returns WHERE shop_id=${sid} AND return_no IN (${literals}) ORDER BY id`);
          const byNo=out?out.split(/\r?\n/).filter(Boolean).map(Number):[];
          ids.push(...byNo);
        }
        ids=[...new Set(ids)];
        if(!ids.length)return send(response,200,{deleted:true,count:0,summary:await inventorySummaryForShop(sid)});
        const expires=sqlLiteral(new Date(Date.now()+30*86400000).toISOString().slice(0,19).replace('T',' '));
        const batchId=`RETURN-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
        const location='Returns → View Returns';
        try{
          await mysqlQuery('START TRANSACTION');
          let moved=0;
          for(const rid of ids){
            const out=await mysqlQuery(`SELECT r.id,r.return_no,r.return_type,r.reference_id,r.return_date,r.reason,r.return_amount,r.revised_amount FROM returns r WHERE r.id=${rid} AND r.shop_id=${sid} LIMIT 1`);
            if(!out)continue;
            const a=out.split('\t'), type=String(a[2]||'SALE').toUpperCase();
            const itemsOut=await mysqlQuery(`SELECT id,medicine_id,medicine_name,batch_no,quantity,rate,amount FROM return_items WHERE return_id=${rid} ORDER BY id`);
            const items=itemsOut?itemsOut.split(/\r?\n/).filter(Boolean).map(line=>{const x=line.split('\t');return {id:Number(x[0]),medicineId:x[1]?Number(x[1]):null,medicineName:x[2]||'',batchNo:x[3]||'',quantity:Number(x[4]||0),rate:Number(x[5]||0),amount:Number(x[6]||0)}}):[];
            const snapshot={record:{id:Number(a[0]),shopId:sid,returnNo:a[1]||'',returnType:type,referenceId:Number(a[3]||0),returnDate:a[4]||'',reason:a[5]||'',returnAmount:Number(a[6]||0),revisedAmount:Number(a[7]||0)},items};
            const existing=await mysqlQuery(`SELECT id FROM deleted_records WHERE shop_id=${sid} AND entity_type='RETURN' AND entity_id=${rid} AND restored_at IS NULL AND permanently_deleted_at IS NULL LIMIT 1`);
            if(existing)continue;
            await mysqlQuery(`INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,deleted_by,expires_at,deleted_from,original_location,deletion_batch_id) VALUES (${sid},'RETURN',${rid},${sqlLiteral(a[1]||'Return')},${sqlLiteral(JSON.stringify(snapshot))},${uid},${expires},${sqlLiteral(location)},${sqlLiteral(location)},${sqlLiteral(batchId)})`);
            /* A SALE return previously added stock; removing it takes that stock back.
               A PURCHASE return previously removed stock; removing it puts that stock back. */
            for(const item of items){
              const mid=Number(item.medicineId||0), qty=Math.max(0,Number(item.quantity||0));
              if(!mid||!qty)continue;
              const bid=Number(await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} AND batch_no=${sqlLiteral(item.batchNo||'')} ORDER BY id DESC LIMIT 1`)||0);
              if(!bid)continue;
              if(type==='SALE'){
                await mysqlQuery(`UPDATE medicine_batches SET quantity=GREATEST(0,quantity-${qty}) WHERE id=${bid} AND medicine_id=${mid} AND shop_id=${sid}`);
                await mysqlQuery(`UPDATE medicines m JOIN (SELECT medicine_id,SUM(quantity) q FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} GROUP BY medicine_id) z ON z.medicine_id=m.id SET m.quantity=z.q WHERE m.id=${mid} AND m.shop_id=${sid}`);
              }else{
                await mysqlQuery(`UPDATE medicine_batches SET quantity=quantity+${qty} WHERE id=${bid} AND medicine_id=${mid} AND shop_id=${sid}`);
                await mysqlQuery(`UPDATE medicines m JOIN (SELECT medicine_id,SUM(quantity) q FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} GROUP BY medicine_id) z ON z.medicine_id=m.id SET m.quantity=z.q WHERE m.id=${mid} AND m.shop_id=${sid}`);
              }
            }
            /* Removing a return from Trash reverses its financial effect too. */
            const returnAmount=Number(a[6]||0), referenceId=Number(a[3]||0);
            if(referenceId&&returnAmount>0){
              if(type==='SALE')await mysqlQuery(`UPDATE invoices SET balance_amount=LEAST(grand_total,balance_amount+${returnAmount}),payment_status=CASE WHEN LEAST(grand_total,balance_amount+${returnAmount})=0 THEN 'PAID' ELSE 'PARTIAL' END WHERE id=${referenceId} AND shop_id=${sid}`);
              else await mysqlQuery(`UPDATE purchases SET paid_amount=GREATEST(0,paid_amount-${returnAmount}) WHERE id=${referenceId} AND shop_id=${sid}`);
            }
            await mysqlQuery(`DELETE FROM return_items WHERE return_id=${rid}`);
            await mysqlQuery(`DELETE FROM returns WHERE id=${rid} AND shop_id=${sid}`);
            moved++;
          }
          await mysqlQuery('COMMIT');
          const summary=await inventorySummaryForShop(sid).catch(()=>({}));
          return send(response,200,{deleted:true,count:moved,batchId,summary});
        }catch(e){
          try{await mysqlQuery('ROLLBACK')}catch{}
          return send(response,500,{error:e.message||'Return records could not be moved to Trash.'});
        }
      }
      /* Live return-reference list. The selector is always populated from the
       * authoritative transaction tables; localStorage records are never used. */
      if(request.method==='GET'&&url.pathname==='/api/returns/references'){
        try{
          const type=String(url.searchParams.get('type')||'SALE').trim().toUpperCase()==='PURCHASE'?'PURCHASE':'SALE';
          const out=type==='SALE'
            ?await mysqlQuery(`SELECT i.id,i.invoice_no,i.invoice_date,COALESCE(c.name,'Walk-in Customer') FROM invoices i LEFT JOIN customers c ON c.id=i.customer_id AND c.shop_id=i.shop_id WHERE i.shop_id=${sid} AND UPPER(TRIM(COALESCE(i.status,'')))<>'CANCELLED' ORDER BY i.invoice_date DESC,i.id DESC LIMIT 5000`)
            :await mysqlQuery(`SELECT p.id,p.order_no,p.purchase_date,COALESCE(s.name,'Supplier') FROM purchases p LEFT JOIN suppliers s ON s.shop_id=p.shop_id AND (s.id=p.supplier_id OR CAST(s.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) OR (CAST(p.supplier_id AS UNSIGNED)>0 AND RIGHT(CAST(s.supplier_id AS CHAR),6)=LPAD(CAST(p.supplier_id AS UNSIGNED),6,'0'))) WHERE p.shop_id=${sid} AND p.status<>'CANCELLED' ORDER BY p.purchase_date DESC,p.id DESC LIMIT 5000`);
          const records=String(out||'').split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');return {id:Number(a[0]||0),reference:a[1]||'',date:a[2]||'',party:a[3]||''}});
          return send(response,200,{type,references:records});
        }catch(e){return send(response,400,{error:e.message||'Return references could not be loaded.'})}
      }

      /* Live return-reference endpoint. The return form must never calculate
       * AVAILABLE from localStorage. The source transaction and return_items in
       * MySQL are authoritative. */
      if(request.method==='GET'&&url.pathname==='/api/returns/reference'){
        try{
          await ensureInventorySchema();
          const type=String(url.searchParams.get('type')||'SALE').trim().toUpperCase()==='PURCHASE'?'PURCHASE':'SALE';
          const rawReference=String(url.searchParams.get('reference')||'').trim();
          /* References are identifiers, not display text. Older invoices in this
           * project may be stored as `VMS-000006`, while some legacy records are
           * stored as `#VMS-000006`. Never destroy the leading # before lookup;
           * resolve both canonical forms against the live database. */
          const referenceVariants=[...new Set([rawReference,rawReference.replace(/^#+/,''),rawReference.startsWith('#')?rawReference:'#'+rawReference.replace(/^#+/,'')].filter(Boolean))];
          const reference=referenceVariants[0]||'';
          const referenceWhere=type==='SALE'
            ?`(${referenceVariants.map(v=>`i.invoice_no=${sqlLiteral(v)}`).join(' OR ')})`
            :`(${referenceVariants.map(v=>`p.order_no=${sqlLiteral(v)}`).join(' OR ')})`;
          const referenceId=Number(url.searchParams.get('referenceId')||0);
          if(!reference&&!referenceId)return send(response,400,{error:'Return reference is required.'});
          const sourceId=referenceId>0
            ?Number(await mysqlQuery(type==='SALE'?`SELECT id FROM invoices i WHERE i.id=${referenceId} AND i.shop_id=${sid} AND UPPER(TRIM(COALESCE(i.status,'')))<>'CANCELLED' LIMIT 1`:`SELECT id FROM purchases p WHERE p.id=${referenceId} AND p.shop_id=${sid} AND p.status<>'CANCELLED' LIMIT 1`)||0)
            :Number(await mysqlQuery(type==='SALE'?`SELECT i.id FROM invoices i WHERE i.shop_id=${sid} AND ${referenceWhere} AND UPPER(TRIM(COALESCE(i.status,'')))<>'CANCELLED' ORDER BY i.id DESC LIMIT 1`:`SELECT p.id FROM purchases p WHERE p.shop_id=${sid} AND ${referenceWhere} AND p.status<>'CANCELLED' ORDER BY p.id DESC LIMIT 1`)||0);
          if(!sourceId)return send(response,404,{error:'Original invoice/order was not found.'});
          const sourceRows=type==='SALE'
            ?await mysqlRows(`SELECT ii.id AS item_id,ii.medicine_id AS medicine_id,COALESCE(ii.medicine_name,'') AS medicine_name,COALESCE(ii.batch_no,'') AS batch_no,COALESCE(ii.quantity,0) AS quantity,COALESCE(ii.rate,0) AS rate,COALESCE(ii.unit,'Unit') AS unit,COALESCE(ii.discount_percent,0) AS discount_percent,COALESCE(ii.gst_percent,0) AS gst_percent,COALESCE(ii.amount,0) AS amount,COALESCE(i.subtotal_discount_amount,0) AS subtotal_discount_amount,COALESCE(i.subtotal,0) AS source_subtotal,COALESCE(i.discount_amount,0) AS source_item_discount_total FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id AND i.shop_id=${sid} WHERE ii.invoice_id=${sourceId} ORDER BY ii.id`)
            :await mysqlRows(`SELECT pi.id AS item_id,pi.medicine_id AS medicine_id,COALESCE(pi.medicine_name,'') AS medicine_name,COALESCE(pi.batch_no,'') AS batch_no,COALESCE(pi.quantity,0) AS quantity,COALESCE(pi.purchase_rate,0) AS rate,COALESCE(pi.unit,'Unit') AS unit,COALESCE(pi.discount_received_percent,0) AS discount_percent,0 AS gst_percent,COALESCE(pi.amount,0) AS amount,COALESCE(p.subtotal_discount_amount,0) AS subtotal_discount_amount,COALESCE(p.total_amount,0) AS source_subtotal,COALESCE(p.item_discount_amount,0) AS source_item_discount_total FROM purchase_items pi JOIN purchases p ON p.id=pi.purchase_id AND p.shop_id=${sid} WHERE pi.purchase_id=${sourceId} ORDER BY pi.id`);
          const items=[];
          for(const row of sourceRows){
            const itemId=Number(row.item_id||0),medicineId=Number(row.medicine_id||0),name=String(row.medicine_name??''),batch=String(row.batch_no??''),originalQty=Number(row.quantity||0),rate=Number(row.rate||0),unit=String(row.unit||'Unit'),itemDiscountPercent=Number(row.discount_percent||0),gstPercent=Number(row.gst_percent||0),lineAmount=Number(row.amount||0),subtotalDiscountAmount=Number(row.subtotal_discount_amount||0),sourceSubtotal=Number(row.source_subtotal||0),sourceItemDiscountTotal=Number(row.source_item_discount_total||0);
            /* Legacy return rows may not have source_item_id. Match them by the
             * canonical medicine+batch pair as a fallback. This is the important
             * distinction between a real previous return and a stale local row. */
            /* Legacy source_item_id values are not authoritative. Always match the
             * canonical medicine + batch pair first; name + batch is the final fallback.
             * Then consume returns cumulatively so 150 + 150 against 250 becomes 250
             * returned and 0 available, never 250 available. */
            const returnedRows=await mysqlRows(`SELECT ri.medicine_id AS medicine_id,COALESCE(ri.medicine_name,'') AS medicine_name,LOWER(TRIM(COALESCE(ri.batch_no,''))) AS batch_no,COALESCE(ri.quantity,0) AS quantity FROM return_items ri JOIN returns r ON r.id=ri.return_id AND r.shop_id=${sid} WHERE r.shop_id=${sid} AND r.return_type=${sqlLiteral(type)} AND r.reference_id=${sourceId} ORDER BY r.return_date,r.id,ri.id`);
            let returned=0;
            for(const q of returnedRows){
              const rmid=Number(q.medicine_id||0),rname=String(q.medicine_name||''),rbatch=String(q.batch_no||''),rqty=Math.max(0,Number(q.quantity||0));
              const pairMatch=rmid===medicineId && rbatch===batch.toLowerCase();
              const nameMatch=norm(rname)===norm(name) && rbatch===batch.toLowerCase();
              if(pairMatch||nameMatch)returned+=rqty;
            }
            returned=Math.min(originalQty,Math.max(0,returned));
            const itemNetBeforeSubtotal=Math.max(0,lineAmount||Math.max(0,originalQty*rate*(1-itemDiscountPercent/100)));
            const lineShare=sourceSubtotal>0?itemNetBeforeSubtotal/Math.max(0,sourceSubtotal-sourceItemDiscountTotal):0;
            const lineSubtotalDiscount=Math.max(0,subtotalDiscountAmount*lineShare);
            const netAfterAllDiscount=Math.max(0,itemNetBeforeSubtotal-lineSubtotalDiscount);
            const effectiveUnitValue=originalQty>0?netAfterAllDiscount/originalQty:0;
            const returnUnitValue=type==='SALE'?effectiveUnitValue*(1+Math.max(0,gstPercent)/100):effectiveUnitValue;
            items.push({sourceItemId:itemId,medicineId,name,batch,originalQty,returnedQty:returned,available:Math.max(0,originalQty-returned),rate,returnRate:returnUnitValue,discountPercent:itemDiscountPercent,gstPercent,unit});
          }
          const originalAmount=Number(await mysqlQuery(type==='SALE'?`SELECT grand_total FROM invoices WHERE id=${sourceId} AND shop_id=${sid}`:`SELECT total_amount FROM purchases WHERE id=${sourceId} AND shop_id=${sid}`)||0);
          /* Previous return money must follow the same quantity integrity rule as
           * the returnable quantity. Never let duplicate/over-return rows make the
           * revised amount negative. */
          const prevRows=await mysqlRows(`SELECT r.id AS return_id,COALESCE(ri.medicine_id,0) AS medicine_id,COALESCE(ri.medicine_name,'') AS medicine_name,LOWER(TRIM(COALESCE(ri.batch_no,''))) AS batch_no,COALESCE(ri.quantity,0) AS quantity,COALESCE(ri.amount,0) AS amount FROM returns r JOIN return_items ri ON ri.return_id=r.id WHERE r.shop_id=${sid} AND r.return_type=${sqlLiteral(type)} AND r.reference_id=${sourceId} ORDER BY r.return_date,r.id,ri.id`);
          const usedByLine=new Map(), effectivePrevious={amount:0};
          for(const a of prevRows){
            const mid=Number(a.medicine_id||0),rname=String(a.medicine_name||''),batchKey=String(a.batch_no||''),qty=Math.max(0,Number(a.quantity||0)),amount=Math.max(0,Number(a.amount||0));
            const sourceItem=items.find(x=>(Number(x.medicineId)===mid && String(x.batch||'').toLowerCase()===batchKey) || (norm(x.name)===norm(rname) && String(x.batch||'').toLowerCase()===batchKey));
            const key=sourceItem?`${Number(sourceItem.medicineId)}|${String(sourceItem.batch||'').toLowerCase()}`:`${mid}|${batchKey}`;
            const cap=Number(sourceItem?.originalQty||0),used=Number(usedByLine.get(key)||0),effectiveQty=Math.min(qty,Math.max(0,cap-used));
            const unitAmount=qty>0?amount/qty:0;effectivePrevious.amount+=effectiveQty*unitAmount;usedByLine.set(key,used+effectiveQty);
          }
          const previousReturns=Math.min(originalAmount,Math.max(0,effectivePrevious.amount));
          return send(response,200,{referenceId:sourceId,reference:type==='SALE'?(await mysqlQuery(`SELECT invoice_no FROM invoices WHERE id=${sourceId}`)||reference):(await mysqlQuery(`SELECT order_no FROM purchases WHERE id=${sourceId}`)||reference),originalAmount,previousReturns,revisedAmount:Math.max(0,originalAmount-previousReturns),items});
        }catch(e){return send(response,400,{error:e.message||'Return reference could not be loaded.'})}
      }
      if(request.method==='GET'&&url.pathname==='/api/returns/history'){
        const type=String(url.searchParams.get('type')||'').trim().toUpperCase();
        if(type&&type!=='SALE'&&type!=='PURCHASE')return send(response,400,{error:'Invalid return type.'});
        const typeSql=type?` AND r.return_type=${sqlLiteral(type)}`:'';
        const out=await mysqlQuery(`SELECT r.id,r.return_no,r.return_type,r.reference_id,r.return_date,r.reason,r.return_amount,r.revised_amount,
          COALESCE(i.invoice_no,p.order_no,''),COALESCE(c.name,s.name,''),COALESCE(c.customer_id,''),COALESCE(s.supplier_id,'')
          FROM returns r
          LEFT JOIN invoices i ON i.id=r.reference_id AND i.shop_id=r.shop_id
          LEFT JOIN customers c ON c.id=i.customer_id AND c.shop_id=r.shop_id
          LEFT JOIN purchases p ON p.id=r.reference_id AND p.shop_id=r.shop_id
          LEFT JOIN suppliers s ON s.shop_id=p.shop_id AND (s.id=p.supplier_id OR CAST(s.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) OR (CAST(p.supplier_id AS UNSIGNED)>0 AND RIGHT(CAST(s.supplier_id AS CHAR),6)=LPAD(CAST(p.supplier_id AS UNSIGNED),6,'0')))
          WHERE r.shop_id=${sid}${typeSql} ORDER BY r.return_date DESC,r.id DESC LIMIT 5000`);
        const records=[];
        for(const line of String(out||'').split(/\r?\n/).filter(Boolean)){
          const a=line.split('\t'),id=Number(a[0]||0),rt=String(a[2]||'').toUpperCase();
          const io=await mysqlQuery(`SELECT id,medicine_id,medicine_name,batch_no,quantity,rate,amount FROM return_items WHERE return_id=${id} ORDER BY id`);
          const items=String(io||'').split(/\r?\n/).filter(Boolean).map(v=>{const x=v.split('\t');return {id:Number(x[0]||0),medicineId:Number(x[1]||0),name:x[2]||'',batch:x[3]||'',qty:Number(x[4]||0),price:Number(x[5]||0),amount:Number(x[6]||0)}});
          records.push({id,returnNo:a[1]||'',type:rt==='SALE'?'sale':'purchase',referenceId:Number(a[3]||0),reference:a[8]||'',party:a[9]||'',customerId:a[10]||'',supplierId:a[11]||'',date:a[4]||'',reason:a[5]||'',amount:Number(a[6]||0),revisedAmount:Number(a[7]||0),items});
        }
        return send(response,200,{records});
      }
      if(request.method==='GET'&&url.pathname==='/api/returns/invoice'){
        const rid=Number(url.searchParams.get('id')||0);if(!rid)return send(response,400,{error:'Return invoice id is required.'});
        const head=await mysqlQuery(`SELECT r.id,r.return_no,r.return_type,r.reference_id,r.return_date,r.reason,r.return_amount,r.revised_amount,
          COALESCE(i.invoice_no,p.order_no,''),COALESCE(i.invoice_date,p.purchase_date,''),
          COALESCE(c.name,s.name,''),COALESCE(c.customer_id,s.supplier_id,''),COALESCE(c.mobile,''),COALESCE(c.email,''),COALESCE(c.address,''),COALESCE(c.city,''),COALESCE(c.state,''),COALESCE(c.pin,''),COALESCE(s.gstin,''),
          COALESCE(i.grand_total,p.total_amount,0),COALESCE(i.paid_amount,p.paid_amount,0),COALESCE(i.balance_amount,GREATEST(COALESCE(p.total_amount,0)-COALESCE(p.paid_amount,0),0))
          FROM returns r
          LEFT JOIN invoices i ON i.id=r.reference_id AND i.shop_id=r.shop_id
          LEFT JOIN customers c ON c.id=i.customer_id AND c.shop_id=r.shop_id
          LEFT JOIN purchases p ON p.id=r.reference_id AND p.shop_id=r.shop_id
          LEFT JOIN suppliers s ON s.shop_id=p.shop_id AND (s.id=p.supplier_id OR CAST(s.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) OR (CAST(p.supplier_id AS UNSIGNED)>0 AND RIGHT(CAST(s.supplier_id AS CHAR),6)=LPAD(CAST(p.supplier_id AS UNSIGNED),6,'0')))
          WHERE r.id=${rid} AND r.shop_id=${sid} LIMIT 1`);
        if(!head)return send(response,404,{error:'Return invoice not found.'});
        const a=String(head).split('\t'),rt=String(a[2]||'').toUpperCase();
        const io=await mysqlQuery(`SELECT id,medicine_id,medicine_name,batch_no,quantity,rate,amount FROM return_items WHERE return_id=${rid} ORDER BY id`);
        const items=String(io||'').split(/\r?\n/).filter(Boolean).map(v=>{const x=v.split('\t');return {id:Number(x[0]||0),medicineId:Number(x[1]||0),name:x[2]||'',batch:x[3]||'',qty:Number(x[4]||0),price:Number(x[5]||0),amount:Number(x[6]||0)}});
        return send(response,200,{invoice:{id:Number(a[0]||0),returnNo:a[1]||'',type:rt==='SALE'?'sale':'purchase',referenceId:Number(a[3]||0),reference:a[8]||'',referenceDate:a[9]||'',party:a[10]||'',partyId:a[11]||'',mobile:a[12]||'',email:a[13]||'',address:a[14]||'',city:a[16]||'',state:a[17]||'',pin:a[18]||'',gstin:a[19]||'',date:a[4]||'',reason:a[5]||'',amount:Number(a[6]||0),revisedAmount:Number(a[7]||0),originalAmount:Number(a[19]||0),paidAmount:Number(a[20]||0),balance:Number(a[21]||0),items}});
      }
      if(request.method==='GET'&&url.pathname==='/api/returns/durable'){
        const out=await mysqlQuery(`SELECT r.id,r.return_no,r.return_type,r.reference_id,r.return_date,r.reason,r.return_amount,r.revised_amount,COALESCE(i.invoice_no,p.order_no,''),COALESCE(c.name,s.name,'') FROM returns r LEFT JOIN invoices i ON i.id=r.reference_id AND i.shop_id=r.shop_id LEFT JOIN customers c ON c.id=i.customer_id AND c.shop_id=r.shop_id LEFT JOIN purchases p ON p.id=r.reference_id AND p.shop_id=r.shop_id LEFT JOIN suppliers s ON s.shop_id=p.shop_id AND (s.id=p.supplier_id OR CAST(s.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) OR (CAST(p.supplier_id AS UNSIGNED)>0 AND RIGHT(CAST(s.supplier_id AS CHAR),6)=LPAD(CAST(p.supplier_id AS UNSIGNED),6,'0'))) WHERE r.shop_id=${sid} ORDER BY r.return_date DESC,r.id DESC LIMIT 5000`);
        const rows=out?out.split(/\r?\n/).filter(Boolean):[];
        const records=[];
        for(const line of rows){const a=line.split('\t');const id=Number(a[0]||0);const itemsOut=await mysqlQuery(`SELECT medicine_id,medicine_name,batch_no,quantity,rate,amount FROM return_items WHERE return_id=${id} ORDER BY id`);const items=itemsOut?itemsOut.split(/\r?\n/).filter(Boolean).map(v=>{const x=v.split('\t');return {id:Number(x[0]||0),medicineId:Number(x[0]||0),name:x[1]||'',batch:x[2]||'',qty:Number(x[3]||0),price:Number(x[4]||0),amount:Number(x[5]||0)}}):[];records.push({id,returnNo:a[1]||'',type:String(a[2]||'').toLowerCase()==='sale'?'sale':'purchase',referenceId:Number(a[3]||0),reference:a[8]||'',party:a[9]||'',customer:String(a[2]||'').toLowerCase()==='sale'?(a[9]||''):'',supplier:String(a[2]||'').toLowerCase()==='purchase'?(a[9]||''):'',date:a[4]||'',reason:a[5]||'',amount:Number(a[6]||0),revisedAmount:Number(a[7]||0),items})}
        return send(response,200,{records});
      }
      if(request.method==='GET'&&url.pathname==='/api/inventory/expiry'){const out=await mysqlQuery(`SELECT m.id,m.name,b.batch_no,b.mfg_date,b.expiry_date,b.quantity,b.mrp,COALESCE(s.name,'') FROM medicine_batches b JOIN medicines m ON m.id=b.medicine_id LEFT JOIN suppliers s ON s.id=b.supplier_id AND s.shop_id=b.shop_id WHERE b.shop_id=${sid} AND m.shop_id=${sid} AND b.quantity>0 AND b.expiry_date IS NOT NULL ORDER BY b.expiry_date`);const records=out?out.split(/\r?\n/).filter(Boolean).map(r=>{const a=r.split('\t'),days=Math.ceil((new Date(`${a[4]}T00:00:00`)-new Date(`${today}T00:00:00`))/86400000);return {medicineId:Number(a[0]),medicineName:a[1],batchNo:a[2],mfgDate:a[3],expiryDate:a[4],daysRemaining:days,quantity:Number(a[5]),mrp:Number(a[6]),supplier:a[7],status:days<0?'Expired':days<=30?'Near Expiry':'Normal'}}):[];return send(response,200,{records})}
      if(request.method==='POST'&&url.pathname==='/api/inventory/damage'){
        const b=await readJson(request),mid=Number(b.medicineId),bid=Number(b.batchId),qty=Number(b.quantity),reason=String(b.reason||'').trim();if(!mid||!bid||!Number.isFinite(qty)||qty<=0||!reason)return send(response,400,{error:'Valid damage details are required.'});const available=await mysqlQuery(`SELECT quantity FROM medicine_batches WHERE id=${bid} AND medicine_id=${mid} AND shop_id=${sid} LIMIT 1`);if(available==='')return send(response,404,{error:'Batch not found.'});if(qty>Number(available))return send(response,400,{error:'Damaged quantity exceeds available stock.'});const next=Number(available)-qty;const damageDate=b.date&&/^\d{4}-\d{2}-\d{2}$/.test(String(b.date))?sqlLiteral(b.date):'CURDATE()';const created=await mysqlQuery(`START TRANSACTION; UPDATE medicine_batches SET quantity=${next} WHERE id=${bid} AND shop_id=${sid}; UPDATE medicines m JOIN (SELECT medicine_id,SUM(quantity) q FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} GROUP BY medicine_id) x ON x.medicine_id=m.id SET m.quantity=x.q WHERE m.id=${mid} AND m.shop_id=${sid}; INSERT INTO damage_stock (shop_id,medicine_id,batch_id,quantity,reason,damage_date,notes,created_by) VALUES (${sid},${mid},${bid},${qty},${sqlLiteral(reason)},${damageDate},${sqlLiteral(b.notes||'')},${uid}); INSERT INTO stock_movements (shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,reference_id,notes,created_by) VALUES (${sid},${mid},${bid},'DAMAGE',0,${qty},${next},'DAMAGE',LAST_INSERT_ID(),${sqlLiteral(b.notes||reason)},${uid}); COMMIT; SELECT LAST_INSERT_ID()`);return send(response,201,{saved:true,summary:await getSummary()});
      }
      if(request.method==='GET'&&url.pathname==='/api/inventory/damage'){const out=await mysqlQuery(`SELECT d.id,m.name,b.batch_no,d.quantity,d.reason,d.damage_date,COALESCE(u.name,'') FROM damage_stock d JOIN medicines m ON m.id=d.medicine_id JOIN medicine_batches b ON b.id=d.batch_id LEFT JOIN users u ON u.id=d.created_by WHERE d.shop_id=${sid} ORDER BY d.created_at DESC LIMIT 200`);const records=out?out.split(/\r?\n/).filter(Boolean).map(r=>{const a=r.split('\t');return {id:Number(a[0]),medicineName:a[1],batchNo:a[2],quantity:Number(a[3]),reason:a[4],date:a[5],user:a[6]}}):[];return send(response,200,{records})}
      if(request.method==='GET'&&url.pathname==='/api/inventory/stock-movements'){const out=await mysqlQuery(`SELECT sm.created_at,m.name,COALESCE(b.batch_no,''),sm.movement_type,sm.quantity_in,sm.quantity_out,sm.balance_after,COALESCE(sm.reference_type,''),COALESCE(u.name,''),COALESCE(sm.notes,'') FROM stock_movements sm JOIN medicines m ON m.id=sm.medicine_id LEFT JOIN medicine_batches b ON b.id=sm.batch_id LEFT JOIN users u ON u.id=sm.created_by WHERE sm.shop_id=${sid} ORDER BY sm.created_at DESC LIMIT 500`);const movements=out?out.split(/\r?\n/).filter(Boolean).map(r=>{const a=r.split('\t');return {createdAt:a[0],medicineName:a[1],batchNo:a[2],type:a[3],quantityIn:Number(a[4]),quantityOut:Number(a[5]),balanceAfter:Number(a[6]),reference:a[7],user:a[8],notes:a[9]}}):[];return send(response,200,{movements})}
      return send(response,404,{error:'Inventory endpoint not found.'});
    }

    async function restoreAuthoritativeTrashRow(sid,row){
      const snap=row.snapshot||{};
      if(row.entityType==='MEDICINE'){
        const m=snap.medicine||{},mid=Number(m.id||row.entityId);if(!mid)throw new Error('Invalid medicine snapshot.');
        const exists=await mysqlQuery(`SELECT id FROM medicines WHERE id=${mid} AND shop_id=${sid} LIMIT 1`);
        if(!exists){
          await mysqlQuery(`INSERT INTO medicines (id,shop_id,category_id,name,unit,packaging_size,packaging_unit,quantity,reorder_level,purchase_rate,mrp,selling_rate,gst_percent,active,generic_name,brand_name,medicine_code,medicine_type,strength,manufacturer,barcode,hsn_code,prescription_required,storage_condition,default_supplier_id,description) VALUES (${mid},${sid},${m.categoryId?Number(m.categoryId):'NULL'},${sqlLiteral(m.name||'Medicine')},${sqlLiteral(m.unit||'Tablet')},${sqlLiteral(m.packagingSize||'')},${sqlLiteral(m.packagingUnit||m.unit||'')},0,${num(m.reorderLevel)},${num(m.purchaseRate)},${num(m.mrp)},${num(m.sellingRate)},${num(m.gstPercent)},1,${sqlLiteral(m.genericName||'')},${sqlLiteral(m.brandName||'')},${sqlLiteral(m.medicineCode||'')},${sqlLiteral(m.medicineType||'')},${sqlLiteral(m.strength||'')},${sqlLiteral(m.manufacturer||'')},${sqlLiteral(m.barcode||'')},${sqlLiteral(m.hsnCode||'')},${Number(m.prescriptionRequired)?1:0},${sqlLiteral(m.storageCondition||'')},${m.defaultSupplierId?Number(m.defaultSupplierId):'NULL'},${sqlLiteral(m.description||'')})`);
        }
        for(const b of Array.isArray(snap.batches)?snap.batches:[]){
          const bid=Number(b.id);if(!bid)continue;
          const existsB=await mysqlQuery(`SELECT id FROM medicine_batches WHERE id=${bid} AND shop_id=${sid} LIMIT 1`);
          const common=`batch_no=${sqlLiteral(b.batchNo||'')},mfg_date=${b.mfgDate?sqlLiteral(b.mfgDate):'NULL'},expiry_date=${b.expiryDate?sqlLiteral(b.expiryDate):'NULL'},purchase_rate=${num(b.purchaseRate)},mrp=${num(b.mrp)},selling_rate=${num(b.sellingRate)},gst_percent=${num(b.gstPercent)},quantity=${num(b.quantity)},supplier_id=${b.supplierId?Number(b.supplierId):'NULL'},purchase_id=${b.purchaseId?Number(b.purchaseId):'NULL'}`;
          if(existsB)await mysqlQuery(`UPDATE medicine_batches SET ${common} WHERE id=${bid} AND shop_id=${sid}`);
          else await mysqlQuery(`INSERT INTO medicine_batches (id,shop_id,medicine_id,batch_no,mfg_date,expiry_date,purchase_rate,mrp,selling_rate,gst_percent,quantity,supplier_id,purchase_id) VALUES (${bid},${sid},${mid},${sqlLiteral(b.batchNo||'')},${b.mfgDate?sqlLiteral(b.mfgDate):'NULL'},${b.expiryDate?sqlLiteral(b.expiryDate):'NULL'},${num(b.purchaseRate)},${num(b.mrp)},${num(b.sellingRate)},${num(b.gstPercent)},${num(b.quantity)},${b.supplierId?Number(b.supplierId):'NULL'},${b.purchaseId?Number(b.purchaseId):'NULL'})`);
        }
        for(const l of Array.isArray(snap.locations)?snap.locations:[]){
          if(!l.batchId||!l.locationId)continue;
          await mysqlQuery(`INSERT INTO medicine_batch_locations (id,shop_id,medicine_id,batch_id,location_id,quantity) VALUES (${Number(l.id)},${sid},${mid},${Number(l.batchId)},${Number(l.locationId)},${num(l.quantity)}) ON DUPLICATE KEY UPDATE quantity=VALUES(quantity)`);
        }
        await refreshMedicineTotal(sid,mid);
        return;
      }
      if(row.entityType==='CUSTOMER'||row.entityType==='SUPPLIER'){
        const r=snap.record||{};if(!r.id)throw new Error('Invalid catalogue snapshot.');
        if(row.entityType==='CUSTOMER'){
          const exists=await mysqlQuery(`SELECT id FROM customers WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`);
          if(!exists)await mysqlQuery(`INSERT INTO customers (id,shop_id,customer_id,name,customer_type,mobile,email,address,city,state,pin,doctor,prescription) VALUES (${Number(r.id)},${sid},${sqlLiteral(r.customerId||'')},${sqlLiteral(r.name||row.title)},${sqlLiteral(r.customerType||'Retail')},${sqlLiteral(r.mobile||'')},${sqlLiteral(r.email||'')},${sqlLiteral(r.address||'')},${sqlLiteral(r.city||'')},${sqlLiteral(r.state||'')},${sqlLiteral(r.pin||'')},${sqlLiteral(r.doctor||'')},${sqlLiteral(r.prescription||'')})`);
          const ids=(snap.relations?.invoiceIds||[]).map(Number).filter(Boolean);if(ids.length)await mysqlQuery(`UPDATE invoices SET customer_id=${Number(r.id)} WHERE shop_id=${sid} AND id IN (${ids.join(',')})`);
        }else{
          const exists=await mysqlQuery(`SELECT id FROM suppliers WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`);
          if(!exists)await mysqlQuery(`INSERT INTO suppliers (id,shop_id,supplier_id,name,mobile,email,address,city,state,pin,gstin,supplier_invoice,payment_mode) VALUES (${Number(r.id)},${sid},${sqlLiteral(r.supplierId||'')},${sqlLiteral(r.name||row.title)},${sqlLiteral(r.mobile||'')},${sqlLiteral(r.email||'')},${sqlLiteral(r.address||'')},${sqlLiteral(r.city||'')},${sqlLiteral(r.state||'')},${sqlLiteral(r.pin||'')},${sqlLiteral(r.gstin||'')},${sqlLiteral(r.supplierInvoice||'')},${sqlLiteral(r.paymentMode||'')})`);
          const pids=(snap.relations?.purchaseIds||[]).map(Number).filter(Boolean);if(pids.length)await mysqlQuery(`UPDATE purchases SET supplier_id=${Number(r.id)} WHERE shop_id=${sid} AND id IN (${pids.join(',')})`);
          const bids=(snap.relations?.batchIds||[]).map(Number).filter(Boolean);if(bids.length)await mysqlQuery(`UPDATE medicine_batches SET supplier_id=${Number(r.id)} WHERE shop_id=${sid} AND id IN (${bids.join(',')})`);
        }
        return;
      }
      if(row.entityType==='EXPENSE'||row.entityType==='INCOME'){
        let parsedSnapshot=snap;
        if(typeof parsedSnapshot==='string'){
          try{parsedSnapshot=JSON.parse(parsedSnapshot)}catch{parsedSnapshot=null}
        }
        if(!parsedSnapshot||typeof parsedSnapshot!=='object')parsedSnapshot={};
        let r=(parsedSnapshot.record&&typeof parsedSnapshot.record==='object')?parsedSnapshot.record:{};
        let settlements=Array.isArray(parsedSnapshot.settlements)?parsedSnapshot.settlements:[];
        if(!r.id){
          // Read the JSON column directly through mysql2 instead of the
          // tab-delimited mysqlQuery transport. JSON snapshots can be returned
          // as strings or objects depending on the MySQL/mysql2 type mapping;
          // the direct reader handles both forms without losing the snapshot.
          const authoritativeSnapshot=await readFinanceTrashSnapshot(sid,row.id);
          if(authoritativeSnapshot&&typeof authoritativeSnapshot==='object'){
            r=authoritativeSnapshot.record&&typeof authoritativeSnapshot.record==='object'?authoritativeSnapshot.record:{};
            settlements=Array.isArray(authoritativeSnapshot.settlements)?authoritativeSnapshot.settlements:[];
          }
        }
        if(!r.id)throw new Error('Invalid finance snapshot.');
        if(!(await mysqlQuery(`SELECT id FROM expenses_income WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`)))await mysqlQuery(`INSERT INTO expenses_income (id,shop_id,entry_type,title,amount,entry_date,notes,category,payment_mode,reference_no,party_name,party_type,party_id,attachment_url) VALUES (${Number(r.id)},${sid},${sqlLiteral(r.entryType||row.entityType)},${sqlLiteral(r.title||row.title)},${num(r.amount)},${sqlLiteral(r.entryDate||new Date().toISOString().slice(0,10))},${sqlLiteral(r.notes||'')},${sqlLiteral(r.category||'')},${sqlLiteral(r.paymentMode||'')},${sqlLiteral(r.referenceNo||'')},${sqlLiteral(r.partyName||'')},${r.partyType?sqlLiteral(r.partyType):'NULL'},${r.partyId?Number(r.partyId):'NULL'},${r.attachmentUrl?sqlLiteral(r.attachmentUrl):'NULL'})`);
        // Finance Trash deletes the live settlement rows via the foreign key.
        // Recreate the authoritative settlement ledger from the snapshot so
        // settled/outstanding amounts survive a Trash -> Restore cycle.
        for(const fs of settlements){
          const fid=Number(fs.id||0);
          if(!fid)continue;
          const existsFs=await mysqlQuery(`SELECT id FROM finance_settlements WHERE id=${fid} AND shop_id=${sid} LIMIT 1`);
          if(!existsFs)await mysqlQuery(`INSERT INTO finance_settlements (id,shop_id,finance_id,amount,payment_mode,settled_at,reference_no,notes) VALUES (${fid},${sid},${Number(r.id)},${Number(fs.amount||0)},${sqlLiteral(fs.paymentMode||'CASH')},${fs.settledAt?sqlLiteral(fs.settledAt):'NOW()'},${sqlLiteral(fs.referenceNo||'')},${sqlLiteral(fs.notes||'')})`);
        }
        return;
      }
      if(row.entityType==='INVOICE'){
        const r=snap.record||{};if(!r.id)throw new Error('Invalid invoice snapshot.');
        if(!(await mysqlQuery(`SELECT id FROM invoices WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`)))await mysqlQuery(`INSERT INTO invoices (id,shop_id,customer_id,invoice_no,invoice_date,payment_mode,payment_status,subtotal,discount_amount,subtotal_discount_percent,subtotal_discount_amount,cgst_amount,sgst_amount,igst_amount,round_off,grand_total,paid_amount,balance_amount,prescription_no,doctor_name,status) VALUES (${Number(r.id)},${sid},${r.customerId?Number(r.customerId):'NULL'},${sqlLiteral(r.invoiceNo||row.title)},${sqlLiteral(r.invoiceDate||new Date().toISOString().slice(0,19).replace('T',' '))},${sqlLiteral(r.paymentMode||'Cash')},${sqlLiteral(r.paymentStatus||'PAID')},${num(r.subtotal)},${num(r.discountAmount)},${num(r.subtotalDiscountPercent)},${num(r.subtotalDiscountAmount)},${num(r.cgstAmount)},${num(r.sgstAmount)},${num(r.igstAmount)},${num(r.roundOff)},${num(r.grandTotal)},${num(r.paidAmount)},${num(r.balanceAmount)},${sqlLiteral(r.prescriptionNo||'')},${sqlLiteral(r.doctorName||'')},${sqlLiteral(r.status||'COMPLETED')})`);
        for(const payment of snap.payments||[]){
          const pid=Number(payment.id||0);if(!pid)continue;
          if(!(await mysqlQuery(`SELECT id FROM payment_transactions WHERE id=${pid} AND shop_id=${sid} LIMIT 1`))){
            await mysqlQuery(`INSERT INTO payment_transactions (id,shop_id,invoice_id,purchase_id,transaction_type,payment_mode,amount,payment_status,provider_reference,paid_at,notes) VALUES (${pid},${sid},${payment.invoiceId?Number(payment.invoiceId):Number(r.id)},${payment.purchaseId?Number(payment.purchaseId):'NULL'},${sqlLiteral(payment.transactionType||'DUE_PAYMENT')},${sqlLiteral(payment.paymentMode||'CASH')},${num(payment.amount)},${sqlLiteral(payment.paymentStatus||'PAID')},${sqlLiteral(payment.providerReference||'')},${payment.paidAt?sqlLiteral(payment.paidAt):'NOW()'},${sqlLiteral(payment.notes||'')})`);
          }
        }
        for(const i of snap.items||[]){if(!(await mysqlQuery(`SELECT id FROM invoice_items WHERE id=${Number(i.id||0)} LIMIT 1`)))await mysqlQuery(`INSERT INTO invoice_items (id,invoice_id,medicine_id,medicine_name,batch_no,expiry_date,quantity,unit,mrp,rate,discount_percent,gst_percent,amount) VALUES (${Number(i.id)},${Number(r.id)},${i.medicineId?Number(i.medicineId):'NULL'},${sqlLiteral(i.medicineName||'')},${sqlLiteral(i.batchNo||'')},${i.expiryDate?sqlLiteral(i.expiryDate):'NULL'},${num(i.quantity)},${sqlLiteral(i.unit||'')},${num(i.mrp)},${num(i.rate)},${num(i.discountPercent)},${num(i.gstPercent)},${num(i.amount)})`)}
        await applyRestoreEffects(sid,snap.stockEffects||[]);return;
      }
      if(row.entityType==='PURCHASE'){
        const r=snap.record||{};if(!r.id)throw new Error('Invalid purchase snapshot.');
        if(!(await mysqlQuery(`SELECT id FROM purchases WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`)))await mysqlQuery(`INSERT INTO purchases (id,shop_id,supplier_id,order_no,supplier_invoice_no,purchase_date,payment_mode,total_amount,paid_amount,item_discount_amount,subtotal_discount_percent,subtotal_discount_amount,gst_amount,round_off,status) VALUES (${Number(r.id)},${sid},${r.supplierId?Number(r.supplierId):'NULL'},${sqlLiteral(r.orderNo||row.title)},${sqlLiteral(r.supplierInvoiceNo||'')},${sqlLiteral(r.purchaseDate||new Date().toISOString().slice(0,10))},${sqlLiteral(r.paymentMode||'Cash')},${num(r.totalAmount)},${num(r.paidAmount)},${num(r.itemDiscountAmount)},${num(r.subtotalDiscountPercent)},${num(r.subtotalDiscountAmount)},${num(r.gstAmount)},${sqlLiteral(r.status||'RECEIVED')})`);
        for(const i of snap.items||[]){if(!(await mysqlQuery(`SELECT id FROM purchase_items WHERE id=${Number(i.id||0)} LIMIT 1`)))await mysqlQuery(`INSERT INTO purchase_items (id,purchase_id,medicine_id,medicine_name,batch_no,expiry_date,quantity,unit,purchase_rate,selling_rate,mrp,discount_received_percent,discount_received_amount,amount) VALUES (${Number(i.id)},${Number(r.id)},${i.medicineId?Number(i.medicineId):'NULL'},${sqlLiteral(i.medicineName||'')},${sqlLiteral(i.batchNo||'')},${i.expiryDate?sqlLiteral(i.expiryDate):'NULL'},${num(i.quantity)},${sqlLiteral(i.unit||'')},${num(i.purchaseRate)},${num(i.sellingRate)},${num(i.mrp)},${num(i.discountReceivedPercent)},${num(i.discountReceivedAmount)},${num(i.amount)})`)}
        await applyRestoreEffects(sid,snap.stockEffects||[]);return;
      }
      if(row.entityType==='RETURN'){
        const r=snap.record||{};if(!r.id)throw new Error('Invalid return snapshot.');const type=String(r.returnType||'SALE').toUpperCase();
        if(!(await mysqlQuery(`SELECT id FROM returns WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`)))await mysqlQuery(`INSERT INTO returns (id,shop_id,return_no,return_type,reference_id,return_date,reason,return_amount,revised_amount) VALUES (${Number(r.id)},${sid},${sqlLiteral(r.returnNo||row.title)},${sqlLiteral(type)},${num(r.referenceId)},${sqlLiteral(r.returnDate||new Date().toISOString().slice(0,19).replace('T',' '))},${sqlLiteral(r.reason||'')},${num(r.returnAmount)},${num(r.revisedAmount)})`);
        for(const i of snap.items||[]){if(!(await mysqlQuery(`SELECT id FROM return_items WHERE id=${Number(i.id||0)} LIMIT 1`)))await mysqlQuery(`INSERT INTO return_items (id,return_id,medicine_id,medicine_name,batch_no,quantity,rate,amount) VALUES (${Number(i.id)},${Number(r.id)},${i.medicineId?Number(i.medicineId):'NULL'},${sqlLiteral(i.medicineName||'')},${sqlLiteral(i.batchNo||'')},${num(i.quantity)},${num(i.rate)},${num(i.amount)})`)}
        await applyRestoreEffects(sid,snap.stockEffects||[]);return;
      }
      if(row.entityType==='PAYMENT'){
        const r=snap.record||{};if(r.id&&!(await mysqlQuery(`SELECT id FROM payment_transactions WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`)))await mysqlQuery(`INSERT INTO payment_transactions (id,shop_id,invoice_id,purchase_id,transaction_type,payment_mode,amount,payment_status,provider_reference,paid_at,notes) VALUES (${Number(r.id)},${sid},${r.invoiceId?Number(r.invoiceId):'NULL'},${r.purchaseId?Number(r.purchaseId):'NULL'},${sqlLiteral(r.transactionType||'DUE_PAYMENT')},${sqlLiteral(r.paymentMode||'CASH')},${num(r.amount)},${sqlLiteral(r.paymentStatus||'PAID')},${sqlLiteral(r.providerReference||'')},${r.paidAt?sqlLiteral(r.paidAt):'NOW()'},${sqlLiteral(r.notes||'')})`);return;
      }
      throw new Error(`Unsupported Trash record type: ${row.entityType}`);
    }
    if(overrideShop && request.method==='POST' && (url.pathname==='/api/trash/restore'||url.pathname==='/api/trash/restore-selected'||url.pathname==='/api/trash/restore-all')){
      await ensureInventorySchema();await ensureExtendedSchema();const sid=overrideShop;const body=await readJson(request);const ids=url.pathname.endsWith('all')?null:(Array.isArray(body.ids)?body.ids.map(Number).filter(Number.isSafeInteger):[Number(body.id)].filter(Number.isSafeInteger));const where=ids?` AND id IN (${ids.length?ids.join(','):0})`:'';
      const out=await mysqlQuery(`SELECT id,entity_type,entity_id,display_name,record_snapshot FROM deleted_records WHERE shop_id=${sid} AND restored_at IS NULL AND permanently_deleted_at IS NULL AND (expires_at IS NULL OR expires_at>NOW())${where} ORDER BY deleted_at ASC,id ASC`);
      const rows=parseLines(out).map(line=>{const a=line.split('\t');let snapshot=null;try{snapshot=JSON.parse(a[4]||'null')}catch{}return {id:Number(a[0]),entityType:a[1],entityId:a[2]?Number(a[2]):null,title:a[3],snapshot}});if(!rows.length)return send(response,404,{error:'No restorable Trash records found.'});
      const priority={MEDICINE:1,PURCHASE:2,INVOICE:3,RETURN:4,EXPENSE:5,INCOME:5};rows.sort((a,b)=>(priority[a.entityType]||99)-(priority[b.entityType]||99));
      try{await mysqlQuery('START TRANSACTION');for(const row of rows){await restoreAuthoritativeTrashRow(sid,row);await mysqlQuery(`UPDATE deleted_records SET restored_at=NOW() WHERE id=${row.id} AND shop_id=${sid}`)}await mysqlQuery('COMMIT');return send(response,200,{restored:true,count:rows.length,summary:await inventorySummaryForShop(sid)})}catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,500,{error:e.message||'Restore failed. No records were restored.'})}
    }
    if(url.pathname.startsWith('/api/trash')){
      await ensureInventorySchema();
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      const sid=Number(identity.shopId),uid=Number(identity.userId);
      /* Trash retention is exactly 30 days. Expired, still-unrestored records are
         permanently removed the next time Trash is accessed. */
      await mysqlQuery(`DELETE FROM deleted_records WHERE shop_id=${sid} AND expires_at IS NOT NULL AND expires_at<=NOW() AND restored_at IS NULL AND permanently_deleted_at IS NULL`);
      const parseRow=(line)=>{const a=line.split('\t');let snapshot=null;try{snapshot=JSON.parse(a[5]||'null')}catch{}return {id:Number(a[0]),entityType:a[1],entityId:a[2]?Number(a[2]):null,title:a[3],snapshot,deletedAt:a[4],expiresAt:a[5],deletedFrom:a[6]||a[7]||'',originalLocation:a[7]||a[6]||'',deletionBatchId:a[8]||null}};
      const getRows=async(where='')=>{const out=await mysqlQuery(`SELECT id,entity_type,entity_id,display_name,deleted_at,record_snapshot,expires_at,deleted_from,original_location,deletion_batch_id,deleted_by FROM deleted_records WHERE shop_id=${sid} AND restored_at IS NULL AND permanently_deleted_at IS NULL AND (expires_at IS NULL OR expires_at>NOW()) ${where} ORDER BY deleted_at DESC,id DESC`);return out?out.split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');let snapshot=null;try{snapshot=JSON.parse(a[5]||'null')}catch{}return {id:Number(a[0]),entityType:a[1],entityId:a[2]?Number(a[2]):null,title:a[3],deletedAt:a[4],snapshot,expiresAt:a[6],deletedFrom:a[7]||a[8]||'',originalLocation:a[8]||a[7]||'',deletionBatchId:a[9]||null,deletedBy:a[10]||null}}):[]};
      /* Legacy browser Trash migration. Older releases stored deleted records only in
         localStorage. Import those records into the authoritative database Trash once,
         preserving their original deletion/expiry dates and using a stable legacy key
         to prevent duplicates. */
      if(request.method==='POST'&&url.pathname==='/api/trash/import-legacy'){
        const body=await readJson(request),records=Array.isArray(body.records)?body.records.slice(0,2000):[];
        const allowed=new Set(['MEDICINE','CUSTOMER','SUPPLIER','INVOICE','PURCHASE','RETURN','EXPENSE','INCOME','DOCUMENT','PAYMENT','STOCK_MOVEMENT','STOCK_TRANSFER','DAMAGE']);
        let imported=0,skipped=0,expired=0;const acceptedLegacyKeys=[];
        for(let i=0;i<records.length;i++){
          const r=records[i]||{},type=String(r.entityType||r.type||'').trim().toUpperCase().replace(/[- ]+/g,'_');
          const map={INVOICE:'INVOICE',BILL:'INVOICE',PURCHASE:'PURCHASE',PURCHASE_ORDER:'PURCHASE',PURCHASEORDER:'PURCHASE',RETURN:'RETURN',RETURN_INVOICE:'RETURN',SALES_RETURN:'RETURN',PURCHASE_RETURN:'RETURN',EXPENSE:'EXPENSE',INCOME:'INCOME',MEDICINE:'MEDICINE',INVENTORY:'MEDICINE',INVENTORY_MEDICINE:'MEDICINE',CUSTOMER:'CUSTOMER',SUPPLIER:'SUPPLIER',DOCUMENT:'DOCUMENT',PAYMENT:'PAYMENT',STOCK_MOVEMENT:'STOCK_MOVEMENT',STOCK_TRANSFER:'STOCK_TRANSFER',DAMAGE:'DAMAGE'};
          const entityType=map[type]||'';if(!allowed.has(entityType)){skipped++;continue}
          let deletedMs=Number(r.deletedAt||0);if(!Number.isFinite(deletedMs)||deletedMs<=0){const parsed=Date.parse(String(r.deletedAt||''));deletedMs=Number.isFinite(parsed)?parsed:Date.now()}
          let expiresMs=Number(r.expiresAt||0);if(!Number.isFinite(expiresMs)||expiresMs<=0){const parsed=Date.parse(String(r.expiresAt||''));expiresMs=Number.isFinite(parsed)?parsed:deletedMs+30*86400000}
          const legacyKey=`LEGACY-LOCAL-${String(r.id||`${deletedMs}-${i}`)}`.slice(0,80);
          if(expiresMs<=Date.now()){expired++;acceptedLegacyKeys.push(legacyKey);continue}
          const exists=await mysqlQuery(`SELECT id FROM deleted_records WHERE shop_id=${sid} AND deletion_batch_id=${sqlLiteral(legacyKey)} LIMIT 1`);if(exists){skipped++;acceptedLegacyKeys.push(legacyKey);continue}
          const snapshot=r.snapshot&&typeof r.snapshot==='object'?r.snapshot:(r.record&&typeof r.record==='object'?{record:r.record}:{});
          const rawId=r.entityId??r.deletedId??snapshot?.medicine?.id??snapshot?.record?.id??snapshot?.record?.invoiceId??snapshot?.record?.purchaseId??null;
          const entityId=Number.isSafeInteger(Number(rawId))&&Number(rawId)>0?Number(rawId):null;
          const title=String(r.title||r.name||r.invoice||r.orderNo||r.returnNo||snapshot?.record?.title||snapshot?.record?.invoiceNo||snapshot?.record?.orderNo||snapshot?.medicine?.name||entityType).slice(0,255);
          const deletedAt=new Date(deletedMs).toISOString().slice(0,19).replace('T',' ');
          const expiresAt=new Date(expiresMs).toISOString().slice(0,19).replace('T',' ');
          const location={MEDICINE:'Inventory → Medicine List',INVOICE:'Sales',PURCHASE:'Purchase',RETURN:'Sales / Purchase Return',EXPENSE:'Expenses & Income',INCOME:'Expenses & Income',CUSTOMER:'Customers',SUPPLIER:'Suppliers',DOCUMENT:'Documents',PAYMENT:'Payments',STOCK_MOVEMENT:'Inventory → Stock Movement',STOCK_TRANSFER:'Inventory → Stock Transfer',DAMAGE:'Inventory → Damage Stock'}[entityType]||'System';
          await mysqlQuery(`INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,deleted_by,deleted_at,expires_at,deleted_from,original_location,deletion_batch_id) VALUES (${sid},${sqlLiteral(entityType)},${entityId===null?'NULL':entityId},${sqlLiteral(title)},${sqlLiteral(JSON.stringify(snapshot))},${uid},${sqlLiteral(deletedAt)},${sqlLiteral(expiresAt)},${sqlLiteral(location)},${sqlLiteral(location)},${sqlLiteral(legacyKey)})`);
          imported++;acceptedLegacyKeys.push(legacyKey);
        }
        return send(response,200,{imported,skipped,expired,acceptedLegacyKeys});
      }
      if(request.method==='GET'&&url.pathname==='/api/trash'){const q=String(url.searchParams.get('search')||'').trim();const where=q?` AND (display_name LIKE ${sqlLiteral('%'+q+'%')} OR entity_type LIKE ${sqlLiteral('%'+q+'%')} OR COALESCE(deleted_from,'') LIKE ${sqlLiteral('%'+q+'%')} OR COALESCE(original_location,'') LIKE ${sqlLiteral('%'+q+'%')} OR CAST(record_snapshot AS CHAR) LIKE ${sqlLiteral('%'+q+'%')})`:'';return send(response,200,{records:await getRows(where)});}
      const restoreOne=async(row)=>{
        const snap=row.snapshot||{};
        if(row.entityType==='MEDICINE'){
          const m=snap.medicine||{},mid=Number(m.id||row.entityId);if(!mid)throw new Error('Invalid medicine snapshot.');
          const existing=await mysqlQuery(`SELECT id FROM medicines WHERE id=${mid} AND shop_id=${sid} LIMIT 1`);if(existing){await mysqlQuery(`UPDATE medicines SET category_id=${m.categoryId?Number(m.categoryId):'NULL'},name=${sqlLiteral(m.name||'Medicine')},unit=${sqlLiteral(m.unit||'Tablet')},packaging_size=${sqlLiteral(m.packagingSize||'')},packaging_unit=${sqlLiteral(m.packagingUnit||m.unit||'')},reorder_level=${Number(m.reorderLevel||0)},purchase_rate=${Number(m.purchaseRate||0)},mrp=${Number(m.mrp||0)},selling_rate=${Number(m.sellingRate||0)},gst_percent=${Number(m.gstPercent||0)},active=${Number(m.active)?1:0},generic_name=${sqlLiteral(m.genericName||'')},brand_name=${sqlLiteral(m.brandName||'')},medicine_code=${sqlLiteral(m.medicineCode||'')},medicine_type=${sqlLiteral(m.medicineType||'')},strength=${sqlLiteral(m.strength||'')},manufacturer=${sqlLiteral(m.manufacturer||'')},barcode=${sqlLiteral(m.barcode||'')},hsn_code=${sqlLiteral(m.hsnCode||'')},prescription_required=${Number(m.prescriptionRequired)?1:0},storage_condition=${sqlLiteral(m.storageCondition||'')},default_supplier_id=${m.defaultSupplierId?Number(m.defaultSupplierId):'NULL'},description=${sqlLiteral(m.description||'')} WHERE id=${mid} AND shop_id=${sid}`)}else{await mysqlQuery(`INSERT INTO medicines (id,shop_id,category_id,name,unit,packaging_size,packaging_unit,quantity,reorder_level,purchase_rate,mrp,selling_rate,gst_percent,active,generic_name,brand_name,medicine_code,medicine_type,strength,manufacturer,barcode,hsn_code,prescription_required,storage_condition,default_supplier_id,description) VALUES (${mid},${sid},${m.categoryId?Number(m.categoryId):'NULL'},${sqlLiteral(m.name||'Medicine')},${sqlLiteral(m.unit||'Tablet')},${sqlLiteral(m.packagingSize||'')},${sqlLiteral(m.packagingUnit||m.unit||'')},0,${Number(m.reorderLevel||0)},${Number(m.purchaseRate||0)},${Number(m.mrp||0)},${Number(m.sellingRate||0)},${Number(m.gstPercent||0)},1,${sqlLiteral(m.genericName||'')},${sqlLiteral(m.brandName||'')},${sqlLiteral(m.medicineCode||'')},${sqlLiteral(m.medicineType||'')},${sqlLiteral(m.strength||'')},${sqlLiteral(m.manufacturer||'')},${sqlLiteral(m.barcode||'')},${sqlLiteral(m.hsnCode||'')},${Number(m.prescriptionRequired)?1:0},${sqlLiteral(m.storageCondition||'')},${m.defaultSupplierId?Number(m.defaultSupplierId):'NULL'},${sqlLiteral(m.description||'')})`)}
          const batches=Array.isArray(snap.batches)?snap.batches:[];for(const b of batches){const bid=Number(b.id);if(!bid)continue;const existsBatch=await mysqlQuery(`SELECT id FROM medicine_batches WHERE id=${bid} AND shop_id=${sid} LIMIT 1`);if(existsBatch)await mysqlQuery(`UPDATE medicine_batches SET batch_no=${sqlLiteral(b.batchNo||'')},mfg_date=${b.mfgDate?sqlLiteral(b.mfgDate):'NULL'},expiry_date=${b.expiryDate?sqlLiteral(b.expiryDate):'NULL'},purchase_rate=${Number(b.purchaseRate||0)},mrp=${Number(b.mrp||0)},selling_rate=${Number(b.sellingRate||0)},gst_percent=${Number(b.gstPercent||0)},quantity=${Number(b.quantity||0)},supplier_id=${b.supplierId?Number(b.supplierId):'NULL'},purchase_id=${b.purchaseId?Number(b.purchaseId):'NULL'} WHERE id=${bid} AND shop_id=${sid}`);else await mysqlQuery(`INSERT INTO medicine_batches (id,shop_id,medicine_id,batch_no,mfg_date,expiry_date,purchase_rate,mrp,selling_rate,gst_percent,quantity,supplier_id,purchase_id) VALUES (${bid},${sid},${mid},${sqlLiteral(b.batchNo||'')},${b.mfgDate?sqlLiteral(b.mfgDate):'NULL'},${b.expiryDate?sqlLiteral(b.expiryDate):'NULL'},${Number(b.purchaseRate||0)},${Number(b.mrp||0)},${Number(b.sellingRate||0)},${Number(b.gstPercent||0)},${Number(b.quantity||0)},${b.supplierId?Number(b.supplierId):'NULL'},${b.purchaseId?Number(b.purchaseId):'NULL'})`)}
          await mysqlQuery(`UPDATE medicines SET quantity=(SELECT COALESCE(SUM(quantity),0) FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid}),active=1 WHERE id=${mid} AND shop_id=${sid}`);
        } else if(row.entityType==='INVOICE'){
          const r=snap.record||{};if(!r.id)throw new Error('Invalid invoice snapshot.');const exists=await mysqlQuery(`SELECT id FROM invoices WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`);if(!exists){await mysqlQuery(`INSERT INTO invoices (id,shop_id,customer_id,invoice_no,invoice_date,payment_mode,payment_status,subtotal,discount_amount,subtotal_discount_percent,subtotal_discount_amount,cgst_amount,sgst_amount,igst_amount,round_off,grand_total,paid_amount,balance_amount,prescription_no,doctor_name,status) VALUES (${Number(r.id)},${sid},${r.customerId?Number(r.customerId):'NULL'},${sqlLiteral(r.invoiceNo||row.title)},${sqlLiteral(r.invoiceDate||new Date().toISOString().slice(0,19).replace('T',' '))},${sqlLiteral(r.paymentMode||'Cash')},${sqlLiteral(r.paymentStatus||'PAID')},${Number(r.subtotal||0)},${Number(r.discountAmount||0)},${Number(r.subtotalDiscountPercent||0)},${Number(r.subtotalDiscountAmount||0)},${Number(r.cgstAmount||0)},${Number(r.sgstAmount||0)},${Number(r.igstAmount||0)},${Number(r.roundOff||0)},${Number(r.grandTotal||0)},${Number(r.paidAmount||0)},${Number(r.balanceAmount||0)},${sqlLiteral(r.prescriptionNo||'')},${sqlLiteral(r.doctorName||'')},${sqlLiteral(r.status||'COMPLETED')})`)}
          for(const i of (snap.items||[])){
            const mid=Number(i.medicineId||0),qty=Math.max(0,Number(i.quantity||0));if(mid&&qty){
              const bid=Number(await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} AND batch_no=${sqlLiteral(i.batchNo||'')} ORDER BY id DESC LIMIT 1`)||0);
              if(bid){await mysqlQuery(`UPDATE medicine_batches SET quantity=GREATEST(0,quantity-${qty}) WHERE id=${bid} AND medicine_id=${mid} AND shop_id=${sid}`);await mysqlQuery(`UPDATE medicines m JOIN (SELECT medicine_id,SUM(quantity) q FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} GROUP BY medicine_id) z ON z.medicine_id=m.id SET m.quantity=z.q,active=1 WHERE m.id=${mid} AND m.shop_id=${sid}`)}
            }
            if(!i.id)continue;const ie=await mysqlQuery(`SELECT id FROM invoice_items WHERE id=${Number(i.id)} LIMIT 1`);if(!ie)await mysqlQuery(`INSERT INTO invoice_items (id,invoice_id,medicine_id,medicine_name,batch_no,expiry_date,quantity,unit,mrp,rate,discount_percent,gst_percent,amount) VALUES (${Number(i.id)},${Number(r.id)},${i.medicineId&&await mysqlQuery(`SELECT id FROM medicines WHERE id=${Number(i.medicineId)} AND shop_id=${sid} LIMIT 1`)?Number(i.medicineId):'NULL'},${sqlLiteral(i.medicineName||'')},${sqlLiteral(i.batchNo||'')},${i.expiryDate?sqlLiteral(i.expiryDate):'NULL'},${Number(i.quantity||0)},${sqlLiteral(i.unit||'')},${Number(i.mrp||0)},${Number(i.rate||0)},${Number(i.discountPercent||0)},${Number(i.gstPercent||0)},${Number(i.amount||0)})`);
          }
        } else if(row.entityType==='PURCHASE'){
          const r=snap.record||{};if(!r.id)throw new Error('Invalid purchase snapshot.');const exists=await mysqlQuery(`SELECT id FROM purchases WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`);if(!exists){await mysqlQuery(`INSERT INTO purchases (id,shop_id,supplier_id,order_no,supplier_invoice_no,purchase_date,payment_mode,total_amount,paid_amount,item_discount_amount,subtotal_discount_percent,subtotal_discount_amount,gst_amount,round_off,status) VALUES (${Number(r.id)},${sid},${r.supplierId?Number(r.supplierId):'NULL'},${sqlLiteral(r.orderNo||row.title)},${sqlLiteral(r.supplierInvoiceNo||'')},${sqlLiteral(r.purchaseDate||new Date().toISOString().slice(0,10))},${sqlLiteral(r.paymentMode||'Cash')},${Number(r.totalAmount||0)},${Number(r.paidAmount||0)},${Number(r.itemDiscountAmount||0)},${Number(r.subtotalDiscountPercent||0)},${Number(r.subtotalDiscountAmount||0)},${Number(r.gstAmount||0)},${Number(r.roundOff||0)},${sqlLiteral(r.status||'RECEIVED')})`)}
          for(const i of (snap.items||[])){if(!i.id)continue;const ie=await mysqlQuery(`SELECT id FROM purchase_items WHERE id=${Number(i.id)} LIMIT 1`);if(!ie)await mysqlQuery(`INSERT INTO purchase_items (id,purchase_id,medicine_id,medicine_name,batch_no,expiry_date,quantity,unit,purchase_rate,selling_rate,mrp,discount_received_percent,discount_received_amount,amount) VALUES (${Number(i.id)},${Number(r.id)},${i.medicineId&&await mysqlQuery(`SELECT id FROM medicines WHERE id=${Number(i.medicineId)} AND shop_id=${sid} LIMIT 1`)?Number(i.medicineId):'NULL'},${sqlLiteral(i.medicineName||'')},${sqlLiteral(i.batchNo||'')},${i.expiryDate?sqlLiteral(i.expiryDate):'NULL'},${Number(i.quantity||0)},${sqlLiteral(i.unit||'')},${Number(i.purchaseRate||0)},${Number(i.sellingRate||0)},${Number(i.mrp||0)},${Number(i.discountReceivedPercent||0)},${Number(i.discountReceivedAmount||0)},${Number(i.amount||0)})`)}
          for(const i of (snap.items||[])){if(!i.medicineId||!i.batchNo)continue;await mysqlQuery(`UPDATE medicine_batches SET quantity=quantity+${Number(i.quantity||0)},purchase_id=${Number(r.id)} WHERE shop_id=${sid} AND medicine_id=${Number(i.medicineId)} AND batch_no=${sqlLiteral(i.batchNo)} LIMIT 1`)}
          await mysqlQuery(`UPDATE medicines m JOIN (SELECT medicine_id,SUM(quantity) q FROM medicine_batches WHERE shop_id=${sid} GROUP BY medicine_id) x ON x.medicine_id=m.id SET m.quantity=x.q WHERE m.shop_id=${sid}`);
        } else if(row.entityType==='RETURN'){
          const r=snap.record||{};if(!r.id)throw new Error('Invalid return snapshot.');const type=String(r.returnType||'SALE').toUpperCase();const exists=await mysqlQuery(`SELECT id FROM returns WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`);if(!exists){await mysqlQuery(`INSERT INTO returns (id,shop_id,return_no,return_type,reference_id,return_date,reason,return_amount,revised_amount) VALUES (${Number(r.id)},${sid},${sqlLiteral(r.returnNo||row.title)},${sqlLiteral(type)},${Number(r.referenceId||0)},${sqlLiteral(r.returnDate||new Date().toISOString().slice(0,19).replace('T',' '))},${sqlLiteral(r.reason||'')},${Number(r.returnAmount||0)},${Number(r.revisedAmount||0)})`)}
          /* The delete-to-trash operation reversed the original return's stock effect.
             Restoring must re-apply it: SALE returns add stock, PURCHASE returns remove stock. */
          for(const i of (snap.items||[])){
            const mid=Number(i.medicineId||0),qty=Math.max(0,Number(i.quantity||0));if(mid&&qty){
              const bid=Number(await mysqlQuery(`SELECT id FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} AND batch_no=${sqlLiteral(i.batchNo||'')} ORDER BY id DESC LIMIT 1`)||0);
              if(bid){
                if(type==='SALE')await mysqlQuery(`UPDATE medicine_batches SET quantity=quantity+${qty} WHERE id=${bid} AND medicine_id=${mid} AND shop_id=${sid}`);
                else await mysqlQuery(`UPDATE medicine_batches SET quantity=GREATEST(0,quantity-${qty}) WHERE id=${bid} AND medicine_id=${mid} AND shop_id=${sid}`);
                await mysqlQuery(`UPDATE medicines m JOIN (SELECT medicine_id,SUM(quantity) q FROM medicine_batches WHERE shop_id=${sid} AND medicine_id=${mid} GROUP BY medicine_id) z ON z.medicine_id=m.id SET m.quantity=z.q,active=1 WHERE m.id=${mid} AND m.shop_id=${sid}`);
              }
            }
            if(!i.id)continue;const ie=await mysqlQuery(`SELECT id FROM return_items WHERE id=${Number(i.id)} LIMIT 1`);if(!ie)await mysqlQuery(`INSERT INTO return_items (id,return_id,medicine_id,medicine_name,batch_no,quantity,rate,amount) VALUES (${Number(i.id)},${Number(r.id)},${i.medicineId&&await mysqlQuery(`SELECT id FROM medicines WHERE id=${Number(i.medicineId)} AND shop_id=${sid} LIMIT 1`)?Number(i.medicineId):'NULL'},${sqlLiteral(i.medicineName||'')},${sqlLiteral(i.batchNo||'')},${Number(i.quantity||0)},${Number(i.rate||0)},${Number(i.amount||0)})`);
          }
          const returnAmount=Number(r.returnAmount||0),referenceId=Number(r.referenceId||0);
          if(referenceId&&returnAmount>0){
            if(type==='SALE')await mysqlQuery(`UPDATE invoices SET balance_amount=GREATEST(0,balance_amount-${returnAmount}),payment_status=CASE WHEN GREATEST(0,balance_amount-${returnAmount})=0 THEN 'PAID' ELSE 'PARTIAL' END WHERE id=${referenceId} AND shop_id=${sid}`);
            else await mysqlQuery(`UPDATE purchases SET paid_amount=LEAST(total_amount,paid_amount+${returnAmount}) WHERE id=${referenceId} AND shop_id=${sid}`);
          }
        } else if(row.entityType==='CUSTOMER'||row.entityType==='SUPPLIER'){
          const r=snap.record||{}; if(!r.id)throw new Error('Invalid catalogue snapshot.');
          if(row.entityType==='CUSTOMER'){
            const exists=await mysqlQuery(`SELECT id FROM customers WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`);
            if(!exists)await mysqlQuery(`INSERT INTO customers (id,shop_id,name,mobile,address,doctor_name) VALUES (${Number(r.id)},${sid},${sqlLiteral(r.name||row.title)},${sqlLiteral(r.mobile||'')},${sqlLiteral(r.address||'')},${sqlLiteral(r.doctor||'')})`);
          }else{
            const exists=await mysqlQuery(`SELECT id FROM suppliers WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`);
            if(!exists)await mysqlQuery(`INSERT INTO suppliers (id,shop_id,name,mobile,address,gstin) VALUES (${Number(r.id)},${sid},${sqlLiteral(r.name||row.title)},${sqlLiteral(r.mobile||'')},${sqlLiteral(r.address||'')},${sqlLiteral(r.gstin||'')})`);
          }
        } else if(row.entityType==='EXPENSE'||row.entityType==='INCOME'){
          if(!r.id){
            const authoritativeSnapshot=await readFinanceTrashSnapshot(sid,row.id);
            if(authoritativeSnapshot&&typeof authoritativeSnapshot==='object'){
              r=authoritativeSnapshot.record&&typeof authoritativeSnapshot.record==='object'?authoritativeSnapshot.record:{};
              settlements=Array.isArray(authoritativeSnapshot.settlements)?authoritativeSnapshot.settlements:[];
            }
          }
          if(!r.id)throw new Error('Invalid finance snapshot.');
          if(!(await mysqlQuery(`SELECT id FROM expenses_income WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`)))await mysqlQuery(`INSERT INTO expenses_income (id,shop_id,entry_type,title,amount,entry_date,notes,category,payment_mode,reference_no,party_name,party_type,party_id,attachment_url) VALUES (${Number(r.id)},${sid},${sqlLiteral(r.entryType||'EXPENSE')},${sqlLiteral(r.title||row.title)},${Number(r.amount||0)},${sqlLiteral(r.entryDate||new Date().toISOString().slice(0,10))},${sqlLiteral(r.notes||'')},${sqlLiteral(r.category||'')},${sqlLiteral(r.paymentMode||'')},${sqlLiteral(r.referenceNo||'')},${sqlLiteral(r.partyName||'')},${r.partyType?sqlLiteral(r.partyType):'NULL'},${r.partyId?Number(r.partyId):'NULL'},${r.attachmentUrl?sqlLiteral(r.attachmentUrl):'NULL'})`);for(const fs of settlements){const fid=Number(fs.id||0);if(!fid)continue;const existsFs=await mysqlQuery(`SELECT id FROM finance_settlements WHERE id=${fid} AND shop_id=${sid} LIMIT 1`);if(!existsFs)await mysqlQuery(`INSERT INTO finance_settlements (id,shop_id,finance_id,amount,payment_mode,settled_at,reference_no,notes) VALUES (${fid},${sid},${Number(r.id)},${Number(fs.amount||0)},${sqlLiteral(fs.paymentMode||'CASH')},${fs.settledAt?sqlLiteral(fs.settledAt):'NOW()'},${sqlLiteral(fs.referenceNo||'')},${sqlLiteral(fs.notes||'')})`)}
        } else if(row.entityType==='PAYMENT'){
          const r=snap.record||{};if(r.id&&!await mysqlQuery(`SELECT id FROM payment_transactions WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`))await mysqlQuery(`INSERT INTO payment_transactions (id,shop_id,invoice_id,purchase_id,transaction_type,payment_mode,amount,payment_status,provider_reference,paid_at,notes) VALUES (${Number(r.id)},${sid},${r.invoiceId?Number(r.invoiceId):'NULL'},${r.purchaseId?Number(r.purchaseId):'NULL'},${sqlLiteral(r.transactionType||'DUE_PAYMENT')},${sqlLiteral(r.paymentMode||'CASH')},${Number(r.amount||0)},${sqlLiteral(r.paymentStatus||'PAID')},${sqlLiteral(r.providerReference||'')},${r.paidAt?sqlLiteral(r.paidAt):'NULL'},${sqlLiteral(r.notes||'')})`);
        } else if(row.entityType==='STOCK_TRANSFER'){
          const r=snap.record||{};if(r.id&&!await mysqlQuery(`SELECT id FROM stock_transfers WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`))await mysqlQuery(`INSERT INTO stock_transfers (id,shop_id,reference_no,from_location,to_location,transfer_date,medicine_id,batch_id,quantity,reason,notes,created_by,created_at) VALUES (${Number(r.id)},${sid},${sqlLiteral(r.referenceNo||row.title)},${sqlLiteral(r.fromLocation||'')},${sqlLiteral(r.toLocation||'')},${sqlLiteral(r.transferDate||new Date().toISOString().slice(0,19).replace('T',' '))},${Number(r.medicineId||0)},${Number(r.batchId||0)},${Number(r.quantity||0)},${sqlLiteral(r.reason||'')},${sqlLiteral(r.notes||'')},${r.createdBy?Number(r.createdBy):'NULL'},${r.createdAt?sqlLiteral(r.createdAt):'NOW()'})`);
        } else if(row.entityType==='DAMAGE'){
          const r=snap.record||{};if(r.id&&!await mysqlQuery(`SELECT id FROM damage_stock WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`))await mysqlQuery(`INSERT INTO damage_stock (id,shop_id,medicine_id,batch_id,quantity,reason,damage_date,notes,created_by,created_at) VALUES (${Number(r.id)},${sid},${Number(r.medicineId||0)},${Number(r.batchId||0)},${Number(r.quantity||0)},${sqlLiteral(r.reason||'')},${sqlLiteral(r.damageDate||new Date().toISOString().slice(0,10))},${sqlLiteral(r.notes||'')},${r.createdBy?Number(r.createdBy):'NULL'},${r.createdAt?sqlLiteral(r.createdAt):'NOW()'})`);
        } else if(row.entityType==='STOCK_MOVEMENT'){
          const r=snap.record||{};if(r.id&&!await mysqlQuery(`SELECT id FROM stock_movements WHERE id=${Number(r.id)} AND shop_id=${sid} LIMIT 1`))await mysqlQuery(`INSERT INTO stock_movements (id,shop_id,medicine_id,batch_id,movement_type,quantity_in,quantity_out,balance_after,reference_type,reference_id,notes,created_by,created_at) VALUES (${Number(r.id)},${sid},${Number(r.medicineId||0)},${r.batchId?Number(r.batchId):'NULL'},${sqlLiteral(r.movementType||'OPENING')},${Number(r.quantityIn||0)},${Number(r.quantityOut||0)},${Number(r.balanceAfter||0)},${sqlLiteral(r.referenceType||'')},${r.referenceId?Number(r.referenceId):'NULL'},${sqlLiteral(r.notes||'')},${r.createdBy?Number(r.createdBy):'NULL'},${r.createdAt?sqlLiteral(r.createdAt):'NOW()'})`);
        } else throw new Error(`Unsupported Trash record type: ${row.entityType}`);
        await mysqlQuery(`UPDATE deleted_records SET restored_at=NOW() WHERE id=${row.id} AND shop_id=${sid}`);
      };
      if(request.method==='POST'&&(url.pathname==='/api/trash/restore'||url.pathname==='/api/trash/restore-selected'||url.pathname==='/api/trash/restore-all')){
        const body=await readJson(request);let ids=url.pathname.endsWith('all')?null:(Array.isArray(body.ids)?body.ids.map(Number).filter(Number.isSafeInteger):[Number(body.id)].filter(Number.isSafeInteger));let rows=await getRows(ids?` AND id IN (${ids.length?ids.join(','):0})`:'' );
        const priority={MEDICINE:1,PURCHASE:2,INVOICE:3,RETURN:4,EXPENSE:5,INCOME:5,PAYMENT:6,STOCK_TRANSFER:7,DAMAGE:8,STOCK_MOVEMENT:9};rows.sort((a,b)=>(priority[a.entityType]||99)-(priority[b.entityType]||99));
        if(!rows.length)return send(response,404,{error:'No restorable Trash records found.'});
        try{await mysqlQuery('START TRANSACTION');for(const row of rows)await restoreOne(row);await mysqlQuery('COMMIT')}catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,500,{error:'Restore failed. No records were restored.'})}
        return send(response,200,{restored:true,count:rows.length,summary:await inventorySummaryForShop(sid)});
      }
      if(request.method==='DELETE'&&/^\/api\/trash\/\d+$/.test(url.pathname)){
        const id=Number(url.pathname.split('/').pop());
        const row=await mysqlQuery(`SELECT id,entity_type,entity_id FROM deleted_records WHERE id=${id} AND shop_id=${sid} AND restored_at IS NULL AND permanently_deleted_at IS NULL LIMIT 1`);
        if(!row)return send(response,404,{error:'Trash record not found.'});
        const parts=row.split('\t');
        try{
          if(parts[1]==='MEDICINE'&&Number(parts[2])){
            const result=await permanentlyDeleteMedicineFromDatabase(sid,Number(parts[2]));
            return send(response,200,{deleted:true,medicineId:Number(parts[2]),...result,summary:await getSummary()});
          }
          await mysqlQuery(`DELETE FROM deleted_records WHERE id=${id} AND shop_id=${sid} AND restored_at IS NULL AND permanently_deleted_at IS NULL`);
          return send(response,200,{deleted:true});
        }catch(e){return send(response,500,{error:'The selected Trash record could not be permanently deleted.'})}
      }
      if(request.method==='POST'&&(url.pathname==='/api/trash/delete-selected'||url.pathname==='/api/trash/delete-all')){
        const body=await readJson(request),ids=url.pathname.endsWith('all')?null:(Array.isArray(body.ids)?body.ids.map(Number).filter(Number.isSafeInteger):[]);
        if(ids&&!ids.length)return send(response,400,{error:'Select at least one Trash record.'});
        const where=ids?` AND id IN (${ids.join(',')})`:'';
        const out=await mysqlQuery(`SELECT id,entity_type,entity_id FROM deleted_records WHERE shop_id=${sid} AND restored_at IS NULL AND permanently_deleted_at IS NULL${where} ORDER BY id`);
        const rows=out?out.split(/\r?\n/).filter(Boolean):[];if(!rows.length)return send(response,404,{error:'No Trash records found.'});
        const medicineIds=[...new Set(rows.filter(r=>r.split('\t')[1]==='MEDICINE').map(r=>Number(r.split('\t')[2])).filter(Number.isSafeInteger))];
        const otherIds=rows.filter(r=>r.split('\t')[1]!=='MEDICINE').map(r=>Number(r.split('\t')[0])).filter(Number.isSafeInteger);
        try{
          for(const mid of medicineIds)await permanentlyDeleteMedicineFromDatabase(sid,mid);
          if(otherIds.length)await mysqlQuery(`DELETE FROM deleted_records WHERE shop_id=${sid} AND id IN (${otherIds.join(',')}) AND restored_at IS NULL AND permanently_deleted_at IS NULL`);
          return send(response,200,{deleted:true,count:rows.length,medicineCount:medicineIds.length,summary:await getSummary()});
        }catch(e){return send(response,500,{error:'Selected Trash records could not be permanently deleted.'})}
      }
      return send(response,404,{error:'Trash endpoint not found.'});
    }
    if(request.method==='GET'&&url.pathname==='/api/search/global'){
      await ensureInventorySchema();if(!identity)return send(response,401,{error:'Please sign in to continue.'});const sid=Number(identity.shopId),q=String(url.searchParams.get('q')||'').trim();if(!q)return send(response,200,{results:[]});const like=sqlLiteral('%'+q+'%'),results=[];
      const add=async(type,page,rows)=>{if(rows){for(const line of rows.split(/\r?\n/).filter(Boolean)){const a=line.split('\t');results.push({type,page,id:Number(a[0]),title:a[1]||'',detail:a[2]||''})}}};
      await add('MEDICINE','inventory',await mysqlQuery(`SELECT m.id,m.name,CONCAT(COALESCE(m.generic_name,''),' · ',COALESCE(m.medicine_code,''),' · ',COALESCE(MAX(b.batch_no),'')) FROM medicines m LEFT JOIN medicine_batches b ON b.medicine_id=m.id AND b.shop_id=${sid} WHERE m.shop_id=${sid} AND m.active=1 AND (m.name LIKE ${like} OR COALESCE(m.generic_name,'') LIKE ${like} OR COALESCE(m.brand_name,'') LIKE ${like} OR COALESCE(m.medicine_code,'') LIKE ${like} OR COALESCE(m.barcode,'') LIKE ${like} OR COALESCE(b.batch_no,'') LIKE ${like}) GROUP BY m.id,m.name,m.generic_name,m.medicine_code ORDER BY m.name LIMIT 20`));
      await add('INVOICE','sales',await mysqlQuery(`SELECT id,invoice_no,DATE_FORMAT(invoice_date,'%d %b %Y') FROM invoices WHERE shop_id=${sid} AND (invoice_no LIKE ${like} OR CAST(id AS CHAR) LIKE ${like}) ORDER BY invoice_date DESC LIMIT 20`));
      await add('PURCHASE','purchases',await mysqlQuery(`SELECT id,order_no,COALESCE(supplier_invoice_no,'') FROM purchases WHERE shop_id=${sid} AND (order_no LIKE ${like} OR supplier_invoice_no LIKE ${like}) ORDER BY purchase_date DESC LIMIT 20`));
      await add('RETURN','returns',await mysqlQuery(`SELECT id,return_no,CONCAT(COALESCE(return_type,''),' · ',DATE_FORMAT(return_date,'%d %b %Y')) FROM returns WHERE shop_id=${sid} AND (return_no LIKE ${like} OR CAST(id AS CHAR) LIKE ${like} OR COALESCE(return_type,'') LIKE ${like}) ORDER BY return_date DESC LIMIT 20`));
      await add('CUSTOMER','customers',await mysqlQuery(`SELECT id,name,COALESCE(mobile,'') FROM customers WHERE shop_id=${sid} AND (name LIKE ${like} OR mobile LIKE ${like}) ORDER BY name LIMIT 20`));
      await add('SUPPLIER','suppliers',await mysqlQuery(`SELECT id,name,COALESCE(gstin,'') FROM suppliers WHERE shop_id=${sid} AND (name LIKE ${like} OR mobile LIKE ${like} OR gstin LIKE ${like}) ORDER BY name LIMIT 20`));
      return send(response,200,{results:results.slice(0,60)});
    }
    /* Durable invoice read/sequence endpoints. The relational invoice ledger is
       authoritative for saved sales; app_state is only a UI cache. */
    if(request.method==='GET'&&url.pathname==='/api/invoices/persistent'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      await ensureInventorySchema();
      const sid=Number(identity.shopId);
      const invoiceId=Number(url.searchParams.get('id')||0);
      const invoiceWhere=`i.shop_id=${sid} AND i.status='COMPLETED'${invoiceId>0?` AND i.id=${invoiceId}`:''}`;
      const out=await mysqlQuery(`SELECT JSON_OBJECT(
        'id',i.id,
        'invoice',i.invoice_no,
        'invoiceDate',DATE_FORMAT(i.invoice_date,'%Y-%m-%d %H:%i:%s'),
        'date',DATE_FORMAT(i.invoice_date,'%d/%m/%Y'),
        'time',DATE_FORMAT(i.invoice_date,'%h:%i %p'),
        'payment',i.payment_mode,
        'paymentStatus',i.payment_status,
        'amount',i.grand_total,
        'amountPaid',i.paid_amount,
        'balance',i.balance_amount,
        'customer',COALESCE(c.name,'Walk-in Customer'),
        'mobile',COALESCE(c.mobile,''),
        'customerId',COALESCE(c.customer_id,''),
        'customerType',COALESCE(c.customer_type,'Retail'),
        'email',COALESCE(c.email,''),
        'address',COALESCE(c.address,''),
        'city',COALESCE(c.city,''),
        'state',COALESCE(c.state,''),
        'pin',COALESCE(c.pin,''),
        'prescription',COALESCE(i.prescription_no,''),
        'doctor',COALESCE(i.doctor_name,''),
        'totals',JSON_OBJECT('subtotal',i.subtotal,'discount',i.discount_amount,'itemDiscount',i.discount_amount,'subtotalDiscountPercent',COALESCE(i.subtotal_discount_percent,0),'subtotalDiscountAmount',COALESCE(i.subtotal_discount_amount,0),'cgst',i.cgst_amount,'sgst',i.sgst_amount,'igst',i.igst_amount,'roundOff',i.round_off,'grandTotal',i.grand_total),
        'items',COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT(
          'id',ii.id,'medicineId',ii.medicine_id,'name',ii.medicine_name,'batch',ii.batch_no,
          'expiry',DATE_FORMAT(ii.expiry_date,'%Y-%m-%d'),'qty',ii.quantity,'unit',ii.unit,
          'saleUnit',ii.unit,'mrp',ii.mrp,'price',ii.rate,'discountPercent',ii.discount_percent,
          'gstRate',ii.gst_percent,'amount',ii.amount
        )) FROM invoice_items ii WHERE ii.invoice_id=i.id),JSON_ARRAY())
      ) FROM invoices i LEFT JOIN customers c ON c.id=i.customer_id AND c.shop_id=i.shop_id
      WHERE ${invoiceWhere} ORDER BY i.invoice_date DESC,i.id DESC LIMIT 2000`);
      const invoices=out?out.split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line)):[];
      return send(response,200,{invoices});
    }
    if(request.method==='GET'&&url.pathname==='/api/invoices/next-number'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      await ensureExtendedSchema();
      const sid=Number(identity.shopId);
      let prefix=String(url.searchParams.get('prefix')||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);
      if(!prefix){
        const row=await mysqlQuery(`SELECT invoice_prefix FROM shop_settings WHERE shop_id=${sid} LIMIT 1`);
        prefix=String(row||'PMS').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)||'PMS';
      }
      const rows=await mysqlQuery(`SELECT invoice_no FROM invoices WHERE shop_id=${sid} AND invoice_no LIKE ${sqlLiteral('#'+prefix+'-%')}`);
      let max=0;
      (rows||'').split(/\r?\n/).filter(Boolean).forEach(v=>{const m=String(v).match(/(\d+)\s*$/);if(m)max=Math.max(max,Number(m[1])||0)});
      let next=max+1,candidate=`#${prefix}-${String(next).padStart(6,'0')}`;
      while(await mysqlQuery(`SELECT id FROM invoices WHERE shop_id=${sid} AND invoice_no=${sqlLiteral(candidate)} LIMIT 1`)){
        next++;candidate=`#${prefix}-${String(next).padStart(6,'0')}`;
      }
      return send(response,200,{invoiceNo:candidate});
    }
    if(request.method==='GET'&&url.pathname==='/api/store-state'){
      const key=stateKey(url.searchParams.get('key'));const output=await mysqlQuery(`SELECT state_value FROM app_state WHERE shop_id=${shopScope} AND state_key=${sqlLiteral(key)} LIMIT 1`);
      return send(response,200,{state:output?JSON.parse(output):null});
    }
    if(request.method==='PUT'&&url.pathname==='/api/store-state'){
      const {key,state}=await readJson(request);const safeKey=stateKey(key);if(!state||typeof state!=='object'||Array.isArray(state))return send(response,400,{error:'State must be an object.'});
      const serialised=JSON.stringify(state);if(Buffer.byteLength(serialised,'utf8')>5*1024*1024)return send(response,413,{error:'State is too large.'});
      await mysqlQuery(`INSERT INTO app_state (shop_id,state_key,state_value) VALUES (${shopScope},${sqlLiteral(safeKey)},${sqlLiteral(serialised)}) ON DUPLICATE KEY UPDATE state_value=${sqlLiteral(serialised)}, updated_at=CURRENT_TIMESTAMP`);
      return send(response,200,{saved:true,updatedAt:new Date().toISOString()});
    }
    if(request.method==='POST'&&url.pathname==='/api/uploads'){
      const {fileName,mimeType,data,purpose}=await readJson(request),allowedMimes=['image/jpeg','image/png','image/webp','application/pdf'];
      if(!allowedMimes.includes(String(mimeType||''))||typeof data!=='string')return send(response,400,{error:'Upload a JPG, PNG, WEBP or PDF file.'});
      const encoded=data.replace(/^data:[^;]+;base64,/,'');const buffer=Buffer.from(encoded,'base64');
      const isDocument=String(purpose||'').toLowerCase()==='document';
      if(isDocument&&buffer.length<100*1024)return send(response,413,{error:'Document must be at least 100 KB.'});
      if(isDocument&&buffer.length>1*1024*1024)return send(response,413,{error:'Document must be 1 MB or smaller.'});
      if(!isDocument&&(!buffer.length||buffer.length>10*1024*1024))return send(response,413,{error:'File must be between 1 byte and 10 MB.'});
      const name=safeUploadName(fileName,mimeType);fs.mkdirSync(uploadDirectory,{recursive:true});fs.writeFileSync(path.join(uploadDirectory,name),buffer);
      return send(response,201,{uploaded:true,fileUrl:`/uploads/${name}`,fileName:name,fileMimeType:mimeType});
    }
    if(overrideShop && request.method==='DELETE' && url.pathname==='/api/uploads'){
      const body=await readJson(request),fileUrl=String(body.fileUrl||'').trim();
      if(!/^\/uploads\/[a-zA-Z0-9._-]+$/.test(fileUrl))return send(response,400,{error:'Invalid upload location.'});
      try{fs.unlinkSync(path.join(uploadDirectory,path.basename(fileUrl)))}catch(e){if(e.code!=='ENOENT')return send(response,500,{error:'Uploaded file could not be removed.'})}
      return send(response,200,{deleted:true,fileUrl});
    }
    if(request.method==='GET'&&url.pathname==='/api/profile'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      await ensureExtendedSchema();
      const out=await mysqlQuery(`SELECT JSON_OBJECT(
        'id',u.id,'name',u.name,'email',u.email,'shop',s.name,'shopId',u.shop_id,'role',u.role,
        'permissions',COALESCE(NULLIF(u.permissions_json,''),'[]'),
        'userProfilePhoto',COALESCE(NULLIF(u.profile_photo_url,''),''),'shopProfilePhoto',COALESCE(NULLIF(s.profile_photo_url,''),''),
        'mobile',COALESCE(u.mobile,''),'username',COALESCE(NULLIF(u.username,''),SUBSTRING_INDEX(u.email,'@',1)),
        'createdAt',DATE_FORMAT(u.created_at,'%Y-%m-%d %H:%i:%s'),'accountCreated',DATE_FORMAT(u.created_at,'%Y-%m-%d %H:%i:%s'),
        'lastLogin',IFNULL(DATE_FORMAT(u.last_login_at,'%Y-%m-%d %H:%i:%s'),''),
        'shopEmail',COALESCE(s.email,''),'whatsapp',COALESCE(s.whatsapp,''),'address',COALESCE(s.address,''),
        'city',COALESCE(s.city,''),'state',COALESCE(s.state,''),'pin',COALESCE(s.pin,''),
        'pharmacyReg',COALESCE(s.pharmacy_registration_no,''),'gstin',COALESCE(s.gstin,''),'license',COALESCE(s.drug_license_no,''),
        'hours',TRIM(CONCAT(COALESCE(s.opening_time,''),CASE WHEN s.opening_time IS NOT NULL AND s.closing_time IS NOT NULL THEN ' - ' ELSE '' END,COALESCE(s.closing_time,''))),
        'holiday',COALESCE(s.weekly_holiday,''),'pharmacistName',COALESCE(s.pharmacist_name,''),
        'pharmacistReg',COALESCE(s.pharmacist_registration_no,''),'pharmacist',COALESCE(s.pharmacist_name,''),
        'qualification',COALESCE(s.pharmacist_qualification,''),'licenseExpiry',IFNULL(DATE_FORMAT(s.license_validity,'%Y-%m-%d'),'')
      ) FROM users u JOIN shops s ON s.id=u.shop_id WHERE u.id=${Number(identity.userId)} AND u.shop_id=${shopScope} LIMIT 1`);
      let user=out?JSON.parse(out):null;
      if(user){
        /* Profile photo authority: prefer an existing user photo, otherwise fall back
           to the shop photo. A stale/missing user pointer must never mask a valid
           shop-level photo. Only image uploads are eligible for avatar rendering. */
        const imagePath=/^\/uploads\/[a-zA-Z0-9._-]+\.(?:jpe?g|png|webp)$/i;
        const fileExists=p=>{
          const v=String(p||'').trim();
          return imagePath.test(v)&&fs.existsSync(path.join(uploadDirectory,path.basename(v)));
        };
        const userPhoto=String(user.userProfilePhoto||'').trim();
        const shopPhoto=String(user.shopProfilePhoto||'').trim();
        const selected=fileExists(userPhoto)?userPhoto:(fileExists(shopPhoto)?shopPhoto:'');
        user.profilePhoto=selected;
        delete user.userProfilePhoto;
        delete user.shopProfilePhoto;
        /* Repair stale/empty pointers opportunistically so subsequent sessions
           read the same authoritative image without relying on browser cache. */
        try{
          if(selected&&selected!==userPhoto){
            await mysqlQuery(`UPDATE users SET profile_photo_url=${sqlLiteral(selected)} WHERE id=${Number(identity.userId)} AND shop_id=${shopScope}`);
          }
          if(selected&&selected!==shopPhoto){
            await mysqlQuery(`UPDATE shops SET profile_photo_url=${sqlLiteral(selected)} WHERE id=${shopScope}`);
          }
        }catch(e){console.warn('Profile photo pointer repair skipped:',e.message)}
      }
      if(user){
        const q=await mysqlQuery(`SELECT qualification FROM pharmacy_qualifications WHERE shop_id=${shopScope} AND user_id=${Number(identity.userId)} ORDER BY id`);
        user.qualifications=q?q.split(/\r?\n/).filter(Boolean):[];
        if(!user.qualifications.length&&user.qualification)user.qualifications=[user.qualification];
        user.qualification=user.qualifications.join(', ');
      }
      if(user){try{const permissions=JSON.parse(String(user.permissions||'[]'));user.permissions=Array.isArray(permissions)?permissions:[]}catch{user.permissions=[]}}
      return send(response,200,{user});
    }
    if(request.method==='POST'&&url.pathname==='/api/profile'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      await ensureExtendedSchema();
      const b=await readJson(request),uid=Number(identity.userId),sid=Number(shopScope);
      const name=String(b.name||'').trim(),shop=String(b.shop||'').trim(),email=String(b.email||'').trim().toLowerCase();
      if(!name||!shop||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return send(response,400,{error:'Owner name, shop name and a valid email are required.'});
      const username=String(b.username||email.split('@')[0]).trim();
      const dup=await mysqlQuery(`SELECT id FROM users WHERE shop_id=${sid} AND username=${sqlLiteral(username)} AND id<>${uid} LIMIT 1`);
      if(dup)return send(response,409,{error:'Username is already in use in this shop.'});
      const input=Array.isArray(b.qualifications)?b.qualifications:[b.qualification];
      const qualifications=[...new Set(input.map(x=>String(x||'').trim()).filter(Boolean))];
      const hours=String(b.hours||'').trim();
      let opening='',closing='';
      if(hours.includes(' - ')){const parts=hours.split(' - ');opening=parts.shift().trim();closing=parts.join(' - ').trim()}else opening=hours;
      const expiry=String(b.licenseExpiry||'').trim();
      const expirySql=/^\d{4}-\d{2}-\d{2}$/.test(expiry)?sqlLiteral(expiry):'NULL';
      await mysqlQuery(`START TRANSACTION;
        UPDATE users SET name=${sqlLiteral(name)},email=${sqlLiteral(email)},mobile=${sqlLiteral(String(b.mobile||'').trim())},username=${sqlLiteral(username)} WHERE id=${uid} AND shop_id=${sid};
        UPDATE shops SET name=${sqlLiteral(shop)},owner_name=${sqlLiteral(name)},email=${sqlLiteral(email)},mobile=${sqlLiteral(String(b.mobile||'').trim())},whatsapp=${sqlLiteral(String(b.whatsapp||'').trim())},address=${sqlLiteral(String(b.address||'').trim())},city=${sqlLiteral(String(b.city||'').trim())},state=${sqlLiteral(String(b.state||'').trim())},pin=${sqlLiteral(String(b.pin||'').trim())},pharmacy_registration_no=${sqlLiteral(String(b.pharmacyReg||'').trim())},gstin=${sqlLiteral(String(b.gstin||'').trim())},drug_license_no=${sqlLiteral(String(b.license||'').trim())},opening_time=${sqlLiteral(opening)},closing_time=${sqlLiteral(closing)},opening_hours=${sqlLiteral(hours)},weekly_holiday=${sqlLiteral(String(b.holiday||'').trim())},pin_code=${sqlLiteral(String(b.pin||'').trim())},pharmacist_name=${sqlLiteral(String(b.pharmacistName||b.pharmacist||'').trim())},pharmacist_registration_no=${sqlLiteral(String(b.pharmacistReg||'').trim())},pharmacist_qualification=${sqlLiteral(qualifications[0]||'')},license_validity=${expirySql},license_expiry_date=${expirySql} WHERE id=${sid};
        DELETE FROM pharmacy_qualifications WHERE shop_id=${sid} AND user_id=${uid};
        ${qualifications.map(q=>`INSERT INTO pharmacy_qualifications (shop_id,user_id,qualification) VALUES (${sid},${uid},${sqlLiteral(q)});`).join('')}
      COMMIT`);
      return send(response,200,{saved:true});
    }
    if(request.method==='POST'&&url.pathname==='/api/profile-photo'){
      const {fileUrl}=await readJson(request),urlValue=String(fileUrl||'').trim();
      if(!urlValue||!/^\/uploads\/[a-zA-Z0-9._-]+$/.test(urlValue))return send(response,400,{error:'Invalid profile photo location.'});
      const exists=fs.existsSync(path.join(uploadDirectory,path.basename(urlValue)));if(!exists)return send(response,400,{error:'Uploaded profile photo file was not found on the server.'});
      await mysqlQuery(`UPDATE users SET profile_photo_url=${sqlLiteral(urlValue)} WHERE id=${Number(identity.userId)} AND shop_id=${shopScope}`);
      await mysqlQuery(`UPDATE shops SET profile_photo_url=${sqlLiteral(urlValue)} WHERE id=${shopScope}`);
      return send(response,200,{saved:true,fileUrl:urlValue});
    }
    if(request.method==='DELETE'&&url.pathname==='/api/profile-photo'){
      if(!identity)return send(response,401,{error:'Please sign in to continue.'});
      const {fileUrl}=await readJson(request),urlValue=String(fileUrl||'').trim();
      await mysqlQuery(`UPDATE users SET profile_photo_url=NULL WHERE id=${Number(identity.userId)} AND shop_id=${shopScope}`);
      await mysqlQuery(`UPDATE shops SET profile_photo_url=NULL WHERE id=${shopScope}`);
      return send(response,200,{removed:true,fileUrl:urlValue});
    }
    if(request.method==='GET'&&url.pathname==='/api/documents'){
      const output=await mysqlQuery(`SELECT JSON_OBJECT('id',id,'documentType',document_type,'fileName',file_name,'fileUrl',file_url,'fileMimeType',file_mime_type,'verificationStatus',verification_status,'expiryDate',expiry_date,'uploadedAt',uploaded_at) FROM documents WHERE shop_id=${shopScope} ORDER BY uploaded_at DESC`);
      const documents=output?output.split(/\r?\n/).filter(Boolean).map(row=>JSON.parse(row)):[];
      return send(response,200,{documents});
    }
    if(request.method==='POST'&&url.pathname==='/api/documents'){
      const body=await readJson(request),types=['GSTIN','DRUG_LICENSE','PHARMACY_REGISTRATION','OWNER_ID','OTHER'],documentType=String(body.documentType||'OTHER').toUpperCase(),fileName=String(body.fileName||'').trim(),fileUrl=String(body.fileUrl||'').trim(),mime=String(body.fileMimeType||'').trim(),expiry=String(body.expiryDate||'').trim();
      if(!types.includes(documentType)||!fileName||!fileUrl)return send(response,400,{error:'Document type, file name and file location are required.'});
      if(fileName.length>255||fileUrl.length>700||mime.length>100)return send(response,400,{error:'Document details are too long.'});
      if(expiry&&!/^\d{4}-\d{2}-\d{2}$/.test(expiry))return send(response,400,{error:'Expiry date must use YYYY-MM-DD.'});
      const created=await mysqlQuery(`INSERT INTO documents (shop_id,document_type,file_name,file_url,file_mime_type,expiry_date) VALUES (${shopScope},${sqlLiteral(documentType)},${sqlLiteral(fileName)},${sqlLiteral(fileUrl)},${sqlLiteral(mime)},${expiry?sqlLiteral(expiry):'NULL'}); SELECT LAST_INSERT_ID()`);
      return send(response,201,{saved:true,id:Number(created.split(/\r?\n/).at(-1))||null});
    }
    if(request.method==='PATCH'&&/^\/api\/documents\/\d+$/.test(url.pathname)){
      const id=Number(url.pathname.split('/').pop()),{verificationStatus}=await readJson(request),status=String(verificationStatus||'').toUpperCase();
      if(!['PENDING','VERIFIED','REJECTED'].includes(status))return send(response,400,{error:'Invalid verification status.'});
      await mysqlQuery(`UPDATE documents SET verification_status=${sqlLiteral(status)} WHERE id=${id} AND shop_id=${shopScope}`);
      return send(response,200,{updated:true});
    }
    if(request.method==='DELETE'&&/^\/api\/documents\/\d+$/.test(url.pathname)){
      const id=Number(url.pathname.split('/').pop());
      const row=await mysqlQuery(`SELECT file_url FROM documents WHERE id=${id} AND shop_id=${shopScope} LIMIT 1`);
      if(!row)return send(response,404,{error:'Document not found.'});
      const fileUrl=String(row.split('\t')[0]||'');
      await mysqlQuery(`DELETE FROM documents WHERE id=${id} AND shop_id=${shopScope}`);
      if(/^\/uploads\/[a-zA-Z0-9._-]+$/.test(fileUrl)){try{fs.unlinkSync(path.join(uploadDirectory,path.basename(fileUrl)))}catch{}}
      return send(response,200,{deleted:true});
    }

    if(overrideShop && request.method==='POST' && url.pathname==='/api/due-payments'){
      const b=await readJson(request),recordType=String(b.recordType||'').toUpperCase(),reference=String(b.reference||'').trim(),party=String(b.party||'').trim(),mode=String(b.paymentMode||'').toUpperCase();
      if(!['SALE','PURCHASE'].includes(recordType)||!reference||!party||!configuredDueModes.has(mode))return send(response,400,{error:configuredDueModes.has(mode)?'Valid due-payment details are required.':'Invalid payment method.'});
      let amountCents;try{amountCents=moneyCents(b.amount)}catch(e){return send(response,400,{error:e.message})}
      if(amountCents<=0n)return send(response,400,{error:'Amount must be greater than zero.'});
      try{
        await mysqlQuery('START TRANSACTION');
        if(recordType==='SALE'){
          const row=await mysqlQuery(`SELECT id,balance_amount,grand_total FROM invoices WHERE shop_id=${overrideShop} AND invoice_no=${sqlLiteral(reference)} LIMIT 1 FOR UPDATE`);
          if(!row)throw new Error('Invoice not found.');
          const a=row.split('\t'),balanceCents=moneyCents(a[1]||'0');
          if(amountCents>balanceCents)throw new Error('Payment exceeds outstanding balance.');
          const amountSql=centsSql(amountCents);
          await mysqlQuery(`UPDATE invoices SET paid_amount=LEAST(grand_total,paid_amount+${amountSql}),balance_amount=GREATEST(0,balance_amount-${amountSql}),payment_status=CASE WHEN GREATEST(0,balance_amount-${amountSql})=0 THEN 'PAID' ELSE 'PARTIAL' END WHERE id=${Number(a[0])} AND shop_id=${overrideShop}`);
          var paymentInvoiceId=Number(a[0]);
          var paymentPurchaseId=0;
        }else{
          const row=await mysqlQuery(`SELECT id,total_amount,paid_amount FROM purchases WHERE shop_id=${overrideShop} AND order_no=${sqlLiteral(reference)} LIMIT 1 FOR UPDATE`);
          if(!row)throw new Error('Purchase not found.');
          const a=row.split('\t'),totalCents=moneyCents(a[1]||'0'),paidCents=moneyCents(a[2]||'0'),balanceCents=totalCents>paidCents?totalCents-paidCents:0n;
          if(amountCents>balanceCents)throw new Error('Payment exceeds outstanding balance.');
          const amountSql=centsSql(amountCents);
          await mysqlQuery(`UPDATE purchases SET paid_amount=LEAST(total_amount,paid_amount+${amountSql}) WHERE id=${Number(a[0])} AND shop_id=${overrideShop}`);
          var paymentInvoiceId=0;
          var paymentPurchaseId=Number(a[0]);
        }
        const amountSql=centsSql(amountCents);
        await mysqlQuery(`INSERT INTO payment_transactions (shop_id,invoice_id,purchase_id,transaction_type,payment_mode,amount,payment_status,paid_at,notes) VALUES (${overrideShop},${paymentInvoiceId||'NULL'},${paymentPurchaseId||'NULL'},'DUE_PAYMENT',${sqlLiteral(mode)},${amountSql},'PAID',NOW(),${sqlLiteral(`${recordType} due payment | ${reference} | ${party}`)})`);
        await mysqlQuery('COMMIT');return send(response,201,{saved:true});
      }catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,400,{error:e.message||'Due payment could not be saved.'})}
    }
    if(overrideShop && request.method==='POST' && url.pathname==='/api/due-payments-group'){
      const b=await readJson(request),recordType=String(b.recordType||'').toUpperCase(),party=String(b.party||'').trim(),mode=String(b.paymentMode||'').toUpperCase();
      if(!['SALE','PURCHASE'].includes(recordType)||!party)return send(response,400,{error:'Valid grouped due-payment details are required.'});
      if(!configuredDueModes.has(mode))return send(response,400,{error:'Invalid payment method.'});
      let amountCents;try{amountCents=moneyCents(b.amount)}catch(e){return send(response,400,{error:e.message})}
      if(amountCents<=0n)return send(response,400,{error:'Amount must be greater than zero.'});
      try{
        await mysqlQuery('START TRANSACTION');
        let rows,totalCents=0n;
        if(recordType==='SALE'){
          rows=parseLines(await mysqlQuery(`SELECT i.id,i.grand_total,i.paid_amount,i.balance_amount FROM invoices i LEFT JOIN customers c ON c.id=i.customer_id AND c.shop_id=i.shop_id WHERE i.shop_id=${overrideShop} AND i.status='COMPLETED' AND LOWER(TRIM(COALESCE(c.name,'')))=LOWER(TRIM(${sqlLiteral(party)})) AND LOWER(TRIM(i.payment_mode))='credit' AND i.balance_amount>0 ORDER BY i.invoice_date ASC,i.id ASC FOR UPDATE`));
          for(const line of rows){const a=line.split('\t');totalCents+=moneyCents(a[3]||'0')}
        }else{
          rows=parseLines(await mysqlQuery(`SELECT p.id,p.total_amount,p.paid_amount FROM purchases p LEFT JOIN suppliers s ON s.shop_id=p.shop_id AND (s.id=p.supplier_id OR CAST(s.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) OR (CAST(p.supplier_id AS UNSIGNED)>0 AND RIGHT(CAST(s.supplier_id AS CHAR),6)=LPAD(CAST(p.supplier_id AS UNSIGNED),6,'0'))) WHERE p.shop_id=${overrideShop} AND p.status<>'CANCELLED' AND LOWER(TRIM(COALESCE(s.name,'')))=LOWER(TRIM(${sqlLiteral(party)})) AND LOWER(TRIM(p.payment_mode))='credit' AND p.total_amount>p.paid_amount ORDER BY p.purchase_date ASC,p.id ASC FOR UPDATE`));
          for(const line of rows){const a=line.split('\t');const total=moneyCents(a[1]||'0');const paid=moneyCents(a[2]||'0');totalCents+=total>paid?total-paid:0n}
        }
        if(amountCents>totalCents)throw new Error('Payment exceeds outstanding balance.');
        if(totalCents<=0n)throw new Error('No outstanding balance was found for this party.');
        let left=amountCents,allocated=0n;
        for(const line of rows){
          if(left<=0n)break;
          const a=line.split('\t');let balanceCents;
          if(recordType==='SALE')balanceCents=moneyCents(a[3]||'0');
          else{const total=moneyCents(a[1]||'0'),paid=BigInt(Math.max(0,Math.round(Number(a[2]||0)*100)));balanceCents=total>paid?total-paid:0n}
          if(balanceCents<=0n)continue;
          const applied=left<balanceCents?left:balanceCents,amountSql=centsSql(applied),id=Number(a[0]);
          if(recordType==='SALE'){
            await mysqlQuery(`UPDATE invoices SET paid_amount=LEAST(grand_total,paid_amount+${amountSql}),balance_amount=GREATEST(0,balance_amount-${amountSql}),payment_status=CASE WHEN GREATEST(0,balance_amount-${amountSql})=0 THEN 'PAID' ELSE 'PARTIAL' END WHERE id=${id} AND shop_id=${overrideShop}`);
            await mysqlQuery(`INSERT INTO payment_transactions (shop_id,invoice_id,purchase_id,transaction_type,payment_mode,amount,payment_status,paid_at,notes) VALUES (${overrideShop},${id},NULL,'DUE_PAYMENT',${sqlLiteral(mode)},${amountSql},'PAID',NOW(),${sqlLiteral(`SALE_GROUP | ${party} | ${id}`)})`);
          }else{
            await mysqlQuery(`UPDATE purchases SET paid_amount=LEAST(total_amount,paid_amount+${amountSql}) WHERE id=${id} AND shop_id=${overrideShop}`);
            await mysqlQuery(`INSERT INTO payment_transactions (shop_id,invoice_id,purchase_id,transaction_type,payment_mode,amount,payment_status,paid_at,notes) VALUES (${overrideShop},NULL,${id},'DUE_PAYMENT',${sqlLiteral(mode)},${amountSql},'PAID',NOW(),${sqlLiteral(`PURCHASE_GROUP | ${party} | ${id}`)})`);
          }
          left-=applied;allocated+=applied;
        }
        if(allocated!==amountCents)throw new Error('Payment allocation failed.');
        await mysqlQuery('COMMIT');return send(response,201,{saved:true,allocated:Number(allocated)/100,unallocated:0});
      }catch(e){try{await mysqlQuery('ROLLBACK')}catch{};return send(response,400,{error:e.message||'Grouped due payment could not be saved.'})}
    }
    /* ---------- Reminder templates ---------- */
    if(identity && (request.method==='GET'||request.method==='PUT') && url.pathname==='/api/reminder-template'){
      await ensureExtendedSchema();
      const channel=String(url.searchParams.get('channel')||'WHATSAPP').trim().toUpperCase();
      if(!['SMS','WHATSAPP'].includes(channel))return send(response,400,{error:'Choose SMS or WhatsApp.'});
      const sid=Number(identity.shopId);
      if(request.method==='GET'){
        const out=await mysqlQuery(`SELECT template_html,DATE_FORMAT(updated_at,'%Y-%m-%d %H:%i:%s') FROM reminder_templates WHERE shop_id=${sid} AND channel=${sqlLiteral(channel)} LIMIT 1`);
        if(!out){
          await mysqlQuery(`INSERT INTO reminder_templates (shop_id,channel,template_html,updated_by) VALUES (${sid},${sqlLiteral(channel)},${sqlLiteral(DEFAULT_REMINDER_TEMPLATE_HTML)},${Number(identity.userId)}) ON DUPLICATE KEY UPDATE template_html=template_html`);
          return send(response,200,{template:{channel,html:DEFAULT_REMINDER_TEMPLATE_HTML,updatedAt:''},default:true});
        }
        const a=String(out).split('\t');return send(response,200,{template:{channel,html:a[0]||DEFAULT_REMINDER_TEMPLATE_HTML,updatedAt:a[1]||''}});
      }
      const b=await readJson(request),html=sanitizeReminderHtml(b.html||'');
      if(!html)return send(response,400,{error:'Reminder template cannot be empty.'});
      if(html.length>20000)return send(response,400,{error:'Reminder template is too large.'});
      await mysqlQuery(`INSERT INTO reminder_templates (shop_id,channel,template_html,updated_by) VALUES (${sid},${sqlLiteral(channel)},${sqlLiteral(html)},${Number(identity.userId)}) ON DUPLICATE KEY UPDATE template_html=VALUES(template_html),updated_by=VALUES(updated_by),updated_at=CURRENT_TIMESTAMP`);
      return send(response,200,{saved:true,channel});
    }

    /* ---------- Staff & Users ---------- */
    if(identity && url.pathname==='/api/staff' && (request.method==='GET'||request.method==='POST')){
      await ensureExtendedSchema();
      if(String(identity.role).toUpperCase()!=='ADMIN')return send(response,403,{error:'Only an administrator can manage Staff & Users.'});
      const sid=Number(identity.shopId);
      if(request.method==='GET'){
        const out=await mysqlQuery(`SELECT id,name,email,COALESCE(username,''),COALESCE(mobile,''),role,active,COALESCE(permissions_json,'[]'),created_at,last_login_at FROM users WHERE shop_id=${sid} AND COALESCE(account_status,'ACTIVE')<>'DELETED' ORDER BY CASE WHEN role='ADMIN' THEN 0 WHEN role='MANAGER' THEN 1 ELSE 2 END,name`);
        const staff=String(out||'').split(/\r?\n/).filter(Boolean).map(line=>{const a=line.split('\t');let permissions=[];try{permissions=JSON.parse(a[7]||'[]');if(!Array.isArray(permissions))permissions=[]}catch{}return {id:Number(a[0]),name:a[1]||'',email:a[2]||'',username:a[3]||'',mobile:a[4]||'',role:a[5]||'STAFF',active:String(a[6])!=='0',permissions,createdAt:a[8]||'',lastLoginAt:a[9]||''}});
        return send(response,200,{staff});
      }
      const b=await readJson(request),name=String(b.name||'').trim(),email=String(b.email||'').trim().toLowerCase(),username=String(b.username||'').trim(),mobile=String(b.mobile||'').trim(),role=String(b.role||'STAFF').toUpperCase(),password=String(b.password||''),permissions=Array.isArray(b.permissions)?b.permissions.map(String).slice(0,100):[];
      if(!name||!/^\S+@\S+\.\S+$/.test(email)||!username||!['STAFF','MANAGER'].includes(role))return send(response,400,{error:'Name, valid email, username and role are required.'});
      if(password.length<8)return send(response,400,{error:'Password must be at least 8 characters.'});
      if(await mysqlQuery(`SELECT id FROM users WHERE email=${sqlLiteral(email)} LIMIT 1`))return send(response,409,{error:'Email is already registered.'});
      if(await mysqlQuery(`SELECT id FROM users WHERE shop_id=${sid} AND username=${sqlLiteral(username)} LIMIT 1`))return send(response,409,{error:'Username is already in use in this shop.'});
      const out=await mysqlQuery(`INSERT INTO users (shop_id,name,email,username,mobile,password_hash,role,active,account_status,permissions_json) VALUES (${sid},${sqlLiteral(name)},${sqlLiteral(email)},${sqlLiteral(username)},${sqlLiteral(mobile)},${sqlLiteral(passwordHash(password))},${sqlLiteral(role)},1,'ACTIVE',${sqlLiteral(JSON.stringify(permissions))}); SELECT LAST_INSERT_ID()`);
      return send(response,201,{saved:true,id:Number(parseLines(out).pop()||0)});
    }
    if(identity && /^\/api\/staff\/\d+$/.test(url.pathname) && request.method==='PUT'){
      await ensureExtendedSchema();
      if(String(identity.role).toUpperCase()!=='ADMIN')return send(response,403,{error:'Only an administrator can manage Staff & Users.'});
      const sid=Number(identity.shopId),id=Number(url.pathname.split('/').pop());
      const exists=await mysqlQuery(`SELECT id,role FROM users WHERE id=${id} AND shop_id=${sid} AND COALESCE(account_status,'ACTIVE')<>'DELETED' LIMIT 1`);if(!exists)return send(response,404,{error:'Staff account not found.'});
      const b=await readJson(request),fields=[];
      const selfId=Number(identity.userId);
      const existingRole=String((String(exists).split('\t')[1]||'')).toUpperCase();
      if(id===selfId&&b.active===false)return send(response,400,{error:'The current administrator cannot be deactivated from Staff & Users.'});
      if(id===selfId&&b.role!==undefined&&String(b.role).toUpperCase()!=='ADMIN')return send(response,403,{error:'The current administrator role cannot be changed.'});
      if(b.name!==undefined){const v=String(b.name).trim();if(!v)return send(response,400,{error:'Name is required.'});fields.push(`name=${sqlLiteral(v)}`)}
      if(b.email!==undefined){const v=String(b.email).trim().toLowerCase();if(!/^\S+@\S+\.\S+$/.test(v))return send(response,400,{error:'Valid email is required.'});if(await mysqlQuery(`SELECT id FROM users WHERE email=${sqlLiteral(v)} AND id<>${id} LIMIT 1`))return send(response,409,{error:'Email is already registered.'});fields.push(`email=${sqlLiteral(v)}`)}
      if(b.username!==undefined){const v=String(b.username).trim();if(!v)return send(response,400,{error:'Username is required.'});if(await mysqlQuery(`SELECT id FROM users WHERE shop_id=${sid} AND username=${sqlLiteral(v)} AND id<>${id} LIMIT 1`))return send(response,409,{error:'Username is already in use in this shop.'});fields.push(`username=${sqlLiteral(v)}`)}
      if(b.mobile!==undefined)fields.push(`mobile=${sqlLiteral(String(b.mobile).trim())}`);
      if(b.role!==undefined){const v=String(b.role).toUpperCase();if(!['STAFF','MANAGER','ADMIN'].includes(v))return send(response,400,{error:'Invalid role.'});if(v==='ADMIN'&&id!==Number(identity.userId))return send(response,403,{error:'Administrator role cannot be assigned from Staff & Users.'});if(id===selfId&&existingRole==='ADMIN'&&v!=='ADMIN')return send(response,403,{error:'The current administrator role cannot be changed.'});fields.push(`role=${sqlLiteral(v)}`)}
      if(Array.isArray(b.permissions)&&id!==selfId){const allowedModules=['Dashboard','Sales & Billing','Purchases','Returns','Medicines','Inventory','Customers','Suppliers','Expenses & Income','Sales Dues','Purchase Dues','Reports'];const clean=[...new Set(b.permissions.map(String).filter(p=>allowedModules.includes(p)))].slice(0,100);fields.push(`permissions_json=${sqlLiteral(JSON.stringify(clean))}`)}
      if(b.active!==undefined)fields.push(`active=${b.active?1:0},account_status=${sqlLiteral(b.active?'ACTIVE':'DEACTIVATED')},deactivated_at=${b.active?'NULL':'NOW()'}`);
      if(b.password!==undefined&&String(b.password).length){if(String(b.password).length<8)return send(response,400,{error:'Password must be at least 8 characters.'});fields.push(`password_hash=${sqlLiteral(passwordHash(String(b.password)))}`)}
      if(!fields.length)return send(response,200,{saved:true,id});
      await mysqlQuery(`UPDATE users SET ${fields.join(',')} WHERE id=${id} AND shop_id=${sid}`);return send(response,200,{saved:true,id});
    }

    if(request.method==='POST'&&url.pathname==='/api/email-otp/send'){
      const {email,purpose='verification',password}=await readJson(request);const normalized=String(email||'').trim().toLowerCase();if(!/^\S+@\S+\.\S+$/.test(normalized))return send(response,400,{error:'Enter a valid email address.'});
      const code=createOtp(normalized);await sendOtpEmail(normalized,code,purpose);return send(response,200,{sent:true,debugCode:emailOtpDebug?code:undefined});
    }
    if(request.method==='POST'&&url.pathname==='/api/email-otp/verify'){
      const {email,code,purpose}=await readJson(request);const normalized=String(email||'').trim().toLowerCase();const record=emailOtps.get(normalized);if(!record||record.expires<Date.now()||record.code!==String(code||''))return send(response,400,{verified:false,error:'OTP is invalid or expired.'});emailOtps.delete(normalized);if(String(purpose).toLowerCase()==='signup')verifiedEmails.set(normalized,Date.now()+10*60*1000);return send(response,200,{verified:true});
    }
    if(request.method==='POST'&&url.pathname==='/api/phone-otp/send'){
      const {mobile}=await readJson(request);const sent=await sendPhoneOtp(mobile);return send(response,200,{sent:true,message:'OTP sent successfully.',debugCode:smsOtpDebug?sent.debugCode:undefined});
    }
    if(request.method==='POST'&&url.pathname==='/api/phone-otp/verify'){
      const {mobile,code}=await readJson(request),phone=await verifyPhoneOtp(mobile,code);verifiedPhones.set(phone,Date.now()+10*60*1000);return send(response,200,{verified:true,message:'Mobile number verified successfully.'});
    }
    if(request.method==='POST'&&url.pathname==='/api/auth/local-identity'){
      if(!localIdentityFallback)return send(response,503,{error:'Local identity fallback is disabled. Configure the selected official sign-in provider in .env.'});
      const body=await readJson(request),provider=String(body.provider||'').toLowerCase(),code=String(body.code||'').trim();
      if(!['google','apple','microsoft','phone'].includes(provider))return send(response,400,{error:'Unsupported identity provider.'});
      let output='',where='';
      if(provider==='phone'){
        const phone=await verifyPhoneOtp(body.mobile,code);
        where=`mobile=${sqlLiteral(phone)}`;
      }else{
        const email=String(body.email||'').trim().toLowerCase();
        if(!/^\S+@\S+\.\S+$/.test(email))return send(response,400,{error:'Enter a valid email address.'});
        const otp=emailOtps.get(email);
        if(!otp||otp.expires<Date.now()||otp.code!==code)return send(response,400,{error:'OTP is invalid or expired.'});
        emailOtps.delete(email);where=`email=${sqlLiteral(email)}`;
      }
      output=await mysqlQuery(`SELECT JSON_OBJECT('id',u.id,'shopId',u.shop_id,'name',u.name,'email',u.email,'mobile',COALESCE(u.mobile,''),'shop',s.name,'role',u.role,'profilePhoto',COALESCE(u.profile_photo_url,s.profile_photo_url),'securityQuestionOne',COALESCE(u.security_question,''),'securityQuestionTwo',COALESCE(u.security_question_2,'')) FROM users u JOIN shops s ON s.id=u.shop_id WHERE u.active=1 AND ${where} LIMIT 1`);
      if(!output)return send(response,404,{error:'No active account matches this verified identity.'});
      const user=JSON.parse(output);await mysqlQuery(`UPDATE users SET last_login_at=NOW() WHERE id=${Number(user.id)}`);
      const token=await createSession(user.id,request);return send(response,200,{token,user});
    }
    if(request.method==='POST'&&url.pathname==='/api/razorpay/order'){
      if(!keyId||!keySecret)return send(response,503,{error:'Add Razorpay test keys to .env before accepting payments.'});
      const {amount,receipt}=await readJson(request);const amountPaise=Math.round(Number(amount)*100);
      if(!Number.isInteger(amountPaise)||amountPaise<100)return send(response,400,{error:'Invalid payment amount.'});
      const order=await razorpay('/orders',{amount:amountPaise,currency:'INR',receipt:String(receipt||`pm_${Date.now()}`).slice(0,40)});
      return send(response,200,{orderId:order.id,amount:order.amount,currency:order.currency,keyId});
    }
    if(request.method==='POST'&&url.pathname==='/api/razorpay/verify'){
      const {razorpay_order_id,razorpay_payment_id,razorpay_signature}=await readJson(request);
      const signature=crypto.createHmac('sha256',keySecret).update(`${razorpay_order_id}|${razorpay_payment_id}`).digest('hex');
      if(!razorpay_signature||!crypto.timingSafeEqual(Buffer.from(signature),Buffer.from(razorpay_signature)))return send(response,400,{verified:false,error:'Payment signature verification failed.'});
      return send(response,200,{verified:true});
    }

    /* Live UI section APIs: sold-items, entity details and notifications. */
    if(identity && request.method==='GET' && url.pathname==='/api/sold-items'){
      try{
        await ensureInventorySchema();
        const sid=Number(identity.shopId);
        const q=String(url.searchParams.get('search')||'').trim();
        const from=String(url.searchParams.get('from')||'').trim();
        const to=String(url.searchParams.get('to')||'').trim();
        const payment=String(url.searchParams.get('payment')||'').trim();
        const requestedStatus=String(url.searchParams.get('status')||'').trim().toLowerCase();
        const page=Math.max(1,Number(url.searchParams.get('page')||1));
        const limit=Math.min(100,Math.max(1,Number(url.searchParams.get('limit')||10)));
        if(from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))return send(response,400,{error:'Invalid From date.'});
        if(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))return send(response,400,{error:'Invalid To date.'});
        if(from&&to&&from>to)return send(response,400,{error:'From date cannot be after To date.'});
        /* Sold Items is a sales ledger only. Returned rows are never injected into it.
           Status filtering therefore means the status of the original sale invoice. */
        if(requestedStatus && requestedStatus!=='completed')return send(response,200,{rows:[],stats:{totalInvoices:0,totalQuantity:0,totalSales:0,averageInvoice:0,totalReturns:0},page,limit,total:0,pages:1});
        const conditions=[`i.shop_id=${sid}`,`i.status='COMPLETED'`];
        if(from)conditions.push(`i.invoice_date>=${sqlLiteral(from+' 00:00:00')}`);
        if(to)conditions.push(`i.invoice_date<DATE_ADD(${sqlLiteral(to)},INTERVAL 1 DAY)`);
        if(payment)conditions.push(`LOWER(TRIM(i.payment_mode))=LOWER(TRIM(${sqlLiteral(payment)}))`);
        if(q){
          const like=sqlLiteral('%'+q+'%');
          conditions.push(`(i.invoice_no LIKE ${like} OR COALESCE(c.name,'Walk-in Customer') LIKE ${like} OR ii.medicine_name LIKE ${like} OR COALESCE(ii.batch_no,'') LIKE ${like})`);
        }
        const baseJoin=`FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id AND i.shop_id=${sid} LEFT JOIN customers c ON c.id=i.customer_id AND c.shop_id=i.shop_id`;
        const baseAmount=`(COALESCE(ii.quantity,0)*COALESCE(ii.rate,0))`;
        const taxableAmount=`(${baseAmount}*(1-COALESCE(ii.discount_percent,0)/100))`;
        const finalAmount=`(${taxableAmount}*(1+COALESCE(ii.gst_percent,0)/100))`;
        const displayAmount=`ROUND(${finalAmount},0)`;
        const where=conditions.join(' AND ');
        const totalRows=Number(await mysqlQuery(`SELECT COUNT(*) ${baseJoin} WHERE ${where}`)||0);
        const statsOut=await mysqlQuery(`SELECT COUNT(DISTINCT i.id),COALESCE(SUM(COALESCE(ii.quantity,0)),0),COALESCE(SUM(i.grand_total),0),COUNT(DISTINCT CASE WHEN EXISTS(SELECT 1 FROM returns rr WHERE rr.shop_id=i.shop_id AND rr.return_type='SALE' AND rr.reference_id=i.id) THEN i.id END) ${baseJoin} WHERE ${where}`);
        const st=String(statsOut||'').split('\t');
        const totalInvoices=Number(st[0]||0),totalQuantity=Number(st[1]||0),totalSales=Number(st[2]||0),totalReturns=Number(st[3]||0);
        const offset=(page-1)*limit;
        const out=await mysqlQuery(`SELECT JSON_OBJECT(
          'invoiceId',i.id,'invoice',i.invoice_no,'date',i.invoice_date,
          'customer',COALESCE(c.name,'Walk-in Customer'),'mobile',COALESCE(c.mobile,''),
          'itemId',ii.id,'medicine',ii.medicine_name,'unit',COALESCE(ii.unit,''),'batchNo',COALESCE(ii.batch_no,''),
          'qty',COALESCE(ii.quantity,0),'rate',COALESCE(ii.rate,0),'discount',COALESCE(ii.discount_percent,0),'tax',COALESCE(ii.gst_percent,0),
          'baseAmount',ROUND(${baseAmount},2),'taxableAmount',ROUND(${taxableAmount},2),'amount',${displayAmount},
          'payment',i.payment_mode,'paymentStatus',i.payment_status,'returnedQty',0,'status','Completed'
        ) ${baseJoin} WHERE ${where}
        ORDER BY i.invoice_date DESC,i.id DESC,ii.id DESC LIMIT ${limit} OFFSET ${offset}`);
        const rows=parseLines(out).map(line=>{let r={};try{r=JSON.parse(String(line||'').trim())}catch{};return {
          invoiceId:Number(r.invoiceId||0),invoice:String(r.invoice||''),date:r.date||'',customer:String(r.customer||'Walk-in Customer'),mobile:String(r.mobile||''),
          medicine:String(r.medicine||''),unit:String(r.unit||''),batchNo:String(r.batchNo||''),qty:Number(r.qty||0),rate:Number(r.rate||0),
          discount:Number(r.discount||0),tax:Number(r.tax||0),baseAmount:Number(r.baseAmount||0),taxableAmount:Number(r.taxableAmount||0),amount:Number(r.amount||0),payment:String(r.payment||'Cash'),paymentStatus:String(r.paymentStatus||''),
          status:'Completed',returnedQty:0
        }});
        return send(response,200,{rows,stats:{totalInvoices,totalQuantity,totalSales,averageInvoice:totalInvoices?totalSales/totalInvoices:0,totalReturns},page,limit,total:totalRows,pages:Math.max(1,Math.ceil(totalRows/limit))});
      }catch(e){return send(response,400,{error:e.message||'Sold items could not be loaded.'})}
    }

    if(identity && request.method==='GET' && url.pathname==='/api/entity-summary'){
      try{
        const sid=Number(identity.shopId),type=String(url.searchParams.get('type')||'').toLowerCase();
        if(!['customers','suppliers'].includes(type))return send(response,400,{error:'Valid entity summary type is required.'});
        if(type==='customers'){
          const total=Number(await mysqlQuery(`SELECT COUNT(*) FROM customers WHERE shop_id=${sid}`)||0);
          const fresh=Number(await mysqlQuery(`SELECT COUNT(*) FROM customers WHERE shop_id=${sid} AND created_at>=DATE_FORMAT(CURDATE(),'%Y-%m-01')` )||0);
          const sales=Number(await mysqlQuery(`SELECT COALESCE(SUM(grand_total),0) FROM invoices WHERE shop_id=${sid} AND status='COMPLETED'` )||0);
          const due=await dueSnapshotForShop(sid,'sale');
          const outstanding=Number(due.total||0);
          const credit=new Set((due.records||[]).filter(x=>Number(x.balance||0)>0&&Number(x.partyId||0)>0).map(x=>Number(x.partyId))).size;
          return send(response,200,{summary:{total,fresh,totalPurchase:sales,outstanding,credit}});
        }
        const total=Number(await mysqlQuery(`SELECT COUNT(*) FROM suppliers WHERE shop_id=${sid}`)||0);
        const active=Number(await mysqlQuery(`SELECT COUNT(DISTINCT supplier_id) FROM purchases WHERE shop_id=${sid} AND status<>'CANCELLED' AND supplier_id IS NOT NULL` )||0);
        const purchases=Number(await mysqlQuery(`SELECT COALESCE(SUM(total_amount),0) FROM purchases WHERE shop_id=${sid} AND status<>'CANCELLED'` )||0);
        const due=await dueSnapshotForShop(sid,'purchase');
        let outstanding=Number(due.total||0);
        let credit=new Set((due.records||[]).filter(x=>Number(x.balance||0)>0&&Number(x.partyId||0)>0).map(x=>Number(x.partyId))).size;
        if(!outstanding){
          const fallback=await mysqlQuery(`SELECT COALESCE(SUM(GREATEST(0,p.total_amount-COALESCE(p.paid_amount,0)-COALESCE((SELECT SUM(rr.return_amount) FROM returns rr WHERE rr.shop_id=p.shop_id AND rr.return_type='PURCHASE' AND rr.reference_id=p.id),0))),0),COUNT(DISTINCT CASE WHEN GREATEST(0,p.total_amount-COALESCE(p.paid_amount,0)-COALESCE((SELECT SUM(rr2.return_amount) FROM returns rr2 WHERE rr2.shop_id=p.shop_id AND rr2.return_type='PURCHASE' AND rr2.reference_id=p.id),0))>0 THEN p.supplier_id END) FROM purchases p WHERE p.shop_id=${sid} AND p.status<>'CANCELLED' AND LOWER(TRIM(COALESCE(p.payment_mode,'')))='credit'`);
          const fa=String(fallback||'').split('\t'); outstanding=Number(fa[0]||0); if(!credit) credit=Number(fa[1]||0);
        }
        return send(response,200,{summary:{total,active,totalPurchase:purchases,outstanding,credit}});
      }catch(e){return send(response,400,{error:e.message||'Entity summary could not be loaded.'})}
    }

    if(identity && request.method==='GET' && url.pathname==='/api/entity-detail'){
      try{
        await ensureExtendedSchema();
        try{await ensureTransactionEntityIntegrity()}catch(e){console.warn('Entity detail identity repair skipped:',e.message)}
        try{await ensureSupplierIdentityIntegrity()}catch(e){console.warn('Entity detail supplier identity repair skipped:',e.message)}
        const sid=Number(identity.shopId),type=String(url.searchParams.get('type')||'').toLowerCase(),id=Number(url.searchParams.get('id')||0);
        if(!['customer','supplier'].includes(type)||!Number.isSafeInteger(id)||id<=0)return send(response,400,{error:'Valid entity details are required.'});
        if(type==='customer'){
          const out=await mysqlQuery(`SELECT id,customer_id,name,customer_type,mobile,email,address,city,state,pin,doctor,prescription FROM customers WHERE id=${id} AND shop_id=${sid} LIMIT 1`);
          if(!out)return send(response,404,{error:'Customer not found.'});
          const a=out.split('\t');
          const invOut=await mysqlQuery(`SELECT i.id,i.invoice_no,i.invoice_date,i.grand_total,i.paid_amount,i.balance_amount,i.payment_mode,i.payment_status FROM invoices i WHERE i.shop_id=${sid} AND i.customer_id=${id} AND i.status='COMPLETED' ORDER BY i.invoice_date DESC,i.id DESC LIMIT 50`);
          const invoices=parseLines(invOut).map(x=>{const v=x.split('\t');return {id:Number(v[0]),invoice:v[1]||'',date:v[2]||'',total:Number(v[3]||0),paid:Number(v[4]||0),balance:Number(v[5]||0),payment:v[6]||'',status:v[7]||''}});
          const due=await dueSnapshotForShop(sid,'sale'),dueMap=new Map();for(const x of (due.records||[])){if(Number(x.partyId)===Number(a[0]))dueMap.set(Number(x.id),Number(x.balance||0));}
          invoices.forEach(x=>{if(dueMap.has(x.id))x.balance=dueMap.get(x.id)});
          return send(response,200,{entity:{id:Number(a[0]),customerId:a[1]||'',name:a[2]||'',customerType:a[3]||'Retail',mobile:a[4]||'',email:a[5]||'',address:a[6]||'',city:a[7]||'',state:a[8]||'',pin:a[9]||'',doctor:a[10]||'',prescription:a[11]||''},summary:{totalPurchase:invoices.reduce((s,x)=>s+x.total,0),outstanding:invoices.reduce((s,x)=>s+x.balance,0),invoices:invoices.length,lastPurchase:invoices[0]?.date||''},transactions:invoices});
        }
        const out=await mysqlQuery(`SELECT id,supplier_id,name,mobile,email,address,city,state,pin,gstin,supplier_invoice,payment_mode FROM suppliers WHERE id=${id} AND shop_id=${sid} LIMIT 1`);
        if(!out)return send(response,404,{error:'Supplier not found.'});
        const a=out.split('\t');
        const purOut=await mysqlQuery(`SELECT p.id,p.order_no,p.purchase_date,p.total_amount,p.paid_amount,p.payment_mode,p.status FROM purchases p WHERE p.shop_id=${sid} AND p.supplier_id=${id} AND p.status<>'CANCELLED' ORDER BY p.purchase_date DESC,p.id DESC LIMIT 50`);
        const purchases=parseLines(purOut).map(x=>{const v=x.split('\t');return {id:Number(v[0]),orderNo:v[1]||'',date:v[2]||'',total:Number(v[3]||0),paid:Number(v[4]||0),balance:Math.max(0,Number(v[3]||0)-Number(v[4]||0)),payment:v[5]||'',status:v[6]||''}});
        const due=await dueSnapshotForShop(sid,'purchase'),dueMap=new Map();for(const x of (due.records||[])){if(Number(x.partyId)===Number(a[0]))dueMap.set(Number(x.id),Number(x.balance||0));}
        purchases.forEach(x=>{if(dueMap.has(x.id))x.balance=dueMap.get(x.id)});
        return send(response,200,{entity:{id:Number(a[0]),supplierId:a[1]||'',name:a[2]||'',mobile:a[3]||'',email:a[4]||'',address:a[5]||'',city:a[6]||'',state:a[7]||'',pin:a[8]||'',gstin:a[9]||'',supplierInvoice:a[10]||'',paymentMode:a[11]||''},summary:{totalPurchase:purchases.reduce((s,x)=>s+x.total,0),outstanding:purchases.reduce((s,x)=>s+x.balance,0),orders:purchases.length,lastPurchase:purchases[0]?.date||''},transactions:purchases});
      }catch(e){return send(response,400,{error:e.message||'Entity details could not be loaded.'})}
    }

    if(identity && request.method==='GET' && url.pathname==='/api/notifications'){
      try{
        await ensureInventorySchema();
        try{await ensureTransactionEntityIntegrity()}catch(e){console.warn('Notification identity repair skipped:',e.message)}
        try{await ensureSupplierIdentityIntegrity()}catch(e){console.warn('Notification supplier identity repair skipped:',e.message)}
        const sid=Number(identity.shopId),uid=Number(identity.userId);
        const settingsOut=await mysqlQuery(`SELECT low_stock,expiry_days,notify_low_stock,notify_expiry FROM shop_settings WHERE shop_id=${sid} LIMIT 1`).catch(()=>null);
        const ss=String(settingsOut||'').split('\t'),low=Math.max(1,Number(ss[0]||10)||10),expiryDays=Math.max(1,Number(ss[1]||60)||60);
        const notifications=[];
        const push=(id,type,title,message,page,meta={})=>notifications.push({id:String(id),type,title,message,page,createdAt:meta.createdAt||new Date().toISOString(),severity:meta.severity||'info'});
        if(Number(ss[2]??1)!==0){
          const out=await mysqlQuery(`SELECT m.id,m.name,COALESCE(SUM(b.quantity),0) FROM medicines m LEFT JOIN medicine_batches b ON b.medicine_id=m.id AND b.shop_id=${sid} WHERE m.shop_id=${sid} AND m.active=1 GROUP BY m.id,m.name HAVING COALESCE(SUM(b.quantity),0)<=${low} ORDER BY COALESCE(SUM(b.quantity),0),m.name LIMIT 10`);
          parseLines(out).forEach(line=>{const a=line.split('\t');push(`low-stock:${a[0]}`,'alert','Low stock alert',`${a[1]} stock is low (${Number(a[2]||0)} left)`,'inventory',{severity:'warning'})});
        }
        if(Number(ss[3]??1)!==0){
          const out=await mysqlQuery(`SELECT m.id,m.name,b.batch_no,b.expiry_date,DATEDIFF(b.expiry_date,CURDATE()) FROM medicine_batches b JOIN medicines m ON m.id=b.medicine_id WHERE b.shop_id=${sid} AND m.shop_id=${sid} AND b.quantity>0 AND b.expiry_date IS NOT NULL AND b.expiry_date<=DATE_ADD(CURDATE(),INTERVAL ${expiryDays} DAY) ORDER BY b.expiry_date LIMIT 10`);
          parseLines(out).forEach(line=>{const a=line.split('\t'),days=Number(a[4]);push(`expiry:${a[0]}:${a[2]||''}`,'alert','Medicine expiry alert',`${a[1]} will ${days<0?'expire':'expire within '+days+' days'} (batch ${a[2]||'—'})`,'inventory',{severity:days<0?'danger':'warning'})});
        }
        const saleOut=await mysqlQuery(`SELECT i.invoice_no,i.grand_total,i.invoice_date,COALESCE(c.name,'Walk-in Customer') FROM invoices i LEFT JOIN customers c ON c.id=i.customer_id AND c.shop_id=i.shop_id WHERE i.shop_id=${sid} AND i.status='COMPLETED' ORDER BY i.invoice_date DESC,i.id DESC LIMIT 5`);
        parseLines(saleOut).forEach(line=>{const a=line.split('\t');push(`sale:${a[0]}`,'sales','New sale created',`Invoice ${a[0]} created for ₹${Number(a[1]||0).toLocaleString('en-IN',{minimumFractionDigits:2})}`,'sold-items',{createdAt:a[2]||undefined})});
        const purchaseOut=await mysqlQuery(`SELECT p.order_no,p.purchase_date,p.total_amount,COALESCE(s.name,'Supplier') FROM purchases p LEFT JOIN suppliers s ON s.shop_id=p.shop_id AND (s.id=p.supplier_id OR CAST(s.supplier_id AS CHAR)=CAST(p.supplier_id AS CHAR) OR (CAST(p.supplier_id AS UNSIGNED)>0 AND RIGHT(CAST(s.supplier_id AS CHAR),6)=LPAD(CAST(p.supplier_id AS UNSIGNED),6,'0'))) WHERE p.shop_id=${sid} AND p.status<>'CANCELLED' ORDER BY p.purchase_date DESC,p.id DESC LIMIT 5`);
        parseLines(purchaseOut).forEach(line=>{const a=line.split('\t');push(`purchase:${a[0]}`,'purchase','Purchase order received',`Order ${a[0]} received from ${a[3]||'Supplier'}`,'purchases',{createdAt:a[1]||undefined})});
        const custOut=await mysqlQuery(`SELECT id,name,created_at FROM customers WHERE shop_id=${sid} ORDER BY created_at DESC,id DESC LIMIT 3`);
        parseLines(custOut).forEach(line=>{const a=line.split('\t');push(`customer:${a[0]}`,'sales','New customer added',`${a[1]} has been added as a new customer`,'customers',{createdAt:a[2]||undefined})});
         const paymentOut=await mysqlQuery(`SELECT pt.id,pt.transaction_type,pt.amount,pt.paid_at,COALESCE(i.invoice_no,p.order_no,''),COALESCE(c.name,s.name,'') FROM payment_transactions pt LEFT JOIN invoices i ON i.id=pt.invoice_id AND i.shop_id=pt.shop_id LEFT JOIN purchases p ON p.id=pt.purchase_id AND p.shop_id=pt.shop_id LEFT JOIN customers c ON c.id=i.customer_id AND c.shop_id=pt.shop_id LEFT JOIN suppliers s ON s.id=p.supplier_id AND s.shop_id=pt.shop_id WHERE pt.shop_id=${sid} AND pt.payment_status='PAID' ORDER BY pt.paid_at DESC,pt.id DESC LIMIT 20`);
         parseLines(paymentOut).forEach(line=>{const a=line.split('\t'),isPurchase=String(a[1]||'').toUpperCase().includes('PURCHASE'),ref=a[4]||'transaction';push(`payment:${a[0]}`,isPurchase?'purchase':'sales','Payment received',`${isPurchase?'Purchase':'Sales'} payment of ₹${Number(a[2]||0).toLocaleString('en-IN',{minimumFractionDigits:2})} recorded for ${ref}${a[5]?` · ${a[5]}`:''}`,isPurchase?'purchases':'sold-items',{createdAt:a[3]||undefined})});
         const returnOut=await mysqlQuery(`SELECT r.id,r.return_type,r.return_no,r.return_date,r.return_amount,r.reference_id,COALESCE(i.invoice_no,p.order_no,'') FROM returns r LEFT JOIN invoices i ON r.return_type='SALE' AND i.id=r.reference_id AND i.shop_id=r.shop_id LEFT JOIN purchases p ON r.return_type='PURCHASE' AND p.id=r.reference_id AND p.shop_id=r.shop_id WHERE r.shop_id=${sid} ORDER BY r.return_date DESC,r.id DESC LIMIT 20`);
         parseLines(returnOut).forEach(line=>{const a=line.split('\t'),isPurchase=String(a[1]||'').toUpperCase()==='PURCHASE';push(`return:${a[0]}`,isPurchase?'purchase':'sales',isPurchase?'Purchase return created':'Sales return created',`${a[2]||'Return'} for ${a[6]||'reference'} · ₹${Number(a[4]||0).toLocaleString('en-IN',{minimumFractionDigits:2})}`,isPurchase?'purchases':'returns',{createdAt:a[3]||undefined})});
         const financeOut=await mysqlQuery(`SELECT id,entry_type,title,amount,entry_date FROM expenses_income WHERE shop_id=${sid} ORDER BY created_at DESC,id DESC LIMIT 20`).catch(()=>null);
         parseLines(financeOut).forEach(line=>{const a=line.split('\t');push(`finance:${a[0]}`,'system',String(a[1]||'').toUpperCase()==='INCOME'?'Income recorded':'Expense recorded',`${a[2]||a[1]||'Finance entry'} · ₹${Number(a[3]||0).toLocaleString('en-IN',{minimumFractionDigits:2})}`,'expenses',{createdAt:a[4]||undefined})});
         const staffOut=await mysqlQuery(`SELECT id,name,role,created_at FROM users WHERE shop_id=${sid} AND id<>${uid} AND COALESCE(account_status,'ACTIVE')<>'DELETED' ORDER BY created_at DESC,id DESC LIMIT 10`).catch(()=>null);
         parseLines(staffOut).forEach(line=>{const a=line.split('\t');push(`staff:${a[0]}`,'system','Staff/User account',`${a[1]||'User'} (${a[2]||'STAFF'}) is registered in this shop`,'staff',{createdAt:a[3]||undefined})});
        const due=await dueSnapshotForShop(sid,'sale');
        if(Number(due.total||0)>0)push('sales-dues:summary','payment','Payment / due reminder',`Customers have ₹${Number(due.total).toLocaleString('en-IN',{minimumFractionDigits:2})} outstanding`,'sales-dues',{severity:'warning'});
        const readRaw=await mysqlQuery(`SELECT state_value FROM app_state WHERE shop_id=${sid} AND state_key=${sqlLiteral('notificationsRead:'+uid)} LIMIT 1`).catch(()=>null);
        let readIds=[];try{const parsed=readRaw?JSON.parse(readRaw):[];readIds=Array.isArray(parsed)?parsed:(Array.isArray(parsed.ids)?parsed.ids:[])}catch{}
        notifications.sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0));
        return send(response,200,{notifications,unreadCount:notifications.filter(x=>!readIds.includes(x.id)).length,readIds});
      }catch(e){return send(response,400,{error:e.message||'Notifications could not be loaded.'})}
    }

    if(identity && request.method==='POST' && url.pathname==='/api/notifications/read'){
      try{
        const sid=Number(identity.shopId),uid=Number(identity.userId),body=await readJson(request);
        const key=sqlLiteral('notificationsRead:'+uid);
        let ids=[];
        const existing=await mysqlQuery(`SELECT state_value FROM app_state WHERE shop_id=${sid} AND state_key=${key} LIMIT 1`).catch(()=>null);
        try{const parsed=existing?JSON.parse(existing):[];ids=Array.isArray(parsed)?parsed:(Array.isArray(parsed.ids)?parsed.ids:[])}catch{}
        if(body.all===true){
          const current=Array.isArray(body.ids)?body.ids.map(String):[];
          ids=[...new Set([...ids,...current])];
        }else if(body.id)ids=[...new Set([...ids,String(body.id)])];
        ids=ids.slice(-500);
        await mysqlQuery(`INSERT INTO app_state (shop_id,state_key,state_value) VALUES (${sid},${key},${sqlLiteral(JSON.stringify(ids))}) ON DUPLICATE KEY UPDATE state_value=${sqlLiteral(JSON.stringify(ids))},updated_at=CURRENT_TIMESTAMP`);
        return send(response,200,{saved:true,readIds:ids});
      }catch(e){return send(response,400,{error:e.message||'Notification state could not be saved.'})}
    }

    if(request.method==='GET'){
      const requested=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname).replace(/^\/+/, '');
      const file=path.resolve(__dirname,requested);if(requested.split(/[\\/]/).some(part=>part.startsWith('.'))||!file.startsWith(__dirname)||!fs.existsSync(file))return send(response,404,{error:'Not found'});
      const ext=path.extname(file).toLowerCase();
      const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.pdf':'application/pdf'};
      const type=types[ext]||'application/octet-stream';
      const stat=fs.statSync(file);
      const etag='\"'+stat.size.toString(16)+'-'+Math.floor(stat.mtimeMs).toString(16)+'\"';
      if(request.headers['if-none-match']===etag){
        response.writeHead(304,{'ETag':etag,'Cache-Control':ext==='.html'?'no-cache':'public, max-age=600, must-revalidate'});
        return response.end();
      }
      const cacheControl=ext==='.html'?'no-cache':'public, max-age=600, must-revalidate';
      const canGzip=!['.png','.jpg','.jpeg','.webp','.pdf'].includes(ext) && /gzip/i.test(String(request.headers['accept-encoding']||''));
      const headers={'Content-Type':type,'Cache-Control':cacheControl,'ETag':etag,'Vary':'Accept-Encoding'};
      if(canGzip){
        headers['Content-Encoding']='gzip';
        response.writeHead(200,headers);
        return fs.createReadStream(file).pipe(zlib.createGzip({level:6})).pipe(response);
      }
      response.writeHead(200,headers);
      return fs.createReadStream(file).pipe(response);
    }
  }catch(error){return send(response,500,{error:error.message})}
});
const port=process.env.PORT||3000;
cleanupExpiredAccounts();
setInterval(cleanupExpiredAccounts,60*60*1000);
server.listen(port,()=>{fs.writeFileSync(path.join(__dirname,'server.pid'),String(process.pid));console.log(`Medical Store Management System running at http://localhost:${port}`)});
function clearPid(){try{fs.unlinkSync(path.join(__dirname,'server.pid'))}catch{}}
process.on('SIGINT',clearPid);process.on('SIGTERM',clearPid);
