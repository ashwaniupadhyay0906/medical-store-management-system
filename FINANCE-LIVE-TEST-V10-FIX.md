# Finance live test v10 fix

Root cause fixed: `server.js` treated a normal mysql2 single-statement SELECT result (`RowDataPacket[]`) as if it were a multiple-statement result-set array. This made `mysqlQuery()` return an empty string for valid SELECTs, causing the live finance schema check to report database '' and no columns even though the same database had all required columns.

The v10 patch only corrects result-shape handling in `mysqlQuery()`. It does not delete or rewrite existing finance data.
