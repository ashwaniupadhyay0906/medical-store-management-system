# v39 Sale Transaction Fix

This patch fixes the real MySQL Sale integration failure:
`You have an error in your SQL syntax ... near '; INSERT INTO invoices ...'`

The `/api/inventory/sale` durable path no longer sends the complete sale as one multi-statement SQL string. It uses one dedicated mysql2 connection and explicit transaction calls:

BEGIN -> invoice -> payment -> invoice items -> stock -> stock movements -> medicine totals -> COMMIT

Any failure rolls back the entire sale.

Existing UI, shop name, database name, and other tested flows are unchanged.

Validation performed:
- `node --check server.js` PASS
- Package version bumped to 1.0.32

Run on Windows:
1. `npm install`
2. `npm run db:preflight`
3. `npm run test:live`
4. `npm run test:finance`
5. `npm run test:modules`
