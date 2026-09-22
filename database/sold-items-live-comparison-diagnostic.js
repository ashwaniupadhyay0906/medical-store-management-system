
const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

const ROOT = process.cwd();
function loadEnv() {
  const file = path.join(ROOT, ".env");
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 0) continue;
    const k = line.slice(0,i).trim();
    let v = line.slice(i+1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v=v.slice(1,-1);
    if (!(k in process.env)) process.env[k]=v;
  }
}
function walk(dir,out=[]) {
  let es=[]; try{es=fs.readdirSync(dir,{withFileTypes:true})}catch{return out}
  for(const e of es){
    if(["node_modules",".git","uploads","dist","build"].includes(e.name)) continue;
    const f=path.join(dir,e.name);
    if(e.isDirectory()) walk(f,out);
    else if(/\.(js|mjs|cjs|html)$/.test(e.name)) out.push(f);
  }
  return out;
}
const rel=f=>path.relative(ROOT,f).replaceAll("\\","/");

async function main(){
  loadEnv();
  const cfg={
    host:process.env.DB_HOST||"127.0.0.1",
    port:Number(process.env.DB_PORT||3306),
    database:process.env.DB_NAME||"pragati_medical_store",
    user:process.env.DB_USER||"root",
    password:process.env.DB_PASSWORD||""
  };
  console.log("========================================");
  console.log("SOLD ITEMS — LIVE DATA COMPARISON");
  console.log("========================================");
  console.log("READ ONLY — NO INSERT / UPDATE / DELETE");
  console.log(`Database: ${cfg.host}:${cfg.port}/${cfg.database}`);
  console.log(`SHOP_ID env: ${process.env.SHOP_ID||"(not set)"}`);

  const db=await mysql.createConnection(cfg);
  try{
    const [counts]=await db.query(`
      SELECT shop_id, COUNT(*) total, MIN(invoice_date) first_date, MAX(invoice_date) last_date
      FROM invoices GROUP BY shop_id ORDER BY shop_id
    `);
    console.log("\nINVOICES BY SHOP");
    console.table(counts);

    const shopIds=[...new Set(counts.map(r=>Number(r.shop_id)))];
    for(const shopId of shopIds){
      const [invoices]=await db.query(`
        SELECT id, shop_id, invoice_no, invoice_date, customer_id,
               subtotal, discount_amount, tax_amount, total_amount,
               paid_amount, due_amount, payment_mode, payment_status, status
        FROM invoices WHERE shop_id=? ORDER BY id DESC LIMIT 10
      `,[shopId]);
      console.log(`\n=== SHOP ${shopId} — LATEST INVOICES ===`);
      console.table(invoices);

      for(const inv of invoices.slice(0,3)){
        const [items]=await db.query(`
          SELECT ii.id, ii.invoice_id, ii.medicine_id, ii.batch_id,
                 ii.quantity, ii.rate, ii.discount_percent, ii.gst_percent, ii.amount,
                 m.name medicine_name, mb.batch_no, mb.mrp
          FROM invoice_items ii
          LEFT JOIN medicines m ON m.id=ii.medicine_id
          LEFT JOIN medicine_batches mb ON mb.id=ii.batch_id
          WHERE ii.invoice_id=? ORDER BY ii.id
        `,[inv.id]);
        console.log(`\nITEMS — ${inv.invoice_no}`);
        console.table(items);

        const [payments]=await db.query(
          "SELECT * FROM payment_transactions WHERE invoice_id=? ORDER BY id",[inv.id]);
        console.log(`PAYMENTS — ${inv.invoice_no}`);
        console.table(payments);

        const [returns]=await db.query(`
          SELECT r.*, ri.*
          FROM returns r LEFT JOIN return_items ri ON ri.return_id=r.id
          WHERE r.invoice_id=? ORDER BY r.id,ri.id
        `,[inv.id]);
        console.log(`RETURNS — ${inv.invoice_no}`);
        console.table(returns);
      }
    }

    const [pms]=await db.query(`
      SELECT id,shop_id,invoice_no,invoice_date,total_amount,paid_amount,due_amount,
             payment_mode,payment_status,status
      FROM invoices WHERE invoice_no LIKE '%PMS%' ORDER BY id DESC LIMIT 50
    `);
    console.log("\nPMS INVOICES IN LIVE DB");
    console.table(pms);

    const files=walk(ROOT);
    const patterns=[
      ["renderSoldItems",/\brenderSoldItems\s*\(/i],
      ["storeData().sales",/storeData\s*\(\s*\)\s*\.sales\b/i],
      ["sold-items API",/\/api\/[^"'`]*sold[^"'`]*/i],
      ["Sold Items fetch",/fetch\s*\(\s*[^)]*sold/i],
      ["Sold filter controls",/sold-items-(search|filter|results)/i]
    ];
    const hits=[];
    for(const f of files){
      let s="";try{s=fs.readFileSync(f,"utf8")}catch{continue}
      for(const [label,re] of patterns) if(re.test(s)) hits.push({label,file:rel(f)});
    }
    console.log("\nSOURCE ROUTING CLUES");
    console.table(hits);

    console.log("\n========================================");
    console.log("COMPARISON COMPLETE — DATABASE NOT MODIFIED");
    console.log("========================================");
  }finally{await db.end()}
}
main().catch(e=>{console.error("\nDIAGNOSTIC ERROR:",e.message);process.exitCode=1});
