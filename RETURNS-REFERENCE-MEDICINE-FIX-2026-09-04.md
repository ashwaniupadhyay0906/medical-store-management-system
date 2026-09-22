# Returns Reference Medicine Fix — 2026-09-04

## Root cause
The Returns reference dropdown could load an invoice such as `#VMS-000006`, but the medicine endpoint removed the leading `#` before looking up `invoices.invoice_no`. If the live database stored the invoice number with `#`, the lookup returned 404 and the UI showed `Original invoice/order was not found.`

## Real fix
The authoritative `GET /api/returns/reference` endpoint now treats the reference as an identifier and resolves both supported legacy forms:
- `VMS-000006`
- `#VMS-000006`

It does not use localStorage or fake medicine data. Once the invoice is resolved, its live `invoice_items` rows are loaded from MySQL and the existing return-quantity/previous-return validation remains authoritative.

## Validation
- `node --check server.js` passes.
