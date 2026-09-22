/* Final release guard.
 * The screenshot-aligned live section is the single renderer for Customers,
 * Suppliers, Sales Dues and Purchase Dues. This file intentionally does not
 * replace window.render; doing so previously changed the approved UI layout.
 * Financial/discount functionality is implemented by the authoritative server
 * endpoints and the screenshot-live section.
 */
(function(){
  'use strict';
  window.__MSMS_FINAL_DUES_DISCOUNT_FIX__=true;
})();
