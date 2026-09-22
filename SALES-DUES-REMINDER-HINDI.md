# Sales Dues — Hindi Reminder Workflow

The Sales Dues `Send Reminder` action is implemented as a real API-backed workflow.

## Manual flow

Sales Dues → customer row → Send Reminder → choose SMS or WhatsApp → preview Hindi message → Send Reminder → backend validates customer/mobile/due → provider sends message → reminder log is saved in MySQL → UI shows success/failure.

## Hindi message

Example:

नमस्कार राहुल जी,
आपके Medical Store Management System के बिल INV-1007 का ₹1,500.00 भुगतान बकाया है। कृपया सुविधानुसार भुगतान कर दें। भुगतान के बाद हमें सूचित करें।
धन्यवाद।
Medical Store Management System | 9876543210

## SMS

MSG91 is supported. For production SMS in India, configure an approved DLT/MSG91 flow/template. Unicode/Hindi is enabled. MSG91's current API documentation supports Unicode SMS and flow-based transactional sending.

Required environment variables:

- MSG91_AUTH_KEY
- MSG91_DUE_FLOW_ID (recommended)
- MSG91_DUE_SENDER_ID
- MSG91_DUE_ROUTE=4

If `MSG91_DUE_FLOW_ID` is absent, the implementation falls back to the MSG91 text-SMS endpoint, subject to the provider/account's DLT/template requirements.

## WhatsApp

Meta WhatsApp Cloud API template sending is supported.

Required environment variables:

- WHATSAPP_ACCESS_TOKEN
- WHATSAPP_PHONE_NUMBER_ID
- WHATSAPP_DUE_TEMPLATE_NAME
- WHATSAPP_DUE_TEMPLATE_LANGUAGE=hi
- WHATSAPP_GRAPH_VERSION=v23.0

The approved WhatsApp template should have four body variables in this order:

1. Customer name
2. Invoice reference (or all outstanding bills)
3. Outstanding amount
4. Shop name

The application sends the template message; it does not expose provider credentials to the browser.

## Persistence

Every successful reminder is recorded in `due_reminder_logs` with:

- shop
- customer
- invoice/reference
- channel
- recipient
- Hindi message
- provider
- provider reference
- sent timestamp

## Important

The UI and backend integration are activated, but external delivery cannot be claimed until valid provider credentials, sender/template approval, and DLT/WhatsApp business configuration are supplied. Without those credentials the button returns a professional configuration error instead of a fake success.
