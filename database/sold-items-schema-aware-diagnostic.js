
const fs=require("fs"),path=require("path"),mysql=require("mysql2/promise");
const ROOT=process.cwd();
function env(){const f=path.join(ROOT,".env");if(!fs.existsSync(f))return;for(const l0 of fs.readFileSync(f,"utf8").split(/\r?\n/)){const l=l0.trim();if(!l||l[0]=="#")continue;const i=l.indexOf("=");if(i<0)continue;let v=l.slice(i+1).trim();if((v.startsWith('"')&&v.endsWith('"'))||(v.startsWith("'")&&v.endsWith("'")))v=v.slice(1,-1);if(!(l.slice(0,i).trim() in process.env))process.env[l.slice(0,i).trim()]=v}}
function qident(s){return "`"+String(s).replaceAll("`","``")+"`"}
function pick(cols,names){for(const n of names)if(cols.includes(n))return n;return null}
async function main(){
env();const c={host:process.env.DB_HOST||"127.0.0.1",port:+(process.env.DB_PORT||3306),database:process.env.DB_NAME||"pragati_medical_store",user:process.env.DB_USER||"root",password:process.env.DB_PASSWORD||""};
console.log("========================================\nSOLD ITEMS — SCHEMA-AWARE LIVE DIAGNOSTIC\n========================================\nREAD ONLY — NO INSERT / UPDATE / DELETE");
console.log(`Database: ${c.host}:${c.port}/${c.database}`);console.log(`SHOP_ID env: ${process.env.SHOP_ID||"(not set)"}`);
const db=await mysql.createConnection(c);
try{
const tables=["invoices","invoice_items","payment_transactions","returns","return_items","medicines","medicine_batches"];
const schema={};
for(const t of tables){const [r]=await db.query(`SHOW COLUMNS FROM ${qident(t)}`);schema[t]=r.map(x=>x.Field);console.log(`\n${t} columns:`);console.log(schema[t].join(", "))}
const inv=schema.invoices;
const shop=pick(inv,["shop_id","shopId"]),id=pick(inv,["id","invoice_id"]),no=pick(inv,["invoice_no","invoice_number","invoice"]),date=pick(inv,["invoice_date","sale_date","created_at"]);
if(!shop||!id)throw new Error("invoices schema does not expose id + shop_id/shopId");
const [counts]=await db.query(`SELECT ${qident(shop)} shop_id,COUNT(*) total${date?`,MIN(${qident(date)}) first_date,MAX(${qident(date)}) last_date`:""} FROM invoices GROUP BY ${qident(shop)} ORDER BY ${qident(shop)}`);
console.log("\nINVOICES BY SHOP");console.table(counts);
for(const sid of [...new Set(counts.map(x=>Number(x.shop_id))) ]){
const cols=[id,shop,no,date,
pick(inv,["customer_id","customerId"]),pick(inv,["subtotal","sub_total"]),pick(inv,["discount_amount","discount_total"]),pick(inv,["tax_amount","tax","gst_amount"]),pick(inv,["total_amount","grand_total","total"]),pick(inv,["paid_amount","paid"]),pick(inv,["due_amount","due","outstanding"]),pick(inv,["payment_mode","payment_method"]),pick(inv,["payment_status","status"]),pick(inv,["status"])].filter(Boolean);
const select=[...new Set(cols.filter(Boolean))].map(qident).join(",");
const [rows]=await db.query(`SELECT ${select} FROM invoices WHERE ${qident(shop)}=? ORDER BY ${qident(id)} DESC LIMIT 10`,[sid]);
console.log(`\n=== SHOP ${sid} — INVOICES ===`);console.table(rows);
for(const row of rows.slice(0,3)){
const iid=row[id], ii=schema.invoice_items;
const iId=pick(ii,["id","item_id"]),iInv=pick(ii,["invoice_id","invoiceId"]),med=pick(ii,["medicine_id","medicineId"]),batch=pick(ii,["batch_id","batchId"]),qty=pick(ii,["quantity","qty"]),rate=pick(ii,["rate","selling_rate","unit_price","price"]),disc=pick(ii,["discount_percent","discount","discount_pct"]),gst=pick(ii,["gst_percent","gst","tax_percent"]),amt=pick(ii,["amount","line_total","total"]);
const sel=[iId,iInv,med,batch,qty,rate,disc,gst,amt].filter(Boolean).map(qident).join(",");
const [items]=await db.query(`SELECT ${sel} FROM invoice_items WHERE ${qident(iInv)}=? ORDER BY ${qident(iId||iInv)}`,[iid]);
console.log(`ITEMS — ${no?row[no]:iid}`);console.table(items);
}
}
const pmsNo=pick(inv,["invoice_no","invoice_number","invoice"]);
if(pmsNo){const [pms]=await db.query(`SELECT ${qident(id)} id,${qident(shop)} shop_id,${qident(pmsNo)} invoice_no${date?`,${qident(date)} invoice_date`:""} FROM invoices WHERE ${qident(pmsNo)} LIKE '%PMS%' ORDER BY ${qident(id)} DESC LIMIT 50`);console.log("\nPMS INVOICES");console.table(pms)}
console.log("\n========================================\nSCHEMA-AWARE DIAGNOSTIC COMPLETE\nDATABASE NOT MODIFIED\n========================================");
}finally{await db.end()}}
main().catch(e=>{console.error("\nDIAGNOSTIC ERROR:",e.message);process.exitCode=1});
