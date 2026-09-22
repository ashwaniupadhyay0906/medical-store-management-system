# v20 Live Test Fix

Fixed the live transaction test harness at the Sale/Due verification step.

The test's `mysql()` helper is asynchronous, but two invoice verification queries were calling `mysql(...)` without `await` before `.split('\t')`. That produced:

`TypeError: mysql(...).split is not a function`

v20 adds the missing `await` to both invoice verification reads. No UI or application business logic was changed.
