# MSMS — GitHub + Railway Deployment

This package is prepared for pushing to GitHub and deploying as a Node.js web service on Railway.

## 1. Push to GitHub

Create a new GitHub repository, then from this folder run:

```bash
git init
git add .
git commit -m "Initial MSMS deployment"
git branch -M main
git remote add origin YOUR_GITHUB_REPOSITORY_URL
git push -u origin main
```

Do **not** commit `.env`, database passwords, API keys, `uploads/`, or `node_modules/`.

## 2. Railway

In Railway:
1. Create a new project.
2. Choose **Deploy from GitHub Repo**.
3. Select this repository.
4. Railway will use `npm ci` and `npm start` from `railway.json`.

## 3. MySQL

The app requires a MySQL 8-compatible database.

Set these variables in Railway:

```text
DB_HOST=
DB_PORT=3306
DB_NAME=
DB_USER=
DB_PASSWORD=
SHOP_ID=1
AUTH_REQUIRED=true
SESSION_DAYS=30
```

Railway MySQL variable names such as `MYSQLHOST`, `MYSQLPORT`, `MYSQLDATABASE`, `MYSQLUSER`, and `MYSQLPASSWORD` are also supported by the included server patch.

Import the database schema from:

```text
database/schema.sql
```

If upgrading an existing database, also review the migration SQL files in `database/`.

## 4. Optional services

Only add the variables for services you actually use:

- Razorpay: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`
- Resend: `RESEND_API_KEY`, `EMAIL_FROM`
- Google/Microsoft/Apple login variables
- MSG91 SMS variables
- WhatsApp Cloud API variables

Keep all secret values inside Railway's Variables/Secrets settings.

## 5. Verify

After deployment, open:

```text
https://YOUR-RAILWAY-DOMAIN/health
```

A successful deployment returns JSON containing:

```json
{"ok":true}
```

Then open the normal root URL and sign in.

## Important

GitHub stores the source code; it does not provide the MySQL database. The live application needs a reachable MySQL database configured through environment variables.
