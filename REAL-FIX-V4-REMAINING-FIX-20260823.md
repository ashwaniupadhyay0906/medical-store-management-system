# Pragati Medical Store — REAL FIX V4 Remaining Fixes — 23 Aug 2026

This release patches the remaining issues found in the uploaded V4 source.

## Fixed in server.js

1. Expenses & Income `range is not defined`
   - Root cause was `financeSnapshotForShop()` calling `effectiveReturnStatusRows(..., range.from, range.to, ...)` even though that function receives `from` and `to`, not a `range` object.
   - It now uses the actual `from` and `to` parameters.

2. Dashboard Sales Due
   - Dashboard no longer trusts a stale `invoices.balance_amount`.
   - Due is recomputed as `grand_total - paid_amount - effective_return_amount`, never below zero.
   - Example: ₹37,800 total and ₹20,000 paid => ₹17,800 due when no return applies.

3. Dashboard return display
   - Today's return cards/list use the same cumulative/effective return logic used by reports.
   - Legacy over-return rows cannot inflate today's dashboard return amount.

4. Profile photo persistence/rendering
   - `/api/profile` now validates the stored photo path against the actual uploaded file.
   - Only JPG/JPEG/PNG/WEBP files are accepted as avatar sources.
   - If a stale user-level photo pointer exists but the shop-level photo is valid, the valid shop photo is selected.
   - The selected valid photo pointer is repaired back into MySQL so later sessions use the same source.
   - This prevents a stale/missing `users.profile_photo_url` from masking a valid `shops.profile_photo_url`.

## Returns

The existing backend already rejects new over-returns cumulatively against the original invoice item.

Existing invalid historical rows are intentionally not silently deleted. Use:

    npm run diagnose:return-integrity

Then, after confirming the listed rows are test/duplicate records:

    npm run db:repair-returns:apply

The repair tool moves invalid records to Trash and reverses only the excess stock effect.

## Important

After replacing the project, stop the old Node process and start this V4 folder:

    npm install
    npm start

Then hard-refresh the browser with Ctrl+F5.
