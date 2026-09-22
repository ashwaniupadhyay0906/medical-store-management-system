# Pragati Medical Store — Final Live Data Hotfix

This release preserves the existing screenshot-aligned UI and fixes the live data paths instead of relying on localStorage for transaction calculations.

## Fixed
- Return reference screen reads the original invoice/purchase directly from MySQL.
- Returnable quantity = original source quantity - all previously persisted returns for that exact source item.
- Server rejects an over-return even if the browser sends a forged quantity.
- Return stock is updated atomically with the return record.
- Sold Items contains sales only; returned rows are not rendered as negative sold rows.
- Sold Items date/payment/status filters are sent to and enforced by the server.
- Sold Items total sales uses saved invoice grand totals; item amount still includes GST.
- Invoice view/print uses the saved database invoice and opens in the same window as an overlay; no `about:blank` tab is created.
- Sales/purchase return view/print uses `/api/returns/invoice` and the saved return invoice.
- Reports return-status insertion is de-duplicated so repeated MutationObserver calls cannot append the same table repeatedly.
- Profile/header/footer avatar is refreshed from `/api/profile` so stale localStorage cannot override the database photo.
- Existing Supplier/Customer server-side sequence logic remains authoritative.

## Important
`npm run db:repair-returns` is a read-only integrity scan. `Problems: 0` only means the scan did not find a database corruption pattern. It does not test browser UI calculations. This release adds a live `/api/returns/reference` path specifically to remove that gap.

## Start
```bat
npm install
npm start
```

Open `http://localhost:3000` and hard-refresh once with `Ctrl+Shift+R`.
