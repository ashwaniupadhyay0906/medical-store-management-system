# V4 Final Returns + Dues Repair — 2026-08-23

## Returns
- The medicine selection UI is restored directly below the selected reference preview.
- Uses `GET /api/returns/reference` as the MySQL-authoritative source.
- Shows sold/bought quantity, previously returned quantity, available quantity, rate, checkbox and return quantity.
- Return quantity is capped in the UI and revalidated by `POST /api/returns/durable` on the backend.
- Sale return restores stock; purchase return deducts stock through the existing atomic return transaction.
- The existing professional invoice/return template is preserved.
- Legacy duplicate return-line renderer is hidden to prevent the old `Not found`/duplicate area from appearing.

## Sales/Purchase Dues
- Select All and row selections are persisted by invoice/order reference during filtering and redraws.
- Sales and Purchase due selections are independent.
- Sales Due View Invoice opens the same professional billing invoice template used by Billing/Sold Items.
- Reminder actions continue to use the existing `/api/sales-dues/reminder` endpoint and do not report success unless the provider/API succeeds.

## Validation
- All root JavaScript files pass `node --check`.
- `server.js` passes `node --check`.
- Live MySQL/browser E2E could not be executed in this build environment because MySQL client/service and installed Node dependencies are unavailable here.
