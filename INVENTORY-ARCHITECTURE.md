# Inventory architecture rules

1. `medicine_batches.quantity` and `medicines.quantity` are canonical base-unit quantities.
2. `packaging_size` is the number of base units inside one packaging unit when packaging units differ.
3. UI converts base units to packs with `floor(baseQuantity / packSize)`; it never multiplies stock by pack size.
4. Stock adjustment preview is location-aware and uses `medicine_batch_locations`.
5. Stock transfer is validated server-side against source-location stock.
6. Expiry filters are functional: All, 30 Days, 60 Days, 90 Days, Expired.
7. Theme is controlled by one attribute and CSS; no document-wide MutationObserver is used for color enforcement.
