# v27 Invoice Trash FK fix

The live test reached Invoice Trash and MySQL rejected invoice deletion because the existing `fk_payment_invoice` constraint used the legacy RESTRICT rule. v27 migrates that FK to `ON DELETE CASCADE` in the authoritative inventory-schema initialization and updates `database/schema.sql`. The Trash endpoint already snapshots payment transactions before deletion, so the payment ledger can be restored with the invoice.

Run `npm run db:preflight` and `npm run test:live`.
