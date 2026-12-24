# SwasthyoID redesign: brief for the design AI

You are the lead product designer. Redesign the whole front end of this product: colour, type, components, menus and page
layout. You cannot see the code. Everything you need is here and in the attached screenshots of today's version.
**Follow the order in section 9 and stop after step 1 for the owner's choice.**

## 1. What the product is

SwasthyoID is a health record for patients in Bangladesh. Prescriptions and lab reports there are mostly on paper and get lost.
The patient photographs them, a person checks what was read, and the entries go on one timeline. A doctor can see the record
only when the patient allows it, and every view is recorded.

The idea in one line: **AI reads, a person checks, rules look for danger, the doctor decides, and the patient controls access.**

It is a working prototype with made-up data. It gives no diagnosis and no dosing advice. Live today: https://swasthyoid.vercel.app

## 2. Who uses it

| Person | Device | What they need |
|---|---|---|
| **Patient** (most important) | Cheap Android phone, about 360 to 390 px wide, often in sunlight | May read slowly or be older. Wants: my papers in one place, who can see them, what to do next |
| **Caregiver** | Phone | Looks after a family member's record, only as far as the patient allowed |
| **Doctor** | Desktop or phone, very little time | Understand a patient in one minute; see dangers first; see the source of each fact |
| **Health worker** ("verifier") | Phone or tablet, patient sitting beside them | Upload papers, check them, measure blood pressure, ask symptoms |
| **Clinical reviewer** | Desktop | Write and approve safety rules |
| **Admin** | Desktop | Approve staff and doctors, read the audit log |

Bangla is the main language. English is a switch. Design in Bangla first.

## 3. The owner's choices for the new design

- **Feeling: friendly and simple.** Rounded shapes, large icons, simple hand-drawn style illustrations, plain words. A person who
  reads little should know what to tap. Friendly must not become childish: this is someone's health.
- **Colour: propose three directions.** The owner picks one by eye.
- **Scope: the whole site.** Look, menus and page layout may all change. What a page can do may not disappear.
- **Not decided yet, so show it in your proposals:** whether light or dark is the default. Today it is dark. Design both.
- **Name and logo:** the name SwasthyoID stays. Today's mark is a plain line icon, a heart with a pulse. You may propose a better one.

## 4. What is wrong today (measured on a 375 x 812 phone)

1. **The top of every page is wasted.** Logo, search, language, theme and sign-out take three rows, then a red bar. The page title
   starts 223 px down, over a quarter of the screen.
2. **"More" is a dump.** 15 cards that look the same, almost 4 screens long. The "Primary health care" page repeats 7 of them.
3. **The timeline hides the timeline.** Title, search, sort and three rows of filters come first. The first entry starts about
   700 px down.
4. **Home says little.** One big card with an ID number, then counters. Nothing shows the patient's own health story.
5. **Everything has the same weight.** Same dark card, same border, same size. The one important thing does not stand out.
6. **"Consent" does seven jobs on one page:** enter a doctor's code, doctors with access, waiting requests, caregivers, an AI setting, access
   history, old consents.
7. **Checking a document is one very long form** (about 3,400 px), hard for the person it matters most to.
8. **The doctor's summary is flat.** Three equal columns, dates that break over two lines, and no sign on the summary that a safety
   alert is waiting in another tab.

Solve these. Do not only repaint them.

## 5. Rules you may not break

**Safety and honesty**
- The emergency link **"জরুরি সাহায্য · ৯৯৯"** (calls 999) is visible on every patient page without scrolling. It may be smaller, never hidden
  in a menu.
- Every medical entry says who checked it (section 6). Never drop or shorten this so the meaning is lost.
- Never invent health advice, normal ranges, "good/bad" colours for readings, risk scores or health tips. A graph shows values only.
- Medicine names, doses and results are shown exactly as written. Never cut them with "...".
- An alert says it is not a diagnosis. An empty alert list never says "safe" and never shows a green tick.
- Texts marked `[রিভিউয়ার-অনুমোদন বাকি]` (waiting for the clinical reviewer) keep that mark.
- Stopping access, rejecting a document and signing out ask for confirmation.
- The notice that this is a prototype with made-up data stays on the landing page.

**Reading and access**
- Text contrast at least 4.5:1, in light and dark. Touch targets at least 44 x 44 px.
- Colour is never the only sign: always an icon or a word too.
- Patient text is at least 18 px. Every icon in a menu has a word.
- Visible keyboard focus. Motion is small and stops when the device asks for less motion.
- Works from 320 px wide with no sideways scrolling, and with text enlarged to 200%.

**Bangla**
- Line height about 1.7 for text and 1.35 for headings, so vowel signs are not cut. No letter-spacing, no fake bold, no ALL CAPS look.
- Numbers are Bangla digits (২৪ ডিসেম্বর). Exception: the Health ID, phone codes and lab values stay as they are written.
- Use a free font with a real Bengali set. Today: Hind Siliguri with Atkinson Hyperlegible for Latin. You may propose another.
- Check with real words: প্রেসক্রিপশন, যাচাই অপেক্ষমাণ, স্বাস্থ্যকর্মী, কন্ট্রাইন্ডিকেটেড, জরুরি প্রবেশ পর্যালোচনা.

