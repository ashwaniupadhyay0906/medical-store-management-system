# v21 Sales Return Fix

The live test reached Sales Return after Sale/Due/Dashboard passed.
The return handler now treats a shop-owned `batchId` as authoritative and resolves the canonical `medicine_id` from that batch, preventing stale legacy/UI `medicineId` values from causing a false "Batch not found" error.
