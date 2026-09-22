# MSMS durable entity/business fix

This version fixes:
- Business Settings persistence in MySQL (`shop_settings`)
- Customer complete details (name/mobile/email/address/city/state/PIN/type/customer ID)
- Supplier complete details (name/mobile/email/address/city/state/PIN/supplier ID)
- Automatic Supplier ID settings and Purchase Order linkage
- Customer/Supplier backend synchronization
- Security question list consistency
- Backend Active Sessions logout/remove endpoints are used by the final UI patch
- `/api/auth/me` is available for persistent login restoration

The server also performs a safe schema check at startup. The SQL migration is available at:
`database/durable-business-entities-migration.sql`
