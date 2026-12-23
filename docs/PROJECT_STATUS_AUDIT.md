# SwasthyoID — Project Status and Implementation Audit

**Date:** 2026-12-15. **Scope:** the whole repository, the CI history, the demo deployment.
**Method:** read-only inspection of the code, schema, tests, CI, deployment files and documentation, plus read-only HTTP
requests to the live site. No code, configuration, database, Git history or deployment was changed for this audit.

**Labels used**

| Label | Meaning |
|---|---|
| **VERIFIED** | Seen working in this audit: a test run, a CI run, or a live request whose result is quoted here |
| **PARTIALLY VERIFIED** | Some of it seen working; the rest not exercised |
| **DOCUMENTED BUT NOT VERIFIED** | Stated in the docs or code comments; not exercised in this audit |
| **NOT IMPLEMENTED** | No code for it |
| **UNKNOWN** | Not enough evidence either way |

**Two states of the code are described.**
- **`main` at `1a38f5f`** (PR 10, merged 2026-12-15): deployed.
- **The uncommitted account page** on branch `account-settings`: password change and email change. It is local only, not
  committed and not deployed. Where this report means that work, it says "account page (uncommitted)".

> **Update, later on 2026-12-15.** The account page was merged (PR 11) and deployed. PRs 12, 13 and 14 then closed or
> re-checked audit findings. The findings table in section 8 is updated with evidence from those PRs, the local browser
> tests (`docs/BROWSER_TEST_RESULTS.md`) and read-only live requests. The rest of this report still describes `1a38f5f`.
> **This is a demonstration prototype on synthetic data.** "Fixed" means fixed for the prototype; section 12 lists what a
> real-patient pilot would still need.
>
> **Update, 2026-12-23.** Built since then, and out of date where this report still calls them missing: profile editing, PDF
> upload, the 24-hour doctor consent, the 30-minute assisted session, changing the mobile number, and the admin's audit file.
> The demo now also raises a safety alert from a made-up rule on made-up drugs. Details: `docs/DECISIONS.md`.

---

## 0. Executive summary

1. **Overall maturity: a working prototype on synthetic data, not ready for real patients.**
   - The software side of most modules is built and heavily tested: 1,799 server tests and 306 web tests pass.
   - What is missing for real use is mostly outside the code:
     - a named clinical reviewer, and so no approved safety rules or clinical text;
     - SMS delivery, and an email sender that is configured;
     - hosting with a persistent database and kept keys;
     - legal texts: privacy policy, terms, consent wording;
     - an integrated, evaluated OCR model.
2. **Modules audited: 13.** The ten FRD modules M1–M8, M10 and M13 (M5 and M6 are counted together), the shared core
   C1–C4, and authentication, notifications and infrastructure as separate areas.
3. **Complete in code: 4.**
   - C1–C4 core services;
   - M3 human verification;
   - M4 timeline (its new design is not built);
   - M13 home vitals, as a mechanism.
4. **Partial: 7.**
   - M1 identity and authentication (no SMS, no recovery, no phone change);
   - M2 capture and extraction (no owner model, no PDF);
   - M5 summary and search (no AI adapter);
   - M8 reminders (no delivery);
   - notifications (in-app only);
   - infrastructure (a demo host whose data resets);
   - admin console (no registry check).
5. **Not started: none of the in-scope modules.** Out of scope by owner decision: M9, M11, M12.
6. **Blocked, with code built but unusable for real data until decided or approved: 3.**
   - **M6 safety rules:** no approved rules.
   - **M7 triage:** first-aid cards and red flags not approved.
   - **M10 emergency access:** behind a flag, needs clinical and legal approval.
7. **Known broken: none found.** The full suites pass and CI on `main` is green. The external audit's open findings are
   gaps, not breakages (section 8).
8. **Critical blockers to a pilot:**
   - S1: no clinical reviewer.
   - S2: no SMS, which leaves staff sign-in codes and consent codes undeliverable.
   - S3: no production hosting; the demo database resets on restart.
   - S4: no legal texts.
   - Q15/S6: no integrated OCR model.
