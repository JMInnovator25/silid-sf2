# Sprint 1

One task per branch and PR. Paths below are relative to api/ unless prefixed by /. Run verification commands from the repository root. For tasks 03–16, the suite name in Verify expands to npm --prefix api test -- <suite>. Each PR must pass the frontend freeze check against origin/main.

## Sprint 1a

| Task | Acceptance | Verify | Files touched |
|---|---|---|---|
| 01 Scaffold | Node 22, Functions v4, strict TypeScript, reproducible install, compiled entry loads. | npm --prefix api ci, npm --prefix api run lint, npm --prefix api test | package.json, package-lock.json, host.json, src/index.ts, /tasks/todo.md |
| 02 CI and ADRs | Required PR job frontend-freeze fetches origin/main and runs node scripts/check-frontend-freeze.mjs origin/main. Run build, lint and Vitest with Postgres. ADR-0001 records Pages, Functions v4, Node 22 and PostgreSQL. ADR-0002 records bearer sessions and migration to HttpOnly cookies after a custom domain. | npm --prefix api test and inspect PR checks | /.github/workflows/ci.yml, /docs/adr/0001-hosting.md, /docs/adr/0002-session-tokens.md, package.json, test/scaffold.test.ts |
| 03 Migration and seeds | Up/down/up, five categories, controlled subjects and grades, placeholder schools, constraints for sessions, versions, flags and references. | migration | migrations/001.up.sql, migrations/001.down.sql, src/db/migrate.ts, package.json, test/migration.test.ts |
| 04 Access controls | Resolve bearer digests, enforce school and role on server. CORS permits only https://jminnovator25.github.io and Authorization; omit credentials mode. Test two schools and preflight. | access | src/lib/access.ts, src/lib/session.ts, src/lib/http.ts, test/access.test.ts, test/fixtures.ts |
| 05 Identity | Teacher chooses school at signup; active immediately, login requires verified exact deped.gov.ph address. Argon2id, versioned consent, expiring single-use verification, audited signup and verification. District Admin provisions School Admins; school-scoped deactivation/reassignment is audited. | signup | src/functions/signup.ts, src/functions/verify.ts, src/lib/registration.ts, src/lib/mail.ts, test/signup.test.ts |
| 06 Sessions | Login issues opaque random tokens of at least 256 bits, persists SHA-256 digest only, expires at 8 h idle or 7 days absolute. Reject deactivated users. GET /api/me restores identity; logout revokes. Audit login/logout. | sessions | src/functions/login.ts, src/functions/me.ts, src/functions/logout.ts, src/lib/session.ts, test/sessions.test.ts |
| 07 Taxonomy | Return seeded categories, subjects, grades and schools through the authorized endpoint. | taxonomy | src/functions/taxonomy.ts, src/db/taxonomy.ts, test/taxonomy.test.ts |

## Sprint 1b

Start after JM supplies OneDrive tenant/drive/root and consent, SMTP provider and PostgreSQL host. Carry each outstanding value as a TODO in the relevant PR. Use environment configuration for secrets. Offline preview and district search UI are outside Sprint 1.

| Task | Acceptance | Verify | Files touched |
|---|---|---|---|
| 08 Content validation | Propose exact parser packages in PR before installation; exclude npm xlsx. Check extension, MIME, signature, matching Office part, bounded decompression, empty and oversized files. Generate bounded XLSX summary. | file-content | src/lib/file-content.ts, src/lib/xlsx-summary.ts, test/file-content.test.ts, package.json, package-lock.json |
| 09 Storage | App-only Graph adapter uses immutable ID paths and aligned chunks; exercise resume/failure through an in-memory fake. | storage | src/lib/storage.ts, src/lib/graph-storage.ts, test/fake-storage.ts, test/storage.test.ts |
| 10 Upload/version | Validate content and fields, publish immediately, audit; retries preserve current version. Owner replacement clears flag only after success. | upload | src/functions/upload.ts, src/lib/publish.ts, src/db/files.ts, src/db/audit.ts, test/upload.test.ts |
| 11 List/detail | Scope list and detail by school, filter on all four fields, paginate stably, audit both reads and show flag reason to owner. | file-reads | src/functions/school-files.ts, src/functions/file-detail.ts, src/db/file-reads.ts, test/file-reads.test.ts |
| 12 Preview/download | Audit both actions; Office/PDF preview or XLSX summary, short-lived download redirect, 410 on taken-down content; exclude sharing links and webUrl. | delivery | src/functions/preview.ts, src/functions/download.ts, src/lib/delivery.ts, test/delivery.test.ts |
| 13 References/flags | Idempotent save, required flag reason, district-only flagging and atomic audit. | references-flags | src/functions/references.ts, src/functions/flags.ts, src/db/references.ts, src/db/flags.ts, test/references-flags.test.ts |
| 14 Browser identity | Use sessionStorage and Authorization bearer header. Restore via /me, clear on logout. Verify real-host login/refresh/logout. All wiring uses window.SilidUI and capture-phase listeners. | browser-auth and Chrome | /assets/js/api-client.js, /index.html (API-WIRING markers only: CSP meta and script src), test/browser-auth.test.ts, /docs/verification/browser-auth.md |
| 15 Teacher UI | Use XHR for upload only. Render via buildUploadedCard. Verify all four formats after refresh, filters, preview, save, download, audit, 375 px and 50 MB at 5 Mbps. Ask JM for missing UI hooks before implementing the dependent action. | teacher-journey and throttled Chrome | /assets/js/api-client.js, test/teacher-journey.test.ts, /docs/verification/teacher-journey.md |
| 16 Authorization and deploy | All 13 endpoints covered for four caller types and both school scopes. Main-only deployment after green checks; live service smoke checks. Document every environment variable with placeholders. | role-matrix and deployment smoke check | test/role-matrix.test.ts, /.github/workflows/deploy-api.yml, /.env.example, /docs/verification/deployment.md |
