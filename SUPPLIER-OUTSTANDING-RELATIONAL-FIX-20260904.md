# Supplier Outstanding / Purchase Dues — Relational Identity Fix

## Root cause
Older purchase rows could store the supplier's public Supplier ID (for example `VMSSU000063`) or only its numeric suffix (`63`) in `purchases.supplier_id`, while the canonical database relation must store `suppliers.id`. The previous repair only corrected rows when the numeric value was an invalid FK. If that number happened to be a valid `suppliers.id`, the wrong supplier could remain linked and Purchase Dues could show a numeric identity while the Suppliers page showed ₹0.

## Real fix
- Canonicalize legacy purchase supplier references to `suppliers.id` using the public `supplier_id` and numeric-suffix mapping.
- Prefer an exact public Supplier ID match, then suffix match, and only then the existing DB primary-key relation for read-time resolution.
- Apply the same canonical identity to medicine batches.
- Make Purchase Dues resolve the supplier through the canonical mapping, so the supplier name and `partyId` are always tied to the same database supplier.
- Make Suppliers summary use the same Purchase Due snapshot, so Outstanding is derived from the same relational source.
- Make purchase list/detail and notifications use the same supplier resolution.
- New purchases already use the server-side supplier resolver and store the database primary key; this fix makes historical records consistent too.

## Expected result for the reported case
If the two pending purchase dues total ₹1,19,040, the Suppliers page Outstanding Amount will also be ₹1,19,040, and the two due rows will display the actual supplier names instead of `63` / `64`.

## Important
This is a database relationship repair, not a visual-only patch. Restart the server after replacing the files so the one-time integrity migration runs against the live MySQL database. Then hard-refresh the browser and open Suppliers and Purchase Dues again.