**Images**
- No red cross emblem (it is legally protected), no government or hospital logos, no photos of real patients.
- Everything is stored in the app itself. No outside fonts, images, scripts or trackers.

## 6. Colours that already have a meaning

These meanings stay. The shades may change. **The brand colour must not look like any of them.**

| Meaning | Today (light / dark) | Label in the app |
|---|---|---|
| Checked by a health worker | green `#047857` / `#6ee7b7` | যাচাইকারী মিলিয়েছেন |
| Checked by the patient | neutral, person icon | রোগী নিজে মিলিয়েছেন |
| Patient's own word, not checked | purple `#6b21a8` / `#d8b4fe`, dashed line | রোগীর নিজের দেওয়া · যাচাই হয়নি |
| Measured by a health worker, not checked against paper | today the same purple style | স্বাস্থ্যকর্মী মেপেছেন · যাচাই হয়নি |
| Waiting, or read with low confidence | amber `#92400e` / `#fcd34d` | যাচাই বাকি |
| Danger, serious alert, delete | red `#b91c1c` / `#fca5a5` | গুরুতর |
| Emergency | strong red `#b42318` in both | জরুরি সাহায্য · ৯৯৯ |

Today's brand: teal `#0e7490` for patients, blue `#1e40af` for staff. You may use one brand colour for all, but a doctor must
still see at once that this is the staff side.

## 7. Pages

### Public
- **Landing**: headline "আপনার প্রেসক্রিপশন আর রিপোর্ট, এক জায়গায়, আপনার নিয়ন্ত্রণে"; create account; "আপনি কি ডাক্তার?"; how it works in three steps
  (photo, a person checks, you allow); what patients can do; privacy; for doctors; prototype notice; staff sign-in in the footer.
- **Sign in / create account**: patients use mobile number and password. Staff use mobile number and a one-time code. Doctors and
  health workers can apply. Forgotten password.

### Patient (phone first; also good on desktop)
Bottom bar today: হোম, টাইমলাইন, নথি তুলুন, সম্মতি, আরও. You may change it, with five items at most.

| Page | Must contain |
|---|---|
| Home | Name; Health ID with copy; what needs attention (new notices, papers to check, waiting requests); add a paper; way to daily care |
| Timeline | Entries by month, newest first; search; sort; filter by type; "waiting" entries on top; correction history; link to the paper |
| Add a paper | Type (prescription, lab report, discharge, other); up to 10 photos or a PDF; photo tips; bad-photo warning with retake; own papers with status |
| Check a paper | The photo always reachable beside the fields; zoom; each field; low-confidence fields marked; each number of a medicine ticked as "same on the paper"; confirm; reject; ask the AI to read again |
| Medical records | All papers with status; filter by type |
| Health summary | Allergies, medicines, labs, home readings, vaccinations, follow-ups, the note for the doctor; print or PDF; add follow-up to the phone's calendar |
| Consent | The seven jobs in section 4. The most important: "who can see my record now" and "stop access" |
| Doctor's request (after QR) | Who asks, what they want to see, for how long (24 hours now; the server sets it, so show the real time); allow or refuse |
| Home readings | Blood pressure or glucose; when measured; correct a mistake with a reason |
| Changes over time | One graph per reading or lab test, each with a table; no good/bad judgement |
| Vaccinations | Name, date (day, month or only a year), dose, place; correct with a reason |
| What I want to tell the doctor | One text, up to 2,000 letters |
| Check my record | List of gaps: papers waiting, repeats, missing units |
| Know your medicine | Search by name; what it contains; what it is generally used for; "not advice" warning |
| Reminders | Suggested, on, paused; taken / skipped / later. The app does not send messages yet and says so |
| Feeling unwell? | Describe or choose symptoms; a suggestion of where to go; danger signs jump to the emergency card |
| Emergency card | Call 999, one very large button |
| Daily care | Today a hub page of links to the pages above. You may merge it into Home or More |
| Notifications | Consent requests, security notices, caregivers; mark as read |
| People I care for | Patients who gave me access; ask for access; then their timeline, papers and upload |
| Profile and account | Name, birth date, sex; password, mobile number, email; signed-in devices; sign out everywhere; download my data |

### Doctor
- **Find patient**: Health ID; what to see (timeline, papers, safety information); by QR on this screen or by a code; patients open now.
- **Patient record**, with a bar that always shows the Health ID, what is allowed and the time left. Tabs: summary, timeline, changes over
  time, search, safety alerts, vital limits. Every fact in the summary has a source link `[১]`. The patient's own note and own readings are
  clearly separate from checked facts.
