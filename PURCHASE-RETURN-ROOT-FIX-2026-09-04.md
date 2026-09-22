# Purchase Return Root Fix — 2026-09-04

## Symptom
Purchase Return was showing a purchase reference but the medicine table was wrong: the medicine ID could appear under MEDICINE, the medicine name could appear under BATCH, and BOUGHT QTY / AVAILABLE could show 0 even though the purchase total existed.

## Root cause
The live `/api/returns/reference` endpoint converted MySQL rows into tab-delimited strings and then reconstructed columns with positional indexes. At the same time, several legacy Returns scripts were still loaded and could bind/render the same page. This made the Returns UI vulnerable to field-position mismatches and controller races.

## Permanent fix
1. Added `mysqlRows()` so the Returns reference endpoint consumes MySQL row objects directly.
2. Added explicit SQL aliases for every source field used by Purchase/Sales Return.
3. Kept purchase quantity sourced from `purchase_items.quantity` and purchase rate from `purchase_items.purchase_rate`.
4. Kept previous-return matching authoritative from `return_items` + `returns`, using medicine + batch identity.
5. Disabled the legacy Returns render/binding scripts in `index.html` so `final-sales-dues-returns-v8-fix.js` is the single Returns UI controller.
6. Removed Returns binding from `real-live-final-hotfix.js`; that file remains available for its unrelated sold-items/document functionality.

## Expected result
For a purchase such as PO-000008, the row must display:
- MEDICINE = purchase_items.medicine_name
- BATCH = purchase_items.batch_no
- BOUGHT QTY = purchase_items.quantity
- RETURNED = cumulative valid purchase-return quantity for that exact medicine + batch
- AVAILABLE = BOUGHT QTY - RETURNED
- RATE = purchase_items.purchase_rate

No localStorage purchase record is used to calculate the returnable quantity.
