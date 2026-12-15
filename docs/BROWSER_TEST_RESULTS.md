# Browser test results

**Date:** 2026-12-15. **Data:** synthetic only (names start with SYNTH, Health IDs made by the app).

**Where tested**
- **Local:** this development machine, against the real API and PostgreSQL. The setup is `scripts/dev_api.ps1` (API on
  port 8000, development mode, sign-in codes in the API log) and the web app in live mode (`VITE_API_MODE=live`).
  - Patient and admin on `http://localhost:5175`.
  - Doctor, verifier and reviewer on `http://127.0.0.1:5177`, so the two sessions do not share a cookie.
- **Browser:** the desktop app's built-in browser (Chromium). The pane was 581–635 px wide; desktop checks were at
  1280 × 800.
- **Live:** `https://swasthyoid.vercel.app`, without signing in. Only public pages, headers and unauthenticated API
  answers. Nothing on the live site was done with a password or a code. The owner's checklist for the signed-in live
  checks is at the end.

A local result is never reported as a live result.

| Status | Meaning |
|---|---|
| PASS | Did what was expected |
| FAIL | Did not |
| BLOCKED | Could not be tried: a missing service or decision |
| NOT IMPLEMENTED | No such feature |
| NOT TESTED | Possible, but not done in this round |

## Patient (local)

