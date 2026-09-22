const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const ROOT = process.cwd();
const SKIP = new Set(['node_modules', '.git', 'uploads', 'dist', 'build']);

function walk(dir, out = []) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const entry of entries) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(js|mjs|cjs|html)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function rel(file) { return path.relative(ROOT, file).replaceAll('\\', '/'); }
function env(name, fallback) { return process.env[name] || fallback; }

async function dbCheck() {
  const cfg = {
    host: env('DB_HOST', '127.0.0.1'),
    port: Number(env('DB_PORT', '3306')),
    database: env('DB_NAME', 'pragati_medical_store'),
    user: env('DB_USER', 'root'),
    password: process.env.DB_PASSWORD || ''
  };

  console.log(`\nDATABASE: ${cfg.host}:${cfg.port}/${cfg.database}`);
  const db = await mysql.createConnection(cfg);
  try {
    const [tables] = await db.query(
      'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME',
      [cfg.database]
    );
    const names = tables.map(x => x.TABLE_NAME);
    console.log(`Tables found: ${names.length}`);

    const wanted = [
      'invoices', 'invoice_items', 'sales', 'sale_items',
      'payment_transactions', 'returns', 'return_items',
      'medicines', 'medicine_batches', 'customers', 'shops'
    ];

    console.log('\nTABLE COUNTS — SELECT ONLY');
    for (const table of wanted) {
      if (!names.includes(table)) {
        console.log(`${table}: NOT FOUND`);
        continue;
      }
      const [rows] = await db.query(`SELECT COUNT(*) AS c FROM \`${table}\``);
      console.log(`${table}: ${rows[0].c}`);
    }

    if (names.includes('invoices')) {
      const [cols] = await db.query('SHOW COLUMNS FROM invoices');
      const fields = cols.map(c => c.Field);
      const shopCol = fields.find(c => ['shop_id', 'shopId'].includes(c));
      const invoiceCol = fields.find(c => ['invoice_no', 'invoice_number', 'invoice'].includes(c));
      const idCol = fields.find(c => ['id', 'invoice_id'].includes(c));
      if (shopCol) {
        const [count] = await db.query(`SELECT COUNT(*) AS c FROM invoices WHERE \`${shopCol}\`=1`);
        console.log(`\ninvoices for shop #1: ${count[0].c}`);
        if (count[0].c) {
          const select = [idCol, invoiceCol, shopCol].filter(Boolean).map(c => `\`${c}\``).join(', ');
          const order = idCol ? `\`${idCol}\` DESC` : '1';
          const [rows] = await db.query(
            `SELECT ${select} FROM invoices WHERE \`${shopCol}\`=1 ORDER BY ${order} LIMIT 10`
          );
          console.log('Latest shop #1 invoices:');
          console.table(rows);
        }
      } else {
        console.log('invoices: shop_id/shopId column not detected.');
      }
    }
  } finally {
    await db.end();
  }
}

async function main() {
  console.log('========================================');
  console.log('SOLD ITEMS — SOURCE + DB DIAGNOSTIC');
  console.log('========================================');
  console.log('READ ONLY — NO INSERT / UPDATE / DELETE');
  console.log(`Project root: ${ROOT}`);

  const files = walk(ROOT);
  console.log(`\nScanned source files: ${files.length}`);

  const checks = [
    ['Sold Items renderer', /\brenderSoldItems\s*\(/i],
    ['Local storeData().sales', /storeData\s*\(\s*\)\s*\.sales\b/i],
    ['Local sales fallback', /storeData\s*\(\s*\)\s*\.sales\s*\|\|/i],
    ['Sold Items API URL', /\/api\/[^"'`]*sold[^"'`]*/i],
    ['Fetch calls', /\bfetch\s*\(/i],
    ['Sold Items filters', /sold-items-(search|results|filter)/i],
    ['Hardcoded PMS invoice', /#?PMS-\d{4,}/i],
    ['Sales array', /\bsales\s*:\s*\[/i],
    ['Payment mode', /\bpayment[_-]?mode\b/i],
    ['Payment status', /\bpayment[_-]?status\b/i]
  ];

  const hits = [];
  for (const file of files) {
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    for (const [label, regex] of checks) if (regex.test(text)) hits.push([label, rel(file)]);
  }

  console.log('\nSOURCE FINDINGS');
  if (!hits.length) console.log('No matching source patterns found.');
  else hits.forEach(([label, file]) => console.log(`- ${label}: ${file}`));

  const local = hits.filter(x => x[0] === 'Local storeData().sales');
  const api = hits.filter(x => x[0] === 'Sold Items API URL');
  console.log('\nPRELIMINARY VERDICT');
  if (local.length && !api.length) {
    console.log('CRITICAL: Sold Items appears to read local storeData().sales instead of a dedicated live API.');
  } else if (local.length && api.length) {
    console.log('WARNING: Both local sales data and Sold Items API references exist; trace duplicates/fallbacks.');
  } else if (api.length) {
    console.log('API reference detected; reconcile API response with MySQL.');
  } else {
    console.log('No single Sold Items source was conclusively detected.');
  }

  try { await dbCheck(); }
  catch (err) { console.log(`\nDATABASE CHECK FAILED: ${err.message}`); }

  console.log('\n========================================');
  console.log('COMPLETE — DATABASE WAS NOT MODIFIED');
  console.log('========================================');
}

main().catch(err => { console.error('DIAGNOSTIC ERROR:', err); process.exitCode = 1; });
