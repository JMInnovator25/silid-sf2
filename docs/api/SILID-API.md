# Silid — API Reference (v1)

**Version** v1.0 draft · 2026-12-02 · **Base URL:** `https://<function-app>.azurewebsites.net/api` (set in `api-client.js` as `SILID_API_BASE`)
**Related:** `docs/SILID-SPEC.md` §7 · `2. Architecture`

---

## 1. Conventions

| Topic | Rule |
|---|---|
| Format | JSON (`application/json; charset=utf-8`), except upload (`multipart/form-data`) and download (302). |
| Auth | `Authorization: Bearer <session_token>` on every endpoint except signup, verify, login. |
| CORS | Allowed origin: `https://jminnovator25.github.io` only. Allowed headers: `Authorization, Content-Type`. No cookies. |
| IDs | UUID v4 strings. |
| Time | ISO 8601 UTC (`2026-12-02T03:41:00Z`). |
| Pagination | `?page=1&page_size=20` (max 50). Response: `{ items, page, page_size, total }`. |
| Errors | `{ "error": { "code": "STRING_CODE", "message": "Plain-language message", "fields": { "name": "why" } } }` |
| Validation | zod on every body/query/param; unknown fields rejected. |
| Rate limits | login/signup/verify: 10 / 15 min per IP+email → `429 RATE_LIMITED` with `Retry-After`. |
| Not-allowed reads | Files outside the caller's scope return **404** (not 403), so their existence is not revealed. |
| Audit | Every endpoint in this document writes an audit row (action in each section). |

### Error codes
| HTTP | code | When |
|---|---|---|
| 400 | `VALIDATION_FAILED` | bad body/query; `fields` lists problems |
| 401 | `UNAUTHENTICATED` | missing/expired/revoked token |
| 403 | `FORBIDDEN` | role not allowed (e.g. teacher flagging) |
| 403 | `EMAIL_NOT_VERIFIED` / `ACCOUNT_DEACTIVATED` | login blocked |
| 404 | `NOT_FOUND` | missing or out of scope |
| 409 | `ALREADY_EXISTS` | email already registered |
| 410 | `GONE` | file taken down |
| 413 | `FILE_TOO_LARGE` | > `MAX_UPLOAD_MB` |
| 415 | `UNSUPPORTED_FILE_TYPE` | not PDF/DOCX/PPTX/XLSX or content mismatch |
| 422 | `DOMAIN_NOT_ALLOWED` | email not `@deped.gov.ph` |
| 429 | `RATE_LIMITED` | too many attempts |
| 502 | `STORAGE_UNAVAILABLE` | OneDrive/Graph failed; nothing was published |

---

## 2. Objects

```jsonc
// User (as returned by /me and login)
{ "id": "uuid", "full_name": "Maria Clara Santos", "email": "mariaclara.santos@deped.gov.ph",
  "role": "teacher", "school": { "id": "uuid", "name": "San Francisco NHS" } }

// File (public shape — never includes onedrive ids or URLs)
{ "id": "uuid", "title": "Grade 7 Science — Local Ecosystems Activity Sheet.docx",
  "description": "Field activity sheet where learners observe ...",
  "category": { "id": "uuid", "name": "Contextualized Learning Materials" },
  "subject": "Science", "grade_level": "Grade 7", "quarter": 2,
  "file_type": "DOCX", "file_size": 1153434, "version": 1,
  "status": "published",                       // published | flagged_for_revision | taken_down
  "owner": { "id": "uuid", "full_name": "Maria Clara Santos" },
  "school": { "id": "uuid", "name": "San Francisco NHS" },
  "uploaded_at": "2026-12-02T03:41:00Z",
  "flag": null                                 // owner/admins only: { "reason": "...", "flagged_at": "..." }
}
```

---

## 3. Identity

### POST `/auth/signup` — public · audit `auth.signup`
```json
{ "full_name": "Juan Dela Cruz", "email": "juan.delacruz@deped.gov.ph",
  "password": "≥12 chars", "school_id": "uuid", "consent": true, "policy_version": "2026-12" }
```
**201** `{ "status": "verification_sent" }` · 400 · 409 `ALREADY_EXISTS` · 422 `DOMAIN_NOT_ALLOWED`
Rules: domain exact match on `ALLOWED_EMAIL_DOMAINS`, case-insensitive; `consent` must be `true`; role is always `teacher`; account active but unverified.

### POST `/auth/verify` — public · audit `auth.verify`
`{ "token": "from email link" }` → **200** `{ "status": "verified" }` · 400 (expired/used/invalid — same message for all)
Token: single use, 24 h expiry, stored as SHA-256 digest.

### POST `/auth/login` — public · audit `auth.login` (success and failure, no password)
`{ "email": "...", "password": "..." }`
**200** `{ "token": "opaque", "expires_at": "...", "user": User }` · 401 (generic "Email or password is incorrect") · 403 `EMAIL_NOT_VERIFIED` / `ACCOUNT_DEACTIVATED` · 429
Client stores `token` in `sessionStorage`. Idle timeout 8 h, absolute 7 days.

### POST `/auth/logout` — any · audit `auth.logout`
**204**. Revokes the current token.

### GET `/me` — any · audit none (high frequency) 
**200** `User`. Used by the page on load to restore the screen for the user's role.

---

## 4. Taxonomy

