# SwasthyoID — Project Status and Implementation Audit

**Date:** 2026-12-26 (first written 2026-12-15). **Scope:** the whole repository, the CI history, the demo deployment.
**Method:** the code, schema, CI logs, deployment files and documentation were read again; the live site got read-only
requests without signing in; on the Space only the runtime, the variables and the names of the secrets were read. Browser
runs made between the two dates are quoted with their own date.

**Labels used**

| Label | Meaning |
|---|---|
| **VERIFIED** | Seen working: a test run, a CI run, or a live request whose result is quoted here. A date in the row says when; it was not repeated later |
| **PARTIALLY VERIFIED** | Some of it seen working; the rest not exercised |
| **DOCUMENTED BUT NOT VERIFIED** | Stated in the docs or code comments; not exercised in this audit |
| **NOT IMPLEMENTED** | No code for it |
| **UNKNOWN** | Not enough evidence either way |

**The code described** is `main` at `8cd684e` (PR 68, merged 2026-12-26) with three small additions on the branch `finish-small-work`: a date range
on the timeline, automated browser journeys, and an outside check of the FHIR file. The web on Vercel serves `main`, and the server on the Hugging
Face Space was updated from the same commit on 2026-12-26, so the seven additions of that day (section 2L) are on the live site. The three small ones
are not yet; they need no server update.

**After this audit, on the branch `end-to-end-improvements` (2026-12-28, neither merged nor deployed):** the rows below still describe `main`. The branch
adds deleting one's account (H-07; the legal rules are still open), a second step for staff sign-in, reminders on the phone's own screen by Web Push (S2 changed by
the owner on 2026-12-26; SMS and email stay out), told allergies compared by a check of their own, first-aid cards and vaccination dates that appear only
after a clinician approved them, the export with photos, family profiles, a privacy policy and terms marked as drafts, and a smaller first page.
Reasons and limits: the last sections of `docs/DECISIONS.md`.

**This is a demonstration prototype on synthetic data.** "Fixed" and "Complete" mean for the prototype; section 12 lists what a
real-patient pilot would still need.

---

## 0. Executive summary

1. **Overall maturity: a working prototype on synthetic data, not ready for real patients.**
   - The software side of most modules is built and heavily tested: 2,222 server tests and 467 web tests pass in CI on `main`.
   - The end-to-end scenario of FRD §1.4 runs as an automated test, and its main steps in a real browser too (`web/e2e/journeys.mjs`, 2026-12-26).
   - What is missing for real use is mostly outside the code:
     - a named clinical reviewer, and so no approved safety rules or clinical text;
     - hosting with a persistent database and kept keys;
     - legal texts: privacy policy, terms, consent wording;
     - an integrated, evaluated OCR model.
   - **Not yet seen on the live site:** most signed-in pages, the doctor's path after the patient's approval, and the new look
     after sign-in (section 6). These need the owner's own sign-in.
2. **Modules audited: 13.** The ten FRD modules M1–M8, M10 and M13 (M5 and M6 are counted together), the shared core
   C1–C4, and authentication, notifications and infrastructure as separate areas.
3. **Complete in code: 4.**
   - C1–C4 core services;
   - M3 human verification;
   - M4 timeline;
   - M13 home vitals, as a mechanism.
