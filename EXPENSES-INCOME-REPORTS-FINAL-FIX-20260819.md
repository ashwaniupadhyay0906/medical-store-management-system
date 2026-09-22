# Pragati Medical Store — Expenses & Income + Reports Final Fix

## UI policy
- Existing UI structure, navigation and styling are preserved.
- Fixes are implemented in the database/service/API layer plus only the missing report data rendering needed by the existing report screens.

## Implemented
- Removed the finance transaction `LIMIT 500`; finance queries now return the full selected-period dataset.
- Added DB-backed finance categories with existing default categories seeded automatically.
- Added finance category GET/POST/disable API support.
- Added finance settlement ledger (`finance_settlements`) for Credit finance entries.
- Finance records now expose settled and outstanding amounts.
- Credit finance balances are included in customer/supplier due calculations when the party/type matches.
- Added finance settlement API: `POST /api/finance/:id/settle`.
- Finance settlement writes are row-locked and transaction-safe; concurrent settlements cannot over-apply the outstanding balance.
- Finance edits cannot reduce the principal amount below the amount already settled.
- Finance Trash snapshots include the settlement ledger, and Restore recreates those settlements so outstanding balances survive Trash/Restore.
- Corrected finance purchase summary fields so `grossPurchases`, `netPurchases` and purchase cost are not mislabeled.
- Purchase reporting now exposes gross purchases, purchase returns and net purchases separately.
- Net purchases formula: Gross Purchases - Purchase Returns.
- Sales top-medicine query no longer has `LIMIT 10`; the existing View all medicines action can reveal the full returned list.
- Added saved income rendering alongside existing saved expenses.
- Added income transaction details to the existing Expense Report area.
- Stock report now supports current-state and historical/as-of-date calculation. Historical quantity is derived from recorded stock movements up to the selected report end date.
- Due reports now calculate balances as of the selected report end date, including finance Credit entries.
- Report CSV filename/scope is aligned with the complete business report and includes net purchases and income transactions.
- Added finance categories and finance settlements to `database/schema.sql`.

## Validation
- JavaScript syntax checks pass for `server.js`, `finance-module.js`, and `reports-module.js`.
- The existing live transaction suite remains available for sales/purchases/returns/due flows. A dedicated finance/report suite was added at `database/finance-live-transaction-test.js` and `database/LIVE-FINANCE-TEST.bat`.
- The finance suite verifies Expense/Income CRUD, MySQL persistence, partial/full Credit settlement, settlement-overrun protection, date filtering, Expense/Income → Reports → P&L, Trash/Restore, and restoration of the settlement ledger.
- A real configured-MySQL PASS cannot be claimed in this build environment until the target machine runs the suite with MySQL available. Run `node database/finance-live-transaction-test.js` there.
