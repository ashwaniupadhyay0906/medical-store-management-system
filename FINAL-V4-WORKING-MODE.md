# Medical Store Management System — V4 Final Working Mode

This release keeps the existing UI/layout and invoice templates while adding a final database-authoritative hardening layer.

## Included final hardening

- Application branding is **Medical Store Management System**; saved Shop Name remains business data.
- Profile save uses `/api/profile` when an authenticated cloud session exists.
- Profile photo uses upload storage + `/api/profile-photo` and persists through the database.
- Logout invalidates the server session and clears browser auth tokens.
- Support tickets are stored in MySQL through `/api/support/tickets` instead of browser-only localStorage.
- Existing live sales, purchases, returns, inventory, finance, reports, due and trash controllers remain in place.
- Existing invoice/return layouts are preserved; the final bridge reads the saved relational invoice/return records.
- User-facing literal `undefined`, `null`, and `NaN` text is sanitized to safe display fallbacks.

## Important runtime requirement

Install project dependencies with `npm install`, configure `.env`, ensure MySQL is running, then start with `npm start`.

The uploaded workspace could be syntax-checked here, but this execution environment did not contain the project's installed `node_modules`/MySQL service, so a live browser+MySQL acceptance test cannot truthfully be claimed from this environment.
