# Reminder Message & Cancel Fix — 2026-09-01

## Reminder default message
The Sales Dues reminder editor now opens with this exact business message format:

🙏 नमस्कार [Customer Name] जी,

आपके बिल की भुगतान राशि अभी बकाया है।

🧾 बिल नंबर: [Invoice Number]
💰 बकाया राशि: [Outstanding Amount]

कृपया सुविधानुसार अपना बकाया भुगतान कर दें।

आपके सहयोग के लिए धन्यवाद। 🙏

[Saved Shop Name]
स्वामी: [Saved Owner Name]

The shop name and owner name are taken from the signed-in profile when available.

## Cancel behavior
Cancel closes only the reminder modal and keeps the user on the page from which the reminder was opened. It does not route to Dashboard.

## Channels
- WhatsApp opens the exact customer chat with the edited reminder pre-filled.
- SMS uses MSG91 when configured.
- If MSG91 is not configured, the device/browser SMS composer is opened with the same message pre-filled.
- API errors preserve HTTP status so the SMS fallback can correctly detect provider configuration errors.
