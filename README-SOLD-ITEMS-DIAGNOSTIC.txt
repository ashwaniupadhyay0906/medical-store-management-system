SOLD ITEMS SOURCE DIAGNOSTIC
============================

This version is integrated into the v5 project.
It is READ ONLY: it does not INSERT, UPDATE, DELETE, or alter database records.

Run from this project root:

  npm install
  npm run db:preflight
  npm run diagnose:sold-items-source

The diagnostic scans the actual v5 source code and checks:
- Sold Items renderer
- storeData().sales local-data usage
- Sold Items API references
- hardcoded/sample PMS invoice references
- payment mode/status fields
- MySQL table counts
- Shop #1 invoice count and latest invoice IDs/numbers when shop_id/shopId exists

Do not run it from a separate diagnostic folder. This copy is already inside the v5 project.
