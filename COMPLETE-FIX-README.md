# MSMS Complete Command Fix

This patch is based on the uploaded MSMS version and keeps the existing layout/UI.

Fixed/connected:
- Business Settings durable MySQL persistence: invoice/sales-return/purchase-return prefixes, UPI, customer ID and supplier ID configuration, stock/expiry controls.
- Supplier ID prefix + starting number + live preview; automatic Supplier ID for purchase orders.
- Customer/Supplier complete fields: ID, name, mobile, email, address, city, state, PIN and type where applicable.
- Customer/Supplier backend persistence and reload after logout/login.
- Active Sessions under Security & Password: device, browser, OS, IP/location, login time, last active, current-session logout, other-device logout, logged-out history and Remove.
- Multiple-device sessions remain independent.
- Security Question 1 and Question 2 both use the three Create Account questions and connect to Forgot Password recovery.
- Documents & Verification: JPG/JPEG/PNG/WEBP/PDF, 100 KB–1 MB, Verify -> Verified, Document verified message, View/Close, Download attachment, verified documents persist, unverified documents are removed on logout.
- Invoice bills and Purchase Orders live first-character search/highlighting; existing return-search functionality is preserved.
- Inventory bulk selection/delete flow is preserved from the supplied working patch.
- Dashboard current date/time widget is live and responsive.
- Public landing page is guarded from authenticated export chooser/modal/code rendering.
- Login schema prerequisites are ensured before authentication.

Run:
  npm start

The server auto-creates/updates the required extended schema lazily. The SQL migration is also provided at:
  database/complete-command-fix.sql