- **Safety alerts**: severity (কন্ট্রাইন্ডিকেটেড, গুরুতর, মাঝারি, সামান্য), the reason, the source papers, accept, or override with a written reason; also which
  checks could not run.
- **My registration** (BMDC number and certificate photo) and **My account**.

### Health worker
Start a session with the patient's code (30 minutes now, set by the server; time left always shown), upload papers, queue of papers to check, record vitals,
symptom check, account.

### Reviewer and admin
Reviewer: safety rules with versions, draft, approve (never one's own draft). Admin: doctor approvals, staff accounts, medicine catalog
import, audit log with filters and CSV, worker status. Dense tables are fine here. Calm and exact matters more than friendly.

### Built but switched off
These wait for the clinical reviewer or a lawyer. Design them last, in the same system: first-aid cards, the patient's emergency profile
(what an emergency doctor may see), the doctor's emergency access with a written reason, and the reviewer's check of each such access.

## 8. States every page needs

Loading (skeleton), empty (says what to do next), error with "try again", no internet, saved, not allowed, consent ended while the page
is open, and about to be signed out after a long pause.
Paper status: আপলোড হয়েছে, পড়া হচ্ছে, যাচাই বাকি, পড়া যায়নি, যাচাই হয়েছে, বাতিল.
Consent status: active, waiting, ended, stopped, refused, suspended.

## 9. What to deliver, in this order

**Step 1 is done (24 December 2026).** The three directions are in `design-brief/step-1/` (`src/a.mjs`, `src/b.mjs`, `src/c.mjs`; colours for
light and dark are at the top of each file, the shared status colours in `src/lib.mjs`). Build all screens with
`node design-brief/step-1/build.mjs`, then open `preview.html`. The owner's choice: **ক · নদী ও মাটি**, 24 December
2026, with light as the theme everyone starts with. It is built in `web/` on the branch `river-design`; see `docs/DECISIONS.md`.

| | Name | Brand (light / dark) | Fonts | What you recognise it by |
|---|---|---|---|---|
| ক | নদী ও মাটি | navy `#1D3557` / `#A9C4E6`, sand | Baloo Da 2, Hind Siliguri | The timeline is a river; an unchecked paper is a paper boat; consent is a bridge |
| খ | আলো ও ছায়া | cocoa `#4A332B` / `#E0D3C8` | Tiro Bangla, Hind Siliguri | A journal with a margin line and large numerals; consent is an open door with light |
| গ | আকাশ ও পাতা | sky blue `#075A94` / `#0F5F99` | Anek Bangla | Direction signs: solid colour, large pictograms, square corners |

Settled while drawing them, and valid for every direction:
- No indigo (in dark mode it looks like purple, "patient's own word"), no terracotta (amber, "waiting"), no teal (green, "checked").
- The top bar has only the name and the 999 link. Language, theme and sign out move to "আরও".
- The consent heading is "আপনার রেকর্ড কে দেখতে পারেন". Do not write "is looking now": the app knows who may look, not who is looking.
- "Stop access" is one tap away, and the confirmation stays.
- Recommended default: light, with dark as a full second design. The owner has not confirmed it.
- Still to do for the chosen one: 320 px. The top bar, the drawings and the large time are drawn for 375 px and must shrink there.

What step 1 asked for. For each: a short name, the idea in two sentences, the palette with hex values, the fonts, and
these four screens in Bangla, in light and dark:
   1. Patient home, 375 px
   2. Patient timeline with one entry of each kind of check, 375 px
   3. Consent: who can see my record now, 375 px
   4. Doctor's summary with one serious alert waiting, 1280 px

Say which one you recommend and why. Then wait for the owner.

**Step 2. The system for the chosen direction.** Colour tokens for light and dark with contrast values, type scale, spacing, corner radius,
shadows, icon style, illustration style, and these components with all their states: button, input, select, checkbox, card, list row,
badge (each kind in section 6), notice, tabs, filter, bottom bar, side menu, top bar, emergency link, dialog, skeleton, empty state, table,
graph, photo viewer.

**Step 3. All pages in section 7**, phone first, then 1280 px. For every page say what moved and why.

**Step 4. Handoff.** One table of tokens as CSS variables, and a table "old page to new page" that shows that nothing was lost.

## 10. Example data to use

Only these made-up names. Never real medicines or people.
- Patient: সিনথেটিক রোগী, Health ID SID-4827190356
- Doctor: ডা. সিনথেটিক চিকিৎসক, access ends in 23:59:57
- Medicine: SYNTH-DRUG-001 500 mg, 1+0+1, 23 November 2026, checked by the patient
- Lab: SYNTH-TEST-A 5.9 mg/dL, 1 November 2026, checked by a health worker
- Own reading: 130/85 mmHg, at home, not checked
- Allergy: SYNTH-ALLERGEN-01
- Waiting: Prescription, 23 December 2026, যাচাই বাকি

## 11. Ask before you start

If something here is unclear or two rules conflict, ask the owner up to five short questions first, in simple Bangla.
