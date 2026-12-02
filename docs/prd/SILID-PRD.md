# Silid — Product Requirements Document (PRD)

| | |
|---|---|
| **Product** | Silid — SF2 District Educational Repository (Project Likha) |
| **Owner** | JM, Master Teacher / ICT Coordinator, DepEd San Francisco II District, SDO Quezon |
| **Version** | v1.0 draft · 2026-12-02 |
| **Status** | Draft for approval |
| **Related** | `docs/SILID-SPEC.md` (engineering source of truth) · `2. Architecture` · `3. API` · `4. Deployment` |

---

## 1. Problem

Teachers in SF2 District make good contextualized materials — lesson plans, activity sheets, intervention trackers, assessments — but share them through group chats, flash drives and personal drives. Files get lost, duplicated, and are hard to find by subject or grade. Schools can't see what other schools already made, and the district office can't see what exists or check its quality.

## 2. Goal

One district repository where any teacher can **publish a material in under two minutes** and any teacher in the district can **find, preview and download it in under one minute**, with the District Admin able to keep quality up.

### Success metrics (first school year after launch)
| Metric | Target |
|---|---|
| Teachers with a verified account | ≥ 70% of SF2 teachers |
| Files published | ≥ 500 |
| Teachers who are *Active Contributors* (≥10 uploads / rolling 90 days) | ≥ 15% |
| Median time from opening upload to published card | < 2 min |
| Files flagged for revision that get fixed within 14 days | ≥ 80% |
| Cross-school downloads (file downloaded by a teacher from another school) | ≥ 30% of downloads |

## 3. Users

| Persona | Needs | Pain today |
|---|---|---|
| **Teacher** (e.g. Grade 8 AP teacher) | Find ready-to-adapt materials fast; share own work and get credit | Materials scattered; no way to find others' work |
| **School Admin** (Principal / School ICT Coordinator) | See what the school has; manage teacher roster | No inventory of school materials |
| **District Admin** (District Supervisor / PSDS office) | See all schools; keep quality; monitor contribution | No visibility; quality checks are manual |

## 4. Scope

### In scope — v1
1. **Accounts:** signup with `@deped.gov.ph` email only, email verification, school selection, Data Privacy Act consent, login/logout.
2. **Upload:** PDF, DOCX, PPTX, XLSX up to 50 MB with title, short description (≤160 chars), category, subject, grade, quarter. **Published immediately.**
3. **Categories (5):** Contextualized Learning Materials · Lesson Plan (Contextualized) · Programs and Interventions · Assessment · Reading Materials.
4. **School repository:** cards with category pill, description, uploader; filters by category, subject, grade, file type.
5. **Side-panel viewer:** preview PDF, DOCX, PPTX; XLSX shows a summary and a highlighted download button.
6. **Download** and **Add to My Repository** (save a reference, no copy).
7. **Quality loop:** District Admin flags a file for revision with a reason; owner re-uploads a new version, which clears the flag. District Admin can take a file down.
8. **Versioning:** re-uploading the same file keeps history; only the latest is shown.
9. **Roster:** District Admin creates School Admins; School Admin can deactivate or reassign teachers.
10. **Audit log** of all key actions, readable by District Admin.

### Planned — v1.x (after Sprint 1)
District-wide search page · School and District Admin dashboards with analytics (counts by category/subject, Active Contributor badge) · offline read cache and queued uploads · custom domain.

### Out of scope — v1
SSO (DepEd/Google/Microsoft login) · OCR or searching text inside documents · comments, ratings, likes · editing files in the browser · JPG/PNG uploads · mobile app · real-time multi-user conflict resolution.

## 5. User stories and acceptance criteria

