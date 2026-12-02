# Silid — Sprint 1 Gap Analysis & Spec Draft (spec-driven development)

**Status:** DRAFT v2 — open questions answered 2026-12-02, awaiting final approval · **Date:** 2026-12-02 · **Sources scanned:** `Silid_SF2_Repository_v1_Prompt_Pack.md`, `Silid_Codex_Prompt_v1.md`, `index.html` (post-update)

> Gate: this document is the *Specify* phase. Nothing in Plan/Tasks below is approved until JM signs off on §2 (assumptions) and §6 (open questions).

---

## 0. Decisions (JM, 2026-12-02)

| Q | Decision | Spec impact |
|---|---|---|
| Q1 Approval | **Uploads go live immediately.** District Admin reviews and can **flag a file for revision**. | `status enum('published','flagged_for_revision','taken_down')`; new `file_flags(id, file_id, flagged_by, reason, flagged_at, resolved_at)`; endpoint `POST /api/files/:id/flags` (District Admin only); the uploader sees the flag reason and re-uploads, which creates a new version that clears the flag. UI: replace the *Pending* pill and *Approve & Publish* button with a *Needs revision* pill and a District Admin *Flag for revision* action. |
| Q2 Category | Label is **Programs and Interventions**. | 5 categories final: Contextualized Learning Materials, Lesson Plan (Contextualized), Programs and Interventions, Assessment, Reading Materials. Already applied in `index.html`. |
| Q3 OneDrive | JM will provide the account/link details. | Blocked until received: tenant, drive/folder id, and who grants Entra app consent. Use env vars `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`, `ONEDRIVE_DRIVE_ID`, `ONEDRIVE_ROOT_ITEM_ID`. |
| Q4 SSO | **Not in v1.** | Email + password (argon2id) with email verification stays. |
| Q5 Domain | Allow **only one DepEd domain**. | `ALLOWED_EMAIL_DOMAINS=deped.gov.ph`, exact match on the part after `@` (no subdomains). **[CONFIRM spelling]**: the answer said `deped.gv.ph`; the spec assumes `deped.gov.ph`. |
| Q6 Hosting | **Code lives in GitHub**, repo to be provided. | See note below. |

**Hosting note (Q6):** a GitHub repository stores code, and GitHub Pages can serve only the static `index.html`. Pages can't run server logic (auth, Graph uploads, database). Sprint 1 needs one runtime for the API. Options, all deployable from the same repo with GitHub Actions: (a) Pages for the frontend + a serverless API on Azure Functions (fits Microsoft 365/OneDrive, has a free tier), (b) Pages + Render or Railway Node service, (c) Pages + Vercel/Netlify functions. **[CONFIRM]** which option to use; the recommendation is (a). The database also needs a host (e.g. Azure SQL serverless, Neon or Supabase Postgres). Secrets go in GitHub Actions secrets, never in the repo.

### Decisions round 2 (JM, 2026-12-02, after Codex Step-1 review)

| Topic | Decision |
|---|---|
| Runtime | Node 22 LTS, Azure Functions v4 (Node 20 support ended 2026-04-30). |
| School membership | District Admin creates School Admins. Teachers self-sign-up (verified deped.gov.ph), choose school, active immediately. School Admin can deactivate/reassign teachers in own school. Role changes audited. |
| Domain / hosting | **Keep the current GitHub Pages domain** for the frontend; API on Azure Functions (separate host). Custom domain later. |
| Session mechanism | Because Pages and the API are different sites, browsers may block cookies. **v1 uses a bearer token**: opaque random session token (server stores only its SHA-256 digest, revocable, 8 h idle / 7 day max), sent as `Authorization: Bearer`, held in `sessionStorage` (cleared when the tab closes). Mitigations: strict CSP on index.html, no third-party scripts except pinned vendored viewer libs, all user text escaped. **Revisit:** when the custom domain lands, switch to an HttpOnly first-party cookie (ADR-0002). |
| API extras | `GET /api/me` approved (13 endpoints). XMLHttpRequest allowed for the upload call only. |
| Audit | Every teacher-journey step is audited, including list, detail, preview. |
| Scope | Offline preview and district search UI are out of Sprint 1. Sprint split: **1a = tasks 01–07** (no external accounts), **1b = tasks 08–16** (needs OneDrive/SMTP/Postgres). |

