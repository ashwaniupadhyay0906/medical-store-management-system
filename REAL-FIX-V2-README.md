# Pragati Medical Store — REAL FIX V2

## What was actually wrong

1. Dashboard Sales Overview was subtracting the raw amount of every return row. Three legacy return rows of ₹20,250 produced ₹39,808 − ₹60,750 = **−₹20,942**.
2. The return reference UI matched previous returns only through `return_items.source_item_id`. Older records can have that field empty, so a medicine with 150 already returned could incorrectly show **Available 250**.
3. The reference dropdown displays sales invoices with a leading `#`, while the database stores the invoice number without `#`. That caused the live reference API to return **Not found**.
4. Reports did not render a single authoritative Sales Return Status panel in the sales tab.
5. Older duplicate/over-return records need a one-time data repair; a read-only scan alone cannot change them.
6. Profile photo synchronization now prefers the database and can migrate a valid legacy `/uploads/...` photo path from the old local account cache.

## Required one-time database repair for existing bad test returns

Run from the project folder:

```bat
npm install
npm run diagnose:return-integrity
```

If the output lists the duplicate/invalid return rows you intentionally created during testing, apply the reversible repair:

```bat
npm run db:repair-returns:apply
```

Invalid duplicate return records are moved to the application's Trash with a snapshot, and their stock effect is reversed. Valid return history is not changed.

Then start the application:

```bat
npm start
```

Open `http://localhost:3000` and do a hard refresh with `Ctrl + Shift + R`.

## Return test that must pass

For a sale containing 250 units, if 150 units have already been returned:

- Sold / original: **250**
- Previously returned: **150**
- Available: **100**
- A new return of 101 must be rejected by the server.

The API also accepts a displayed `#PMS-...` invoice reference and resolves it to the database invoice number.

## Dashboard/report test

The dashboard and reports now use quantity-capped effective return amounts. Duplicate/over-return rows cannot make Sales Overview negative.

Reports also contain one **Sales Return Status** table.

## Profile photo diagnostic

```bat
npm run diagnose:profile-photo
```

If both `user_photo` and `shop_photo` are empty, the database genuinely has no saved profile photo. Upload the photo once from the profile editor; the upload is stored in the database and `/uploads`.
