# Sold Items Live Comparison Diagnostic

READ ONLY. No INSERT/UPDATE/DELETE.

Run from this project root:
```cmd
npm install
npm run db:preflight
npm run diagnose:sold-items-live-comparison
```

It uses the project's `.env` credentials and compares real invoice/invoice-item/payment/return data by shop, PMS invoice numbers, and source routing clues for local `storeData().sales` versus `/api/sold-items`.
