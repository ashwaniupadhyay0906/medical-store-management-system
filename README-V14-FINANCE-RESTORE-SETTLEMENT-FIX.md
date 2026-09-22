# V14 Finance Restore Settlement Fix

Fixes the authoritative finance Trash -> Restore path so the `finance_settlements` ledger is recreated from the deleted finance snapshot after the parent `expenses_income` row is restored.

This preserves settled amount and outstanding amount across Trash/Restore. No UI changes.
