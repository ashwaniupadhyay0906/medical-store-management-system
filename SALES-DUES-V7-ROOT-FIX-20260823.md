# Sales Dues V7 Root Fix — 2026-08-23

## Fixed

- Fixed `ReferenceError: reference is not defined` in the V6 reminder request. The request now sends `reference: invoice`.
- Disabled legacy Sales Dues reminder/view capture handlers when the V6 authoritative controller is active, preventing duplicate handlers and stale actions from overriding the final flow.
- Sales Dues View Invoice no longer opens a browser `_blank` tab. It now opens the original billing invoice template inside the existing application modal/active tab using an iframe `srcdoc`.
- Original invoice data continues to come from `/api/invoices/persistent` and the existing professional invoice template.
- Existing Select All wiring is preserved.
- No new browser tab is created for Sales Dues View Invoice.

## Reminder flow

Sales Dues -> Send Reminder -> edit Hindi message -> POST `/api/sales-dues/reminder` with `reference: invoice` -> provider/native fallback.

## View invoice flow

Sales Dues -> View Invoice -> fetch due record -> fetch persistent invoice -> render existing billing template -> same-tab modal preview.
