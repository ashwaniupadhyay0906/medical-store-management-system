# Pragati Medical Store — REAL WORKING FLOW FIX
Date: 2026-09-01

This build is based directly on the ZIP supplied by the user.

Applied fixes:
1. Purchases navigation/rendering is made authoritative at the final script layer. Legacy render wrappers cannot recursively rebuild the Purchase page.
2. Purchase subtotal discount and paid fields update the summary in-place and do not render the whole page while typing.
3. Purchase supplier/medicine live-loading is asynchronous and does not rebuild the Purchase page.
4. Finance DATE handling uses NULLIF/TRIM/CAST around legacy empty dates, including daily/trend date expressions.
5. Purchase Dues supplier display no longer falls back to a raw numeric supplier ID when the supplier record cannot be resolved; the live endpoint provides a labelled fallback.
6. Returns reference requests have bounded retries for transient request failures instead of immediately leaving the select at “Unable to load references”.
7. Reminder template formatting remains editable/savable. WhatsApp reminders now use the server-side Meta WhatsApp Cloud API with a Unicode-safe HTML-to-WhatsApp-text conversion, so Hindi and non-BMP emoji are transmitted as UTF-8 JSON instead of through a wa.me URL composer.
8. Existing Light/Dark/Night/System mode and Staff & Users functionality are preserved.
9. Existing UI structure is preserved; no redesign was introduced by this patch.

Important provider behavior:
- WhatsApp: Send Reminder calls the backend, which validates the live customer/due record and sends through Meta WhatsApp Cloud API. The default unedited reminder uses the approved WhatsApp template; an edited reminder is sent as WhatsApp-formatted text. Highlight remains editor-only because WhatsApp text messages do not support arbitrary highlight spans.
- Automatic WhatsApp delivery requires valid Meta credentials and an approved template configured in `.env`. If they are missing, the application shows a configuration error instead of silently opening the old broken URL composer.
- Automatic SMS requires a configured SMS provider such as MSG91.

Validation:
- server.js syntax checked with Node --check.
- zz-final-working-flow-authority.js syntax checked with Node --check.
- final-user-working-flow-fix-20260901.js syntax checked with Node --check.

Live MySQL/MSG91/Meta credentials are not included in the ZIP.
