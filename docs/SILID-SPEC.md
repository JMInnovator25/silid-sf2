# Silid — Specification v1.0

**Project:** Silid — SF2 District Educational Repository (Project Likha)
**Owner:** JM · DepEd San Francisco II District, SDO Quezon, Region IV-A
**Status:** Approved for Sprint 1a · **Last updated:** 2026-12-02 (v1.1 — frontend design freeze)
**Repo:** `JMInnovator25/silid-sf2` · this file lives at `docs/SILID-SPEC.md`
**History:** decisions and reasoning are in `docs/sprints/SPRINT-1-gap-analysis.md`. This spec is the source of truth; if the two disagree, this file wins.

---

## 1. Objective

Teachers in SF2 District share classroom materials in one place instead of scattered chats and flash drives. A teacher uploads a file, it is live for their school immediately, and anyone in the district can find, preview, save and download it. The District Admin keeps quality up by flagging files that need revision.

### Users and roles (enforced server-side)
| Role | Can |
|---|---|
| **Teacher** | Upload (published immediately); view, preview, download own school's files; save any file to *My Repository*; re-upload a flagged file as a new version |
| **School Admin** | Everything a Teacher can, for own school only; deactivate/reassign teachers in own school |
| **District Admin** | Read all schools; flag any file for revision (reason required); take down files; create School Admins; read the audit log |

### User stories (v1)
1. As a teacher, I sign up with my `@deped.gov.ph` email, verify it, choose my school, and log in.
2. As a teacher, I upload a PDF/DOCX/PPTX/XLSX with title, short description, category, subject and grade, and see it as a card immediately.
3. As a teacher, I open any card in a side panel: PDF/DOCX/PPTX show a preview; XLSX shows a summary and a highlighted download button.
4. As a teacher, I filter my school's repository by category, subject, grade and file type.
5. As a teacher, I save another teacher's file to *My Repository* without copying it.
6. As the District Admin, I flag a file with a reason; the uploader sees it and fixes it by uploading a new version.

---

## 2. Fixed decisions

| Area | Decision |
|---|---|
| Publishing | Live on upload. `files.status`: `published` · `flagged_for_revision` · `taken_down`. Re-upload by owner = new version; clears open flag. |
| Categories (5) | Contextualized Learning Materials · Lesson Plan (Contextualized) · Programs and Interventions · Assessment · Reading Materials |
| File types | PDF, DOCX, PPTX, XLSX only. Max 50 MB (`MAX_UPLOAD_MB`). Server checks extension + MIME + signature + matching OOXML part. |
| Auth | Email + password (argon2id), email verification before first login. Domain exactly `deped.gov.ph`. No SSO in v1. Data Privacy Act (RA 10173) consent stored with policy version. |
| Membership | District Admin creates School Admins. Teachers self-sign-up, pick school, active immediately; School Admin can deactivate/reassign. All role changes audited. |
| Sessions | Bearer token (see §7). Switch to HttpOnly cookie when custom domain exists (ADR-0002). |
| Storage | File bytes only in OneDrive via Microsoft Graph (app-only). DB = metadata. Path `/Silid/{school_id}/{category_id}/{file_id}-{slug}.{ext}`. Upload sessions, 320 KiB-aligned chunks. |
| Delivery | Browser never receives OneDrive `webUrl` or share links. Download = API 302 to short-lived Graph URL, audited. Preview = Graph preview URL (PDF/DOCX/PPTX) or summary JSON (XLSX). |
| Hosting | Frontend: GitHub Pages, current domain `jminnovator25.github.io`. API: Azure Functions v4, Node 22 LTS, TypeScript. DB: PostgreSQL. Deploy by GitHub Actions. Custom domain later. |

---

## 3. Tech stack

- **Frontend:** single static `index.html` (vanilla HTML/CSS/JS), viewer libs vendored and pinned (mammoth, JSZip, SheetJS from cdn.sheetjs.com — not the stale npm `xlsx`).
- **API:** Node 22 LTS · TypeScript · Azure Functions v4 programming model.
- **Libraries (approved):** `@azure/functions`, `pg`, `argon2`, `zod`, `@microsoft/microsoft-graph-client`, `@azure/identity`, `nodemailer`, `vitest`. Office/XLSX parsers: approved in principle, exact package proposed in task 08 PR.
- **DB:** PostgreSQL on Neon Free for the 100-user pilot.
- **CI/CD:** GitHub Actions — `ci.yml` on every PR, `deploy-api.yml` on `main`.

---

## 4. Commands

```
Install:   npm --prefix api ci
Build:     npm --prefix api run build
Lint:      npm --prefix api run lint
Test:      npm --prefix api test
Test one:  npm --prefix api test -- <name>     # e.g. upload, role-matrix
Migrate:   npm --prefix api run migrate:up     # / migrate:down
Run API:   npm --prefix api start              # Azure Functions Core Tools
Frontend:  open index.html via any static server (e.g. npx serve .)
```

---

## 5. Project structure

