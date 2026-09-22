# Supplier -> Purchase ID Fix v12

Fixed the supplier identity mismatch in the Purchase screen.

## What changed
- Purchase Supplier ID is now resolved from the live MySQL supplier list.
- Selecting/typing an existing supplier resolves the real supplier ID and fills supplier details.
- A stale Supplier ID from local/browser cache is cleared when the supplier name does not match.
- The purchase API now resolves supplier by shop + supplier name/mobile first.
- A browser-supplied Supplier ID is only accepted when it belongs to the same supplier name in the same shop.
- If no matching supplier exists, a new unique supplier ID is allocated by the server.
- Purchase records, purchase items, medicine batches and supplier dues therefore use the same authoritative supplier DB row.

## Expected behavior
If `Vibhu Pandey` is an existing supplier with `PMSSU000003`, Purchase will show:

Supplier Name: Vibhu Pandey
Supplier ID: PMSSU000003

It must not show `PMSSU000001` just because that ID was left in browser/local state.
