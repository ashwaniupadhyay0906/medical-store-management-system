# Two-laptop cloud setup

This version supports a central MySQL database and secure email/password sign-in. After deployment, Android phones, iPhones, Windows, Linux and macOS devices can open the same HTTPS address in Chrome, Edge, Firefox, Safari or another modern browser and see the same records for the same account.

## Before deployment

1. Import `database/schema.sql` into the cloud MySQL 8 database.
2. Create a production `.env` from `.env.example` and set strong database credentials.
3. Set `AUTH_REQUIRED=true`, `SESSION_DAYS=30`, and use HTTPS only.
4. Do not upload `.env` or the local `uploads` directory to a public repository.

## Deploy

Use any Node.js hosting or VPS that supports Node 18+ and MySQL 8+. Set the environment variables in the hosting dashboard, deploy this folder, and run `node server.js` as the start command. Point your domain to the service and enable an SSL certificate.

## Owner sign-in

On the first device, create the owner account using the shop name, owner email and password. On every other phone, tablet or computer, open the same website address and choose **Sign in** with the same email/password. Records are separated by shop account and sync through the central database. Unauthenticated users cannot access API records when `AUTH_REQUIRED=true`.

## Backup

Schedule a daily MySQL backup and retain at least 30 days of backups. Uploaded documents should also be backed up from the `uploads` folder or moved to private cloud storage before production use.