9. **External dependencies:**
   - a clinical reviewer, a lawyer, an SMS provider and a hosting provider;
   - Brevo (free email; not set up, by the owner's decision of 2026-12-15);
   - Hugging Face, Vercel and GitHub.
10. **The next five actions:** the owner deferred actions 1 to 4 on 2026-12-15 as later work for the prototype. They are
    still required before any real patient.
    1. Name the clinical reviewer (S1). It unblocks safety rules, triage, vitals, reminders and the golden tests.
    2. Choose hosting with a persistent database and key storage (S3/Q4). Deploy outside development mode.
    3. Decide how staff sign-in codes and consent codes reach people without paid SMS (S2). Email is not set up for the
       prototype (owner decision, 2026-12-15); patient reset codes are read from the Space log.
    4. Commission the privacy policy, terms and Bangla consent wording, and the policy for minors (S4, S10).
    5. Close the remaining audit gaps that need only code (section 11, P1). The account page is merged (PR 11).

---

## 1. Project overview

**What it is (VERIFIED in `docs/FRD.md` §1.1).** SwasthyoID turns the paper prescriptions and lab reports a patient holds
into a verified, consent-controlled, patient-owned health record.
- Doctors read a timeline summary under consent the patient grants by code or QR.
- Emergencies share only a minimal card the patient set up.
- Verified prescriptions are checked against clinician-approved rules.
- Patients log home blood pressure and glucose, labelled patient-reported.

**Users and roles (`docs/FRD.md` §2; code in `swasthyoid/api/deps.py` `require()`)**

| Role | Signs in by | Main use |
|---|---|---|
| Patient | Number and password (since 2026-12-15) | Upload, verify own documents, timeline, consent, vitals, reminders, triage |
| Caregiver | The patient's own kind of account; a `CAREGIVER` consent grants scopes | Upload or view for a patient who approved it |
| Doctor | Phone code; BMDC credential approved by an admin | Request consent, read summary and timeline, acknowledge safety alerts |
| Emergency-enabled doctor | As doctor, plus an admin flag | Break-glass emergency card (M10, behind a flag) |
| Verifier (staff or CHW) | Phone code | Capture and verify for a present patient who reads out a code |
| Clinical reviewer | Phone code | Draft and approve rules, thresholds and messages; review break-glass sessions |
| Admin | Phone code | Staff, credentials, catalog import, audit export |

**Principles (FRD §1.3, CLAUDE.md).** These are enforced in code and tests where noted.
- Data read from paper enters the timeline only after human verification.
- Safety logic is deterministic and clinician-approved; an LLM never decides it.
- Every read by someone other than the patient goes through C1 consent, then C2 audit.
  - VERIFIED by `swasthyoid/tests/test_core_only_lint.py`: only `core/` implements consent, audit and notification.
- Events and audit entries are append-only.
  - VERIFIED: database triggers `audit_logs_no_change` and `events_no_change` in `swasthyoid/core/schema.sql`.
- Safety paths fail closed. Synthetic data only.
- No AI model is chosen or bundled by the platform.

**Main journeys.** These are taken from FRD §1.4; this audit did not re-run them end to end.
1. Photograph a prescription.
2. Extraction by the OCR adapter.
3. Human verification.
4. The entry appears on the timeline.
5. A drug-conflict alert.
6. A doctor's consent request, granted by code or QR.
7. Revoking it blocks the next read.
8. Home BP labelled patient-reported.

---

## 2. Feature inventory

Status words: Complete / Partial / Not started / Broken / Blocked. "Live" means the demo at `swasthyoid.vercel.app` with its
backend on the Hugging Face Space `sarwarcss/swasthyoid-api`.

### A. Authentication and account management (M1)

| Feature | Status | Backend | Frontend | Tests | Live | Evidence and limits |
|---|---|---|---|---|---|---|
| Patient sign-up (details, number, password, optional email) | Complete | `POST /auth/password/register` (`api/m1.py` `password_register`) | `/patient/register` (`pages/patient/Login.tsx`) | `tests/test_api_password.py`; `pages/signin.test.tsx` | **VERIFIED**: a synthetic sign-up answered 201 on 2026-12-15 | The number and email are not proved to belong to the person (owner decision: no SMS, no paid service) |
| Patient sign-in (number and password) | Complete | `POST /auth/password/login`; `identity/passwords.py` `check` | `/patient/login` | as above | **VERIFIED**: 200, and a wrong password gives 401 `invalid_password` | Five wrong tries per number in 15 minutes, counted separately for devices known to the account |
| Staff sign-in (phone code) | Partial (Blocked by S2) | `POST /auth/otp/request`, `/auth/otp/verify`; `identity/otp.py` | `/doctor/login`, `/verifier/login`, `/console/login` | `tests/test_api_m1.py` and others | **PARTIALLY VERIFIED**: the code request answered 204 on 2026-12-14 | No SMS gateway. On the demo the codes appear only in the Space log (`DEV_LOG_CODES=1`, `deploy/hf-space/app.py:133`) |
| Logout, logout everywhere, session list and revoke | Complete | `/auth/logout`, `/auth/logout-all`, `/auth/sessions`, `/auth/sessions/{id}/revoke` | `TopBar` in `shells/Shells.tsx`, `components/Sessions.tsx` | `pages/session-*.test.tsx`, `pages/home-link.test.tsx` | Not checked live | — |
| Forgot password, reset by email code | Partial | `/auth/password/forgot`, `/auth/password/reset` | Login "Forgot your password?" | `tests/test_api_password.py` (reset ends every session; one use only) | **PARTIALLY VERIFIED**: forgot answered 204 and a wrong code 403/401 on 2026-12-15 | No real email: `BREVO_API_KEY` and `EMAIL_FROM` are not set on the Space, so codes go to its log. Brevo sending is tested only with a mocked network call |
| Password change while signed in | Complete in code, uncommitted | `POST /me/password` (account page, uncommitted) | `/patient/account` (`pages/patient/Account.tsx`, uncommitted) | `tests/test_api_account.py` (9), `pages/account.test.tsx` (4): passed locally | NOT deployed | Needs the current password. Ends every other device's session. This device's older token works until it expires (at most 15 minutes), because sessions are per device |
| Email change with proof of the new address | Complete in code, uncommitted | `POST /me/email`, `/me/email/confirm`; `patients.email_pending_enc` | `/patient/account` | as above (expired, reused and replaced codes; rate limit) | NOT deployed | The old email stays in use until the code returns. The old address and the inbox are told |
| Phone number change | Complete (2026-12-23) | `POST /me/phone`, with the current password; the new number is not proven (no SMS), as at sign-up | `pages/patient/Account.tsx` | `patients.phone_hash`, `phone_enc` | `tests/test_api_account.py`, `own-entries.test.tsx` | DECISIONS 2026-12-23 |
| Account recovery without email | **NOT IMPLEMENTED** | — | — | — | — | A patient without an email who forgets the password cannot get back in |
| Role-based access | Complete | `api/deps.py` `require()`, `actor()` | `session.tsx` `RequireRole` | authorization tests across `tests/test_api_*.py` | Not checked live | 78 of 86 endpoints need a role (section 4) |
| Route guards and session-aware home links | Complete | — | `RequireRole`, `useHome` (`session.tsx`) | `pages/home-link.test.tsx` (11) | Deployed in `1a38f5f`; not checked in a live browser session | — |
| Staff second factor (MFA) | **NOT IMPLEMENTED** | — | — | — | — | Audit M-17; owner decision |

### B. Patient profile

| Feature | Status | Evidence |
|---|---|---|
| Health ID (`SID-` and 10 digits) | Complete | `identity/health_id.py`. DECISION-PENDING: the check digit is assumed to be Luhn |
| Profile view | Complete, read only | `GET /me`; `pages/patient/Profile.tsx` ("cannot be changed here") |
| Profile editing (name, date of birth) | **NOT IMPLEMENTED** | No endpoint |
| Patient home | Complete | `pages/patient/Home.tsx`; tests in `pages/patient/patient.test.tsx` |
| Account settings | Complete in code, uncommitted | See A |
| Data export | Complete | `GET /me/export`; More page |
| Account deletion | **NOT IMPLEMENTED** | Audit H-07; waits for the legal rules (S4) |

### C. Document capture and upload (M2)

| Feature | Status | Evidence and limits |
|---|---|---|
| Upload of prescription, lab report, discharge summary or other | Complete | `POST /documents`, `POST /patients/{id}/documents`; `pages/patient/Capture.tsx` |
| File types | Partial | JPEG and PNG only (`capture/imaging.py` `CONTENT_TYPES`). **PDF: NOT IMPLEMENTED** |
| Limits | Complete | 10 images per document, 10 MB each (`capture/documents.py`), a 40-megapixel decompression cap (`capture/imaging.py`) |
| Quality checks, retake, upload anyway, EXIF stripped when served | Complete | DECISIONS "Phase 5"; tests in `tests/` |
| Storage | Partial | Encrypted with `DOCUMENT_KEY` (Fernet) on local disk (`capture/storage.py`); `shortcut:` move to encrypted object storage once hosting is decided. On the demo the disk resets at restart |

### D. AI document processing (M2, §8)

| Feature | Status | Evidence and limits |
|---|---|---|
| OCR adapter architecture | Complete (infrastructure) | `capture/ocr.py`; conformance tests `tests/adapters/test_ocr_conformance.py` |
| OCR engines | Partial, test mode | Two adapters: Jonaki (Bangla) and PaddleOCR English (`capture/adapters/`). Interface version 0 is test-only (`capture/ocr.py:170`). The demo runs PaddleOCR in **test mode** (`deploy/hf-space/app.py:121`). Owner-supplied production model: **NOT IMPLEMENTED** (Q15) |
| VLM | **NOT IMPLEMENTED** | None configured or bundled (invariant 10) |
| Field parsing, drug catalog matching | Complete | `capture/extraction.py`, `capture/drugmatch.py`, `capture/drugcatalog.py`; drug catalog source licence still open (Q1/S5) |
| Confidence and errors | Complete | Retry cap of 5 lifetime attempts (`capture/extraction.py:64`); `needs_review` or `extraction_failed`; manual entry (`/documents/{id}/manual-entry`) |
| Human verification | Complete | `PUT /documents/{id}/review`, `/confirm`, `/reject`; verifier sessions; `checked_by` marks (audit C-05, PR 8) |
| Layout | Partial | `shortcut:` one column only (`capture/adapters/paddleocr_adapter.py:95`, `jonaki.py:94`) |
| Extraction accuracy evaluation | **NOT IMPLEMENTED** | The P10 gate can run only on an integrated owner model |

### E. Clinical record and timeline (M4)

| Feature | Status | Evidence |
|---|---|---|
| Timeline of verified and patient-reported events | Complete | `GET /patients/{id}/timeline`; `core/events_provenance.py`; `pages/patient/Timeline.tsx` |
| Provenance marks | Complete | Checked by a verifier, by the patient, or patient-reported (PR 8, `b54dc66`) |
| Corrections | Complete | A correction is a new event with `supersedes` (`core/schema.sql`); `POST /vitals/{id}/correct` |
| Search, sort, admission and discharge | Complete | PR 2 `1efc5eb`, PR 3 `1025f14` |
| Timeline redesign (date range, drawer, banner, trends) | **NOT IMPLEMENTED** | A partial attempt is kept in `stash@{0}` ("Timeline WIP before finishing (2026-12-13)"), not applied |

### F. Doctor and healthcare-worker features

| Feature | Status | Evidence and limits |
|---|---|---|
| Doctor sign-up, BMDC credential and document upload | Complete | `/credentials`, `/credentials/{id}/document` |
| Credential approval | Partial | `identity/accounts.py:157` `approve_credential` **does not require the document**; one admin approves; no registry check (audit H-03; FRD Q9) |
| Doctor workspace: patients, summary, search, safety alerts | Complete | `pages/doctor/*`; `/patients/{id}/summary`, `/search`, `/safety-alerts` |
| Consent request by code | Partial (Blocked by S2) | `/consents/requests`, `/consents/requests/{id}/confirm`. The patient's code goes to their phone, which has no SMS |
| Consent by QR | Complete | `/consents/qr/{ref}`, `/approve`, `/decline`; `pages/patient/Consent.tsx` |
| Inbox notices | Complete | `/notifications`; `pages/patient/Inbox.tsx` |
| Expiry and revocation | Partial | Revocation complete (`/consents/{id}/revoke`). TIMELINE consent length is an environment value `TIMELINE_CONSENT_HOURS` with no default (DECISION-PENDING, `api/m1.py:38`). A pending TIMELINE request has no expiry (audit M-07) |
| Access history | Complete | `/me/access-history` |
| Hash-chained audit | Complete | `core/audit.py`; the whole chain is checked on every call (`shortcut:` at line 106; audit M-08) |
| Caregiver access | Complete | `/caregiver-authorizations*`; `pages/patient/Caregiver.tsx` |

### G. Clinical safety (M6, M7, M13 thresholds)

| Feature | Status | Evidence |
|---|---|---|
| Rule registry, reviewer approval, catalog import | Complete (mechanism) | `/rules*`, `/catalog/import`; `pages/console/Reviewer.tsx` |
| Safety checks and alerts, acknowledge or override | Complete (mechanism) | `safety/checks.py`; `/safety/alerts/{id}/ack` |
| Approved rules | **Blocked** (S1) | Zero rules are seeded (audit M-18; `tests/test_seed.py` asserts zero) |
| Golden clinical test cases | **Blocked** | `tests/test_safety_golden.py:71` skipped: REVIEWER-PENDING |
| Triage questions and red flags (M7) | Partial (Blocked) | `/triage/sessions*`; questions show marked placeholders; first-aid cards hidden until approved (`web/src/content/reviewerPending.ts`) |
| Vital thresholds (M13) | Complete (mechanism), Blocked on approved values | `/patients/{id}/vital-thresholds` |
| Clinical text markers | Present | 75 `REVIEWER-PENDING` and 53 `PLACEHOLDER` markers in the code |

### H. Notifications and communication (C3)

| Channel | Status | Evidence |
|---|---|---|
| In-app inbox | Complete | `core/notification.py` `INBOX_KINDS`: consent, caregiver, emergency, new device, vitals, and (uncommitted) password and email changes |
| Email | Partial | `core/notification.py` `send_email` (Brevo HTTP API). **Not configured on the demo**; codes go to the log. Sender verification without an own domain: UNKNOWN |
| SMS | **NOT IMPLEMENTED** | `workers/deliver.py:48`: `sms_gateway` is a PLACEHOLDER and is refused (S2) |
| Reminders (M8) | Partial | Proposals and confirmations (`reminders/`, `/reminders*`); delivery and clock times wait for the reviewer and S2 |
| Delivery worker | Complete | `workers/deliver.py` (claim, send, record; idempotent attempt key) |

### I. Admin and reviewer console

| Feature | Status | Evidence |
|---|---|---|
| Staff provisioning and approval, suspension | Complete | `/admin/staff*`, `/admin/users/{id}/suspend`; `pages/console/Admin.tsx` |
| Credential review | Partial | See F (no document requirement, no registry check) |
| Rule review | Complete | `pages/console/Reviewer.tsx` |
| Audit view and export | Complete | `GET /audit` |
| Emergency-doctor flag | Partial | `POST /admin/users/{id}/emergency` exists, **but no page calls it** (section 4) |
| Emergency session review | Complete behind the M10 flag | `/admin/emergency/reviews*` |
| Metrics | Complete | `GET /internal/metrics`; alert rules (D13) |

### J. Infrastructure and operations

| Item | Status | Evidence |
|---|---|---|
| Backend | FastAPI on Python 3.12, PostgreSQL 16 (psycopg) | `swasthyoid/api/main.py` |
| Frontend | React 19, TypeScript, Vite, Vitest | `web/package.json` |
| Demo backend | Running | Hugging Face Space, **RUNNING** on `zero-a10g` at Space commit `0ee91c0` (read 2026-12-15). Database, uploads and keys **reset on every restart** (`docs/DEPLOYMENT.md`; audit C-02). Runs `APP_ENV=development` (audit C-01) |
| Web | Running | Vercel, `swasthyoid.vercel.app`; deploys `main` automatically |
| Workers | Running on the Space | extract (test mode), safety, deliver (in-app) — `deploy/hf-space/app.py` |
| CI | Green | GitHub Actions `.github/workflows/ci.yml`: pytest; vitest, tsc, vite build. Last six runs on `main` all **success** (latest `1a38f5f`, 2026-12-15T07:55Z) |
| Migrations | Partial | No migration tool: idempotent `schema.sql` files applied at start (`core/schema.sql:2` `shortcut:` "upgrade to Alembic at the first change to a deployed table") |
| Docker Compose, nginx, backup and restore | Written, **never run** | `deploy/docker-compose.yml`, `deploy/backup.sh`, `deploy/restore.sh` (no Docker on the development machine; restore drill not done) |
| Rate limiting | Partial | Per-address per minute, in one process only (`api/ratelimit.py`, `shortcut:`); per-number limits on codes and passwords in the database |
| Logging | Partial | Python logging; codes and emails never logged except in the development code sender |
| Error monitoring | **NOT IMPLEMENTED** | Audit L-02 |
| Dependency pinning | Partial | `pyproject.toml` uses lower bounds; the Space `requirements.txt` pins 2 lines (audit L-03) |

---

## 3. Authentication and security audit

| Question | Answer | Status |
|---|---|---|
| Who uses a password | Patients only (`identity/passwords.py`; `POST /auth/password/*`) | VERIFIED (tests, live) |
| Who uses a phone code | Doctor, verifier, clinical reviewer, admin. Older patient accounts without a password can too | VERIFIED (tests) |
| More than one method per account | No. A patient with a password is refused a phone-code sign-in (403 `password_required`, `api/m1.py` `otp_verify`) | VERIFIED (tests) |
| Access token | JWT HS256, 15 minutes (`identity/sessions.py:17`), kept in page memory only | VERIFIED (code) |
| Refresh token | 30 days (`sessions.py:18`), an `HttpOnly`, `SameSite=Strict` cookie for the web, rotated, one per device | VERIFIED (tests) |
| Idle sign-out | Patient 30 minutes, staff 15 (`sessions.py:20-21`), warning one minute before | VERIFIED (tests) |
| Password hashing | scrypt n=2^14, r=8, p=5, a 16-byte salt per password; a dummy comparison when there is no account | VERIFIED (code, tests) |
| Password rules | 8–128 characters, at least 4 different ones, not digits in order, not the own number | VERIFIED (tests) |
| Reset | Six-digit code by email, 5 minutes, five tries, five codes per number per 15 minutes; a reset ends every session | VERIFIED (tests); email delivery not configured |
| Email verification | At sign-up: **none** (the email is a typed address). On change (uncommitted): proven by a code | PARTIAL |
| Phone verification | Patients: **none** (owner decision 2026-12-15). Staff: by code | PARTIAL |
| Rate limits | Codes: five per number per 15 minutes, three per network for new devices; passwords: five per number per 15 minutes; per-address API limit (300/min on the demo) | VERIFIED (tests) |
| Other protections | CSP with `frame-ancestors 'none'`, HSTS, `nosniff`, `Referrer-Policy: no-referrer` (live headers, 2026-12-15); `Cache-Control: no-store` on API answers (VERIFIED live on GET and POST); CSRF header for cookie routes; `x-proxy-secret` support (owner must set `PROXY_SECRET`); field encryption of PII (`pii.py`, `PII_KEY`) | VERIFIED |

**Known weaknesses (not exhaustive)**
1. **Unverified numbers.** Whoever signs up first holds a number. A typed-wrong email sends reset codes to a stranger.
   Accepted by the owner on 2026-12-15 as the cost of having no SMS.
2. **Demo runs in development mode.** Staff sign-in codes, reset codes and email codes are written to the Space log, and
   Hugging Face Space logs may be visible to people with access to the Space (audit C-01). Synthetic data only.
3. **`PROXY_SECRET` not set** (owner task). Until it is, a caller that skips the web app can claim any address for the
   per-network limits and the audit log (DECISIONS "A caller cannot choose its address").
4. **Keys and database reset on restart** on the demo (audit C-02). This is not a production setup.
5. **A doctor can be approved without a credential document** (audit H-03; `identity/accounts.py:157`).
6. **No staff second factor** (audit M-17). Staff accounts can read patient data under consent.
7. **Rate limits are per process** (`api/ratelimit.py`); with several API instances they multiply.
8. **No row-level security, and no database role separation yet** (`core/schema.sql:42` DEPLOYMENT-PENDING; audit M-10).
   40 foreign keys and 35 triggers exist.
9. **Same-device token after a password change.** Sessions are per device, so this device's older access token works again
   until it expires (at most 15 minutes). Applies to every sign-in on the same device (account page, uncommitted).

**Essential baseline versus optional.**
- **Essential before real patients:**
  - items 2, 3 and 4 (deploy outside development mode, with persistent storage and kept keys);
  - item 5 (require the credential document);
  - item 8 (database role separation);
  - a working email sender.
- **Optional, decide later:** staff second factor (a free authenticator app would cost nothing), CAPTCHA (audit M-14), a
  shared rate-limit store, external error monitoring.

---

## 4. API inventory

**Count: 86 operations** — 85 under `/api/v1`, plus `GET /health`. Counted from the FastAPI OpenAPI spec by
`python -m swasthyoid.devtools.routes`; regenerated during this session and checked by `tests/test_route_reconciliation.py`
(passed).
- On `main` (deployed) there are 83. The account page adds 3: `POST /me/password`, `/me/email`, `/me/email/confirm`.
- The web mock has the same 86: **mock-only 0, server-only 0**.

**Access rule per endpoint** (read from each route's dependencies)

| Access | Endpoints |
|---|---|
| Public | 8: `/health`, `/auth/otp/request`, `/auth/otp/verify`, `/auth/password/register`, `/login`, `/forgot`, `/reset`, `/auth/refresh` |
| Patient only | 28 |
| Patient-or-consented reader (`patient_read`, `may_upload`: C1 decides per request) | 3 |
| Patient or verifier | 3 |
| Doctor | 13 (2 also for an unverified doctor) |
| Verifier | 6 |
| Clinical reviewer | 6 |
| Admin | 12 |
| Any signed-in role | 7 (logout, sessions, `/me`) |

The full table, one row per endpoint with its file, function and access rule, is generated by the routes tool and listed in
`docs/ROUTES.md`. That file has no access column. Producing one would need a small change to the tool, which was not made
in this read-only audit.

**Frontend usage versus backend**
- **Called by the web app:** 84 of 86.
- **Not called by any page:**
  - `GET /health`, which is for the host;
  - `POST /admin/users/{id}/emergency`: the admin has no page to give a doctor emergency access (M10 is behind a flag).
- **Mock-only endpoints:** none.
- **Mismatches:** none found in the generated comparison.
- **Live web vs. live server:** both at `1a38f5f`/`0ee91c0`. The live web bundle does not contain the account page (checked
  2026-12-15: no `me/password` string), as expected.

---

## 5. Database and data model

**Schema files** (applied in this order by `swasthyoid/db.py` `SCHEMA_FILES`; no migration tool): core, identity, capture,
safety, emergency, vitals, triage, reminders. **31 tables:**

| Area | Tables |
|---|---|
| Core (C1–C4) | `audit_logs`, `events`, `consents`, `consent_events`, `notifications`, `notification_deliveries`, `idempotency_keys`, `consent_qr` |
| Identity | `patients`, `password_failures`, `users`, `credentials`, `otp_codes`, `refresh_tokens` |
| Capture | `documents`, `document_images`, `extractions`, `extraction_raw_texts`, `document_reviews`, `verifications` |
| Safety | `rules`, `safety_alerts`, `safety_check_jobs`, `safety_checks`, `patient_thresholds`, `catalog_imports` |
| Emergency (M10) | `emergency_profiles`, `emergency_sessions` |
| Vitals, triage, reminders | `vital_readings`, `triage_sessions`, `reminders`, `reminder_logs` |

**Integrity**
- 40 foreign keys.
- 29 indexes.
- 35 triggers.
- `CHECK` constraints, for example `events.verification_status IN ('document_verified','patient_reported','pending')`.
- **Append-only by trigger:** `audit_logs`, `events`, `documents`, `document_images`, `extractions`, `document_reviews`.
- `extraction_raw_texts` is deleted at verification or rejection (D2 retention, by trigger).
- PII is encrypted per field in the application: name, phone and email (`*_enc` columns). Lookup uses a keyed hash.

**Migration status**
- Additive `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` lines in the schema files: capture 26, core 16, identity 14, safety 2.
- `patients.password_hash`, `patients.email_enc` and the table `password_failures` were added on `main` (2026-12-15).
- `patients.email_pending_enc` is added by the uncommitted account page. It is nullable, and older rows need nothing.

**Risks**
- **No migration tool.** A change that is not additive (rename, type change, backfill) has no safe path yet.
- **Roles can disable the triggers.** The table owner can disable them; the application role is not separated (DEPLOYMENT-PENDING).
- **Values not fixed by the FRD (DECISION-PENDING):** `sex`, `date_precision` and `source_type`.
- **Users have no phone column in the FRD.** The ERD gives users no phone, but staff sign in by phone (`identity/schema.sql:40`).

**Unused or deprecated:** none found. `capture/extraction.py:15` marks a legacy engine path as test-only.

---

## 6. Testing and quality

| Test category | Total | Passed | Failed | Skipped | Last verified |
|---|---:|---:|---:|---:|---|
| Server (pytest, whole suite, uncommitted account page included) | 1,819 | 1,799 | 0 | 20 | 2026-12-15, this machine, 25 min 10 s |
| Server on `main` `1a38f5f` (CI) | not shown here | all | 0 | — | 2026-12-15, GitHub Actions run "CI success" |
| Web (Vitest, 26 test files, uncommitted account page included) | 306 | 306 | 0 | 0 | 2026-12-15, this machine |
| Web type check (`tsc -b`) | — | clean | — | — | 2026-12-15 |
| Production build (`vite build` + landing pre-render) | — | succeeded | — | — | 2026-12-15 |
| Automated browser tests (Playwright or similar) | 0 | — | — | — | **NOT IMPLEMENTED** |
| Test coverage | — | — | — | — | **Not measured** (no coverage tool configured) |

**Why 20 server tests are skipped**
- Linux-only process tests on this Windows machine (`tests/test_process_tree.py`, `test_runner_process.py`,
  `adapters/test_ocr_conformance.py`). CI runs them on Linux.
- Symlink tests that need extra privileges.
- One resource-reading test.
- `tests/test_safety_golden.py`: **REVIEWER-PENDING**, no clinician-written golden cases.

**Manual browser checks this month**
- Local demo transport, in the desktop app's browser: sign-up, sign-in, wrong password, email reset, logout, session-aware
  links, back and forward, and the account page.
- Live site:
  - only read-only requests and synthetic API calls;
  - **no signed-in browser session on the live site** (a rule of this assistant: no typing passwords into the live site).

**Important workflows and how far they are tested**

| Workflow | Automated | Local browser | Live |
|---|---|---|---|
| Sign-up to sign-in (patient) | Yes | Yes | API only (201, 200) |
| Forgot password to reset | Yes (server, web) | Yes (demo code) | Forgot 204 only; no email sent |
| Password change | Yes (uncommitted) | Yes | Not deployed |
| Email change | Yes (uncommitted) | Yes | Not deployed |
| Patient consent (code, QR) | Yes | Earlier (2026-11-17, B8c) | Not checked this month |
| Doctor access under consent, revoke | Yes | Earlier | Not checked this month |
| Logout and session expiry | Yes | Yes | Not checked |
| Upload, OCR, verification | Yes (test adapters) | Earlier | Last checked 2026-11-18 (`docs/DEPLOYMENT.md`) |
| Timeline | Yes | Earlier | Not checked this month |

---

## 7. Deployment and live site

| Place | State on 2026-12-15 | Evidence |
|---|---|---|
| Local development | Works. PostgreSQL 16 local; dev server "web" (`.claude/launch.json`) with the mock transport | this session |
| Demo backend (Hugging Face) | RUNNING, Space commit `0ee91c0` = `main` `1a38f5f` code (`d7c0f7f` is the last commit touching `deploy/` or `swasthyoid/`) | `HfApi().get_space_runtime` |
| Vercel web | Serves `main` | `/` 200, unknown path 404, `/api/v1/me` 401 |
| Production database | **None.** The demo's PostgreSQL lives inside the Space and resets | `docs/DEPLOYMENT.md` |
| Environment | `APP_ENV=development`, `DEV_LOG_CODES=1`, `RATE_LIMIT_PER_MINUTE=300` on the Space; `VITE_API_MODE=live` on Vercel | `deploy/hf-space/app.py:133-134`; `docs/DEPLOYMENT.md` |
| Email provider | **Not configured** (`BREVO_API_KEY`, `EMAIL_FROM` unset; owner task) | `docs/DEPLOYMENT.md` |
| `PROXY_SECRET` | **Not set** (owner task) | `docs/DEPLOYMENT.md` |
| External services | Hugging Face (ZeroGPU Space), Vercel, GitHub Actions; Brevo (planned) | — |

| Feature | In code | Works locally | Deployed | Verified live |
|---|---|---|---|---|
| Patient password sign-up and sign-in | Yes | Yes | Yes | Yes (API) |
| Email reset | Yes | Yes | Yes | Partly (no email sent) |
| Session-aware brand and "My page" | Yes | Yes | Yes | Bundle contains the text; not used in a signed-in live browser |
| Account page | Yes (uncommitted) | Yes | No | No |
| Staff phone-code sign-in | Yes | Yes | Yes | Code request only |
| Upload and OCR (PaddleOCR test mode) | Yes | Yes | Yes | Not this month |
| Safety alerts | Yes | Yes (synthetic mock rules) | Yes | No rules on the server |
| Emergency access (M10) | Yes | Behind a flag | Off | No |

---

## 8. Outstanding work and known issues

**Current Git state**
- Branch: `account-settings`, at `1a38f5f`, with uncommitted changes:
  - 19 modified files;
  - 3 new files: `swasthyoid/tests/test_api_account.py`, `web/src/pages/account.test.tsx`, `web/src/pages/patient/Account.tsx`.
- Untracked and never committed by rule: `.claude/`, `audit/`, `docs/superpowers/`, `frontend demo/`, two `.docx` files.
- `stash@{0}`: "Timeline WIP before finishing (2026-12-13)". Not applied or dropped.
- Code markers: no `TODO` or `FIXME`. The open items are tracked as markers instead:

  | Marker | Count |
  |---|---|
  | `REVIEWER-PENDING` | 75 |
  | `PLACEHOLDER` | 53 |
  | `GAP` | 43 |
  | `shortcut:` | 21 |
  | `DECISION-PENDING` | 9 |
  | `DEPLOYMENT-PENDING` | 1 |

**External audit of 2026-12-14 (45 findings).**
- Source: `SwasthyoID_Audit_Report_English.docx`, repository root, untracked.
- Status was judged from code, live headers and `docs/DECISIONS.md` ("Small fixes from the external audit" and later
  sections).
- "Not reproduced" means it was looked for and not seen. "Deferred" means a recorded decision not to change it now.

| ID | Finding (short) | Status | Evidence |
|---|---|---|---|
| C-01 | Codes logged; demo in development mode | **Open** | `deploy/hf-space/app.py:133`. Patients no longer use codes to sign in |
| C-02 | Database and keys lost on restart | **Open** (S3) | `docs/DEPLOYMENT.md` |
| C-03 | Public Gradio backend and uploads | Partly fixed | Live `/gradio_api/upload` 404 (2026-12-15); other Gradio addresses open by design |
| C-04 | Unapproved clinical text shown | Partly fixed | First-aid and emergency message hidden; triage questions still show marked placeholders (DECISIONS) |
| C-05 | Patients verify their own documents | Fixed | `checked_by` marks, PR 8 `b54dc66` |
| C-06 | No privacy policy, terms, consent; minors | **Open** (S4, S10) | No pages |
| H-01 | SMS unavailable | Partly | Patients use passwords. Staff sign-in and consent codes still need SMS (development mode shows codes in the log). Consent stays QR or on-screen code; an inbox notice is never consent |
| H-02 | CORS and public caching | **Fixed** | Live after PR 13 (2026-12-15): `/` and `/assets/*` send `Access-Control-Allow-Origin: https://swasthyoid.vercel.app`; API `no-store`; cookies `SameSite=Strict` |
| H-03 | BMDC document and registry not required | Mostly fixed | Document now required: server answers 409 `document_required` (PR 12, `identity/accounts.py` `approve_credential`); local browser A-02. Registry check still open (FRD Q9, owner) |
| H-04 | Break-glass bypasses consent; landing claim | Mitigated | Code read: M10 is off by flag; when on, it needs a verified doctor, a reason and a facility, tells the patient, and is reviewed by an admin; the landing text changes with the flag (tested). No per-doctor limit on break-glass |
| H-05 | No per-patient limit on code endpoints | Fixed | Per-number and per-device limits, PR 5 `5e0fbf8` |
| H-06 | Access history does not name doctors | Disputed | DECISIONS: it does name them |
| H-07 | No deletion or retention; export incomplete | **Open** (S4) | Export exists; no deletion |
| H-08 | No 404 route | Fixed | Live unknown path 404 |
| H-09 | Wrong pre-rendered content on deep links without JS | Partly fixed | Live `<noscript>` message (PR 13). Without JS a deep link still shows the landing page under it |
| H-10 | CSP blocks fonts | Fixed | DECISIONS |
| H-11 | No fetch timeout or error boundary | Fixed | DECISIONS; `ErrorBoundary` in `App.tsx` |
| H-12 | Bottom bar on desktop; clipped header | Not reproduced | Local browser 1280 × 800: the bottom bar does not cover content; no change |
| M-01 | Assets lack immutable caching | **Fixed** | Live: `/assets/*` `Cache-Control: public, max-age=31536000, immutable` (PR 13) |
| M-02 | Incomplete security headers | Mostly fixed | Live: CSP, HSTS, nosniff, Referrer-Policy; `frame-ancestors 'none'` |
| M-03 | SEO, OG, favicon, manifest | Mostly fixed | Live: `manifest.webmanifest` (200), theme-color, OG title, description, locale (PR 13). No `og:image` or `og:url`: no approved image or final domain |
| M-04 | English or dark pre-render blank | By design | `web/scripts/prerender.mjs` clears the Bangla light pre-render for English or dark readers, so they see a blank page until JS loads, instead of the wrong language or theme |
| M-05 | Date input shows mm/dd/yyyy | **Fixed** | Day/month/year text field (PR 14); local browser: 31/02 refused, ৩১/১২/১৯৯০ saved as 31 December 1990 |
| M-06 | Resend has no cooldown | **Fixed** | 60-second wait with the time shown (PR 14); local browser: "০:৫৮ পরে আবার কোড পাঠান", enabled after a minute |
| M-07 | Pending TIMELINE consent never expires | **Fixed** | Closes as `expired` after 6 minutes, when its code is gone (PR 12, `core/consent_authz.py`; test) |
| M-08 | Whole audit chain verified on every read | Deferred | No measured problem at demo size; reason in DECISIONS (2026-12-15) |
| M-09 | Raw reason in access history | Not reproduced | Code read: the doctor's free text is stored as `reason_given`; the patient sees reason codes |
| M-10 | No FK, RLS, role separation | Partly | 40 FKs; no RLS; role separation DEPLOYMENT-PENDING |
| M-11 | API `Cache-Control: public` | Fixed | Live GET and POST: `no-store` |
| M-12 | Link header leaks backend information | **Fixed** | Live after PR 13: proxied API answers carry no `Link` or `X-Proxied-*` header |
| M-13 | Gradio run history public | Fixed | DECISIONS |
| M-14 | No CAPTCHA | **Open** | Owner: no paid services |
| M-15 | Code spent before profile checks | Fixed | PR 4 `6d7229f` (sign-up pages send the profile first) |
| M-16 | No per-user limit for triage and consent | **Fixed** | PR 12: TIMELINE requests 5 per patient in 15 min and 30 per doctor per hour (429); triage starts 30 per patient per hour, then the fail-safe 999 card. Provisional numbers (DECISIONS) |
| M-17 | No staff MFA | **Open** | — |
| M-18 | No safety rules | **Open** (S1) | `tests/test_seed.py` |
| M-19 | 503 when settings missing | By design | Fails closed (invariant 8) |
| L-01 | Public portals and development portal | **Fixed** | Live: `/portals` shows "page not found"; no footer link (PR 13) |
| L-02 | No monitoring or error reporting | **Open** | — |
| L-03 | Dependencies not pinned | **Fixed** | Upper bounds below the next major version in `pyproject.toml` and the Space requirements (PR 14); web locked by `package-lock.json` |
| L-04 | Landing preview contradiction | **Fixed** | The access chip is neutral, not the verified green (PR 14; test; live class `chip`) |
| L-05 | theme-color, touch icon, manifest | Mostly fixed | theme-color and manifest live (PR 13); no PNG touch icon (none approved) |
| L-06 | security.txt and robots.txt | Partly | robots fixed (DECISIONS) |
| L-07 | No print stylesheet | **Fixed** | `@media print` (PR 13): light colours in every theme, no navigation or controls; checked in the browser by applying the print rules |
| L-08 | No accessibility statement | **Open** | — |

**Totals:**

| Status | Count |
|---|---:|
| Fixed | 19 |
| Mostly or partly fixed, or mitigated | 11 |
| Open | 9 |
| Deferred | 1 |
| Disputed | 1 |
| By design | 2 |
| Not reproduced | 2 |
| **Total** | **45** |

**Found in this round's browser tests (2026-12-15)**
- **D-08, the doctor's bar kept counting after a revocation:** fixed in PR 16. The workspace asks the server every 15 s and
  on tab focus; the server already refused every read.
- **No audit export for admins:** done 2026-12-23. The audit page saves the entries it shows as a CSV file (newest 100 for the
  filter, whole hashes, no names).
- **Email and `PROXY_SECRET` are not set on the Space:** checked from its settings and log. Emails go to the log only.
  Email: not set up, by the owner's decision (2026-12-15). `PROXY_SECRET`: still an owner action; see
  `docs/BROWSER_TEST_RESULTS.md`.
- **Deferred by prototype scope, with reasons:**
  - PNG touch icon and `og:image`: no approved image.
  - Sitemap: there is one public page.
  - CAPTCHA, MFA, SMS, Sentry: no paid or extra services.
  - L-06, L-08: need the owner's contact and statement.
  - Clinical rules: need a clinical reviewer.

**Other known gaps**
- **Authentication and accounts:**
  - phone change and account recovery;
  - profile editing;
  - doctor-side email or other channels for consent codes.
- **Documents:** PDF upload; multi-column OCR.
- **Product:** the timeline redesign; the M10 policy.
- **Clinical reviewer:** rules, red flags, thresholds, first-aid cards, emergency messages, reminder times, golden cases.
- **Legal:** privacy policy, terms, consent wording, retention and deletion, minors, the data-protection status (PDPO 2025),
  data residency.

---

## 9. Product decisions register

| ID | Decision | Current state | Options | Recommended direction | Owner | Blocks |
|---|---|---|---|---|---|---|
| D-AUTH | Patient sign-in method | **Decided 2026-12-15:** password, no SMS, no paid service | — | Keep | Product owner | — |
| D-RESET | Password recovery | **Decided:** email code; **email not set up** for the prototype (owner, 2026-12-15), codes read from the Space log | — | Configure Brevo before real patients | Owner | Real resets |
| D-VERIFY | Email and phone verification at sign-up | Not verified, accepted risk | Email code at sign-up (free) / keep | Optionally prove the email at sign-up with the same code flow as the account page | Owner | Trust in the number |
| D-RECOV | Account recovery without email | **Open** | Staff-assisted recovery at a clinic / none | Staff-assisted, once verifiers exist in the pilot | Owner | Pilot support |
| D-PHONE | Changing the mobile number | Prototype: the current password (2026-12-23) | Via password + email code / staff-assisted | Proof of the new number before a pilot | Owner | — |
| D-STAFF | Staff authentication | Phone code, no SMS | Keep code + gateway / add password / password + free authenticator app | Decide with D-SMS | Owner | Staff sign-in on real hosting |
| D-MFA | Staff second factor | Not built | Free TOTP app / none | TOTP for admin and reviewer at least | Owner | Audit M-17 |
| D-SMS (S2) | SMS gateway | **Open**; owner does not want to pay | Paid gateway / email codes / QR only | Email or QR for consent; decide staff codes | Owner | Staff codes, consent codes, reminders |
| D-CONSENT | Consent channel | Code (undeliverable) and QR (works) | QR / inbox / code by email | QR as the primary channel | Owner | Doctor access |
| D-TOS (S4) | Terms of Service | **Open** | — | Lawyer | Owner + lawyer | Pilot |
| D-PRIV (S4) | Privacy policy, retention, deletion | **Open** | — | Lawyer | Owner + lawyer | Pilot, H-07 |
| D-HOST (Q4, S3) | Hosting and data residency | **Open** | Not listed in the FRD | Decide before any real data | Owner (+ lawyer) | Production |
| D-AI (Q5) | Cloud AI or local only | **Open** | Cloud (opt-in) / local only | Local only until decided | Owner | AI summaries |
| D-OCR (Q15, S6) | OCR model; pilot with manual entry only? | **Open** | Owner model / manual entry | Decide whether the pilot starts with manual entry | Owner | M2 production |
| D-REVIEWER (Q7, S1) | Named clinical reviewer and duties | **Open** | — | Name one now | Owner | M6, M7, M8, M13, M10 |
| D-CATALOG (Q1, S5) | Drug catalog source and licence | **Open** | — | — | Owner + lawyer | M6 production |
| D-MINORS (Q12, S10) | Minors and guardian consent | **Open** | — | — | Owner + lawyer | Pilot |
| D-M10 (Q6, Q14) | Emergency access policy | **Open**, feature off | — | Keep off until approved | Reviewer + lawyer | P9 |
| D-BMDC (Q9) | BMDC verification beyond manual | **Open** | — | At least require the document (code fix) | Owner | Doctor trust |
| S7 items | TIMELINE consent length, one number for patient + staff, Health ID check digit, `sex` values, date precision, `source_type` | **Open** (9 DECISION-PENDING markers) | — | Small owner decisions | Owner | Data quality |

---

## 10. Git and development history

- **Current branch:** `account-settings` (local only), at `1a38f5f` with uncommitted work.
- **`main`:** `1a38f5f` (Merge PR 10, 2026-12-15). 207 commits since `754a91e` (2026-11-11).
- **Merges:**

  | PR | Commit | Change |
  |---|---|---|
  | 10 | `1a38f5f` | Patient passwords, email reset, session-aware links |
  | 9 | `cdd7a2f` | Proxy secret |
  | 8 | `b54dc66` | Who checked an entry |
  | 7 | `fc966bf` | Audit fixes |
  | 6 | `2233dd8` | New-device notice, idle warning |
  | 5 | `5e0fbf8` | Sign-in lockout fix |
  | 4 | `6d7229f` | Sign-up pages |
  | 3 | `0999272` | Timeline search fix |
  | 2 | `1efc5eb` | Timeline search and sort |
  | 1 | `1025f14` | Triage and reminders |
- **Stash:** `stash@{0}` Timeline WIP (untouched).
- **Recent major features:**
  - patient passwords with email reset (PR 10);
  - the account page (uncommitted);
  - provenance marks (PR 8);
  - the proxy-address fix (PR 9).

---

## 11. Roadmap

| Priority | Task | Why | Depends on | Size | Needs |
|---|---|---|---|---|---|
| Deferred (owner) | Name the clinical reviewer; write and approve rules, red flags, thresholds, first-aid cards, golden cases | Safety modules are empty. Deferred by the owner (2026-12-15) for the prototype; still required before real patients. | — | L | Owner, clinical review, then code to load |
| Deferred (owner) | Production hosting with a persistent database, kept keys, backups, restore drill, out of development mode | Data loss on restart; codes in logs. Deferred by the owner (2026-12-15) for the prototype; still required before real patients. | D-HOST | L | Owner decision, external config, code (migration tool) |
| Deferred (owner) | Privacy policy, terms, consent wording, minors, retention and deletion | Legal precondition for real patients. Deferred by the owner (2026-12-15) for the prototype; still required before real patients. | Lawyer | M | Legal review, then code |
| Deferred (owner) | Delivery of staff sign-in codes and consent codes without paid SMS (or a gateway) | Staff cannot sign in on real hosting; consent by code fails. Deferred by the owner (2026-12-15) for the prototype; still required before real patients. | D-SMS, D-STAFF | M | Owner decision, code |
| P1 | ~~Merge the account page~~ Done, PR 11 | Built and tested | — | S | Code |
| P1 | ~~Require the credential document before approving a doctor~~ Done, PR 12 | Audit H-03 | — | S | Code |
| P1 | Set `PROXY_SECRET` (Vercel first, then the Space) | Address spoofing | — | S | External config |
| Deferred | Configure Brevo (`BREVO_API_KEY`, `EMAIL_FROM`) and verify real delivery | Password reset does not reach anyone; owner chose not to set it up for the prototype (2026-12-15) | Brevo account | S | External config |
| P1 | Database role separation (INSERT/SELECT only on audit and events) | Append-only can be disabled by the owner role | Hosting | S | External config |
| P1 | ~~Expiry for pending TIMELINE consent; per-user limits for triage and consent~~ Done, PR 12 (numbers provisional) | Audit M-07, M-16 | TIMELINE length decision (S7) | S | Owner decision, code |
| P1 | Decide whether the pilot uses manual entry only, or integrate the owner's OCR model and run the accuracy gate | M2 production | Q15 | L | Owner, code |
| P1 | Admin page for the emergency-doctor flag (if M10 is approved) | Endpoint without UI | D-M10 | S | Code |
| P2 | Timeline redesign (date range, drawer, banner, trends) | Product | Stash review | M | Code |
| P2 | PDF upload | Many reports are PDFs | — | M | Code |
| P2 | ~~Profile editing; phone change~~ Done; account recovery without an email | Account self-service | D-RECOV | M | Owner decision, code |
| P2 | ~~Remove or hide `/portals` in production; manifest, theme-color~~ Done, PR 13; accessibility statement still open | Audit L-01, L-05, L-08 | — | S | Code, owner text |
| P2 | Automated browser tests of the main journeys against a real server | No end-to-end automation | — | M | Code |
| P2 | Error monitoring (free tier); ~~pinned dependencies~~ done, PR 14 | Audit L-02, L-03 | — | S | External config, code |
| P3 | Staff TOTP second factor | Audit M-17 | D-MFA | M | Code |
| P3 | Audit chain head caching; shared rate-limit store | Scale | Load | S | Code |
| P3 | AI summary or search adapters (cloud or local) | Product | Q5 | L | Owner, code |
| P3 | BMDC registry check | Trust | Q9 | M | Owner, code |

---

## 12. What a controlled real-patient pilot would still need

**Must be completed**
1. **Clinical sign-off.**
   - A named clinical reviewer approves every rule, red flag, vital threshold, first-aid card, emergency message and reminder
     schedule.
   - The golden safety cases are written and pass (`tests/test_safety_golden.py` un-skipped).
   - Until then, M6, M7, M8 and M13 escalation cannot be used on real patients.
2. **Legal.**
   - A privacy policy, terms and Bangla consent wording, reviewed by a lawyer under the applicable data-protection law.
   - Rules for retention and deletion, and for minors.
   - The data-residency decision.
3. **Hosting.**
   - A production environment that is not development mode (no codes in logs).
   - A persistent PostgreSQL with backups and a tested restore.
   - Kept keys: `PII_KEY`, `DOCUMENT_KEY`, `EXTRACTION_KEY`, `JWT_SECRET`.
   - Encrypted document storage.
   - `PROXY_SECRET` set.
   - Database role separation.
   - A migration tool before the first change to a deployed table.
4. **Message delivery.**
   - Working email for patient password resets.
   - A decided and working channel for staff sign-in codes and for consent (QR at minimum; consent codes need a channel).
5. **Doctor onboarding.** The credential document required, and a written manual BMDC check by an admin.
6. **Extraction.** Either an integrated owner OCR model that has passed its accuracy gate, or an owner decision that the
   pilot uses manual entry and staff verification only.
7. **Account support.** A recovery path for patients without an email, at least staff-assisted at the pilot clinics.

**Must be verified (not done yet)**
1. The FRD §1.4 end-to-end scenario on the production setup, with synthetic data first.
2. Real email delivery and real code delivery.
3. A backup and restore drill.
4. A security review of the deployed system (headers, CORS, limits, roles).
5. A signed-in browser pass of every portal on the production web.
6. The P10 evaluation gates for any integrated model.

Everything else in this report (P2 and P3) can follow the pilot.
