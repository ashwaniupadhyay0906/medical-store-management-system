# Pragati Medical Store — Final Root-Cause Repair Report

## Scope
This release addresses the requested purchase freeze, persistent purchase discount/tax data, relational supplier display, return reliability/atomicity, nullable finance dates, reminder editor persistence/formatting, notifications, theme modes, Staff & Users, cancel-state preservation, and single runtime render authority while preserving the existing HTML/CSS visual structure.

## Root-cause repairs applied in this release

### 1. Render architecture
- `app.js` now captures the original core renderer as `window.__MSMS_CORE_RENDER__` before feature modules can wrap it.
- `zz-final-working-flow-authority.js` is the only runtime `window.render` entry point.
- The final dispatcher routes page rendering explicitly to the appropriate controller instead of recursively chaining render wrappers.
- Purchase, returns, reports, finance, staff, catalog, due and trash controllers are invoked explicitly.
- Existing legacy modules remain in the distribution for backward compatibility, but their wrapper assignments are no longer the active runtime renderer.

### 2. Purchase freeze
- Removed the purchase payment/paid-field handlers that called `render('purchases')` on change/blur.
- Purchase summary updates use `window.__MSMSPurchaseTotals` and update only summary DOM nodes.
- Cursor/input state is therefore not destroyed by a full page render.

### 3. Purchase persistence and calculations
- Server-authoritative purchase calculation persists:
  - gross amount
  - individual discount amount
  - subtotal discount percent
  - subtotal discount amount
  - GST amount
  - net purchase total
  - paid amount
  - balance
- Existing purchase UI is retained.

### 4. Database transaction root cause
The previous code issued `START TRANSACTION` through the pool and then performed work through subsequent pooled queries. A pool does not guarantee the same connection for those calls.

A connection-scoped `withTransaction()` helper was added and used for purchase receipt and durable return writes so BEGIN/COMMIT/ROLLBACK occur on one database connection.

### 5. Return ID bug
The previous durable return response attempted to read `SELECT @msms_return_id` after the transaction using a new pooled query. That session variable was not guaranteed to exist on the new connection.

The response now resolves the committed return by shop + return number and returns its real database ID.

### 6. System theme
- Light, Dark, Night and System modes are persisted.
- System mode now follows the OS dark-mode preference and reacts to preference changes.
- Existing dark/night surface selectors remain intact; system-dark receives the same centralized theme tokens for the application shell and controls.

### 7. Existing requested functionality retained
- Reminder template persistence and variable replacement.
- WhatsApp-safe formatting conversion.
- SMS configuration-aware behavior.
- Highlight editor behavior.
- Staff & Users role/permission UI and API.
- Live finance/reports controllers.
- Live sold-items and due controllers.
- Supplier/customer relational lookup.

## Database changes
Existing schema fields retained. The release relies on the already-present backward-compatible fields:
- `purchases.item_discount_amount`
- `purchases.subtotal_discount_percent`
- `purchases.subtotal_discount_amount`
- `purchases.gst_amount`
- nullable `expenses_income.entry_date`

No existing records are deleted by this repair.

## API changes
No breaking endpoint replacement was introduced. Existing authoritative endpoints remain in use, including:
- `/api/inventory/purchases/receive`
- `/api/purchases`
- `/api/purchases/persistent`
- `/api/returns/references`
- `/api/returns/reference`
- `/api/returns/durable`
- `/api/finance`
- `/api/reminder-template`
- `/api/sales-dues/reminder`
- `/api/notifications`
- `/api/notifications/read`
- `/api/staff`
- `/api/staff/:id`

## Static/build validation
- `npm run build` — PASS
- `npm run test:static` — PASS
- 219 JavaScript files syntax-valid
- 149 local JavaScript references resolved

## Live database/browser validation
A real MySQL-backed browser E2E run cannot be truthfully marked PASS in this isolated environment when no configured project database credentials/service are available. The release therefore does not claim a fake live-E2E PASS.

## Important deployment requirement
Before production use, install dependencies and provide the real database configuration, then run:

```text
npm install
npm run db:preflight
npm run test:all
npm start
```

The existing UI markup/styles were not redesigned as part of this release.