| ID | Workflow | Expected | Actual | Status |
|---|---|---|---|---|
| P-01 | Sign up: name, date of birth, sex, number, email, password | Account made, Health ID shown | Home with `SID-9859030752` | PASS |
| P-02 | Date of birth field in the Bangla page | Day/month/year | Before: `mm/dd/yyyy` (browser's locale), audit M-05. After PR 14: text field with the "দিন/মাস/বছর" hint | FAIL → PASS after fix |
| P-02b | Sign-up with ৩১/০২/১৯৯০, then ৩১/১২/১৯৯০ (Bangla digits) | First refused, second saved | "জন্ম তারিখ ঠিক নেই…" and the field marked invalid; then the account was made and the profile shows ৩১ ডিসেম্বর, ১৯৯০ | PASS |
| P-03 | Upload a JPEG prescription | Quality check, then upload | Glare warning on the synthetic image; "upload anyway" worked | PASS |
| P-04 | Before verification | Nothing confirmed on the timeline | One card marked "verification pending", no drug or detail | PASS |
| P-05 | Verify by typing the fields ("type it in yourself") | Date required; then confirmed | Without the date: "enter the date"; with it: "verified, now on your timeline" | PASS |
| P-06 | Timeline after verification | Drug and prescription, marked who checked | SYNTH-DRUG-001 and the prescription, "matched by the patient" | PASS |
| P-07 | Timeline filter "lab report" | Empty state | "Nothing matched this filter. Show all" | PASS |
| P-08 | Grant access by the doctor's on-screen code (QR fallback) | Request opens, shows doctor, scope, 24 h | As expected; "access granted" | PASS |
| P-09 | Revoke access | Doctor removed | "Access ended"; list empty; access history lists the doctor | PASS |
| P-10 | A verifier's entry | Marked as checked by a verifier | "matched by a verifier" | PASS |
| P-11 | Session expired, then open the account page | Sent to sign-in | Sign-in page | PASS |
| P-12 | Wrong password | Refused, without saying which part was wrong | "নম্বর বা পাসওয়ার্ড ঠিক নয়…" | PASS |
| P-13 | Change password on the account page | Changed; other devices signed out | "পাসওয়ার্ড বদলানো হয়েছে। অন্য সব ডিভাইস থেকে লগআউট হয়েছে।"; the API log shows the notice email to the old address | PASS |
| P-14 | Change email (code to the new address) | Changed after the code; old address told | Code from the local API log; "ইমেইল বদলানো হয়েছে। আগের ঠিকানায় একটি জানানো ইমেইল যাবে।"; shows the new address | PASS |
| P-15 | Sign out | Confirm, then signed out; protected pages closed | "এখন লগআউট করবেন?" dialog; then sign-in page; `/patient/timeline` redirects to sign-in | PASS |
| P-16 | Forgot password: code by email, new password | Signed in with the new password | Reset code from the API log; signed in and returned to the timeline. The resend button waited a minute | PASS |
| P-17 | English, dark theme, 375 × 812 mobile | Readable, no sideways scroll | Timeline in English and dark; page width 375 = screen width | PASS |
| P-18 | Back, forward, reload | Right page, still signed in | Timeline → consent → back: timeline; forward: consent; reload on consent: same page, signed in | PASS |
| P-19 | Vitals, empty then one reading | Empty state, then the reading marked as the patient's own | "এখনো কোনো রিডিং নেই।"; after saving 120/80: "120/80 mmHg · বাসায়", "রোগীর নিজের দেওয়া · যাচাই হয়নি". The loading state was too quick to see | PASS |
| P-20 | Failed revocation | Not shown as done | Automated test only (the server refuses with 503): error shown, "Access stopped." not shown, the doctor still listed | PASS (test) |
| P-21 | Patient: sign in, profile, upload a synthetic prescription, enter it by hand, confirm, see it on the timeline | Works end to end | Profile shown (no editing); upload opened the document; manual entry beside the photo; confirmed; the medicine and prescription on the timeline as "রোগী নিজে মিলিয়েছেন" | PASS |
| P-22 | Patient: "View prescription" from the timeline | The paper is shown | Before: only "যাচাই হয়েছে", no photo. After the fix (PR 21): the page photo shows in every state | FAIL → PASS after fix |
| D-09 | Doctor: QR request, patient opens the QR link and approves, doctor reads summary, timeline and the document photo | Works end to end | The record opened by itself after approval; summary, timeline and the photo (view only) shown | PASS |
| D-10 | Doctor: reload or open the record in a new tab | Record stays open while the consent is active | Before: "এই সেশনে এই রোগীর সম্মতি নেই". After the fix (PR 21): the record and countdown come back after a reload | FAIL → PASS after fix |
| D-11 | Doctor: request form method | Starts on the way that works | Before: started on "code by SMS", which reaches no one. After the fix (PR 21): starts on QR | FAIL → PASS after fix |

## Doctor (local)

| ID | Workflow | Expected | Actual | Status |
|---|---|---|---|---|
| D-01 | Sign up by phone code (code from the local API log) | Account, "verification pending" | As expected; consent request disabled until verified | PASS |
| D-02 | Resend code right after sending | Disabled for a while (audit M-06) | Before: enabled at once. After PR 14: "০:৫৮ পরে আবার কোড পাঠান", disabled; enabled with "আবার কোড পাঠান" after a minute | FAIL → PASS after fix |
| D-03 | Submit BMDC number without a document | Pending | "Submitted. An admin will check." | PASS |
| D-04 | Upload the certificate image | Stored | "Certificate image submitted" | PASS |
| D-05 | Request access by Health ID with a QR | QR and short code, 5-minute timer | As expected | PASS |
| D-06 | After the patient approves | The patient opens, timeline scope only | Summary with the verified drug, "matched by the patient"; time left 24 h | PASS |
| D-07 | After the patient revokes | Next request refused | "This permission is no longer active. Ask the patient again." | PASS |
| D-08 | Header after revocation | Shows access ended | Before: the countdown kept running until reload. After the fix (PR 16): the workspace asks the server every 15 s and on tab focus; about 16 s after the patient revoked, the bar read "রোগী এই অনুমতি বন্ধ করেছেন।" and the record sections were gone, with no reload | FAIL → PASS after fix |

## Admin (local)

| ID | Workflow | Expected | Actual | Status |
|---|---|---|---|---|
| A-01 | Sign in by code | Console | Credentials page | PASS |
| A-02 | Approve a doctor with no certificate image (audit H-03) | Refused | Button disabled with the reason; a direct API call answers 409 `document_required` | PASS (after PR A) |
| A-03 | View the image, then approve | Doctor verified | Image shown; "approved"; listed under verified doctors | PASS |
| A-04 | A signed-in account opens another portal's sign-in | Says who is signed in | "You are signed in as a doctor; this page is for…" with "log out and use another number" | PASS |
| A-05 | Add staff (verifier "SYNTH E2E Verifier") | Account made | "SYNTH E2E Verifier-এর অ্যাকাউন্ট খোলা হয়েছে।"; listed as active | PASS |
| A-06 | Suspend that staff member, with a reason | Suspended, sessions ended | "SYNTH E2E Verifier স্থগিত। তাঁর চলমান সেশনও বন্ধ।" | PASS |
| A-07 | Revoke a doctor's approval (suspend "Dr. SYNTH E2E Doctor") | Suspended, consents suspended | "Dr. SYNTH E2E Doctor স্থগিত। তাঁর সব সক্রিয় সম্মতিও স্থগিত।" There is no separate "revoke approval": suspension is how approval is taken back | PASS |
| A-08 | Reject a pending credential (new doctor, BMDC A-99077, no image) | Rejected; doctor can resubmit | Approve was disabled ("সনদের ছবি জমা না হওয়া পর্যন্ত…"); reject with a reason: "…নিবন্ধন বাতিল হয়েছে। তিনি আবার জমা দিতে পারবেন।"; the doctor's page shows the form again | PASS |
| A-09 | Audit log | Every action above, hash chain checked | staff.create, two suspensions, credential.reject, logins, each with previous → own hash; "হ্যাশ চেইন অক্ষত: ৩০৭টি এন্ট্রি যাচাই". Both suspensions are logged as `credential.suspend`, also for the verifier | PASS |
| A-10 | Export audit records | — | No export for admins: the audit page filters and shows; only a patient's own data export exists | NOT IMPLEMENTED |

## Verifier (local)

| ID | Workflow | Expected | Actual | Status |
|---|---|---|---|---|
| V-01 | Sign in by code | Verifier home | As expected | PASS |
| V-02 | Start a session with the patient's code | 30-minute session | Session opened; the length is labelled "not final (reviewer approval pending)" | PASS |
| V-03 | Upload and verify for the patient | Confirmed into the patient's timeline | "Verified. Now on the patient's timeline." | PASS |
| V-04 | Who checked it | Marked as the verifier | Patient's timeline: "matched by a verifier" | PASS |

## Clinical reviewer (local)

| ID | Workflow | Expected | Actual | Status |
|---|---|---|---|---|
| R-01 | Rule registry | Empty, with the placeholder notice | "No rules of this kind"; only approved rules run | PASS |
| R-02 | Save a synthetic draft rule, try to approve it as its author | Draft saved, approval refused | "You cannot approve your own draft. Another reviewer must." | PASS |
| R-03 | Approval by a second reviewer | Approved, author and reviewer both named | SYNTH Reviewer Two approved RULE-EA03019C after a confirmation: "নিয়ম অনুমোদিত", "লিখেছেন SYNTH Reviewer One … পর্যালোচনা SYNTH Reviewer Two". Only the local database (`swasthyoid_dev`) changed; the live Space has its own database | PASS |
| R-04 | A reviewer opens an admin page by URL (`/console/staff`) | Not shown | Sent to `/console/rules` | PASS |

## Layout and other checks (local)

| ID | Check | Result | Status |
|---|---|---|---|
| L-01 | Patient timeline at 1280 × 800, scrolled to the end (audit H-12) | Bottom bar shown on desktop but does not cover content; last card above it | PASS (no change made) |
| L-02 | Console errors during the flows above | No script errors. The console lists only the HTTP statuses of the expected refusals (401 when checking for a session, 422 for the image warning, 403 after revocation, 404, 409 for approving one's own draft) | PASS |
| L-03 | Background-tab image | The certificate image loads when the tab is in front | PASS |
| L-04 | Print (audit L-07), dark theme timeline | Light page, no controls | The print rules applied in the browser: black on white, search, filters, links and navigation hidden. Not printed to paper or PDF | PASS |

## Live site (no sign-in), 2026-12-15 after PRs 13 and 14

| ID | Check | Result | Status |
|---|---|---|---|
| W-01 | `Access-Control-Allow-Origin` on `/` and `/assets/*` (H-02) | `https://swasthyoid.vercel.app` | PASS |
| W-02 | Asset caching (M-01) | `public, max-age=31536000, immutable` | PASS |
| W-03 | Proxied API answer headers (M-12) | No `Link`, no `X-Proxied-*`; `POST /api/v1/me/password` still answers 401 (API reached) | PASS |
| W-04 | Manifest, theme-color, `<noscript>` (M-03, H-09) | `manifest.webmanifest` 200; both tags in the page | PASS |
| W-05 | `/portals` (L-01) | "পাতাটি পাওয়া যায়নি"; no footer link | PASS |
| W-06 | Console errors on the landing page | None | PASS |
| W-08 | After PR 14: landing access chip (L-04) | Class `chip`, not `chip-verified` | PASS |
| W-09 | After PR 14: sign-up date of birth (M-05) | Text field with the "দিন/মাস/বছর" hint (no account made) | PASS |
| W-10 | Console on `/` after PR 14 | Only two 401s from the signed-out session check (expected) | PASS |
| W-07 | PR 13's preview deployment | Behind Vercel sign-in (302 to `vercel.com/sso-api`); headers could only be checked live | BLOCKED |

## Space settings for email and the proxy (checked 2026-12-15)

Names checked against the code: `core/notification.py`, `api/deps.py` `get_email_sender`, `api/main.py`, and
`deploy/hf-space/app.py`.

| Setting | Where | What it does | Live state |
|---|---|---|---|
| `BREVO_API_KEY` | Space secret | Brevo key; email is sent only when this and `EMAIL_FROM` are both set | Not set |
| `EMAIL_FROM` | Space variable | The sender address verified in Brevo | Not set: the Space has no variables |
| `PROXY_SECRET` | Vercel (Production; redeploy), **then** a Space secret | Lets the API trust the visitor address sent by the web proxy | Not set: the Space log says "PROXY_SECRET is not set" |

**Email delivery: not configured, by the owner's decision (2026-12-15).** The owner chose not to set up Brevo for the
prototype. Reset, email-confirmation and notice emails go only to the Space log, as in local development; the owner reads
codes there. No delivery test was done. The code for Brevo stays in place; the steps are in `docs/DEPLOYMENT.md`,
"Password reset email", if this is revisited. `PROXY_SECRET` is still an owner task (same file, "`PROXY_SECRET`").

## For the owner: signed-in checks on the live site

These need your own sign-in, which Claude does not do on the live site.

1. Patient: sign up with a synthetic name, give a date of birth as day/month/year, upload a synthetic image, verify it,
   and see it on the timeline marked "matched by the patient".
2. Patient account page: change the password, then sign in again with it; change the email (the code is in the Space
   log: email is not set up).
3. Forgot password: read the code from the Space log. Check "Send the code again" waits a minute.
4. Doctor: sign up, submit a BMDC number. Admin: the approve button stays disabled until the doctor uploads a
   certificate image.
5. Doctor requests access; the patient approves with the code; the doctor sees only the verified timeline; the
   patient revokes; the doctor is refused.
6. A request that is not approved closes after about 6 minutes in the patient's list.
7. On a phone: the Bangla and English pages, dark theme, and printing the timeline.
