# Silid — Deployment Guide

**Version** v1.0 draft · 2026-12-02 · **Related:** `2. Architecture`, `docs/adr/0001-hosting.md`

---

## 1. Environments

| Env | Frontend | API | DB | OneDrive |
|---|---|---|---|---|
| **local** | `npx serve .` (http://localhost:3000) | `func start` (http://localhost:7071/api) | Docker Postgres 16 | in-memory fake |
| **ci** | — | Vitest | Postgres service container | in-memory fake |
| **production** | GitHub Pages `https://jminnovator25.github.io/silid-sf2/` | Azure Function App (Flex Consumption, Linux, Node 22) | managed Postgres (O3) | district/division M365 tenant (O1) |

A separate **staging** Function App is recommended before the district rollout (same workflow, different secrets).

## 2. One-time setup

### 2.1 GitHub repository (`JMInnovator25/silid-sf2`)
1. **Settings → Pages:** Source = *Deploy from a branch*, branch `main`, folder `/ (root)`.
2. **Settings → Branches → Add rule for `main`:** require pull request; require status checks: `ci / lint-test`, `ci / frontend-freeze`; block force pushes.
3. **Settings → Secrets and variables → Actions:** add the secrets in §4.
4. **Settings → Environments:** create `production` (optionally require JM's approval to deploy).

### 2.2 Microsoft 365 / Entra (needs tenant admin — O1)
1. Entra ID → App registrations → **New registration** `silid-api` (single tenant).
2. Certificates & secrets → new client secret (store as `GRAPH_CLIENT_SECRET`; note its expiry date).
3. API permissions → Microsoft Graph → **Application** permission. Prefer **`Files.ReadWrite.AppFolder`** or **`Sites.Selected`**-style least privilege if the tenant supports it; otherwise `Files.ReadWrite.All` → **Grant admin consent**.
4. Create the root folder `/Silid` in the chosen OneDrive; record `ONEDRIVE_DRIVE_ID` and `ONEDRIVE_ROOT_ITEM_ID`.

### 2.3 Azure
1. Create Resource Group `rg-silid` (region: Southeast Asia).
2. Create **Function App** `silid-api` — Flex Consumption, Linux, Node 22, Functions v4.
3. Settings → Environment variables: add the runtime variables in §4.
4. CORS: allowed origin `https://jminnovator25.github.io` only; leave *Access-Control-Allow-Credentials* off.
5. Download the publish profile **or** set up OIDC federated credentials for GitHub Actions (preferred — no long-lived secret).
6. Turn on Application Insights (free tier) for logs; confirm no tokens/passwords appear.

### 2.4 Database
Create PostgreSQL 16 (Azure Database for PostgreSQL Flexible Server Burstable B1ms, or Neon free tier). Require TLS. Create database `silid` and user `silid_app` with rights to that database only. Store as `DATABASE_URL`.

### 2.5 Email (O2)
Any SMTP that allows sending from a stable address (e.g. district Microsoft 365 mailbox with SMTP AUTH, or a transactional provider). Set SPF/DKIM if using a custom sender domain.

## 3. Pipelines (`.github/workflows/`)

### `ci.yml` — every pull request
```yaml
jobs:
  lint-test:          # Node 22, Postgres 16 service
    steps: [checkout, setup-node 22, npm --prefix api ci, lint, build,
            migrate:up, test, migrate:down, migrate:up]
  frontend-freeze:    # REQUIRED — never remove or weaken
    steps: [checkout (fetch-depth: 0),
            node scripts/check-frontend-freeze.mjs origin/main]
```

### `deploy-api.yml` — push to `main` (paths: `api/**`)
1. Build and test (same as CI).
2. `npm --prefix api run migrate:up` against production (`DATABASE_URL` secret).
3. Deploy with `Azure/functions-action` using OIDC login.
4. Smoke test: `GET /api/taxonomy` returns 200 and 5 categories.

### Frontend
GitHub Pages republishes automatically when `index.html`, `assets/` or `vendor/` change on `main`. `assets/js/api-client.js` reads the API base URL from a `<meta name="silid-api-base">` inside the API-WIRING head block.

## 4. Configuration

| Name | Where | Example / note |
|---|---|---|
| `DATABASE_URL` | Function App + Actions secret | `postgres://silid_app:…@host:5432/silid?sslmode=require` |
| `ALLOWED_EMAIL_DOMAINS` | Function App | `deped.gov.ph` |
| `MAX_UPLOAD_MB` | Function App | `50` |
| `POLICY_VERSION` | Function App | `2026-12` |
| `CORS_ORIGIN` | Function App | `https://jminnovator25.github.io` |
| `SESSION_IDLE_HOURS` / `SESSION_MAX_DAYS` | Function App | `8` / `7` |
| `GRAPH_TENANT_ID` | Function App | O1 |
| `GRAPH_CLIENT_ID` | Function App | O1 |
| `GRAPH_CLIENT_SECRET` | Function App (secret) | O1 — rotate before expiry |
| `ONEDRIVE_DRIVE_ID` / `ONEDRIVE_ROOT_ITEM_ID` | Function App | O1 |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `MAIL_FROM` | Function App (pass = secret) | O2 |
| `APP_BASE_URL` | Function App | `https://jminnovator25.github.io/silid-sf2/` (used in verification links) |
| `AZURE_CLIENT_ID` / `AZURE_TENANT_ID` / `AZURE_SUBSCRIPTION_ID` | Actions secrets | OIDC deploy |

`.env.example` in the repo lists every name with placeholder values. Real values never go in the repo or in chat.

## 5. Local development

```bash
git clone https://github.com/JMInnovator25/silid-sf2 && cd silid-sf2
docker run -d --name silid-pg -e POSTGRES_PASSWORD=dev -p 5432:5432 postgres:16
cp .env.example api/local.settings.json   # fill dev values; STORAGE_DRIVER=fake
npm --prefix api ci && npm --prefix api run migrate:up
npm --prefix api start                     # API on :7071
npx serve .                                # page on :3000 (set api base meta to http://localhost:7071/api)
```
On the Windows/IIS machine (`C:\Localhost\www\silid-app`), the static page can also be served by IIS once a site or virtual directory points to that folder (currently `localhost/silid-app/` returns 404).

## 6. Release checklist

- [ ] CI green, including `frontend-freeze`
- [ ] Migration reviewed; `down` tested
- [ ] Secrets present in the target environment; Graph secret expiry > 60 days away
- [ ] Smoke test: signup → verify → login → upload each type → preview → download → logout
- [ ] Audit rows present for each step; no tokens/emails/passwords in logs
- [ ] Rollback plan noted (below)

## 7. Rollback

| What broke | Action |
|---|---|
| API code | Re-run `deploy-api.yml` on the previous commit (or Azure → Deployment Center → redeploy previous). |
| Migration | Run `migrate:down` for that migration only if it is reversible; otherwise forward-fix. Take a DB snapshot before each production migration. |
| Frontend | Revert the commit on `main`; Pages redeploys in ~1 min. |
| OneDrive outage | API returns `502 STORAGE_UNAVAILABLE`; nothing half-published. No action needed beyond monitoring. |

## 8. Operations

- **Backups:** managed Postgres daily backups (≥7 days); OneDrive has its own version history and recycle bin.
- **Monitoring:** Application Insights alerts on 5xx rate > 2% for 10 min and on Graph auth failures.
- **Secret rotation:** Graph client secret before expiry; DB password yearly; revoke all sessions after any suspected leak (`UPDATE sessions SET revoked_at = now()`).
- **Data Privacy:** keep the audit log ≥ 1 school year; handle account-deletion requests manually, documented per request.

## 9. Later: local Windows install (offline/hybrid, v1.x)

For schools with poor connectivity: IIS serves `index.html`; the API runs as a Node service (`func start` or a Node host wrapped with NSSM/pm2-windows-service) against a local Postgres; a sync job pushes queued uploads to OneDrive when online. Open questions: Windows version on school servers, who maintains them, whether local accounts sync with the cloud.
