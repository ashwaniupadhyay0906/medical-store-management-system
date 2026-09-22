# Live MySQL Transaction Test

This package now includes a real database integration smoke test. It is **not a mock** and it does not use browser localStorage.

## What it verifies

The test uses the configured MySQL database and the real Node HTTP server to verify:

1. MySQL connection
2. Login/session creation
3. Durable medicine/customer/supplier data
4. Sale creation
5. Sales Due persistence
6. Dashboard summary after a sale
7. Sales Return stock increase
8. Sales Return reduction of Sales Due
9. Due payment reducing outstanding to zero
10. Invoice Delete → Trash
11. Invoice Restore
12. Purchase Return reducing Purchase Due
13. Cleanup of the isolated test shop

## Run on Windows

Double-click:

`LIVE-DATABASE-TEST.bat`

or run:

`node database\\live-transaction-test.js`

## Requirement

The computer running the test must have:

- MySQL 8+ running
- `mysql.exe` available in PATH
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` configured in `.env` (or the persistent `PragatiMedicalStoreData\\.env` file)

The test creates a uniquely named temporary shop and deletes only that shop's rows after completion. Existing shop data is not used for the test transactions.
