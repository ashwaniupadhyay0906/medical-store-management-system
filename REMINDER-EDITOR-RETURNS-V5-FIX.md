# V5 Reminder Editor + Returns Selection Fix

- Sales Dues reminder message is now editable with a rich contenteditable toolbar: bold, italic, underline, strike, lists, alignment, font size, text color, highlight, clear formatting and emoji insertion.
- SMS delivery serializes the edited content to Unicode plain text; SMS itself does not support rich formatting.
- WhatsApp custom text is sent through the Cloud API text message path; outside the active WhatsApp customer-care window, Meta may require an approved template.
- The edited message is persisted in the due reminder log.
- Return selection is rendered directly inside the visible `Sold medicines in this reference` / `Purchased medicines in this reference` block.
- Each line shows checkbox, sold/bought quantity, previous returns, available return quantity and editable return quantity.
- Generate Return uses the authoritative `/api/returns/reference` and `/api/returns/durable` endpoints; server-side quantity/source-line validation remains authoritative.
- Existing layout and invoice templates are preserved.
