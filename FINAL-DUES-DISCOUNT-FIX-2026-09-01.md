# Final Dues + Discount Fix

Applied without changing the existing visual design language.

## Fixed
- Customer directory outstanding now comes from authoritative sales due records instead of a hard-coded zero.
- Sales Dues and Purchase Dues use a single DB-backed due table with working row actions.
- Eye action opens the details panel; it no longer jumps directly to the original invoice/order.
- `₹` action records an exact invoice/order payment through the durable payment ledger.
- `⋮` action provides Details, Original Invoice/Purchase Order and Payment History.
- Sales reminder remains available; Purchase Dues has no Send Reminder action.
- Sales Billing now supports individual medicine discount + subtotal discount.
- Purchase now supports individual Discount Received + subtotal Discount Received.
- Discount values are persisted in MySQL and included in generated invoice/purchase data.
- Purchase original-record details include discount information.
- Database migrations are automatic for existing installations and schema.sql was updated for fresh installations.

## Calculation order

### Sales
Gross item subtotal -> individual item discounts -> subtotal discount -> GST -> round off -> grand total -> paid -> balance.

### Purchase
Gross purchase subtotal -> individual discount received -> subtotal discount received -> net purchase total -> paid -> purchase balance.

The subtotal-level discount is applied only after all individual line discounts, so the same discount is never applied twice.

## Validation
- Node syntax check passed for all JavaScript files in the ZIP.
- Runtime finance test could not run in this environment because the ZIP has no installed `node_modules` (`mysql2/promise` is unavailable here). The project itself still declares `mysql2` in package.json.
