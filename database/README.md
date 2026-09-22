# Database setup

This is the complete database foundation for the single-shop Pragati Medical Store system.

1. Install MySQL Server 8+ or MariaDB 10.6+ on the shop computer/server.
2. Create a database user with a strong password and access only to `pragati_medical_store`.
3. Run `mysql -u root -p < database/schema.sql` from this project folder.
4. Add the database values to `.env` using the keys below.
5. The next backend step will connect API routes to these tables and replace browser `localStorage`.

## Backend connection now included

The project includes `/api/store-state` endpoints and `database-sync.js`. Configure `.env`, import the schema, then start the project with `npm start` (no extra npm dependency is required). Open `http://localhost:3000` instead of opening `index.html` directly. Every frontend save is then mirrored to MySQL and loaded again after login; local storage is only an offline cache.

## Coverage

- Shop profile, owner, pharmacist, registration, GSTIN, licence, UPI and billing settings
- Admin/staff users, login sessions and activity logs
- Medicine categories, medicines, batch, packaging, MFG/expiry, stock and stock-movement history
- Customers, suppliers, prescriptions, purchases, sales invoices and all item rows
- Sales/purchase returns, paid amounts, balances, dues and payment transactions
- Expenses, income, notifications, documents, trash/restore records and support tickets/messages
- Reports are calculated from sales, purchase, return, payment and expense tables; they do not need separate duplicate storage

```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=pragati_medical_store
DB_USER=pragati_app
DB_PASSWORD=replace_with_a_strong_password
```

Do not store real passwords in source control or share `.env` files.
