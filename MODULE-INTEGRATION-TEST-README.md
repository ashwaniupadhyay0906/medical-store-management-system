# Comprehensive Module Integration Test

This release adds `npm run test:modules`.

The test creates an isolated temporary shop and uses the real MySQL database and real HTTP APIs. It does not use browser localStorage or mocked APIs. Temporary test data is removed at the end.

Coverage:
- Authentication and isolated users
- Medicine create/read/update/search
- Inventory stock adjustments and location transfer
- Customer create/read/update
- Supplier create/read/update
- Purchase receive and stock/due reconciliation
- Staff role visibility and server-side permission enforcement
- Business Settings read/update/restore
- Owner profile read/update/restore
- Reports selected-day and custom-date filters
- Global search
- Cross-module database reconciliation

Run:

```bash
npm install
npm run db:preflight
npm run test:modules
```

A failure is intentional evidence of a real unverified/incorrect behavior; do not change the test to make it pass without fixing the underlying application behavior.
