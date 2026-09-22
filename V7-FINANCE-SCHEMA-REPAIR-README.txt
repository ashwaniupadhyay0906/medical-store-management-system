V7 FINANCE SCHEMA REPAIR

Run in pragati_v7:
  npm install
  npm run db:preflight
  npm run db:finance-repair
  npm run test:finance

The repair is intentionally non-destructive. If expenses_income contains rows while required core columns are missing, it stops instead of guessing how old data should map.
