# MSMS Theme Hard Lock V4 — 2026-09-16

Presentation-only theme repair. Existing layout, spacing, typography, colors for light mode, database/API logic and workflows are preserved.

## Fixed
- Sales & Billing legacy light `Medicine details` surface in dark/night/system-dark.
- Dynamically rendered pale/white legacy application surfaces.
- Trash active tab, chips and status surfaces.
- Returns legacy pale cards/rows/status surfaces.
- Reports legacy white controls/tabs/panels.
- Dashboard cards/header/live sections that can be re-rendered with the old light palette.
- Profile/document/export modal surfaces inside the authenticated application.
- Runtime near-white surface detection for dynamically injected/re-rendered elements.

## Scope
The hard-lock rules are scoped to `#app`; public landing/auth and actual document/image rendering surfaces are not globally darkened.

## Validation
- JavaScript syntax check: PASS
- Static build/reference check: PASS
