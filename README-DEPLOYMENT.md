# Deployment-ready package

Use `GITHUB-RAILWAY-DEPLOY.md` for the exact GitHub → Railway steps.

Start locally with:

```bash
npm ci
npm start
```

Then open `http://localhost:3000`.

The project includes:
- `railway.json`
- `Procfile`
- `.gitignore`
- `.env.example`
- MySQL schema under `database/`
- `/health` and `/api/health` endpoints
