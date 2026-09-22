const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([^#=]+)=(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^[\"\']|[\"\']$/g, '');
  }
}
loadEnv(path.join(ROOT, '.env'));
loadEnv(path.join(process.env.USERPROFILE || process.env.HOME || '', 'PragatiMedicalStoreData', '.env'));

const cfg = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'pragati_medical_store',
  multipleStatements: true
};

async function main() {
  const pool = mysql.createPool({ ...cfg, waitForConnections: true, connectionLimit: 2 });
  try {
    const [fk] = await pool.query(`
      SELECT CONSTRAINT_NAME, DELETE_RULE
      FROM information_schema.REFERENTIAL_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE()
        AND TABLE_NAME = 'payment_transactions'
        AND CONSTRAINT_NAME = 'fk_payment_invoice'
      LIMIT 1
    `);

    if (!fk.length) {
      throw new Error('fk_payment_invoice was not found on payment_transactions. Check the live schema before modifying it.');
    }

    if (String(fk[0].DELETE_RULE).toUpperCase() === 'CASCADE') {
      console.log('PAYMENT INVOICE FK REPAIR: PASS (ON DELETE CASCADE already present)');
      return;
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query('ALTER TABLE payment_transactions DROP FOREIGN KEY fk_payment_invoice');
      await conn.query(`
        ALTER TABLE payment_transactions
        ADD CONSTRAINT fk_payment_invoice
        FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
      `);
      await conn.commit();
    } catch (e) {
      try { await conn.rollback(); } catch {}
      throw e;
    } finally {
      conn.release();
    }

    const [verify] = await pool.query(`
      SELECT DELETE_RULE
      FROM information_schema.REFERENTIAL_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE()
        AND TABLE_NAME = 'payment_transactions'
        AND CONSTRAINT_NAME = 'fk_payment_invoice'
      LIMIT 1
    `);
    if (!verify.length || String(verify[0].DELETE_RULE).toUpperCase() !== 'CASCADE') {
      throw new Error('FK alteration completed but verification did not report ON DELETE CASCADE.');
    }
    console.log('PAYMENT INVOICE FK REPAIR: PASS (changed existing constraint to ON DELETE CASCADE)');
  } finally {
    await pool.end();
  }
}

main().catch(err => {
  console.error('PAYMENT INVOICE FK REPAIR: FAIL');
  console.error(err.message || err);
  process.exitCode = 1;
});
