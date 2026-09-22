# Working Flow Fix — 01 Sep 2026

This release preserves the existing UI and fixes the requested functional flows.

## Included
- Purchase page stability: removes full-page re-render on every Amount Paid / Subtotal Discount keystroke and installs a safe mutation-observer preflight.
- Returns stability: removes the document-wide return observer feedback loop that caused the page to freeze after references loaded.
- Purchase subtotal discount: UI, calculation, persistence and purchase dues all use `subtotal_discount_percent` and `subtotal_discount_amount`.
- Supplier identity: Purchase Dues resolves supplier IDs to the supplier master name and keeps the database as the source of truth.
- Finance: repairs empty finance dates and protects finance/due queries from empty DATE values.
- Reminder editor: saved WhatsApp/SMS templates, placeholders, formatting tools, highlight, reset and Save Template.
- WhatsApp: opens the exact customer chat with a prefilled Hindi message and no literal rich-text markers.
- SMS: uses the configured MSG91 provider when configured; otherwise opens the native SMS composer with the message prefilled.
- Cancel in reminder modal returns to the current section instead of forcing Dashboard.
- Notifications: existing filters/read actions remain active; View all opens the full notification list.
- Mode: Light, Dark, Night and System Default, persisted across refreshes.
- Staff & Users: database-backed staff accounts, Manager/Staff roles, activation/deactivation and module permissions.

## Important
WhatsApp reminders no longer use `wa.me?text=`. The Send Reminder action calls the existing server-side Meta WhatsApp Cloud API. The editor is converted to WhatsApp-native text formatting (`*bold*`, `_italic_`, `~strike~`) with a DOM tree walk that preserves Unicode emoji such as 🙏, 🧾 and 💰. This removes the `�` replacement-character bug caused by the browser URL-composer path. Highlight remains editor-only because WhatsApp text messages do not support arbitrary highlight spans.

The default unedited reminder uses the configured approved WhatsApp template; if the user edits the message, the edited WhatsApp-formatted text is sent through the API. Configure the existing Meta WhatsApp variables in `.env` and ensure the template is approved. If those credentials are missing, the app returns a real configuration error instead of pretending a message was sent.

For automatic SMS delivery, configure the existing MSG91 variables in `.env`. SMS remains plain text by design.
