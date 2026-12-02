# Silid — Architecture

**Version** v1.0 draft · 2026-12-02 · **Related:** `docs/SILID-SPEC.md`, `1. PRD`, `3. API`, `4. Deployment`

---

## 1. System context

```
                    ┌────────────────────────────┐
   Teacher /        │  GitHub Pages              │
   School Admin /   │  jminnovator25.github.io   │   static index.html
   District Admin ─►│  /silid-sf2/               │   + assets/js/api-client.js
   (browser)        └─────────────┬──────────────┘   + vendor/ viewer libs
                                  │  HTTPS, JSON, Authorization: Bearer
                                  ▼
                    ┌────────────────────────────┐        ┌───────────────────┐
                    │  Silid API                 │───────►│ PostgreSQL        │
                    │  Azure Functions v4        │  SQL   │ metadata, users,  │
                    │  Node 22 · TypeScript      │        │ sessions, audit   │
                    └──────┬──────────────┬──────┘        └───────────────────┘
                           │              │
            Graph API      │              │  SMTP
          (app-only auth)  ▼              ▼
                    ┌──────────────┐  ┌──────────────┐
                    │ OneDrive     │  │ Email        │
                    │ /Silid/...   │  │ provider     │
                    │ file bytes   │  │ verification │
                    └──────────────┘  └──────────────┘
```

**Principles**
1. **OneDrive is the only place file bytes live.** The database holds metadata.
2. **The server decides access.** The page only hides what the server already refuses.
3. **The browser never gets storage links.** Preview and download go through the API, which checks access and writes the audit row first.
4. **The page design is frozen for backend work.** Wiring lives in `assets/js/api-client.js` and uses the `window.SilidUI` seam (spec §10a).
5. **Cheap to run.** Free or consumption tiers everywhere.

## 2. Components

| Component | Responsibility | Tech |
|---|---|---|
| **Frontend shell** | All screens, modals, side panel, filters, demo data until wired | `index.html` (vanilla HTML/CSS/JS), GitHub Pages |
| **API client** | Calls the API, stores the session token, maps responses into `SilidUI.buildUploadedCard()` etc., takes over demo handlers | `assets/js/api-client.js` |
| **Viewer libs** | Client-side DOCX/PPTX/XLSX rendering of locally picked files | mammoth, JSZip, SheetJS — vendored in `vendor/` |
| **API** | Auth, taxonomy, files, preview/download, references, flags, audit | Azure Functions v4, Node 22, TypeScript, zod |
| **Storage adapter** | Upload sessions, preview URLs, download URLs; swappable interface with an in-memory fake for tests | `@microsoft/microsoft-graph-client`, `@azure/identity` |
| **File-content validator** | Size, extension, MIME, signature, OOXML part check, bounded XLSX summary | parser package TBD (O6) |
| **Database** | Users, schools, sessions, files/versions, flags, references, audit | PostgreSQL 16 |
| **Mailer** | Verification emails | nodemailer + SMTP (O2) |
| **CI/CD** | Lint, test, design-freeze check, deploy | GitHub Actions |

### API module boundaries (capability map)

| Module | Owns | Depends on |
|---|---|---|
| `identity` | signup, verify, login, logout, me, sessions, consent, roster | — |
| `taxonomy` | categories, subjects, grades, schools | — |
| `file-storage` | upload, versions, preview, download, take-down, Graph adapter | identity, taxonomy |
| `references` | Add to My Repository | file-storage |
| `moderation` | flags, resolve on re-upload | file-storage |
| `audit` | append-only log, District Admin reader | identity |
| *(v1.x)* `search`, `analytics`, `offline-sync` | | file-storage |

Build order: identity, taxonomy → file-storage → references, moderation, audit → v1.x modules.

## 3. Key flows

### 3.1 Signup and login
```
Browser                    API                         DB            Email
  │ POST /auth/signup ──────►│ zod + domain==deped.gov.ph │              │
  │                          │ argon2id(password)          │              │
  │                          │ insert user, consent ──────►│              │
  │                          │ token → store SHA-256 ─────►│              │
  │                          │ send link ──────────────────┼─────────────►│
  │◄──── 201 "check email" ──│                              │              │
  │ POST /auth/verify {token}►│ digest match, unused, fresh►│ set verified │
  │ POST /auth/login ───────►│ verify hash, active+verified│              │
  │                          │ new session token, store digest            │
  │◄──── 200 {token, me} ────│                              │              │
  │ sessionStorage.setItem   │                              │              │
```

### 3.2 Upload (live on upload)
```
Browser (XHR, progress)      API                               OneDrive           DB
  │ POST /files multipart ──►│ auth → role Teacher+, own school   │                 │
  │                          │ validate size/ext/MIME/signature/  │                 │
  │                          │ OOXML part; XLSX summary (bounded) │                 │
  │                          │ createUploadSession ──────────────►│                 │
  │                          │ PUT chunks (n × 320 KiB) ─────────►│ item id         │
  │                          │ BEGIN; version group lookup; insert file (published,│
  │                          │ is_current); demote old current; resolve open flag; │
  │                          │ audit 'file.upload'; COMMIT ──────────────────────►│
  │◄── 201 {file} ───────────│  (on DB failure: delete uploaded item, prior version stays current)
  │ SilidUI.buildUploadedCard(file) → top of #teacher-card-stack
```

