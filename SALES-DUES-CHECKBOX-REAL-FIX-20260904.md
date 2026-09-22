# Sales Dues checkbox selection real fix — 2026-09-04

## Root cause
The Sales Dues row checkboxes were only visual inputs. They had no `change` handler that synchronized the selected invoice with the authoritative `dueState.sale.selected` record or `window.__MSMS_DUE_SELECTED_REF__`.

The reminder controller also reads selection during the document capture-phase click handler. Relying on `input:checked` during that reminder click is unsafe because checkbox state changes as the click's default action occurs, after capture. This caused the UI to show a checked checkbox while the reminder controller still had no selected invoice and displayed `Select a sales due invoice first.`

## Fix
- Each Sales/Purchase Dues row checkbox now resolves its row to the live due record.
- Checkbox `change` synchronizes `dueState[type].selected` and `window.__MSMS_DUE_SELECTED_REF__`.
- The side detail panel is redrawn from that same authoritative selection.
- The row carries `data-due-ref` and `data-due-select` for stable DOM-to-record mapping.
- Opening invoice/order details also synchronizes the global selected reference.
- The existing backend reminder flow is unchanged; this fix only repairs the selection/action state so the real reminder API receives the correct invoice.

## Validation
- `node --check screenshot-live-sections.js` passed.
- `node --check final-user-working-flow-fix-20260901.js` passed.
