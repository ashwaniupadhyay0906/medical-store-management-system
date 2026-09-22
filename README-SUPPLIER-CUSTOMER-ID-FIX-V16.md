# Pragati Medical Store — v16 Supplier/Customer ID + Module Test Fix

## Fixes
- Existing Supplier/Customer IDs are reused when the supplied ID matches an existing row in the current shop.
- New Supplier/Customer rows NEVER trust a browser-supplied ID; the MySQL sequence allocator creates the unique ID.
- Existing records can be updated by their authoritative `supplierId` / `customerId` even if mobile number changes.
- Module integration test now captures the server-generated IDs and uses those IDs for update/reconciliation instead of assuming a hard-coded ID.

## Validation
Run:
1. npm install
2. npm run db:preflight
3. npm run test:modules
4. npm run test:e2e
5. npm run test:all

The v15 `test:modules` failure was caused by the test expecting `MOD-CUS-001` even though v15 intentionally stopped trusting browser-supplied IDs for new records. This v16 test uses the authoritative ID returned by the API.