| ID | Story | Acceptance criteria |
|---|---|---|
| US-1 | As a teacher, I sign up with my DepEd email. | Non-`@deped.gov.ph` emails are rejected with a clear message. Consent checkbox is required. A verification email is sent. Login before verifying is refused. |
| US-2 | As a teacher, I upload a material. | Only PDF/DOCX/PPTX/XLSX ≤50 MB accepted (checked in browser and server). Title, description, category, subject, grade required. Real progress shown. Card appears at the top of my school repository and survives refresh. |
| US-3 | As a teacher, I browse my school's repository. | Each card shows title, category pill, 2-line description, quarter/grade/type/size, uploader. Filters combine. |
| US-4 | As a teacher, I view a file. | Clicking a card opens a right-side panel. PDF/DOCX/PPTX show a preview. XLSX shows sheets/rows/columns and a highlighted **Download Excel File** button. |
| US-5 | As a teacher, I download a file. | Download works for permitted files; the action is logged. Taken-down files say so instead of downloading. |
| US-6 | As a teacher, I save another teacher's file. | Saving twice does nothing extra. Saved file shows "Shared from [owner], [school]". I can't edit or delete the original. |
| US-7 | As District Admin, I flag a file. | A reason is required. Owner sees a "Needs revision" pill and the reason. File stays visible. Owner's re-upload creates version n+1 and clears the flag. |
| US-8 | As District Admin, I take down a file. | File disappears from listings; existing saved references show "Removed". |
| US-9 | As School Admin, I manage my teachers. | Can deactivate/reassign only teachers in my school. Every change is audited. |
| US-10 | As any user, I only see what I'm allowed to. | Server rejects every out-of-scope request regardless of what the page shows. |

## 6. Non-functional requirements

| Area | Requirement |
|---|---|
| **Privacy (RA 10173)** | Collect only name, DepEd email, school, role. Consent recorded with policy version and time. No personal data in logs or URLs. Teachers can request account deletion (handled manually in v1). |
| **Security** | argon2id passwords; revocable session tokens; server-side role + school checks; upload validation by content not just extension; OneDrive links never exposed to browsers. |
| **Performance** | Repository list < 1 s on 4G; side panel opens < 300 ms (preview content may load after); 50 MB upload completes on 5 Mbps with visible progress. |
| **Accessibility** | Keyboard reachable modals/panel with focus trap; visible labels on all inputs; WCAG 2.1 AA contrast; works at 375 px width. |
| **Reliability** | A failed upload never leaves a half-published file; the previous version stays current. |
| **Cost** | Runs on free/low tiers (GitHub Pages, Azure Functions consumption, small Postgres, existing Microsoft 365 OneDrive). |
| **Design** | `index.html` design is owned by JM and frozen for backend work (spec §10a). |

## 7. Key decisions (2026-12-02)

Live-on-upload with District Admin flagging · 5 categories as listed · 4 file types, 50 MB · email + password only, no SSO in v1 · `deped.gov.ph` only · teachers self-register and pick school; District Admin creates School Admins · OneDrive holds file bytes · frontend on GitHub Pages (current domain), API on Azure Functions · bearer-token sessions until a custom domain exists.

## 8. Release plan

| Milestone | Content | Exit criteria |
|---|---|---|
| **Sprint 1a** | Scaffold, CI, design-freeze guard, database, signup/verify/login, taxonomy | Accounts work end-to-end against a test DB |
| **Sprint 1b** | Upload → OneDrive, list/filter, preview/download, save, flag, page wiring | US-1 to US-7 pass on the live Pages site |
| **Pilot** | 1–2 schools (e.g. BNHS + one elementary school), ~30 teachers, 2 weeks | No P1 bugs; ≥50 files uploaded; feedback collected |
| **District rollout** | All SF2 schools; orientation at LAC/INSET | Success metrics tracking begins |
| **v1.x** | Search page, admin dashboards, offline cache | Separate PRD addendum |

## 9. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| OneDrive tenant/consent not available from Division ICT | Blocks uploads | Request early; storage behind an interface so a fallback store can be swapped in |
| Teachers upload copyrighted or learner-identifying content | Legal / privacy | Terms of Use + upload reminder; District Admin flag/take-down; audit log |
| Weak connectivity in some schools | Low adoption | 50 MB cap; resumable uploads; offline cache in v1.x |
| Wrong school chosen at signup | Files in wrong repository | School Admin reassigns; audited |
| Cross-site token storage risk (no cookies on github.io) | Session theft if XSS | Strict CSP, escaped output, short token life; move to cookies with custom domain |

## 10. Open questions

O1 OneDrive tenant/drive details · O2 email (SMTP) provider · O3 PostgreSQL host · O4 official SF2 school list · O5 custom domain timing · O6 Office/XLSX parser packages · O7 who signs the Terms of Use / Privacy Notice text (Division DPO?).
