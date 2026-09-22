# Expenses & Income — Real DATE Fix (2026-09-04)

## Root cause
The finance reader wrapped the `expenses_income.entry_date` DATE column in `DATE(NULLIF(TRIM(CAST(entry_date AS CHAR)),''))`. In strict MySQL mode this can force an empty string through DATE conversion and produce `Incorrect DATE value: ""`, preventing the entire Expenses & Income page from loading.

## Real solution
- Clean legacy blank/zero/invalid finance dates before enforcing the schema.
- Keep `expenses_income.entry_date` as `DATE NULL`.
- Replace unsafe DATE/NULLIF conversion with direct DATE comparisons/grouping.
- Existing records with missing dates inherit their `created_at` date, so records are not silently lost.
- New and edited entries continue to validate `YYYY-MM-DD` on the server.

## Expected result
Expenses & Income loads normally, date filters work, daily income/expense charts work, reports can consume finance dates, and Add/Edit/Delete actions continue to use the real database.