```
index.html              → the whole frontend — DESIGN FROZEN (§10a)
assets/js/api-client.js → ALL backend wiring code lives here
scripts/check-frontend-freeze.mjs → CI guard for §10a
vendor/                 → pinned viewer libraries (offline-capable)
api/src/functions/      → one file per HTTP endpoint
api/src/lib/            → access, session, storage (Graph), file-content, mail
api/src/db/             → pool, migrate, queries per table
api/migrations/         → 001.up.sql / 001.down.sql …
api/test/               → Vitest unit, integration, role-matrix tests
docs/SILID-SPEC.md      → this file
docs/adr/               → 0001-hosting.md, 0002-session-tokens.md …
docs/sprints/           → gap analysis, sprint notes
docs/verification/      → manual browser test records
tasks/todo.md           → current task list
.github/workflows/      → ci.yml, deploy-api.yml
.env.example            → every variable, placeholders only
```

---

## 6. Data model (minimum)

| Table | Key columns |
|---|---|
| `schools` | id, name, district_id, created_at |
| `users` | id, full_name, email (unique, lower), password_hash, role, school_id, status (active/deactivated), verified_at, created_at |
| `consents` | id, user_id, policy_version, accepted_at |
| `email_verifications` | id, user_id, token_digest, expires_at, used_at |
| `sessions` | id, user_id, token_digest, created_at, last_seen_at, revoked_at |
| `categories` / `subjects` / `grade_levels` | id, name, sort_order (seeded) |
| `files` | id, version_group_id, version, is_current, owner_id, school_id, category_id, subject_id, grade_level_id, quarter, title, description (≤160), original_filename, mime_type, file_size, onedrive_item_id, status, uploaded_at |
| `file_flags` | id, file_id, flagged_by, reason, flagged_at, resolved_at |
| `shared_references` | id, file_id, user_id, added_at (unique file_id+user_id) |
| `audit_log` | id, actor_id, action, target_type, target_id, at, meta jsonb |

Version group = (owner_id, school_id, normalized original_filename). One `is_current` row per group.

---

## 7. API (Sprint 1 — 14 endpoints)

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/schools` | anon | school IDs and names for signup |
| POST | `/api/auth/signup` | anon | domain check, consent, argon2id, sends verification |
| POST | `/api/auth/verify` | anon | single-use, expiring token |
| POST | `/api/auth/login` | anon | 403 if unverified/deactivated; returns session token |
| POST | `/api/auth/logout` | any | revokes token |
| GET | `/api/me` | any | role, school, name — restores UI after refresh |
| GET | `/api/taxonomy` | any | categories, subjects, grades, schools |
| POST | `/api/files` | Teacher+ | upload; XHR for progress; done only after OneDrive + DB confirm |
| GET | `/api/schools/:id/files` | scoped | `category, subject, grade, type, page` |
| GET | `/api/files/:id` | scoped | metadata + flag reason (to owner) |
| GET | `/api/files/:id/preview` | scoped | Graph preview URL or XLSX summary |
| GET | `/api/files/:id/download` | scoped | audit then 302; 410 if taken down |
| POST | `/api/me/references` | Teacher+ | idempotent |
| POST | `/api/files/:id/flags` | District Admin | reason required |

Signup passwords must contain at least 12 characters. Signup, verify and login each allow 10 attempts per IP/email pair per 15-minute window in PostgreSQL. Excess attempts return 429 with Retry-After. Use CORS_ORIGIN for the Pages origin and APP_BASE_URL for verification links. Admin CLI commands and bootstrap rules are defined in docs/api/SILID-API.md.

**Session tokens (v1):** opaque ≥256-bit random token; server stores SHA-256 digest only; idle 8 h, absolute 7 days; sent as `Authorization: Bearer`; kept in `sessionStorage`; logout revokes. CORS allows only `https://jminnovator25.github.io` (no path) and the `Authorization` header. `index.html` gets a strict Content-Security-Policy.

**Audited actions:** signup, verify, login, logout, upload, list, detail, preview, download, add-reference, flag, take-down, role-change.

---

## 8. Code style

TypeScript strict mode; validate every request with zod; parameterized SQL only; one exported handler per function file; errors return `{ error: { code, message } }` with plain-language messages.

```ts
app.http('getFile', {
  methods: ['GET'], route: 'files/{id}', authLevel: 'anonymous',
  handler: withSession(async (req, ctx, user) => {
    const id = FileId.parse(req.params.id);
    const file = await files.findById(id);
    if (!file || !canRead(user, file)) return notFound();   // never reveal other schools' files
    await audit(user.id, 'file.detail', 'file', id);
    return json(toPublicFile(file));                         // strips onedrive ids/urls
  }),
});
```

Frontend: backend code never edits `index.html` design (§10a); wiring lives in `assets/js/api-client.js` and uses `window.SilidUI`. Escape all user text (`esc()`), no inline secrets.

---

## 9. Testing strategy

