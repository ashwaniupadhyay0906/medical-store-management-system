# Sold Items Live Diagnostic

Uses the same `.env` loading approach as `database/db-preflight.js`.
Read-only: no INSERT/UPDATE/DELETE.

From project root:
```cmd
npm install
npm run db:preflight
npm run diagnose:sold-items-live
```

Optional target invoice:
```cmd
npm run diagnose:sold-items-live -- "#PMS-000007"
```

It checks:
- live invoices by shop and Shop #1 count
- target invoice and invoice_items
- payment/return/batch table counts
- source-level Sold Items renderers and local `storeData().sales`
- `/api/sold-items` route and its fields/filters
- duplicate local/API sources

Do not edit existing business data based on this report; use it to identify the correct layer for the eventual fix.
