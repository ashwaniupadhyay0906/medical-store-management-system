# Sales Dues + Returns V8 Final Fix

## Sales Dues
- One final action router is loaded last to prevent legacy handlers from overriding Send Reminder and View Invoice.
- Reminder editor is contenteditable with formatting controls and Hindi default message.
- Reminder payload sends the edited message to `/api/sales-dues/reminder` with the selected invoice/customer.
- If SMS/WhatsApp provider credentials are configured, the backend performs real provider delivery and records the reminder in `due_reminder_logs`.
- If provider credentials are not configured, the UI does not fake a SENT state; it opens the native SMS/WhatsApp compose URL with the prepared message.
- Shop name and owner name are used in the default message, separate from the application name.
- View Invoice opens the original invoice using the existing billing invoice template inside the current application tab/modal. No `_blank` window is used.

## Returns
- The selectable medicine list is rendered inside the visible `Sold medicines in this reference` / `Purchased medicines in this reference` block.
- Checkbox + Return Qty are shown for every returnable line.
- Sold/Bought Qty, Previously Returned Qty, Available Qty and Rate are displayed.
- Return quantity is clamped in the UI and validated again by the durable backend transaction.
- Return availability is loaded from `/api/returns/reference`, which calculates previous returns from MySQL return records rather than browser localStorage.
- Generate Return Invoice uses `/api/returns/durable` and therefore persists the return and inventory adjustment through the existing authoritative transaction flow.
- Older V4/V5/V6 conflicting return/dues action scripts are disabled in `index.html`; this V8 script is the final active action layer.

## Validation
- All top-level JavaScript files pass `node --check`.
- `server.js` passes `node --check`.
- Live MySQL/provider delivery requires the local MySQL service and valid external provider credentials; those cannot be executed in this build environment.
