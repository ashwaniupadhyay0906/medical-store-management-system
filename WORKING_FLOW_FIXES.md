# Final Working-Flow Fixes — 2026-09-01

The existing UI/layout is preserved. The release fixes data mapping, transaction synchronization and workflow behavior.

## Sales
- Individual medicine discount is stored per invoice item.
- Subtotal discount is stored on the invoice and applied after individual discounts.
- Invoice total, paid amount and outstanding are derived from the final invoice.
- Customer, Sales Dues, Payment History, Returns and Reports use the same invoice/payment records.

## Purchases
- Individual discount received is stored per purchase item.
- Subtotal discount received is stored on the purchase order and applied after individual discounts.
- Net purchase total is the authoritative purchase payable amount.
- Supplier, Purchase Dues, Payments, Returns and Inventory use the same purchase record.
- Supplier display names are resolved from the authoritative supplier relation; legacy public-ID mappings are repaired where safe.

## Returns
- Return references are loaded from live database invoices/purchase orders.
- Returnable quantity is original quantity minus cumulative previous returns.
- Return value uses the original transaction's discounts and GST allocation.
- Sales return updates customer receivable and stock; purchase return updates supplier payable and stock.

## Finance & Reports
- Empty legacy finance dates are repaired from record creation dates before filtering.
- Sales discount given and purchase discount received are shown separately.
- Discounts are informational adjustments to already-net transaction totals and are not double-counted as separate profit entries.

## Reminders
- WhatsApp opens directly with the invoice-specific reminder message.
- SMS uses the configured SMS provider when available; otherwise the device SMS composer opens with the same message.
- Reminder editor supports bold, italic, underline, strike, undo/redo, lists, alignment, size, text/highlight color, links, quote and emoji.

## Database safety
- Explicit INSERT column/value alignment is retained.
- Empty optional dates are sent/stored as NULL rather than empty strings.
- Transaction/customer/supplier identity mappings are repaired without changing valid primary-key relations.

## UI rule
No redesign is included. Existing cards, tables, spacing, colors and action-button structure remain the authoritative UI.
