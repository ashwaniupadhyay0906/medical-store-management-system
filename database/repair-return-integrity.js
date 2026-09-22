/*
 * Pragati Medical Store — REAL return integrity diagnostic + repair (V4)
 *
 * Important: this tool is intentionally independent of browser/localStorage state.
 * If SHOP_ID is not supplied it scans EVERY shop in the database. Older versions
 * silently inspected shop 1, which could produce "Problems: 0" while the logged-in
 * shop had broken return rows.
 *
 * Detects:
 *  - cumulative over-returns (e.g. 150 + 150 + 150 against 250 sold)
 *  - duplicate monetary return rows
 *  - return rows with missing return_items
 *  - return_items that cannot be matched to the original invoice line
 *  - stale/wrong source_item_id
 *  - negative/zero/invalid quantities and amounts
 *
 * Default is READ ONLY. Use --apply to repair.
 */
const mysql=require('mysql2/promise');
const fs=require('fs'),path=require('path'),os=require('os');
function loadEnv(){
  const files=[path.join(os.homedir(),'PragatiMedicalStoreData','.env'),path.join(__dirname,'..','.env')];
  for(const f of files){
    if(!fs.existsSync(f))continue;
    for(const line of fs.readFileSync(f,'utf8').split(/\r?\n/)){
      const m=line.match(/^\s*([^#=]+)=(.*)\s*$/);
      if(m&&!process.env[m[1]])process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'');
    }
  }
}
loadEnv();
const cfg={host:process.env.DB_HOST||'127.0.0.1',port:Number(process.env.DB_PORT||3306),database:process.env.DB_NAME||'pragati_medical_store',user:process.env.DB_USER||'pragati_app',password:process.env.DB_PASSWORD||''};
const apply=process.argv.includes('--apply');
const explicitShop=Number(process.env.SHOP_ID||0)||0;
const norm=v=>String(v??'').trim().toLowerCase();
const num=v=>Number.isFinite(Number(v))?Number(v):0;
const money=n=>`₹${num(n).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
const parseLines=out=>String(out??'').split(/\r?\n/).filter(Boolean);

async function tableExists(db,name){
  return Number(await db.query(`SELECT COUNT(*) c FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=?`,[name]).then(([r])=>r[0].c))===1;
}
async function columns(db,table){
  const [r]=await db.query(`SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=?`,[table]);
  return new Set(r.map(x=>x.column_name));
}
async function trashReturn(db,shop,row,items,reason){
  const snapshot={record:{id:row.id,shopId:shop,returnNo:row.return_no,returnType:row.return_type,referenceId:row.reference_id,returnDate:row.return_date,reason:row.reason||'',returnAmount:num(row.return_amount),revisedAmount:num(row.revised_amount)},items,repairReason:reason,repairedAt:new Date().toISOString()};
  await db.query(`INSERT INTO deleted_records (shop_id,entity_type,entity_id,display_name,record_snapshot,expires_at,deleted_from,original_location) VALUES (?,'RETURN',?,?,?,DATE_ADD(NOW(),INTERVAL 30 DAY),'Returns → Integrity Repair','Returns → Integrity Repair')`,[shop,row.id,row.return_no,JSON.stringify(snapshot)]);
}

async function main(){
  const db=await mysql.createConnection(cfg);
  console.log(`Database: ${cfg.host}:${cfg.port}/${cfg.database}`);
  const [shops]=await db.query(`SELECT id,name FROM shops ORDER BY id`);
  const targets=explicitShop?shops.filter(s=>Number(s.id)===explicitShop):shops;
  if(!targets.length){console.log(`No matching shop found. SHOP_ID=${explicitShop||'(auto)'}`);await db.end();return;}
  console.log(`Shop scope: ${targets.map(s=>`${s.id}=${s.name}`).join(', ')}`);
  let problems=0,changed=0,trashed=0;

  for(const shopRow of targets){
    const shop=Number(shopRow.id);
    const [invoices]=await db.query(`SELECT id,invoice_no,grand_total,paid_amount,balance_amount,status FROM invoices WHERE shop_id=? AND status='COMPLETED' ORDER BY id`,[shop]);
    const [allReturns]=await db.query(`SELECT id,return_no,return_type,reference_id,return_date,reason,return_amount,revised_amount FROM returns WHERE shop_id=? ORDER BY return_date,id`,[shop]);
    console.log(`\nShop ${shop} (${shopRow.name}): ${invoices.length} completed invoices, ${allReturns.length} return rows`);
    const saleReturns=allReturns.filter(r=>String(r.return_type).toUpperCase()==='SALE');
    const byRef=new Map();
    for(const r of saleReturns){if(!byRef.has(Number(r.reference_id)))byRef.set(Number(r.reference_id),[]);byRef.get(Number(r.reference_id)).push(r)}

    for(const inv of invoices){
      const rows=byRef.get(Number(inv.id))||[];
      if(!rows.length)continue;
      const [src]=await db.query(`SELECT id,medicine_id,medicine_name,batch_no,quantity,rate,amount FROM invoice_items WHERE invoice_id=? ORDER BY id`,[inv.id]);
      const sourceByPair=new Map(),sourceByName=new Map();
      for(const x of src){
        const pair=`${num(x.medicine_id)}|${norm(x.batch_no)}`;
        const name=`${norm(x.medicine_name)}|${norm(x.batch_no)}`;
        const row={id:num(x.id),medicineId:num(x.medicine_id),name:String(x.medicine_name||''),batch:String(x.batch_no||''),qty:num(x.quantity),rate:num(x.rate),amount:num(x.amount)};
        if(!sourceByPair.has(pair))sourceByPair.set(pair,row);
        if(!sourceByName.has(name))sourceByName.set(name,row);
      }
      const used=new Map();
      let rawMoney=0,effectiveMoney=0;
      for(const r of rows){
        const [items]=await db.query(`SELECT id,medicine_id,medicine_name,batch_no,quantity,rate,amount,source_item_id FROM return_items WHERE return_id=? ORDER BY id`,[r.id]);
        rawMoney+=num(r.return_amount);
        if(!items.length){
          const remainingMoney=Math.max(0,num(inv.grand_total)-effectiveMoney);
          const keepMoney=Math.min(num(r.return_amount),remainingMoney);
          if(num(r.return_amount)>keepMoney+0.005){
            problems++;
            console.log(`INVALID ${r.return_no} → ${inv.invoice_no}: no return_items; cumulative return money ${money(rawMoney)} exceeds invoice ${money(inv.grand_total)}. Keep ${money(keepMoney)}, excess ${money(num(r.return_amount)-keepMoney)}`);
            if(apply){
              await db.beginTransaction();
              try{
                await trashReturn(db,shop,r,items,'Monetary over-return / duplicate row with no return_items');
                await db.query(`DELETE FROM returns WHERE id=? AND shop_id=?`,[r.id,shop]);
                await db.commit();trashed++;
              }catch(e){await db.rollback();throw e}
            }
          }else if(num(r.return_amount)>0){
            effectiveMoney+=keepMoney;
            if(apply && Math.abs(keepMoney-num(r.return_amount))>0.005){
              await db.query(`UPDATE returns SET return_amount=?, revised_amount=? WHERE id=? AND shop_id=?`,[keepMoney,Math.max(0,num(inv.grand_total)-effectiveMoney),r.id,shop]);
              changed++;
            }
          }
          continue;
        }
        let rowEffective=0,rowExcess=0,unmatched=false;
        for(const x of items){
          const source=sourceByPair.get(`${num(x.medicine_id)}|${norm(x.batch_no)}`)||sourceByName.get(`${norm(x.medicine_name)}|${norm(x.batch_no)}`);
          if(!source){unmatched=true;rowExcess+=Math.max(0,num(x.quantity));continue;}
          const key=`${source.medicineId}|${norm(source.batch)}`;
          const already=num(used.get(key));
          const keep=Math.min(Math.max(0,num(x.quantity)),Math.max(0,source.qty-already));
          used.set(key,already+keep);
          rowEffective+=num(x.quantity)>0?num(x.amount)*(keep/num(x.quantity)):0;
          rowExcess+=Math.max(0,num(x.quantity)-keep);
          if(num(x.source_item_id)!==source.id || num(x.medicine_id)!==source.medicineId || norm(x.batch_no)!==norm(source.batch))unmatched=true;
        }
        const remainingInvoice=Math.max(0,num(inv.grand_total)-effectiveMoney);
        const cappedRowMoney=Math.min(rowEffective,remainingInvoice);
        effectiveMoney+=cappedRowMoney;
        const rowProblem=unmatched||rowExcess>0||Math.abs(num(r.return_amount)-rowEffective)>0.005||cappedRowMoney+0.005<rowEffective;
        if(rowProblem){
          problems++;
          console.log(`INVALID ${r.return_no} → ${inv.invoice_no}: stored ${money(r.return_amount)}, effective ${money(cappedRowMoney)}, excess qty ${rowExcess}${unmatched?' (source identity mismatch)':''}`);
          if(apply){
            await db.beginTransaction();
            try{
              const [freshItems]=await db.query(`SELECT id,medicine_id,medicine_name,batch_no,quantity,rate,amount,source_item_id FROM return_items WHERE return_id=? ORDER BY id`,[r.id]);
              const repairUsed=new Map(); let newAmount=0;
              for(const x of freshItems){
                const source=sourceByPair.get(`${num(x.medicine_id)}|${norm(x.batch_no)}`)||sourceByName.get(`${norm(x.medicine_name)}|${norm(x.batch_no)}`);
                if(!source){await db.query(`DELETE FROM return_items WHERE id=? AND return_id=?`,[x.id,r.id]);continue;}
                const key=`${source.medicineId}|${norm(source.batch)}`;const already=num(repairUsed.get(key));const oldQty=Math.max(0,num(x.quantity));const keep=Math.min(oldQty,Math.max(0,source.qty-already));repairUsed.set(key,already+keep);
                if(keep<=0){
                  if(oldQty>0)await adjustStock(db,shop,source.medicineId,source.batch,oldQty,'SALE',r.id);
                  await db.query(`DELETE FROM return_items WHERE id=? AND return_id=?`,[x.id,r.id]);continue;
                }
                const newAmountLine=oldQty>0?num(x.amount)*(keep/oldQty):0;
                if(keep<oldQty)await adjustStock(db,shop,source.medicineId,source.batch,oldQty-keep,'SALE',r.id);
                await db.query(`UPDATE return_items SET medicine_id=?,medicine_name=?,batch_no=?,source_item_id=?,quantity=?,amount=? WHERE id=? AND return_id=?`,[source.medicineId,source.name,source.batch,source.id,keep,newAmountLine,x.id,r.id]);
                newAmount+=newAmountLine;
              }
              if(newAmount<=0){
                await trashReturn(db,shop,r,freshItems,'Return had no valid quantity after cumulative integrity repair');
                await db.query(`DELETE FROM return_items WHERE return_id=?`,[r.id]);
                await db.query(`DELETE FROM returns WHERE id=? AND shop_id=?`,[r.id,shop]);trashed++;
              }else{
                await db.query(`UPDATE returns SET return_amount=?, revised_amount=? WHERE id=? AND shop_id=?`,[newAmount,Math.max(0,num(inv.grand_total)-newAmount),r.id,shop]);changed++;
              }
              await db.commit();
            }catch(e){await db.rollback();throw e}
          }
        }
      }
      if(rawMoney>num(inv.grand_total)+0.005){
        console.log(`  Summary ${inv.invoice_no}: stored returns ${money(rawMoney)} > invoice ${money(inv.grand_total)}; effective returns are capped.`);
      }
    }
  }
  console.log(`\nReturn integrity scan complete. Problems: ${problems}. ${apply?`Adjusted: ${changed}. Moved to Trash: ${trashed}.`:'READ ONLY — no records changed.'}`);
  if(!apply&&problems)console.log('To repair: npm run db:repair-returns:apply');
  await db.end();
}

async function adjustStock(db,shop,medicineId,batch,qty,type,returnId){
  if(qty<=0||!medicineId)return;
  const [rows]=await db.query(`SELECT id,quantity FROM medicine_batches WHERE shop_id=? AND medicine_id=? AND LOWER(TRIM(batch_no))=LOWER(TRIM(?)) ORDER BY id DESC LIMIT 1`,[shop,medicineId,batch]);
  if(!rows.length)return;
  const batchId=Number(rows[0].id),before=num(rows[0].quantity);
  const after=type==='SALE'?Math.max(0,before-qty):before+qty;
  await db.query(`UPDATE medicine_batches SET quantity=? WHERE id=? AND shop_id=?`,[after,batchId,shop]);
  await db.query(`UPDATE medicines m SET m.quantity=(SELECT COALESCE(SUM(b.quantity),0) FROM medicine_batches b WHERE b.shop_id=? AND b.medicine_id=m.id) WHERE m.id=? AND m.shop_id=?`,[shop,medicineId,medicineId,shop]);
}
main().catch(e=>{console.error(e.stack||e.message);process.exitCode=1});