---

## 1. What changed in `index.html` this pass (frontend, already done)

| # | Request | Delivered |
|---|---|---|
| 1 | Upload modal accepts PDF/DOCX/PPTX/XLSX | Real file picker + drag-and-drop, `accept=` allowlist, 50 MB + empty-file checks, auto-detected file type, auto-filled title, inline errors, progress bar, new card published to *My School Repository* |
| 2 | Brief description on resource cards | New required **Short Description** field (≤160 chars); every file card shows a 2-line `.card-desc` |
| 3 | View file opens a side panel | Preview modal is now a right-side panel. Uploaded **PDF** renders natively; **DOCX** renders via mammoth.js in a sandboxed iframe; **PPTX** shows per-slide text; **XLSX** shows summary only (sheets, rows, columns, first rows) with a highlighted **Download Excel File** button. Sample (non-uploaded) cards keep the mock pager. |
| 4 | Category as round pill tag | 5 colour-coded pills on all 15 file cards + the side panel; category filter menu and upload select use the new list |
| 5 | Remove Quick SF2 Guides & Templates | Removed |
| — | Found while testing | Category/Subject/Grade/File-type filter pills had no JS — now wired. XLSX added to File Type filter. Sample *Programs and Interventions* XLSX card added so every category has an example. |

Backup of the previous file: `index.backup-2026-12-02.html`.

---

## 2. Assumptions I made (correct any before Sprint 1 starts)

1. **Categories (5):** Contextualized Learning Materials · Lesson Plan (Contextualized) · Programs and Interventions · Assessment · Reading Materials. Your list had *Intervention program* twice — I treated it as a duplicate. **[CONFIRM]** whether a 6th category was meant (e.g. *Localized Materials* or *Instructional Materials* from the original pack).
2. Old categories were remapped: Lesson Plan → Lesson Plan (Contextualized); Worksheet, Presentation, Self-Learning Module → Contextualized Learning Materials.
3. **File types are exactly PDF, DOCX, PPTX, XLSX.** JPG/PNG (in the Codex prompt) are dropped.
4. Uploads publish immediately (pack assumption). See Gap G4 — the UI contradicts this.
5. Uploaded files exist only in browser memory until the backend exists; refresh clears them.

---

## 3. Gaps found — prompt pack ↔ Codex prompt ↔ `index.html`

