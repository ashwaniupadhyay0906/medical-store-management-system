# Supplier Outstanding Final Fix — 2026-09-04

Supplier list/summary now has a server-side authoritative fallback when legacy supplier identity data prevents the due snapshot from attaching a payable to the supplier.

For credit purchases, payable is calculated as:

Purchase total - recorded purchase payments - applicable purchase returns/adjustments

The fallback is shop-scoped and excludes cancelled purchases. It is used only when the common due snapshot cannot resolve a positive supplier outstanding, so existing Purchase Dues logic remains authoritative when available.
