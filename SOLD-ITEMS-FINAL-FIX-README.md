# Sold Items — Live DB Fix

Applied fixes:

1. Disabled the legacy `storeData().sales` Sold Items renderer in `search-and-medicine-actions.js`.
2. Sold Items is now owned by `screenshot-live-sections.js` and `/api/sold-items` only.
3. Correct authoritative mapping remains:
   - `batchNo` -> Batch No.
   - `qty` -> Qty
   - `rate` -> Rate
   - `discount` -> Discount %
   - `tax` -> GST %
   - `amount` -> Amount
   - `payment` -> Payment Method
   - `paymentStatus` -> invoice payment state
   - `status` -> Completed/Returned item state
4. Date From/To validation added; From later than To is rejected.
5. Reset clears all Sold Items filters and reloads from the live API.
6. Search, date, payment and status filters remain server-side API filters.

Database records are not changed by this frontend/API mapping fix.

Recommended verification:
```cmd
npm install
npm run db:preflight
npm run test:e2e
npm run test:all
```