| ID | Gap | Where it conflicts | Sprint-1 resolution |
|---|---|---|---|
| G1 | **Category taxonomy drift.** Pack says Lesson Plans / Instructional / Localized / Intervention / Assessment; old UI used Worksheet/Presentation; new list differs again. | Pack §1, Gemini prompt §4, Codex `files.category`, UI | Single `categories` lookup table served by `GET /api/taxonomy`; UI reads it instead of hard-coding. |
| G2 | **File-type allowlist mismatch** — Codex prompt still allows `.jpg/.png`. | Codex "FILE STORAGE" | Update Codex prompt: PDF, DOCX, PPTX, XLSX only. Server validates extension + MIME + magic bytes (`%PDF`, ZIP `PK` header with the right `[Content_Types].xml` part). |
| G3 | **No `title` / `description` / `quarter` / `original_filename` in data model**, but UI shows all four. | Codex DATA MODEL vs cards | Add columns: `title`, `description varchar(160) NOT NULL`, `quarter smallint`, `original_filename`, `subject_area`, `grade_level`. |
| G4 | **Approval workflow contradiction.** Pack assumes immediate publish; UI shows *Pending* pills and School Admin *Approve & Publish*; old checklist said "before School Admin review". | Pack §1 row "Approval", UI School Admin screen | Decide (Q1). Model it as `status enum('pending','published','taken_down')` instead of `is_taken_down boolean` so either rule works. |
| G5 | **No preview contract.** Side panel needs a preview; Codex prompt has none. | Codex API list | `GET /api/files/:id/preview` → for PDF/DOCX/PPTX: Microsoft Graph `POST /drives/{id}/items/{item}/preview` short-lived embed URL; for XLSX: server-computed summary JSON (sheets, rows, cols, header row). Never return raw `webUrl` to clients. |
| G6 | **Download bypasses RBAC & audit** if `onedrive_webUrl` is handed to the browser. | Codex "metadata stores webUrl" | `GET /api/files/:id/download` → checks role, writes audit row, 302 to Graph `@microsoft.graph.downloadUrl` (short-lived). |
| G7 | **Offline-first breaks the viewer.** DOCX/PPTX/XLSX viewers load from jsDelivr CDN; offline mode won't render them. | Pack "Hybrid offline" vs `index.html` | Vendor mammoth, JSZip, SheetJS into `/vendor`; cache with a service worker together with the app shell. |
| G8 | **OneDrive path uses school *name*** (`/District/{SchoolName}/…`), but School Admin can rename the repository. Rename breaks paths. | Codex FILE STORAGE vs UI Repo Mgmt | Path by immutable id: `/Silid/{school_id}/{category_id}/{file_id}-{slug}.{ext}`; display name lives in DB. |
| G9 | **Versioning key undefined** once titles exist ("same filename by same owner"). | Codex FILE STORAGE | Version group = (`owner_id`, `school_id`, normalized `original_filename`). Add `version_group_id`, `is_current`. |
| G10 | **Grade range.** Sample data shows Grade 6 (district has elementary schools) but upload offers Grades 7–10 only. | UI | Grade lookup Kinder–Grade 12; school type filters the list. |
| G11 | **Subject list not controlled.** UI now has 8 learning areas; pack says "controlled DepEd list"; no source. | Pack §1 Taxonomy | Seed MATATAG learning areas into `subjects` table (G1 endpoint). |
| G12 | **Data Privacy Act consent not stored.** Signup has an "I agree" checkbox but no consent record. | Pack Policy row, Codex `users` | `consents(user_id, policy_version, accepted_at, ip_hash)`. |
| G13 | **Large-upload transport.** UI progress is simulated. Graph simple PUT is meant for small files; 50 MB needs resumable upload sessions. | Codex FILE STORAGE | API streams to Graph `createUploadSession` in chunks (multiples of 320 KiB) and reports progress; client uses `XMLHttpRequest.upload.onprogress`. |
| G14 | **No malware/content safety step** for files shared district-wide. | Not mentioned anywhere | Ask-first item: Defender/ClamAV scan before `published`. |
| G15 | **Taken-down files vs saved references.** If a file is taken down, what do teachers who "Added to My Repository" see? | Codex `shared_references` | References stay but render "Removed by School Admin"; download/preview 410. |
| G16 | **Search page and admin screens still static**; filters wired only on the Teacher dashboard. | UI | Sprint 1 wires Teacher dashboard + Search to the API; admin screens are Sprint 2. |
| G17 | **Screen → endpoint map missing.** Codex is told "wireframe exists" but gets no contract per screen. | Codex prompt | §5 below becomes the contract appended to the Codex prompt. |

---

## 4. Capability map (Phase 0) — proposed

| Module id | Responsibility | Depends on |
|---|---|---|
| `identity` | Signup (DepEd domain allowlist), verify email, login, roles, consent | — |
| `taxonomy` | Categories, subjects, grades, schools | — |
| `file-storage` | Upload session → OneDrive, versioning, download, preview, take-down | identity, taxonomy |
| `search` | Filtered, paginated metadata search | file-storage |
| `analytics` | Per-school / per-teacher counts, Active Contributor | file-storage |
| `audit` | Append-only action log, District Admin reader | identity |
| `offline-sync` | App-shell + read cache, queued uploads | file-storage, search |

