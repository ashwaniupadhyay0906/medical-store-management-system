# V13 Finance Trash Restore Fix

Fixes the live finance Trash -> Restore snapshot path by reading the JSON snapshot directly from MySQL with mysql2 instead of relying on the tab-delimited mysqlQuery transport. Handles both JSON strings and parsed JSON objects.

Run npm install, npm run db:preflight, npm run db:finance-repair, then npm run test:finance.
