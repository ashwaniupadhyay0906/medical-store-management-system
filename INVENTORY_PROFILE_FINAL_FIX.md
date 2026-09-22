# Inventory + Profile Final Repair

- Migrates legacy `stock_locations` tables that do not have `shop_id`/required fields before inventory APIs run.
- Preserves existing location rows and assigns them to the current shop instead of deleting/recreating them.
- Inventory sidebar badge now displays the real low-stock count from the inventory summary.
- Initial static inventory badge is 0 until the live summary is loaded.
- Restores a professional wide responsive Add Medicine dialog with the full inventory field set and backend save flow.
- Restores wide responsive Shop & User Profile dialog styling without changing profile functionality.