**Build order:** identity, taxonomy → file-storage → search, audit → analytics → offline-sync

---

## 5. Sprint 1 scope (2 weeks) — the thinnest slice that makes today's UI real

**Sprint goal:** *A verified teacher can upload a PDF/DOCX/PPTX/XLSX with category + description, see it as a card in their school repository, open it in the side panel, and download it — with every action audited.*

| Endpoint | Method | Used by (screen) |
|---|---|---|
| `/api/auth/signup` · `/verify` · `/login` · `/logout` | POST | Sign Up, Login |
| `/api/taxonomy` | GET | Upload modal, filter pills |
| `/api/files` | POST (multipart → upload session) | Upload modal |
| `/api/schools/:id/files?category=&subject=&grade=&type=&page=` | GET | Teacher dashboard cards |
| `/api/files/:id` | GET | Side panel metadata |
| `/api/files/:id/preview` | GET | Side panel viewer |
| `/api/files/:id/download` | GET | Download buttons |
| `/api/me/references` | POST | + Add to My Repository |

**Out of Sprint 1:** admin dashboards, analytics, district search UI wiring, offline sync, SSO.

### Sprint 1 backlog (each item testable)
1. **Taxonomy + schema migration** — tables per §3 (G1, G3, G4, G8–G12). *Verify:* migration up/down; seed shows 5 categories.
2. **Identity** — allowlisted signup, email verification, argon2id, consent record. *Verify:* `@gmail.com` rejected; unverified login → 403.
3. **Upload pipeline** — validate ext/MIME/magic bytes/size server-side, Graph upload session, metadata row, audit row. *Verify:* 51 MB and renamed `.exe→.pdf` both rejected server-side.
4. **List + filter endpoint** — school-scoped, paginated. *Verify:* teacher from School A gets 0 rows of School B via this endpoint.
5. **Preview + download** — Graph preview URL / XLSX summary; proxied download with audit. *Verify:* raw `webUrl` never appears in any response.
6. **Frontend wiring** — replace simulated progress and in-memory Map with API calls; taxonomy from API; vendor viewer libs. *Verify:* upload persists across refresh; viewer works with network off.

### Boundaries
- **Always:** enforce roles server-side; validate every upload server-side; audit upload/download/delete/add/role-change; escape all user text in the UI.
- **Ask first:** schema changes after Sprint 1 freeze; new dependencies; changing the OneDrive folder layout; enabling SSO.
- **Never:** store file bytes outside OneDrive; return `webUrl`/share links to the client; show another school's files to a School Admin; log passwords or tokens; render uploaded HTML/scripts unsandboxed.

### Success criteria
- Steps in the sprint goal pass end-to-end on Chrome (desktop + 375 px mobile).
- 100% of the 6 endpoints have role-matrix tests (Teacher / School Admin / District Admin / anonymous).
- Upload of a 50 MB PPTX completes on a 5 Mbps link with visible real progress.

---

## 6. Open questions (blockers for Sprint 1 spec approval)

1. **Q1 Approval:** immediate publish, or School Admin approval first? (decides G4 default status)
2. **Q2 6th category?** Was the duplicated "Intervention program" meant to be another category?
3. **Q3 OneDrive tenant:** whose Microsoft 365 tenant/account hosts `/Silid` — division, district, or a school? Needs an Entra app registration with `Files.ReadWrite.All` (app-only) — who can grant admin consent?
4. **Q4 SSO:** is DepEd Microsoft 365 / Google Workspace login available? (would replace password auth)
5. **Q5 Email domain(s):** `@deped.gov.ph` only, or also division/school domains?
6. **Q6 Hosting:** Sprint 1 target is cloud or the local Windows/IIS box (`C:\Localhost\www`)? Note: `localhost/silid-app/` currently returns IIS 404 — the site isn't bound to that folder yet.

**Next step after approval:** write `tasks/plan.md` + `tasks/todo.md` from §5, and update `Silid_Codex_Prompt_v1.md` → v2 with G2, G3, G5, G6, G8, G9, G13 folded in.
