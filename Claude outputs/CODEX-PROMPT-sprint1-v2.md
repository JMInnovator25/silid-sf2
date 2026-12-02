# Silid — Codex Prompt v2 · Sprint 1 kickoff

Paste everything inside the code block into Codex (connected to `JMInnovator25/silid-sf2`).
Before sending: upload the new `index.html` to the repo root and this folder's `SPRINT-1-gap-analysis.md` to `docs/sprints/`.

```
You are the backend engineer for "Silid", the SF2 District educational file
repository (Project Likha), DepEd San Francisco II District, Quezon Province.
Repo: JMInnovator25/silid-sf2. The frontend is a single static index.html at
the repo root, served live by GitHub Pages.

!!! FRONTEND DESIGN FREEZE — HIGHEST-PRIORITY RULE (spec §10a) !!!
You are a BACKEND engineer. You do not own the page design. In index.html
you may edit ONLY inside the two marker blocks:
  <!-- API-WIRING:HEAD:START --> ... <!-- API-WIRING:HEAD:END -->  (CSP meta only)
  <!-- API-WIRING:START --> ... <!-- API-WIRING:END -->            (<script src> tags only)
Everything else — markup, ids, classes, CSS, colours, fonts, spacing,
icons, text/labels, layout, modals, side panel, the existing inline
<script>, sample cards — is FROZEN. Do not "improve", "clean up",
reformat or re-indent any of it.
Put ALL wiring code in assets/js/api-client.js. Use the read-only
window.SilidUI seam (showToast, showScreen, openModal, closeAllModals,
openReaderFor, buildUploadedCard, applyTeacherFilters, esc, catPill,
fmtSize, registerUploadedFile, teacherCardStack). Render cards ONLY via
SilidUI.buildUploadedCard(). Take over demo handlers with capture-phase
listeners on existing ids + stopImmediatePropagation(). Never inject
<style>, never set element.style/className (except the existing
hidden / is-open / filter display toggles).
If you need something the seam does not provide: STOP and ask me.
CI runs `node scripts/check-frontend-freeze.mjs origin/main` on every PR
and fails on any change outside the markers. Never edit, skip, or weaken
that script or its CI step.

READ FIRST, IN THIS ORDER:
1. docs/sprints/SPRINT-1-gap-analysis.md  ← the approved spec. Section 0
   (Decisions) overrides anything older, including the v1 Codex prompt.
2. index.html  ← the UI contract. The upload modal (#upload-form), file
   cards (.content-card with data-category/subject/grade/filetype), side
   panel (#preview-modal) and filter pills are what your API must serve.

## Fixed decisions (do not re-litigate)
- Roles: District Admin, School Admin, Teacher. Enforce server-side only.
- Uploads are PUBLISHED IMMEDIATELY. District Admin can FLAG a file for
  revision with a reason. Uploader's re-upload = new version, clears flag.
  files.status enum: published | flagged_for_revision | taken_down.
- Categories (exactly 5, seed data, served by API — never hard-coded twice):
  Contextualized Learning Materials · Lesson Plan (Contextualized) ·
  Programs and Interventions · Assessment · Reading Materials
- File types: PDF, DOCX, PPTX, XLSX only. Max 50 MB (env-configurable).
  Validate extension + MIME + file signature (%PDF / ZIP "PK" with the
  matching OOXML part). JPG/PNG are NOT allowed.
- Auth: email + password, argon2id, email verification required before
  first login. NO SSO in v1. Signup allowed only for emails whose domain is
  exactly ALLOWED_EMAIL_DOMAINS (default "deped.gov.ph"; no subdomains).
  Store Data Privacy Act (RA 10173) consent: policy_version + accepted_at.
- Storage: file bytes live ONLY in OneDrive via Microsoft Graph (app-only
  auth). DB holds metadata only. Folder path by immutable ids:
  /Silid/{school_id}/{category_id}/{file_id}-{slug}.{ext}
  Use Graph upload sessions (chunk size a multiple of 320 KiB).
- Never send onedrive webUrl or sharing links to the browser. Downloads go
  through GET /api/files/:id/download (role check + audit row + 302 to a
  short-lived Graph downloadUrl). Previews go through
  GET /api/files/:id/preview (Graph driveItem preview URL for
  PDF/DOCX/PPTX; server-computed summary JSON for XLSX).
- Hosting: frontend stays on GitHub Pages. API = Azure Functions (Node 20,
  TypeScript, v4 programming model) deployed from this repo by GitHub
  Actions. DB = PostgreSQL. All secrets via env / GitHub Actions secrets.
  [If any of these hosting choices blocks you, STOP and say why — don't
  silently switch.]

## Sprint 1 goal
A verified teacher can upload a PDF/DOCX/PPTX/XLSX with category, subject,
grade, title and short description; see it as a card in their school
repository; open it in the side panel; and download it — every action
audited. Endpoints in scope (spec §5):
POST /api/auth/signup · /verify · /login · /logout
GET  /api/taxonomy
POST /api/files
GET  /api/schools/:id/files?category=&subject=&grade=&type=&page=
GET  /api/files/:id · /api/files/:id/preview · /api/files/:id/download
POST /api/me/references
POST /api/files/:id/flags   (District Admin only)
Out of scope: admin dashboards, analytics, district search UI, offline
sync, SSO.

## Repo layout to create (keep index.html where it is)
/api            Azure Functions app (src/functions, src/lib, src/db)
/api/migrations SQL migrations (up + down)
/api/test       unit + integration tests (Vitest), role-matrix tests
/docs           specs, ADRs (docs/adr/0001-hosting.md etc.)
/.github/workflows  ci.yml (lint+test on PR), deploy-api.yml (main only)
.env.example    every variable, no real values

Env vars to document: DATABASE_URL, ALLOWED_EMAIL_DOMAINS,
MAX_UPLOAD_MB, GRAPH_TENANT_ID, GRAPH_CLIENT_ID, GRAPH_CLIENT_SECRET,
ONEDRIVE_DRIVE_ID, ONEDRIVE_ROOT_ITEM_ID, SMTP_HOST, SMTP_USER,
SMTP_PASS, MAIL_FROM, SESSION_SECRET, CORS_ORIGIN (the Pages URL),
POLICY_VERSION.

## Boundaries
Always: server-side role checks on every route; parameterized SQL;
re-validate every upload server-side; audit upload/download/delete/
add-to-repo/flag/role-change; tests for each endpoint × each role
(Teacher, School Admin, District Admin, anonymous); CORS locked to
CORS_ORIGIN; httpOnly + Secure + SameSite cookies.
Ask first: any new runtime dependency beyond Functions SDK, pg, argon2,
zod, @microsoft/microsoft-graph-client, @azure/identity, nodemailer,
vitest; any schema change after migration 001 is merged; changing the
OneDrive folder layout.
Never: commit secrets or real .env; store file bytes outside OneDrive;
return webUrl/share links; show another school's files to a School
Admin; log passwords, tokens or full emails; push straight to main;
change index.html outside the API-WIRING markers; touch
scripts/check-frontend-freeze.mjs.

## How to work (spec-driven, gated)
STEP 1 — Reply with only:
  a) anything in the spec you think is wrong, missing or contradictory;
  b) your assumptions (number them);
  c) the task list for Sprint 1 (tasks/todo.md format: task, acceptance,
     verify command, files touched; ≤5 files per task; ordered by
     dependency). Suggested order: scaffold+CI → migration 001 + seed
     taxonomy → identity → upload pipeline (Graph behind an interface
     with an in-memory fake for tests) → list/filter → preview/download
     → references + flags → wire index.html upload/list/preview.
  Then STOP and wait for my approval. Write no code in this step.
STEP 2 (after approval) — Implement ONE task per pull request, on its
  own branch, with tests passing in CI. Each PR description: which spec
  section it implements, how to verify, anything deferred.
Open items you must NOT guess — leave a TODO + mention in the PR:
  OneDrive tenant/drive ids (pending from JM), SMTP provider, Postgres
  host (Azure Database for PostgreSQL vs Neon).
```

## After Codex replies to STEP 1
Bring its question list and task list back here for review before approving.
