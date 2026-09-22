# Medical Store Management System

A responsive front-end prototype for pharmacy operations, including secure-entry style login and account creation, sales billing, medicine records, stock tracking, purchases, returns, customer/supplier registers, expenses, reports, staff, and settings.

## Run locally

No installation or build step is required.

1. Double-click `start-server.bat`. It starts the server in the background and opens the app; the app continues working even after the terminal closes.
2. Use the prefilled login and select **Sign in to Dashboard**.
3. Use the sidebar to explore each area; create an account is available from the login screen.

## Included interactions

- Login/create-account switch and dashboard entry
- Responsive sidebar navigation
- Dashboard sale metrics, stock alerts, expiry alerts, transaction table, and chart
- Medicine master inventory table with batch, expiry, MRP, selling price, GST, stock, minimum stock, rack, supplier and barcode sample data
- POS/billing workflow with summary and payment selection
- Create and completion feedback for the core management screens

## Shared two-laptop use

For shop and home laptops to share the same live records, deploy this folder with one central MySQL database and access it through one HTTPS website address. The server now includes secure server-side password hashing and session sign-in. See `CLOUD-DEPLOYMENT.md` and import `database/cloud-auth-migration.sql` when upgrading an existing database.

Do not use `index.html` directly for shared use. Both laptops must open the deployed website URL and sign in using the same owner email/password.

## Razorpay card payments

1. Copy `.env.example` to `.env` and add your Razorpay **test** Key ID and Key Secret.
2. Start the app with `npm start`, then open `http://localhost:3000` (do not open `index.html` directly).
3. Choose **Card** during billing. Razorpay Checkout collects card details and bank OTP; this app never stores card number, CVV or OTP.
4. Before going live, configure payment capture and webhooks in Razorpay. The server creates an Order and verifies the returned payment signature before marking a payment successful.

## Email verification and password recovery

1. Create a Resend account, verify a sending domain and add its API key to `.env` as `RESEND_API_KEY`.
2. Set `EMAIL_FROM` to a verified sender address for that domain.
3. Run `npm start` and open `http://localhost:3000`.
4. New accounts must verify their email OTP before creation. Forgot Password offers security-question recovery or OTP sent to the registered email.
