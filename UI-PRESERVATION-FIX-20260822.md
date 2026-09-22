# UI Preservation + Authoritative Workflow Fix — 2026-08-22

This build intentionally restores the established UI from the previous working build and applies the authoritative workflow at the backend/behavior layer.

## Preserved UI
- Sold Items page layout, cards, filters, table, pagination and styling.
- Returns page layout and return-entry controls.
- Expenses & Income page layout and finance controls.
- Inventory page layout, medicine list, stock location, adjustment, transfer, expiry and damage screens.
- Existing dashboard, billing, purchases and profile/footer styling.

## Workflow fixes retained
- Customer/Supplier IDs resolve from the database and Business Settings; existing records keep their saved IDs.
- Supplier/Customer ID allocation is concurrency-safe on the server.
- Sold Items is a sales ledger and excludes return rows.
- Sold Items amount uses tax-inclusive rounded item amount from the server.
- Sold Items eye/print opens the original saved invoice in the same window instead of `about:blank`.
- Returns are persisted in the database and displayed in separate Sales Return and Purchase Return history sections below the existing return-entry UI.
- Return eye/print opens the actual saved return invoice in the same window.
- Language Settings is removed from the visible administrator UI.
- Finance and Inventory UI scripts are restored from the prior working UI build and are not replaced by the authoritative workflow bridge.

## Important
Use this ZIP as a complete project. Do not merge selected JS files from the newer UI-changing build into it, because doing so can reintroduce competing render wrappers.