### GET `/taxonomy` — any authenticated (also public for signup's school list)
```json
{ "categories": [ { "id": "uuid", "name": "Contextualized Learning Materials" }, "..." ],
  "subjects": [ "Araling Panlipunan", "English", "Filipino", "Mathematics", "Science", "MAPEH", "TLE", "Values Education" ],
  "grade_levels": [ "Kindergarten", "Grade 1", "…", "Grade 12" ],
  "schools": [ { "id": "uuid", "name": "Butanguiad NHS", "type": "secondary" } ],
  "upload": { "max_mb": 50, "types": ["PDF","DOCX","PPTX","XLSX"] } }
```
Grade list for a user may be narrowed by school type.

---

## 5. Files

### POST `/files` — Teacher, School Admin (own school) · audit `file.upload`
`multipart/form-data`: `file`, `title`, `description` (≤160), `category_id`, `subject`, `grade_level`, `quarter` (1–4, optional)
**201** `File` · 400 · 413 · 415 · 502 `STORAGE_UNAVAILABLE`
- Validates size, extension, MIME, signature, matching OOXML part.
- Same owner + school + normalized original filename → new version; previous version stops being current; open flag resolved.
- Returns only after OneDrive **and** DB both succeed. On DB failure the uploaded item is deleted.
- Client uses `XMLHttpRequest` for `upload.onprogress`.

### GET `/schools/:schoolId/files` — scoped · audit `file.list`
Query: `category_id, subject, grade_level, file_type, status, page, page_size`
**200** `{ items: File[], page, page_size, total }` — current versions only; `taken_down` excluded unless caller is District Admin. Teacher/School Admin asking for another school → 404.

### GET `/files/:id` — scoped · audit `file.detail`
**200** `File` (includes `flag` for owner and admins) · 404

### GET `/files/:id/preview` — scoped · audit `file.preview`
**200**
```json
{ "kind": "embed", "url": "https://…short-lived…", "expires_at": "…" }      // PDF, DOCX, PPTX
{ "kind": "xlsx_summary", "sheets": ["Q2","Tracker"], "rows": 142, "columns": 8,
  "header": ["Student No.","Subject","Q2 Grade"], "sample_rows": [["2026-0114","Science","88"]] }  // XLSX
```
404 · 410 `GONE`

### GET `/files/:id/download` — scoped · audit `file.download`
**302** `Location: <short-lived Graph downloadUrl>` · 404 · 410
Since the browser navigates without the Authorization header, the client first calls `GET /files/:id/download?mode=url` → **200** `{ "url": "...", "expires_at": "..." }`, then opens the URL. (Both forms audit.)

### POST `/files/:id/flags` — District Admin · audit `file.flag`
`{ "reason": "Please align competency codes to MATATAG Q2." }` (10–500 chars) → **201** `{ "flag": { … } }` · 403 · 404 · 409 (already flagged)

### POST `/files/:id/take-down` — District Admin · audit `file.take_down` *(Sprint 1b stretch)*
`{ "reason": "..." }` → **200** `File` (status `taken_down`)

---

## 6. My Repository

### POST `/me/references` — any authenticated · audit `reference.add`
`{ "file_id": "uuid" }` → **201** `{ "id": "uuid", "file": File, "added_at": "…" }`; saving again → **200** with the existing reference.

### GET `/me/references` — *(v1.x, listed for completeness)*

---

## 7. Endpoint × role matrix (tests must cover every cell)

| Endpoint | Anon | Teacher | School Admin | District Admin |
|---|---|---|---|---|
| POST /auth/signup, /verify, /login | ✓ | ✓ | ✓ | ✓ |
| POST /auth/logout, GET /me | 401 | ✓ | ✓ | ✓ |
| GET /taxonomy | ✓ (schools only) | ✓ | ✓ | ✓ |
| POST /files | 401 | own school | own school | 403 (v1) |
| GET /schools/:id/files | 401 | own school / else 404 | own school / else 404 | all |
| GET /files/:id, /preview, /download | 401 | own school / else 404 | own school / else 404 | all |
| POST /files/:id/flags | 401 | 403 | 403 | ✓ |
| POST /me/references | 401 | ✓* | ✓* | ✓ |

\* Sprint 1 reads are school-scoped, so teachers save files from their own school; cross-school saving arrives with the district search page (v1.x).

## 8. Front-end mapping (`assets/js/api-client.js`)

| Screen / element | Calls | Render via |
|---|---|---|
| Sign Up form | `GET /taxonomy`, `POST /auth/signup` | `SilidUI.showToast` |
| Login form | `POST /auth/login`, then `GET /me` | `SilidUI.showScreen(role screen)` |
| Page load | `GET /me` if token in sessionStorage | `SilidUI.showScreen` |
| Upload modal `#upload-form` | `POST /files` (XHR) | `SilidUI.buildUploadedCard` → `teacherCardStack()` |
| Teacher dashboard cards + filters | `GET /schools/:id/files` | `SilidUI.buildUploadedCard`, `applyTeacherFilters` |
| Side panel | `GET /files/:id`, `/preview` | `SilidUI.openReaderFor` |
| Download buttons | `GET /files/:id/download?mode=url` | `window.open(url)` |
| + Add to My Repository | `POST /me/references` | `SilidUI.showToast` |
| Logout confirm | `POST /auth/logout` | clear `sessionStorage`, `showScreen('screen-welcome')` |

The design of `index.html` is frozen; see spec §10a.