4. **Partial: 6.**
   - M1 identity and authentication (no proof that a number is the person's; a patient's forgotten password cannot be recovered, by decision);
   - M2 capture and extraction (no owner model; the opt-in cloud reading depends on free models that often fail);
   - M5 summary and search (template and keyword only for the doctor; the patient has an opt-in AI chat);
   - M8 reminders (while the app is closed, only the phone's own calendar reminds);
   - infrastructure (a demo host whose data resets);
   - admin console (no registry check).

   Notifications are complete as decided: in the app only. SMS, email and push were removed on 2026-12-25.
5. **Not started: none of the in-scope modules.** Out of scope by owner decision: M9, M11, M12.
6. **Blocked, with code built but unusable for real data until decided or approved: 3.**
   - **M6 safety rules:** no approved rules. The demo has one made-up rule about two made-up ingredients.
   - **M7 triage:** first-aid cards and red flags not approved.
   - **M10 emergency access:** behind a flag, needs clinical and legal approval.
7. **Known broken: none found.** CI on `main` is green (2026-12-26). The external audit's open findings are gaps, not
   breakages (section 8).
8. **Critical blockers to a pilot:**
   - S1: no clinical reviewer.
   - S3: no production hosting; the demo database resets on restart.
   - S4: no legal texts.
   - Q15/S6: no integrated OCR model.
   - Q5: the cloud AI on the demo is a free service whose providers may keep what is sent.

   S2 (SMS) is no longer a blocker: codes to read out show in the patient's own app (2026-12-25).
9. **External dependencies:**
   - a clinical reviewer, a lawyer and a hosting provider;
   - OpenRouter's free models (opt-in reading of papers and AI chat), the DGHS drug registry, RxNorm and MedlinePlus (medicines, lab tests);
   - Hugging Face, Vercel and GitHub.
10. **Next actions for the prototype:**
    1. The owner's signed-in check on the live site, on a real phone (list in `docs/BROWSER_TEST_RESULTS.md`, and section 6).
    2. Somebody who writes Bangla well reads the new wording (`docs/BANGLA_COPY_REVIEW.md`).
    3. Run the AI model comparison again on the Space (`CHAT_EVAL=1`); the first run was stopped by the free plan's limits.
    4. Set `PROXY_SECRET` in Vercel, then on the Space.

    **Deferred by the owner on 2026-12-15, still required before any real patient:** the clinical reviewer (S1), hosting with a
    persistent database and kept keys (S3/Q4), and the legal texts (S4, S10).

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
| Patient | Number and password (every role since 2026-12-25) | Upload, verify own documents, timeline, own entries, consent, vitals, reminders, triage, appointments |
| Caregiver | The patient's own kind of account; a `CAREGIVER` consent grants scopes | Upload or view for a patient who approved it |
| Doctor | Number and password; BMDC credential approved by an admin | Request consent, read summary and timeline, acknowledge safety alerts, approve appointments |
| Emergency-enabled doctor | As doctor, plus an admin flag | Break-glass emergency card (M10, behind a flag) |
| Verifier (staff or CHW) | Number and password | Capture and verify, record vitals and run triage for a present patient who reads out a code |
| Clinical reviewer | Number and password | Draft and approve rules, thresholds and messages; review break-glass sessions |
| Admin | Number and password | Staff and their passwords, credentials, catalog import, audit export |

**Principles (FRD §1.3, CLAUDE.md).** These are enforced in code and tests where noted.
- Data read from paper enters the timeline only after human verification.
- Safety logic is deterministic and clinician-approved; an LLM never decides it.
- Every read by someone other than the patient goes through C1 consent, then C2 audit.
  - VERIFIED by `swasthyoid/tests/test_core_only_lint.py`: only `core/` implements consent, audit and notification.
- Events and audit entries are append-only.
  - VERIFIED: database triggers `audit_logs_no_change` and `events_no_change` in `swasthyoid/core/schema.sql`.
- Safety paths fail closed. Synthetic data only.
- No AI model is bundled by the platform. The owner decided one exception for the free demo: an opt-in cloud reading of a
  document (DECISIONS Q5, Q5a). The patient checks every item before it counts.

**Main journeys** (FRD §1.4). `swasthyoid/tests/test_acceptance.py` runs them with the Space's own settings; they were also
seen in a browser on a throwaway local database (2026-12-23), not on the live site.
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
| Patient sign-up (details, number, password) | Complete | `POST /auth/password/register` (`api/m1.py` `password_register`) | `/patient/register` (`pages/patient/Login.tsx`) | `tests/test_api_password.py`; `pages/signin.test.tsx` | **VERIFIED**: a synthetic sign-up answered 201 on 2026-12-15 | The number is not proved to belong to the person (owner decision: no SMS, no paid service) |
| Sign-in with number and password, every role | Complete | `POST /auth/password/login`; `identity/passwords.py` `check` | `/patient/login`, `/doctor/login`, `/verifier/login`, `/console/login` | as above | **VERIFIED**: 200, and a wrong password gives 401 `invalid_password` (patient, 2026-12-15). Staff sign-in: not checked live | Five wrong tries per number in 15 minutes, counted separately for devices known to the account |
| Logout, logout everywhere, session list and revoke | Complete | `/auth/logout`, `/auth/logout-all`, `/auth/sessions`, `/auth/sessions/{id}/revoke` | `TopBar` in `shells/Shells.tsx`, `components/Sessions.tsx` | `pages/session-*.test.tsx`, `pages/home-link.test.tsx` | Not checked live | — |
| Forgotten password | Complete as decided | `POST /admin/users/{id}/password` for staff | The sign-in page says what to do | `tests/test_api_password.py` | Not checked live | A staff member gets a new one from an admin. **A patient's cannot be recovered** (owner, 2026-12-25): no code, no admin; a new account with another number |
| Password change while signed in | Complete | `POST /me/password` | `/patient/account` (`pages/patient/Account.tsx`) | `tests/test_api_account.py`, `pages/account.test.tsx` | Deployed (PR 11); not used live | Needs the current password. Ends every other device's session. This device's older token works until it expires (at most 15 minutes), because sessions are per device |
| Phone number change | Complete | `POST /me/phone` | `/patient/account` | `tests/test_api_account.py`, `pages/own-entries.test.tsx` | Deployed (PR 54); not used live | Needs the current password. The new number is not proven (no SMS), as at sign-up |
| Role-based access | Complete | `api/deps.py` `require()`, `actor()` | `session.tsx` `RequireRole` | authorization tests across `tests/test_api_*.py` | Not checked live | 110 of 114 endpoints need a signed-in account (section 4) |
| Route guards and session-aware home links | Complete | — | `RequireRole`, `useHome` (`session.tsx`) | `pages/home-link.test.tsx` (11) | Deployed; not checked in a live signed-in session | — |
| Staff second factor (MFA) | **NOT IMPLEMENTED** | — | — | — | — | Audit M-17; owner decision |

### B. Patient profile

| Feature | Status | Evidence |
|---|---|---|
| Health ID (`SID-` and 10 digits) | Complete | `identity/health_id.py`. DECISION-PENDING: the check digit is assumed to be Luhn |
| Profile view and editing (name, date of birth, sex) | Complete | `GET /me`, `PUT /me/profile` (PR 25); `pages/patient/Profile.tsx`. The Health ID and the number cannot be changed there |
| Patient home | Complete | `pages/patient/Home.tsx`; tests in `pages/patient/patient.test.tsx` |
| Account settings | Complete | See A |
| Data export | Complete | `GET /me/export` (JSON) and `GET /me/export/fhir` (section 2L); More page |
| Account deletion | **NOT IMPLEMENTED** | Audit H-07; waits for the legal rules (S4) |

### C. Document capture and upload (M2)

| Feature | Status | Evidence and limits |
|---|---|---|
| Upload of prescription, lab report, discharge summary or other | Complete | `POST /documents`, `POST /patients/{id}/documents`; `pages/patient/Capture.tsx` |
| File types | Complete | JPEG, PNG and PDF. Each PDF page is stored as a picture and the PDF itself is not kept (`capture/documents.py` `pdf_pages`, PR 24) |
| Limits | Complete | 10 pages per document, 10 MB per file (`capture/documents.py`), a 40-megapixel decompression cap (`capture/imaging.py`). The web says why a file is refused |
| Quality checks, retake, upload anyway, EXIF stripped when served | Complete | DECISIONS "Phase 5"; tests in `tests/` |
| Storage | Partial | Encrypted with `DOCUMENT_KEY` (Fernet) on local disk (`capture/storage.py`); `shortcut:` move to encrypted object storage once hosting is decided. On the demo the disk resets at restart |

### D. AI document processing (M2, §8)

| Feature | Status | Evidence and limits |
|---|---|---|
| OCR adapter architecture | Complete (infrastructure) | `capture/ocr.py`; conformance tests `tests/adapters/test_ocr_conformance.py` |
| OCR engines | Partial, test mode | Two adapters: Jonaki (Bangla) and PaddleOCR English (`capture/adapters/`). Interface version 0 is test-only (`capture/ocr.py:170`). The demo runs PaddleOCR in **test mode** (`deploy/hf-space/app.py:121`). Owner-supplied production model: **NOT IMPLEMENTED** (Q15) |
| Cloud AI reading | Partial, demo only | Off until the patient switches it on (`PUT /me/cloud-ai`) and a key is set. OpenRouter's free vision models read the document into one text the patient can correct line by line; a second model reads it too, and places where the two differ are marked. When one provider fails the next is asked. Every send is audited and counted; the patient confirms (`capture/cloud_ai.py`, `capture/reading.py`; DECISIONS Q5, Q5a; PRs 26 to 44 and 58 to 61) |
| Quality of that reading | Weak, measured on one page | On a masked printed Bangla page (2026-12-18) the model that answers live got about half of the medicine numbers right. Free models are often busy (429, 503); the manual fields then stay. Bangla handwriting is untested. A paid, no-training provider is needed before real documents (R6) |
| Field parsing, drug catalog matching | Complete | `capture/extraction.py`, `capture/drugmatch.py`, `capture/drugcatalog.py`; drug catalog source licence still open (Q1/S5). A name that is not in the registry shows near registered names to choose from; none is chosen by itself (PR 60) |
| Confidence and errors | Complete | Retry cap of 5 lifetime attempts (`capture/extraction.py` `MAX_LIFETIME_ATTEMPTS`); `needs_review` or `extraction_failed`; manual entry (`/documents/{id}/manual-entry`); a failed AI reading can be asked for again (PR 44) |
| Human verification | Complete | `PUT /documents/{id}/review`, `/confirm`, `/reject`; verifier sessions; `checked_by` marks (audit C-05, PR 8); each number of an AI-read medicine has its own "same on the paper" tick (PR 43) |
| Layout | Partial | `shortcut:` one column only (`capture/adapters/paddleocr_adapter.py:95`, `jonaki.py:94`) |
| Extraction accuracy evaluation | Partial | The owner can compare cloud models on their own cases (`tests/evaluation/reading_eval.py`). The P10 gate itself can run only on an integrated owner model: **NOT IMPLEMENTED** |

### E. Clinical record and timeline (M4)

| Feature | Status | Evidence |
|---|---|---|
| Timeline of verified and patient-reported events | Complete | `GET /patients/{id}/timeline`; `core/events_provenance.py`; `pages/patient/Timeline.tsx` |
| Provenance marks | Complete | Checked by a verifier, by the patient, or patient-reported (PR 8, `b54dc66`) |
| Corrections | Complete | A correction is a new event with `supersedes` (`core/schema.sql`); `POST /vitals/{id}/correct` and the same for vaccinations, symptoms and own health facts |
| Search, sort, filters, admission and discharge | Complete | PR 2 `1efc5eb`, PR 3 `0999272`; filters sit behind one button for patients (PR 56) |
| Graphs over time | Complete | `/patient/trends` and a doctor's tab, made from the same timeline read (PR 52). No range or colour says whether a value is good |
| Vaccination record | Complete | `/patient/vaccinations`, always patient-reported (PR 54). It does not say which vaccine is due: that is a clinical rule |
| Date range | Complete, on the branch `finish-small-work` | Two boxes behind "Filter": a day, a month or a year each. An entry known only to its month or year is shown when it may be in the range (`pages/patient/Timeline.tsx`, `pages/ux1.test.tsx`) |
| Detail drawer | **NOT IMPLEMENTED** | An early attempt is kept in `stash@{0}` ("Timeline WIP before finishing (2026-12-13)"), not applied |

### F. Doctor and healthcare-worker features

| Feature | Status | Evidence and limits |
|---|---|---|
| Doctor sign-up, BMDC credential and document upload | Complete | `/credentials`, `/credentials/{id}/document` |
| Credential approval | Partial | Needs the uploaded document (409 `document_required`, PR 12); one admin approves; no registry check (audit H-03; FRD Q9) |
| Doctor workspace: patients, summary, timeline, graphs, search, safety alerts | Complete | `pages/doctor/*`; `/patients/{id}/summary`, `/search`, `/safety-alerts`. The bar shows how many alerts are open; the record closes when the patient revokes (PR 16, PR 56) |
| The patient's own words for the doctor | Complete | `/patient/visit-note`, `GET` and `PUT /me/visit-note`, encrypted; shown at the top of the summary under a timeline consent (PR 54) |
| Consent request by code | Complete | `/consents/requests`, `/consents/requests/{id}/confirm`. The code shows on the Consent page of the patient's own app, and the patient reads it out (PR 64) |
| Consent by QR | Complete | `/consents/qr/{ref}`, `/approve`, `/decline`; `pages/patient/Consent.tsx` |
| Inbox notices | Complete | `/notifications`; `pages/patient/Inbox.tsx` |
| Expiry and revocation | Complete for the demo | `/consents/{id}/revoke`. The length is `TIMELINE_CONSENT_HOURS`, no default in code; 24 hours on the demo (owner, 2026-12-19). A pending request closes after about 6 minutes (audit M-07, PR 12) |
| Access history | Complete | `/me/access-history`; one card per doctor, says what was opened, asked, refused and ended, and how often (PRs 23, 45, 46) |
| Hash-chained audit | Complete | `core/audit.py`; the whole chain is checked on every call (`shortcut:` at line 106; audit M-08) |
| Caregiver access | Complete | `/caregiver-authorizations*`; `pages/patient/Caregiver.tsx` |
| Health worker session: documents, vitals, triage | Complete, waits for a decided length | `/verifier/sessions*`, `/patients/{id}/vitals`, `/patients/{id}/triage/sessions` (PR 50). `ASSIST_SESSION_MINUTES` is REVIEWER-PENDING; 30 on the demo (owner, 2026-12-22) |

### G. Clinical safety (M6, M7, M13 thresholds)

| Feature | Status | Evidence |
|---|---|---|
| Rule registry, reviewer approval, catalog import | Complete (mechanism) | `/rules*`, `/catalog/import`; `pages/console/Reviewer.tsx` |
| Safety checks and alerts, acknowledge or override | Complete (mechanism) | `safety/checks.py`; `/safety/alerts/{id}/ack` |
| Approved rules | **Blocked** (S1) | No clinical rule exists. The demo seeds one made-up rule about two made-up ingredients so that the alert can be shown; its text says so (`devtools/seed.py`, `tests/test_seed.py`) |
| Golden clinical test cases | **Blocked** | `tests/test_safety_golden.py:71` skipped: REVIEWER-PENDING |
| Triage questions and red flags (M7) | Partial (Blocked) | `/triage/sessions*`; questions show marked placeholders; first-aid cards hidden until approved (`web/src/content/reviewerPending.ts`). A reviewer can write a triage guide as a rule (`triage_guide`, PR 50) |
| Vital thresholds (M13) | Complete (mechanism), Blocked on approved values | `/patients/{id}/vital-thresholds` |
| Clinical text markers | Present | 80 `REVIEWER-PENDING` and 61 `PLACEHOLDER` markers in the code |

### H. Notifications and communication (C3)

| Channel | Status | Evidence |
|---|---|---|
| In-app inbox | Complete | `core/notification.py` `INBOX_KINDS`: consent, caregiver, emergency, new device, vitals, appointments, a medicine running low, and password and number changes |
| SMS, email, push | **Removed** | Owner decision 2026-12-25 (PR 64). Codes to read out show in the patient's own app |
| Reminders (M8) | Partial | Proposals and confirmations (`reminders/`, `/reminders*`); the patient types their own clock times, and the app makes a calendar file for the phone (PRs 53, 62). Since then: reminders on the phone's own screen with the app closed (Web Push, PR 69; never tried on a real phone), reminders the patient writes themself, and an Android app with the phone's own alarm (`android/`, 2027-01-01; never tried on a real phone) |
| Delivery worker | Complete | `workers/deliver.py` (claim, record; to the inbox only) |

### I. Admin and reviewer console

| Feature | Status | Evidence |
|---|---|---|
| Staff provisioning and approval, suspension | Complete | `/admin/staff*`, `/admin/users/{id}/suspend`; `pages/console/Admin.tsx` |
| Credential review | Partial | See F (no registry check) |
| Rule review | Complete | `pages/console/Reviewer.tsx` |
| Audit view and export | Complete | `GET /audit`; the entries on the screen can be saved as CSV (newest 100 for the filter, no names; PR 54) |
| Emergency-doctor flag | Partial | `POST /admin/users/{id}/emergency` exists, **but no page calls it** (section 4) |
| Emergency session review | Complete behind the M10 flag | `/admin/emergency/reviews*` |
| Metrics | Complete | `GET /internal/metrics`; alert rules (D13) |

### J. Infrastructure and operations

| Item | Status | Evidence |
|---|---|---|
| Backend | FastAPI on Python 3.12, PostgreSQL 16 (psycopg) | `swasthyoid/api/main.py` |
| Frontend | React 19, TypeScript, Vite, Vitest | `web/package.json` |
| Demo backend | Running | Hugging Face Space, **RUNNING** on `zero-a10g` at Space commit `e7ea288` (read 2026-12-26). Database, uploads and keys **reset on every restart**, and it sleeps after 48 hours without a visit (`docs/DEPLOYMENT.md`; audit C-02). Runs `APP_ENV=development` (audit C-01). A new start seeds a synthetic patient with history |
| Web | Running | Vercel, `swasthyoid.vercel.app`; deploys `main` automatically |
| Workers | Running on the Space | extract (test mode), safety, deliver (in-app) — `deploy/hf-space/app.py` |
| CI | Green | GitHub Actions `.github/workflows/ci.yml`: pytest; vitest, tsc, vite build; the browser journeys from the branch `finish-small-work` on. The latest run on `main` is a **success** (`8cd684e`, 2026-12-26). One run failed on 2026-12-25 (`f527455`); the next was green |
| Migrations | Partial | No migration tool: idempotent `schema.sql` files applied at start (`core/schema.sql:2` `shortcut:` "upgrade to Alembic at the first change to a deployed table") |
| Docker Compose, nginx, backup and restore | Written, **never run** | `deploy/docker-compose.yml`, `deploy/backup.sh`, `deploy/restore.sh` (no Docker on the development machine; restore drill not done). `tests/test_deploy_files.py` checks the files |
| Rate limiting | Partial | Per-address per minute, in one process only (`api/ratelimit.py`, `shortcut:`); per-number limits on passwords and codes, and daily limits on the AI, in the database |
| Logging | Partial | Python logging; codes are never logged |
| Error monitoring | **NOT IMPLEMENTED** | Audit L-02 |
| Dependency pinning | Complete | Upper bounds below the next major version in `pyproject.toml` and the Space requirements; the web by `package-lock.json` (audit L-03, PR 14) |

### K. Other patient pages built since 2026-12-15

| Feature | Status | Evidence and limits |
|---|---|---|
| Primary care page | Complete | `/patient/care`: one place for the self check, readings, medicines, vaccinations and the emergency number (PR 50) |
| Know your medicine | Complete | `/patient/medicines`, `swasthyoid/medicines.py` (PR 51). DGDA registry through the DGHS server, descriptions from MedlinePlus. No dose, price or interaction. **UNKNOWN:** whether the Space reaches the DGHS server, which only a signed-in search shows. Ask DGHS/DGDA for permission before real use |
| Know your lab test; same ingredient, same content, antibiotic mark | Complete | `/patient/lab-tests`, `/patient/check`, `/patient/medicines`; `swasthyoid/labtests.py`, `swasthyoid/medicines.py`. General facts only. **UNKNOWN:** whether the Space reaches the sources |
| Appointments | Complete | `/patient/appointments`, `/doctor/appointments`, `swasthyoid/appointments/`. The doctor approves each request; it never opens the record |
| AI chat over the own record | Complete, **real models barely tested** (5 answers, all right, on 2026-12-26) | `/patient/ask`, `swasthyoid/ask.py`. Off by default, made-up data only. No key on the development computer: run `devtools/chat_eval.py` on the Space |
| Reading aloud, writing by speaking | Complete | `web/src/components/Voice.tsx`. Tested with a stand-in for the browser's speech functions; **not tried on a real phone** |
| Offline copy | Complete | `/patient/offline`, `web/src/offline.ts`, `web/public/sw.js`. Off by default, encrypted with a PIN, to read only |
| Health summary on paper | Complete | `/patient/summary` with a print button; not printed while a part failed to load (PR 52). Not tried on a real printer |
| Check my record | Complete | `/patient/check`: waiting, unreadable and repeated documents, results that differ, missing units (PR 52). Text checks only |
| Home page with today's medicines, follow-ups, emergency facts and recent entries | Complete | `pages/patient/Home.tsx`, `HomeSections.tsx` (PR 63) |
| The new look, "River and earth" | Complete | The whole web app, light by default (PR 56). None of the 1,467 Bangla texts has been marked by a reviewer yet |

### L. Seven additions of 2026-12-26 (PR 68)

Chosen after looking at nine similar apps; reasons in DECISIONS, last section. All were seen in a browser on a local server with the real API and
made-up data on 2026-12-26. They are on the live site since that evening; **nobody has seen them there signed in yet.**

| Feature | Status | Evidence and limits |
|---|---|---|
| Symptom diary | Complete | `/patient/symptoms`, `api/entries.py`, `tests/test_api_entries.py`. Own words and an optional 0 to 10. No conclusion, no alert |
| Own health facts (allergy, illness, operation, medicine without a paper, family) | Complete | `/patient/own-history`, the same files. Always marked as reported by the patient. **The safety check does not use a told allergy**, and says so in its list of checks that did not run |
| Medicine record of 30 days, printable | Complete | `/patient/medicine-log`, `pages/own-health.test.tsx`. Shows what the patient tapped, no percentage. Not tried on a real printer |
| Running low | Complete | A count the patient types on a medicine reminder; one inbox notice. `reminders/service.py` `set_stock`, `tests/test_api_reminders.py` |
| New since the doctor's last look | Complete | `new_since` in `/patients/{id}/summary`; `core/audit.py` `last_read_before`, `tests/test_api_p3_m6.py`. From the second consent on |
| FHIR R4 file | Complete | `GET /me/export/fhir`, `swasthyoid/fhir.py`, `tests/test_fhir.py`. Names stay text; few codes. The public HAPI FHIR R4 validator found no error in a made-up file with every kind of entry (2026-12-26); it has no LOINC list, so the five LOINC codes were not checked by it |
| 16263 and hospitals nearby | Complete | Emergency page. The number was reported suspended in November 2026 and back in December: call it once before a demo |

---

## 3. Authentication and security audit

| Question | Answer | Status |
|---|---|---|
| Who uses a password | Every account: patients and staff (`identity/passwords.py`; `POST /auth/password/*`; PR 63) | VERIFIED (tests; patients also live) |
| Who uses a phone code | Nobody. The code sign-in was removed (PR 63) | VERIFIED (code) |
| Access token | JWT HS256, 15 minutes (`identity/sessions.py:17`), kept in page memory only | VERIFIED (code) |
| Refresh token | 30 days (`sessions.py:18`), an `HttpOnly`, `SameSite=Strict` cookie for the web, rotated, one per device | VERIFIED (tests) |
| Idle sign-out | Patient 30 minutes, staff 15 (`sessions.py:20-21`), warning one minute before | VERIFIED (tests) |
| Password hashing | scrypt n=2^14, r=8, p=5, a 16-byte salt per password; a dummy comparison when there is no account | VERIFIED (code, tests) |
| Password rules | 8–128 characters, at least 4 different ones, not digits in order, not the own number | VERIFIED (tests) |
| Forgotten password | Staff: an admin sets a new one, which ends every session. Patients: none (owner, 2026-12-25) | VERIFIED (tests) |
| Email | Not kept any more (PR 64) | VERIFIED (code) |
| Phone verification | **None**, for patients and staff (owner decisions 2026-12-15, 2026-12-23 and 2026-12-25). Staff accounts are made or approved by an admin | PARTIAL |
| Rate limits | Passwords: five wrong tries per number per 15 minutes; codes to read out: five tries; per-address API limit (300/min on the demo); consent requests: 5 per patient in 15 minutes and 30 per doctor in an hour; AI chat: 15 questions a day per patient, 30 in all | VERIFIED (tests) |
| Other protections | CSP with `frame-ancestors 'none'`, HSTS, `nosniff`, `Referrer-Policy: no-referrer` (live headers); `Cache-Control: no-store` on API answers (live GET, 2026-12-24); CSRF header for cookie routes; `x-proxy-secret` support (owner must set `PROXY_SECRET`); field encryption of PII (`pii.py`, `PII_KEY`) | VERIFIED |

**Known weaknesses (not exhaustive)**
1. **Unverified numbers.** Whoever signs up first holds a number. Accepted by the owner on 2026-12-15 as the cost of having no SMS.
2. **Demo runs in development mode** (audit C-01). Codes are no longer written to the log, but the log of a new start holds the
   demo accounts' password, and people with access to the Space may read it. Synthetic data only.
3. **`PROXY_SECRET` not set** (owner task; the Space has no such secret, read 2026-12-26). Until it is, a caller that skips
   the web app can claim any address for the per-network limits and the audit log (DECISIONS "A caller cannot choose its address").
4. **Keys and database reset on restart** on the demo (audit C-02). This is not a production setup.
5. **A doctor's registration is checked by eye only.** The document is required (PR 12), but one admin decides and no registry
   is asked (audit H-03; FRD Q9).
6. **No staff second factor** (audit M-17). Staff accounts can read patient data under consent.
7. **Rate limits are per process** (`api/ratelimit.py`); with several API instances they multiply.
8. **No row-level security, and no database role separation yet** (`core/schema.sql:41` DEPLOYMENT-PENDING; audit M-10).
   46 foreign keys and 37 triggers exist.
9. **Same-device token after a password change.** Sessions are per device, so this device's older access token works again
   until it expires (at most 15 minutes). Applies to every sign-in on the same device.
10. **Opt-in data leaves the server.** On the demo a patient who switches the cloud reading on sends the pages, and one who switches
    the AI chat on sends the question and parts of the record without a name, to OpenRouter's free models, whose providers may keep
    them. Synthetic and specimen data only (DECISIONS Q5, R6).
11. **No way back for a patient who forgets the password.** The record stays closed (owner decision, 2026-12-25).

**Essential baseline versus optional.**
- **Essential before real patients:**
  - items 2, 3 and 4 (deploy outside development mode, with persistent storage and kept keys);
  - item 5 (a written manual check of the registration number at least);
  - item 8 (database role separation);
  - item 10 (a paid, no-training provider, or no cloud AI);
  - item 11 (a checked way back into an account).
- **Optional, decide later:** staff second factor (a free authenticator app would cost nothing), CAPTCHA (audit M-14), a
  shared rate-limit store, external error monitoring.

---

## 4. API inventory

**Count: 114 operations** — 113 under `/api/v1`, plus `GET /health`. Counted from the FastAPI OpenAPI spec by
`python -m swasthyoid.devtools.routes`; `tests/test_route_reconciliation.py` fails when `docs/ROUTES.md` is out of date (it
passes in CI). The web mock has the same 114: **mock-only 0, server-only 0**.

**Access rule per endpoint** (read from each route's dependencies, 2026-12-26, with the five new ones)

| Access | Endpoints |
|---|---|
| Public | 4: `/health`, `/auth/password/register`, `/auth/password/login`, `/auth/refresh` |
| Patient only | 48 |
| Patient-or-consented reader or helper (C1 decides per request) | 8 |
| Patient or verifier | 6 |
| Patient or doctor | 2 (appointments) |
| Doctor | 18 |
| Verifier | 3 |
| Clinical reviewer | 6 |
| Admin | 13 |
| Any signed-in role | 6 (logout, sessions, `/me`, own password) |

The full table, one row per endpoint with its file, function and access rule, is generated by the routes tool and listed in
`docs/ROUTES.md`. That file has no access column. Producing one would need a small change to the tool.

**Frontend usage versus backend**
- **Called by the web app:** all but the two below.
- **Not called by any page:**
  - `GET /health`, which is for the host;
  - `POST /admin/users/{id}/emergency`: the admin has no page to give a doctor emergency access (M10 is behind a flag).
- **Mock-only endpoints:** none.
- **Mismatches:** none found in the generated comparison.
- **Live web vs. live server:** both are at `8cd684e` (2026-12-26). The five newest routes (`/symptoms`, `/own-history`, their corrections,
  `/me/export/fhir`) answer 401 on the live site without signing in, and a made-up path 404.

---

## 5. Database and data model

**Schema files** (applied in this order by `swasthyoid/db.py` `SCHEMA_FILES`; no migration tool): core, identity, capture,
safety, emergency, vitals, triage, reminders, appointments. **36 tables:**

| Area | Tables |
|---|---|
| Core (C1–C4) | `audit_logs`, `events`, `consents`, `consent_events`, `notifications`, `notification_deliveries`, `idempotency_keys`, `consent_qr` |
| Identity | `patients`, `password_failures`, `users`, `credentials`, `otp_codes`, `refresh_tokens` |
| Capture | `documents`, `document_images`, `extractions`, `extraction_raw_texts`, `document_reviews`, `verifications`, `document_readings`, `cloud_ai_calls` |
| Safety | `rules`, `safety_alerts`, `safety_check_jobs`, `safety_checks`, `patient_thresholds`, `catalog_imports` |
| Emergency (M10) | `emergency_profiles`, `emergency_sessions` |
| Vitals, triage, reminders | `vital_readings`, `triage_sessions`, `reminders`, `reminder_logs` |
| Appointments | `appointment_slots`, `appointments` |

**Integrity**
- 46 foreign keys.
- 34 indexes.
- 37 triggers.
- `CHECK` constraints, for example `events.verification_status IN ('document_verified','patient_reported','pending')`.
- **No change by trigger:** `audit_logs`, `events`, `consent_events`, `document_images`, `extractions`, `document_reviews`,
  `document_readings`, `verifications`, `safety_checks`, `patient_thresholds`, `catalog_imports`, `vital_readings`,
  `reminder_logs`. `documents`, `rules`, `safety_alerts` and `emergency_sessions` have a guard that allows only their own steps.
- `extraction_raw_texts` is deleted at verification or rejection (D2 retention, by trigger).
- PII is encrypted per field in the application: name and phone (`*_enc` columns). Lookup uses a keyed hash.

**Migration status**
- Additive `ADD COLUMN IF NOT EXISTS` lines in the schema files: capture 14, identity 12, reminders 4, core 2, triage 2.
- Added on 2026-12-26: two event types (`symptom`, `own_history`) and three columns for the patient's own count of a medicine (`stock_*`).
- Added since 2026-12-15: the tables `document_readings`, `cloud_ai_calls`, `appointment_slots` and `appointments`, and on `patients` the cloud AI choice (`cloud_ai_opt_in`) and the
  encrypted note for the doctor (`visit_note_enc`, `visit_note_at`). Older rows need nothing.

**Risks**
- **No migration tool.** A change that is not additive (rename, type change, backfill) has no safe path yet.
- **Roles can disable the triggers.** The table owner can disable them; the application role is not separated (DEPLOYMENT-PENDING).
- **Values not fixed by the FRD (DECISION-PENDING):** `sex`, `date_precision` and `source_type`.
- **Users have no phone column in the FRD.** The ERD gives users no phone, but staff sign in by phone (`identity/schema.sql:43`).

**Unused or deprecated:** none found. `capture/extraction.py:15` marks a legacy engine path as test-only.

---

## 6. Testing and quality

| Test category | Total | Passed | Failed | Skipped | Last verified |
|---|---:|---:|---:|---:|---|
| Server on `main` `8cd684e` (pytest, whole suite) | 2,223 | 2,222 | 0 | 1 | 2026-12-26, GitHub Actions, 6 min 37 s |
| Web on `main` `8cd684e` (Vitest, 39 test files) | 467 | 467 | 0 | 0 | 2026-12-26, the same CI run |
| Web on the branch `finish-small-work` (39 test files) | 468 | 468 | 0 | 0 | 2026-12-26, the development computer |
| Web type check and production build | — | clean | — | — | 2026-12-26, CI on `main` and the development computer with the branch |
| Browser journeys (`web/e2e/journeys.mjs`): Chrome, the real API, a database of their own | 8 steps | 8 | 0 | 0 | 2026-12-26, the development computer, about 50 s. Breaking the date range, and then the check of the consent code, on purpose made them fail. CI has not run them yet |
| Test coverage | — | — | — | — | **Not measured** (no coverage tool configured) |

**Skipped tests.** In CI only `tests/test_safety_golden.py` is skipped: **REVIEWER-PENDING**, no clinician-written golden cases.
On a Windows machine the Linux-only process tests and the symlink tests are skipped as well, so CI is the reference.

**Browser checks**
- **Local, against the real API and a throwaway database:** every role (2026-12-15, `docs/BROWSER_TEST_RESULTS.md`); the
  patient-to-doctor path with QR, revoke and decline (2026-12-19); FRD §1.4 from end to end with the safety alert (2026-12-23).
- **Local, against the web mock, 2026-12-24:** the new look on every role's pages at 320, 375, 768 and 1280 px, in Bangla and
  English, light and dark, but not every combination. No sideways scroll; lowest text contrast found 5.5:1.
- **Local, against the real API and a throwaway database, 2026-12-26:** the seven additions, phone width (375 px, dark, Bangla) for the patient and
  1280 px (light, Bangla and English) for the doctor: an entry written, a medicine counted down to its notice, a consent by a code read in the
  patient's app, a told allergy and "new since your last look" on the doctor's page.
- **Live, signed in by the owner, 2026-12-17 to 19:** upload, the opt-in AI reading, confirm, timeline and reminders on specimen
  pages; asking for another AI reading; the access history.
- **Live, without signing in, 2026-12-24:** the landing page at phone and computer width, and the sign-in and sign-up pages at
  phone width, in the new look.
- **No record of a check:** a real phone, a real printer.

**Important workflows and how far they are tested**

| Workflow | Automated | Local browser | Live |
|---|---|---|---|
| Sign-up to sign-in (patient) | Yes | Yes | Yes (API 2026-12-15; used by the owner since) |
| Sign-in of staff with a password | Yes | Yes | Not checked |
| An admin sets a staff member's forgotten password | Yes (server, web) | Yes | Not checked |
| Password and number change | Yes | Yes | Not checked |
| Upload, reading, verification | Yes (test adapters) | Yes | Yes, 2026-12-18; number ticks (PR 43) not seen on a live AI reading |
| Timeline and reminders | Yes, the timeline in a browser too | Yes | Yes, 2026-12-18; not in the new look |
| Consent by QR or code, doctor's reading, revoke | Yes, by code in a browser too | Yes, 2026-12-19, 23 and 26 | **Not checked** |
| Safety alert on the demo rule | Yes (`test_acceptance.py`, and in a browser) | Yes, 2026-12-23 | **Not checked** |
| Health worker session: vitals and triage | Yes | Yes, against the web mock | **Not checked** |
| Vaccinations, note for the doctor, graphs, record check, summary | Yes | Yes | **Not checked** |
| Know your medicine and lab test | Yes (made-up answers) | Yes, against the web mock | **Not checked** |
| Appointments, AI chat, voice, offline copy | Yes (AI and speech with stand-ins) | Yes | **Not checked** (AI: 5 answers on the Space, 2026-12-26) |
| The seven additions of 2026-12-26 | Yes | Yes, 2026-12-26 | **Not checked** (deployed) |
| Logout and session expiry | Yes | Yes | Not checked |

---

## 7. Deployment and live site

| Place | State on 2026-12-26 | Evidence |
|---|---|---|
| Local development | Works. PostgreSQL 16 local; dev server "web" (`.claude/launch.json`) with the mock transport | used 2026-12-26 |
| Demo backend (Hugging Face) | RUNNING, Space commit `e7ea288`, made from `main` `8cd684e` (PR 68) | the Space's runtime |
| Vercel web | Deploys `main` by itself (`8cd684e`) | `/api/v1/me` 401 without signing in |
| Production database | **None.** The demo's PostgreSQL lives inside the Space and resets | `docs/DEPLOYMENT.md` |
| Environment | `APP_ENV=development`, `RATE_LIMIT_PER_MINUTE=300` from the start script; the Space variables `TIMELINE_CONSENT_HOURS=24`, `ASSIST_SESSION_MINUTES=30` and `OPENROUTER_CHAT_MODEL`; `VITE_API_MODE=live` on Vercel | `deploy/hf-space/app.py`; the Space's settings; `docs/DEPLOYMENT.md` |
| Cloud AI | `OPENROUTER_API_KEY` is set, the Space's only secret | the names of the Space's secrets |
| `PROXY_SECRET` | **Not set** (owner task) | `docs/DEPLOYMENT.md` |
| External services | Hugging Face (ZeroGPU Space), Vercel, GitHub Actions, OpenRouter (opt-in reading and chat), DGHS, RxNorm and MedlinePlus (medicines, lab tests) | — |

| Feature | In code | Works locally | Deployed | Verified live |
|---|---|---|---|---|
| Patient password sign-up and sign-in | Yes | Yes | Yes | Yes |
| Account page and profile editing | Yes | Yes | Yes | No |
| Staff sign-in with a password | Yes | Yes | Yes | No |
| Upload and OCR (PaddleOCR test mode), opt-in AI reading | Yes | Yes | Yes | Yes (2026-12-18); the free models often fail |
| Doctor's access by QR | Yes | Yes | Yes | No |
| Safety alerts | Yes | Yes (one made-up rule) | Yes | The Space's log shows the rule seeded; the alert was not seen |
| Health worker session | Yes | Yes | Yes | No |
| Know your medicine | Yes | Yes | Yes | No |
| New look | Yes | Yes | Yes | Public pages only |
| Appointments, AI chat, voice, offline copy, lab tests | Yes | Yes | Yes | No (AI: 5 answers only) |
| The seven additions of 2026-12-26 | Yes | Yes | Yes | No |
| Date range on the timeline | Yes, on the branch `finish-small-work` | Yes | **No** | No |
| Emergency access (M10) | Yes | Behind a flag | Off | No |

---

## 8. Outstanding work and known issues

**Current Git state**
- `main` at `8cd684e`, the same as on GitHub. The branch `finish-small-work` holds the three small additions and this document.
- Untracked and never committed by rule: `.claude/`, `submission/` and two `.docx` files in the root.
- `stash@{0}`: "Timeline WIP before finishing (2026-12-13)". Not applied or dropped.
- Code markers: no `TODO` or `FIXME`. The open items are tracked as markers instead (counted in
  `swasthyoid/`, `web/src/`, `web/scripts/` and `deploy/`):

  | Marker | Count |
  |---|---|
  | `REVIEWER-PENDING` | 80 |
  | `PLACEHOLDER` | 61 |
  | `GAP` | 43 |
  | `shortcut:` | 26 |
  | `DECISION-PENDING` | 9 |
  | `DEPLOYMENT-PENDING` | 1 |

**External audit of 2026-12-14 (45 findings).**
- Source: `SwasthyoID_Audit_Report_English.docx`, repository root, untracked.
- Status was judged from code, live headers and `docs/DECISIONS.md` ("Small fixes from the external audit" and later
  sections).
- "Not reproduced" means it was looked for and not seen. "Deferred" means a recorded decision not to change it now.

| ID | Finding (short) | Status | Evidence |
|---|---|---|---|
| C-01 | Codes logged; demo in development mode | **Partly fixed** | Codes are no longer logged (PR 64). The demo still runs in development mode, and its log holds the demo password. Skipped by the owner for the demo (2026-12-15) |
| C-02 | Database and keys lost on restart | **Open** (S3) | `docs/DEPLOYMENT.md`. Skipped by the owner for the demo |
| C-03 | Public Gradio backend and uploads | Partly fixed | Live `/gradio_api/upload` 404 (2026-12-15); other Gradio addresses open by design |
| C-04 | Unapproved clinical text shown | Partly fixed | First-aid and emergency message hidden; triage questions still show marked placeholders (DECISIONS) |
| C-05 | Patients verify their own documents | Fixed | `checked_by` marks, PR 8 `b54dc66` |
| C-06 | No privacy policy, terms, consent; minors | **Open** (S4, S10) | No pages |
| H-01 | SMS unavailable | **Fixed another way** | Nothing needs SMS any more: every account has a password (PR 63), codes to read out show in the patient's own app (PR 64) |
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
| H-12 | Bottom bar on desktop; clipped header | Fixed | From 1024 px the patient has a side menu instead of the bottom bar (PR 49); phones have a short top bar (PR 56) |
| M-01 | Assets lack immutable caching | **Fixed** | Live: `/assets/*` `Cache-Control: public, max-age=31536000, immutable` (PR 13) |
| M-02 | Incomplete security headers | Mostly fixed | Live: CSP, HSTS, nosniff, Referrer-Policy; `frame-ancestors 'none'` |
| M-03 | SEO, OG, favicon, manifest | Mostly fixed | Live: `manifest.webmanifest` (200), theme-color, OG title, description, locale (PR 13). No `og:image` or `og:url`: no approved image or final domain |
| M-04 | English or dark pre-render blank | By design | `web/scripts/prerender.mjs` clears the Bangla light pre-render for English or dark readers, so they see a blank page until JS loads, instead of the wrong language or theme |
| M-05 | Date input shows mm/dd/yyyy | **Fixed** | Day/month/year text field (PR 14); local browser: 31/02 refused, ৩১/১২/১৯৯০ saved as 31 December 1990 |
| M-06 | Resend has no cooldown | **Fixed** | Wait added in PR 14; the code sign-in itself is gone since PR 63 |
| M-07 | Pending TIMELINE consent never expires | **Fixed** | Closes as `expired` after 6 minutes, when its code is gone (PR 12, `core/consent_authz.py`; test) |
| M-08 | Whole audit chain verified on every read | Deferred | No measured problem at demo size; reason in DECISIONS (2026-12-15) |
| M-09 | Raw reason in access history | Not reproduced | Code read: the doctor's free text is stored as `reason_given`; the patient sees reason codes |
| M-10 | No FK, RLS, role separation | Partly | 46 FKs; no RLS; role separation DEPLOYMENT-PENDING |
| M-11 | API `Cache-Control: public` | Fixed | Live GET and POST: `no-store` |
| M-12 | Link header leaks backend information | **Fixed** | Live after PR 13: proxied API answers carry no `Link` or `X-Proxied-*` header |
| M-13 | Gradio run history public | Fixed | DECISIONS |
| M-14 | No CAPTCHA | **Open** | Owner: no paid services |
| M-15 | Code spent before profile checks | Fixed | PR 4 `6d7229f` (sign-up pages send the profile first) |
| M-16 | No per-user limit for triage and consent | **Fixed** | PR 12: TIMELINE requests 5 per patient in 15 min and 30 per doctor per hour (429); triage starts 30 per patient per hour, then the fail-safe 999 card. Provisional numbers (DECISIONS) |
| M-17 | No staff MFA | **Open** | — |
| M-18 | No safety rules | **Open** (S1) | Only one made-up demo rule (`tests/test_seed.py`) |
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
| Fixed | 21 |
| Mostly or partly fixed, or mitigated | 11 |
| Open | 8 |
| Deferred | 1 |
| Disputed | 1 |
| By design | 2 |
| Not reproduced | 1 |
| **Total** | **45** |

**Found in this round's browser tests (2026-12-15)**
- **D-08, the doctor's bar kept counting after a revocation:** fixed in PR 16. The workspace asks the server every 15 s and
  on tab focus; the server already refused every read.
- **No audit export for admins:** done in PR 54. The audit page saves the entries it shows as a CSV file (newest 100 for the
  filter, whole hashes, no names).
- **`PROXY_SECRET` is not set on the Space:** checked from its settings (again on 2026-12-26). Still an owner action; see
  `docs/BROWSER_TEST_RESULTS.md`.
- **Deferred by prototype scope, with reasons:**
  - PNG touch icon and `og:image`: no approved image.
  - Sitemap: there is one public page.
  - CAPTCHA, MFA, Sentry: no paid or extra services.
  - L-06, L-08: need the owner's contact and statement.
  - Clinical rules: need a clinical reviewer.

**Other known gaps**
- **Accounts:** a patient who forgets the password loses the account (by decision); a patient without a phone cannot read out a code; account deletion.
- **Reading documents:** free AI models that are often busy and make mistakes in numbers and Bangla; Bangla handwriting is
  untested; the OCR reads one column only.
- **AI chat:** the free models are barely compared (5 answers); run `devtools/chat_eval.py` on the Space again.
- **Told allergies:** shown to the doctor, not used by the safety check; the clinical reviewer decides whether they should be.
- **FHIR file:** its LOINC codes were not checked by a validator that has the LOINC list.
- **Know your medicine:** permission from DGHS/DGDA; Bangla descriptions need the clinical reviewer.
- **Wording:** the new Bangla texts are not reviewed (`docs/BANGLA_COPY_REVIEW.md`).
- **Product:** the timeline's detail drawer; the M10 policy; no page for the emergency-doctor flag.
- **Left out on purpose** (DECISIONS, last section): several family members in one account, blood donors, body mass index and pregnancy trackers,
  smart watches, electronic prescribing.
- **Clinical reviewer:** rules, red flags, thresholds, first-aid cards, emergency messages, reminder times, golden cases.
- **Legal:** privacy policy, terms, consent wording, retention and deletion, minors, the data-protection status (PDPO 2025),
  data residency.

---

## 9. Product decisions register

| ID | Decision | Current state | Options | Recommended direction | Owner | Blocks |
|---|---|---|---|---|---|---|
| D-AUTH | Sign-in method | **Decided:** password for patients (2026-12-15) and for every role (2026-12-25), no SMS, no paid service | — | Keep | Product owner | — |
| D-RESET, D-RECOV | A patient's forgotten password | **Decided 2026-12-25:** no way back; a new account with another number. Staff: an admin sets a new one | Recovery at a clinic by a person who checks who is asking / none | Decide again before a pilot | Owner | Pilot support |
| D-VERIFY | Proof of the number at sign-up | Not verified, accepted risk | A check by a person at a clinic / keep | Keep for the prototype | Owner | Trust in the number |
| D-PHONE | Changing the mobile number | Prototype: the current password (2026-12-23) | Keep / staff-assisted | Proof of the new number before a pilot | Owner | — |
| D-MFA | Staff second factor | Not built | Free TOTP app / none | TOTP for admin and reviewer at least | Owner | Audit M-17 |
| D-SMS (S2) | SMS, email and push | **Decided 2026-12-25:** none; removed from the code | — | Keep | Owner | — |
| D-CONSENT | Consent channel | **Decided:** QR, or a code shown in the patient's own app (2026-12-25) | — | Keep | Owner | — |
| D-TOS (S4) | Terms of Service | **Open** | — | Lawyer | Owner + lawyer | Pilot |
| D-PRIV (S4) | Privacy policy, retention, deletion | **Open** | — | Lawyer | Owner + lawyer | Pilot, H-07 |
| D-HOST (Q4, S3) | Hosting and data residency | **Open** | Not listed in the FRD | Decide before any real data | Owner (+ lawyer) | Production |
| D-AI (Q5, Q5a) | Cloud AI or local only | **Decided for the free demo** (2026-12-16 and 17): opt-in cloud reading of documents and, since 2026-12-26, an opt-in chat over the own record, through OpenRouter's free models. Summaries for the doctor stay without AI | Paid, no-training provider / local only | Decide before real documents | Owner | Reading real documents |
| D-OCR (Q15, S6) | OCR model; pilot with manual entry only? | **Open** | Owner model / manual entry | Decide whether the pilot starts with manual entry | Owner | M2 production |
| D-REVIEWER (Q7, S1) | Named clinical reviewer and duties | **Open** | — | Name one now | Owner | M6, M7, M8, M13, M10 |
| D-CATALOG (Q1, S5) | Drug catalog source and licence | **Open** | — | — | Owner + lawyer | M6 production |
| D-MINORS (Q12, S10) | Minors and guardian consent | **Open** | — | — | Owner + lawyer | Pilot |
| D-M10 (Q6, Q14) | Emergency access policy | **Open**, feature off | — | Keep off until approved | Reviewer + lawyer | P9 |
| D-BMDC (Q9) | BMDC verification beyond manual | **Open**; the document is required since PR 12 | — | A written manual check by the admin | Owner | Doctor trust |
| D-CONSENT-TIME (S7) | Length of a doctor's consent and of an assisted session | **Decided for the demo:** 24 hours (2026-12-19) and 30 minutes (2026-12-22) | — | The reviewer confirms both before a pilot | Owner, reviewer | — |
| S7 items | One number for patient + staff, Health ID check digit, `sex` values, date precision, `source_type` | **Open** (9 DECISION-PENDING markers, the consent length among them) | — | Small owner decisions | Owner | Data quality |
| D-APPT | Who confirms an appointment | **Decided 2026-12-26:** the doctor approves each request | — | Keep | Owner | — |
| D-TOLD | Should an allergy the patient only told of count in the safety check | **Open**; shown to the doctor, not used | Use it as a warning / keep it apart | The reviewer decides | Clinical reviewer | M6 |
| D-LOOK | The look of the site | **Decided 2026-12-24:** "River and earth", light by default | — | Keep | Owner | — |

---

## 10. Git and development history

- **`main`:** `8cd684e` (Merge PR 68, 2026-12-26). 386 commits since `754a91e` (2026-11-11).
- **Merges:**

  | PR | Commit | Change |
  |---|---|---|
  | 68 | `8cd684e` | Symptom diary, own health facts, medicine record and count, what is new for the doctor, FHIR file |
  | 67 | `b913f5e` | The AI chat comparison waits between questions |
  | 66 | `a63e45a` | Appointments, AI chat, voice, offline copy |
  | 65 | `713de1b` | Lab tests; more about a medicine |
  | 64 | `52f4687` | SMS, email and push removed; codes in the patient's own app |
  | 63 | `459d356` | One way to sign in for every role; a fuller home page |
  | 62 | `59d9d23` | Reminders at the patient's own times |
  | 61 | `4531b9b` | Any line of a reading corrected on the spot |
  | 60 | `f527455` | One card per medicine, the doctor once, near registered names |
  | 59 | `602a490` | A prescription read into one text that can be edited |
  | 58 | `3654c02` | Bangla and English prescriptions, a second reader, the next provider when one fails |
  | 57 | `9ca701a` | This document brought up to date |
  | 56 | `544191b` | The new look, light by default |
  | 55 | `86bc9a7` | Gap under the staff menu on phones; a test that sometimes failed |
  | 54 | `8ffaabf` | Safety alert on the demo, vaccinations, note for the doctor, number change, audit CSV |
  | 53 | `523c0c6` | Demo patient with history; follow-up in the phone's calendar |
  | 52 | `85fd6b3` | Graphs over time, printable summary, record check |
  | 51 | `b96fb68` | Know your medicine |
  | 50 | `eef9720` | Primary care page; health worker vitals and triage; triage guides |
  | 48, 49 | `1262fea`, `025099d` | Unused code removed; side menu on wide screens, honest sign-in text |
  | 45 to 47 | `fdb4a68` to `ed5a92d` | Access history says what happened; the photo stays in view on phones |
  | 38 to 44 | `4c12be6` to `3e6b42d` | The 4-layer reading, one date, quantities and durations, number ticks, read again |
  | 33 to 37 | `edc3d93` to `160a7bb` | The dynamic reading of a whole document |
  | 26 to 32 | `ccc57a8` to `41a1734` | Opt-in cloud AI: Gemini, Groq, OpenRouter; one log line per outcome |
  | 22 to 25 | `8255224` to `eed531e` | Unreadable notice, access history, PDF upload, profile editing |
  | 16 to 21 | `bef3b19` to `de19aef` | Record closes on revoke; owner decisions; seed fix; patient and doctor gaps |
  | 11 to 15 | `0ea9445` to `a947aae` | Account page; external audit fixes; browser test results |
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

---

## 11. Roadmap

| Priority | Task | Why | Depends on | Size | Needs |
|---|---|---|---|---|---|
| Now | Merge `finish-small-work` (web and tests only; the Space needs no update) | The date range is not live | Owner's word | S | Owner |
| Now | Signed-in check on the live site, on a real phone: patient pages, the doctor's path, the safety alert, a health worker session, a medicine search, voice and the offline copy | Not seen live yet | — | S | Owner |
| Now | Run the AI model comparison again on the Space | Only 5 answers so far; the free plan's limit stopped the first run | Another day | S | Owner's word, code |
| Now | Somebody who writes Bangla well reads the wording | No text is marked as reviewed (1,467 in `docs/BANGLA_COPY_REVIEW.md`) | — | S | A reader |
| Deferred (owner) | Name the clinical reviewer; write and approve rules, red flags, thresholds, first-aid cards, golden cases | Safety modules are empty. Deferred by the owner (2026-12-15) for the prototype; still required before real patients. | — | L | Owner, clinical review, then code to load |
| Deferred (owner) | Production hosting with a persistent database, kept keys, backups, restore drill, out of development mode | Data loss on restart; demo password in the log. Deferred by the owner (2026-12-15) for the prototype; still required before real patients. | D-HOST | L | Owner decision, external config, code (migration tool) |
| Deferred (owner) | Privacy policy, terms, consent wording, minors, retention and deletion | Legal precondition for real patients. Deferred by the owner (2026-12-15) for the prototype; still required before real patients. | Lawyer | M | Legal review, then code |
| P1 | Set `PROXY_SECRET` (Vercel first, then the Space) | Address spoofing | — | S | External config |
| P1 | Database role separation (INSERT/SELECT only on audit and events) | Append-only can be disabled by the owner role | Hosting | S | External config |
| P1 | Decide whether the pilot uses manual entry only, or integrate the owner's OCR model and run the accuracy gate | M2 production | Q15 | L | Owner, code |
| P1 | Admin page for the emergency-doctor flag (if M10 is approved) | Endpoint without UI | D-M10 | S | Code |
| P1 | A paid, no-training AI provider, or no cloud reading | Free providers may keep what is sent | D-AI | M | Owner, external config |
| P2 | A way back for a patient who forgot the password, checked by a person | Decided against for the prototype; a pilot needs it | D-RECOV | M | Owner decision, code |
| P2 | Timeline: detail drawer | Product | — | S | Code |
| P2 | Accessibility statement | Audit L-08 | — | S | Owner text |
| P2 | Error monitoring (free tier) | Audit L-02; skipped by the owner for the demo | — | S | External config, code |
| P3 | Staff TOTP second factor | Audit M-17 | D-MFA | M | Code |
| P3 | Audit chain head caching; shared rate-limit store | Scale | Load | S | Code |
| P3 | AI search or summary for the doctor | Product | Q5 | L | Owner, code |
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
   - A production environment that is not development mode (no passwords in logs).
   - A persistent PostgreSQL with backups and a tested restore.
   - Kept keys: `PII_KEY`, `DOCUMENT_KEY`, `EXTRACTION_KEY`, `JWT_SECRET`.
   - Encrypted document storage.
   - `PROXY_SECRET` set.
   - Database role separation.
   - A migration tool before the first change to a deployed table.
4. **Message delivery.** A decision whether notices inside the app are enough for a pilot. Consent works without messages (QR, or a code in the
   patient's own app).
5. **Doctor onboarding.** A written manual BMDC check by an admin (the credential document is already required).
6. **Extraction.** Either an integrated owner OCR model that has passed its accuracy gate, or an owner decision that the
   pilot uses manual entry and staff verification only. No cloud reading without a paid, no-training provider (Q5a R6).
7. **Account support.** A way back for a patient who forgot the password, at least with a person's help at the pilot clinics.

**Must be verified (not done yet)**
1. The FRD §1.4 end-to-end scenario on the production setup, with synthetic data first (done only on a local server).
2. The app on real phones: voice, the offline copy, the camera and the calendar file.
3. A backup and restore drill.
4. A security review of the deployed system (headers, CORS, limits, roles).
5. A signed-in browser pass of every portal on the production web.
6. The P10 evaluation gates for any integrated model.

Everything else in this report (P2 and P3) can follow the pilot.