- **Vitest** unit + integration tests in `api/test`, PostgreSQL service in CI, in-memory fake for Graph.
- **Role matrix:** every endpoint × {Teacher, School Admin, District Admin, anonymous} × {own school, other school}.
- **Upload validation:** empty, 50 MB+1, renamed `.exe→.pdf`, DOCX renamed to PPTX, malformed ZIP.
- **Browser checks** (recorded in `docs/verification/`): login → refresh → logout on the real Pages + API hosts; full teacher journey on desktop and 375 px; 50 MB PPTX on a throttled 5 Mbps link.
- CI must pass before merge; no skipped or deleted tests without approval.

---

## 10. Boundaries

**Always:** server-side role + school checks on every route · re-validate uploads server-side · audit the actions in §7 · escape user text · one task per branch/PR with tests · reference the spec section in each PR.

**Ask first:** new dependencies beyond §3 · schema changes after migration 001 merges · changing the OneDrive folder layout · changing hosting or session mechanism.

**Never:** commit secrets or a real `.env` · store file bytes outside OneDrive · return `webUrl`/share links · show another school's files to a School Admin · log passwords, tokens or full emails · push straight to `main` · change `index.html` outside the API-WIRING blocks (see §10a) · edit or bypass `scripts/check-frontend-freeze.mjs`.

---

## 10a. Frontend design freeze (strict)

`index.html` design is **owned by JM** and is frozen for all backend work, including Codex.

**Frozen — never change:** HTML structure and element order, class names, ids, inline styles, the `<style>` block and every CSS rule, colours, fonts, spacing, icons/SVGs, copy and labels, screen layout, modal and side-panel design, existing JavaScript in the inline `<script>`, and sample cards.

**The only allowed edits to `index.html`:**
1. Inside `<!-- API-WIRING:HEAD:START -->` … `<!-- API-WIRING:HEAD:END -->`: the CSP `<meta>` tag and nothing else.
2. Inside `<!-- API-WIRING:START -->` … `<!-- API-WIRING:END -->`: `<script>` tags that load `vendor/*` and `assets/js/api-client.js`.

**How wiring works without touching the design:** all API code goes in `assets/js/api-client.js`. It calls the read-only `window.SilidUI` seam (`showToast, showScreen, openModal, closeAllModals, openReaderFor, buildUploadedCard, applyTeacherFilters, esc, catPill, fmtSize, registerUploadedFile, teacherCardStack`; v2 adds `cardFromApi, renderTeacherFiles, prependTeacherFile, openReaderWithPreview, showPreviewError, setUploadProgress, finishUpload, getUploadForm`, `version: 2`). It renders cards **only** through `SilidUI.buildUploadedCard()`, so they look identical to the current design. To replace a demo behaviour (login, signup, upload submit), it adds a capture-phase listener on the existing element id and calls `stopImmediatePropagation()`. It must not change the element.

**If the seam is missing something:** stop and ask JM. JM adds it. Never work around it by editing markup or CSS, and never inject `<style>` or set `element.style` / `className` from `api-client.js`. The exception is the visibility toggles the page already uses (`hidden`, `is-open`, `display` on cards for filters).

**Enforced in CI:** `node scripts/check-frontend-freeze.mjs origin/main` runs on every PR. It fails if `index.html` changes anywhere outside the two marker blocks, or if the markers are removed. A failing freeze check blocks merge. **Never edit, skip or weaken this check.**

---

## 11. Success criteria (Sprint 1)

1. Teacher signs up, verifies, logs in, refreshes and stays logged in, logs out and can no longer read.
2. Uploading each of PDF/DOCX/PPTX/XLSX shows a card that survives page refresh.
3. Side panel previews PDF/DOCX/PPTX; XLSX shows summary + highlighted download.
4. All four filters work against the API.
5. Teacher from School A gets no data about School B's files from any endpoint.
6. District Admin flags a file; owner sees the reason; re-upload clears it.
7. A 50 MB PPTX uploads with real progress on 5 Mbps.
8. No API response contains `webUrl` or a share link; every journey step has an audit row.

---

## 12. Delivery plan

- **Sprint 1a (start now, no external accounts):** tasks 01–07 — scaffold, CI + ADRs, migration 001 + taxonomy seed, access controls, signup/verify, login/me/logout, taxonomy endpoint.
- **Sprint 1b (needs OneDrive, SMTP, Postgres):** tasks 08–16 — file validation, OneDrive adapter, upload/versioning, list/detail, preview/download, references/flags, browser wiring, role matrix + deploy.

---

## 13. Open items

| # | Item | Owner | Blocks |
|---|---|---|---|
| O1 | OneDrive tenant, drive id, root folder id, Entra admin consent | JM | Sprint 1b |
| O2 | SMTP / email provider for verification mail | JM | live signup |
| O3 | Neon pilot project and deployment connection secret | JM | deploy |
| O4 | SF2 District school list for seed data | JM | migration seed (placeholders until then) |
| O5 | Custom domain → switch to cookie sessions (ADR-0002) | JM | later version |
| O6 | Exact Office/XLSX parser packages | Codex → JM | task 08 |
