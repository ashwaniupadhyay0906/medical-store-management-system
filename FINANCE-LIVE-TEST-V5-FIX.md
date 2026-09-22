# Finance Live Test v5

The live finance test uses FINANCE_LIVE_TEST_MODE. In this mode, the server verifies the existing finance/report schema instead of running the full legacy lazy ALTER/UPDATE migration pipeline inside the first finance request. The test still exercises the real HTTP API, real MySQL writes, reads, settlements, reports, P&L, date filtering and trash/restore. Normal application mode is unchanged.
