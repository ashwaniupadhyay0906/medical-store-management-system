# Pragati Medical Store — REAL FIX V4

V4 fixes the diagnostic/repair tool itself. Older V2/V3 tools could silently inspect SHOP_ID=1 while the logged-in browser belonged to another shop.

## Commands

```bat
npm install
npm run diagnose:return-integrity
npm run db:repair-returns:apply
npm run diagnose:return-integrity
npm start
```

If SHOP_ID is not set, the diagnostic scans every shop. It detects cumulative over-returns, duplicate monetary rows, missing return_items, source identity mismatches, and invalid quantities.

**Important:** After replacing the project, stop the old Node server and start the server from this V4 folder. Otherwise `localhost:3000` can still be serving the old process and the browser will show the old calculations.