### 3.3 Preview and download
```
Browser                  API                                 OneDrive
  │ GET /files/:id/preview ►│ canRead? audit 'file.preview'      │
  │                         │ PDF/DOCX/PPTX: POST items/{id}/preview ─►│ short-lived embed URL
  │◄── {kind:'embed', url}──│ XLSX: return stored summary JSON   │
  │ side panel <iframe>     │                                    │
  │ GET /files/:id/download►│ canRead? not taken down (410)      │
  │                         │ audit 'file.download'              │
  │◄── 302 Location ────────│ @microsoft.graph.downloadUrl ─────►│ (short-lived)
```

### 3.4 Flag for revision
District Admin `POST /files/:id/flags {reason}` → status `flagged_for_revision`, audit. Owner sees reason in `GET /files/:id`. Owner re-uploads same original filename → new version, flag `resolved_at` set, status `published`.

## 4. Data model

```
schools 1─* users 1─* sessions
                │1─* consents
                │1─* email_verifications
schools 1─* files *─1 users(owner)
files *─1 categories / subjects / grade_levels
files 1─* file_flags
files 1─* shared_references *─1 users
users 1─* audit_log
```

| Table | Notes |
|---|---|
| `users` | `email` unique (lower-cased); `role` ∈ teacher, school_admin, district_admin; `status` ∈ active, deactivated; `verified_at` |
| `sessions` | `token_digest` (SHA-256), `last_seen_at` (idle 8 h), `created_at` (max 7 days), `revoked_at` |
| `files` | `version_group_id` + `version`; partial unique index: one `is_current` per group; `status` ∈ published, flagged_for_revision, taken_down; `onedrive_item_id` never leaves the server; `xlsx_summary jsonb` |
| `file_flags` | one open flag per file (partial unique where `resolved_at is null`) |
| `shared_references` | unique (`file_id`, `user_id`) |
| `audit_log` | append-only; `action`, `target_type`, `target_id`, `meta jsonb`; no passwords/tokens/full emails |

**OneDrive layout:** `/Silid/{school_id}/{category_id}/{file_id}-{slug}.{ext}` — ids, not names, so renaming a school never breaks paths.

## 5. Security architecture

| Threat | Control |
|---|---|
| Non-DepEd signups | Exact domain match + email verification |
| Password theft | argon2id; never logged; generic login errors; rate limit per IP + email |
| Session theft | 256-bit opaque token, digest stored, idle + absolute expiry, revocable; `sessionStorage` only; strict CSP; escaped output. ADR-0002: move to HttpOnly cookie with custom domain |
| Cross-school data leak | `canRead/canWrite(user, file)` helper on every route; role-matrix tests incl. two schools |
| Malicious files | Content validation (not just extension); DOCX preview in sandboxed iframe; Graph preview for server-side rendering; malware scan = ask-first item |
| Storage link leakage | No `webUrl`/share links in responses; short-lived download/preview URLs only |
| Secret leakage | Secrets in GitHub Actions secrets / Function App settings; `.env.example` only in repo |
| Design drift by agents | `scripts/check-frontend-freeze.mjs` required CI check |
| Privacy (RA 10173) | Data minimization, consent record, audit, no PII in logs/URLs |

### Role matrix (summary)
| Action | Teacher | School Admin | District Admin |
|---|---|---|---|
| Read own school files | ✓ | ✓ | ✓ (all schools) |
| Upload | ✓ own school | ✓ own school | — (v1) |
| Save reference | ✓ | ✓ | ✓ |
| Flag / take down | — | — | ✓ |
| Manage teachers | — | ✓ own school | ✓ |
| Create School Admin | — | — | ✓ |
| Read audit log | — | — | ✓ |

## 6. Architecture decision records

| ADR | Decision | Status |
|---|---|---|
| 0001 | Hosting: GitHub Pages + Azure Functions (Node 22) + PostgreSQL | Accepted |
| 0002 | Sessions: bearer token now; HttpOnly cookie after custom domain | Accepted (revisit) |
| 0003 | OneDrive as sole byte store, id-based paths | Accepted |
| 0004 | Live-on-upload + District Admin flagging (no pre-approval) | Accepted |
| 0005 | Frontend design freeze + `SilidUI` seam + CI guard | Accepted |
| 0006 | Office/XLSX parser choice | Pending (task 08) |

## 7. Offline / hybrid (v1.x, not Sprint 1)

Service worker caches the app shell and `vendor/`; IndexedDB stores the last-synced school list and own uploads (read-only). Uploads made offline queue in IndexedDB with `pending / synced / failed` state and retry on reconnect; last-write-wins with collision logged. Local Windows install path (district server) is described in `4. Deployment` as a later option.
