# Prescription reading: from fixed fields to dynamic items — audit and plan

Status: APPROVED by the owner (2026-12-17, DECISIONS Q5a). Owner request of 2026-12-17: no fixed-field extraction; the AI reads the whole document and
returns only what is on it, as dynamic items with a status, plus a plain summary; the patient verifies; verified data feeds
the existing features. Core rule unchanged: **AI reads → human verifies → rules check → doctor decides → every access is
consented and audited.**

The owner decided R1–R6 as proposed (section 3, DECISIONS Q5a). Step 0 (observability) is done (PR 32).

## 1. Audit: how it works today

### M2 — capture and extraction (`capture/`, `workers/extract.py`)

- `extraction.SCHEMAS` is a **fixed field list per document type** (`SCHEMA_VERSION = "1"`). Prescription: date,
  prescriber name and registration, facility, diagnosis text, advice text, follow-up date, allergy text, printed patient
  name, and `medications[]` rows of `name_as_written, strength, form, dose_instruction, duration`.
- Every field is stored as a cell `{value, raw, confidence, manual_entry, source}`; a field the engine did not read is an
  empty cell (`manual_entry: true`). The whole object is sealed (`extraction_crypto`) in `extractions.fields`.
- The OCR adapter (PaddleOCR, English, printed) runs first. `_cloud_ai` then sends **only fields below the review
  threshold and empty lists** to the cloud AI, if the patient opted in (`patients.cloud_ai_opt_in`), after writing the
  `cloud_ai.send` audit entry.
- Cloud AI providers (`capture/cloud_ai.py`; since 2026-12-24 as DECISIONS Q5b says): OpenRouter, then Groq, then Gemini, whichever key is set. All are asked to
  fill the fixed schema. An answer is checked like an OCR reading and never replaces an accepted value.
- Since PR 32 each outcome logs one line: `cloud_ai: code=skipped|failed|answered ...` (ids and counts only).

**Why it fails on real prescriptions:** the page and the schema rarely match (chief complaint, O/E, investigations, advice
lists, SOS/continue instructions have no field), and the AI is asked to fit the page into the boxes.

### M3 — human verification (`verification/review.py`, `api/documents.py`, `web/src/pages/patient/Document.tsx`)

- `review.clean()` accepts **only the schema's fields** (`unknown_field` otherwise); each save is a new sealed
  `document_reviews` version. Confirm needs the document's own date (`DATE_FIELD`) and the reviewer's own latest check.
- `events_for()` is the single mapping from a confirmed check to `document_verified` events, written in one transaction
  with the correction record (`verifications`) and the M6 safety job (`checks.enqueue`):

| Event | Payload (as written, nothing inferred) | Read by |
|---|---|---|
| `prescription` | prescriber name, registration, facility, advice text | timeline, doctor view, summary |
| `medication` (one per row) | name_as_written, strength, form, dose_instruction, duration | reminders (M8), safety (M6), summary, timeline |
| `follow_up` | follow_up_date | reminders, health summary |
| `allergy` | allergy_text | safety (M6), emergency profile (M10) |
| `lab_result` (one per row) | test_name, result, unit, reference_range | timeline, summary |

- The written diagnosis and the printed patient name **never** become events (D7 Q4).
- The review page renders whatever keys the extraction holds, as text inputs with a low-confidence flag.

### M4 and consumers

- Events are append-only; a correction supersedes. Only `document_verified` and `patient_reported` events reach a
  timeline (`events_provenance.TIMELINE_STATUSES`).
- Reminders (`reminders/service.py`) propose only from verified `medication`/`follow_up` events and repeat their words; no
  time or dose is inferred (REVIEWER-PENDING).
- Safety (`safety/checks.py`) reads verified `medication` and `allergy` events.
- The doctor summary (`summary/`) is deterministic and cites events (FRD invariant 3).

**Conclusion:** every downstream feature depends only on the **event payloads above**, not on the extraction schema. So the
reading can become dynamic as long as the confirm step still produces those events. That is the boundary this plan keeps.

## 2. Target design

### 2.1 The reading (new, M2)

One AI call on the whole document (all pages, up to the provider's limit) returns a **reading**:

```json
{
  "summary": {"bn": "...", "en": "..."},
  "items": [
    {"category": "medication", "label": "Cap. Sergel 20",
     "original_text": "Cap. Sergel 20, ০১ মাস / ১+০+১, খাওয়ার ৩০মি. আগে", "normalized": null,
     "status": "present", "source": {"page": 1, "box": null},
     "attributes": {
       "dose": {"original_text": "১+০+১", "normalized": "1+0+1", "status": "present"},
       "frequency": {"original_text": null, "normalized": null, "status": "not_mentioned"},
       "duration": {"original_text": "০১ মাস", "normalized": "1 month", "status": "present"},
       "route": {"original_text": null, "normalized": null, "status": "not_mentioned"},
       "timing": {"original_text": "খাওয়ার ৩০মি. আগে", "normalized": null, "status": "present"},
       "food_instruction": {"original_text": null, "normalized": null, "status": "not_mentioned"},
       "special_instruction": {"original_text": null, "normalized": null, "status": "not_mentioned"}}},
    {"category": "allergy", "label": "Allergy", "original_text": "Allergic to Penicilline", "status": "present", "...": "..."}
  ]
}
```

- **Only what is on the page becomes an item.** No item is created empty. The status `not_mentioned` exists only for the
  attributes of an item that does exist (a medicine with no written duration), never as a pre-made box.
- Item status: `present`, `illegible`, `ambiguous`, `conflicting` (an item can be written but unreadable). Attribute status
  adds `not_mentioned` and `not_applicable`.
- `original_text` is always kept; `normalized` is filled only when the conversion is mechanical (Bangla digits, a date
  format) and is otherwise null.
- `source.page` is required; `source.box` is optional and treated as approximate (free vision models give unreliable
  boxes). The review page always shows the page; it highlights only when a box is present.
- **Categories are open.** A small registry (`capture/reading_categories.py`, data only) lists the known ones (symptom,
  diagnosis, medication, investigation, advice, follow_up, allergy, doctor, facility, date, other) with their label and
  their legacy mapping (2.4). An unknown category is stored and shown as written, under "other". Adding a category is a
  registry entry, not an architecture change.

### 2.2 Checks before anything is stored (deterministic code, no LLM)

A versioned validator (`reading/1`) refuses or strips:

- malformed JSON, an unknown status, an item without `original_text` and `source.page`;
- a `normalized` value whose digits or date do not appear in its `original_text` (**false inference**);
- an attribute marked `present` with no `original_text`;
- summary sentences that name a medicine, number or date not present in the items (same idea as the FRD 8.4 validator);
  a summary that fails is dropped, the items are kept.

The reading is stored sealed, append-only, with provider, model, prompt version and validator version
(`document_readings`, new table). The OCR path and its fixed fields stay as they are for patients who did not opt in.

### 2.3 Patient review (M3)

- Left: the original page(s). Right: the summary (labelled "AI's reading of the paper, not checked") and the item list,
  grouped by category, each with its status chip and a "show on page" link.
- The patient can edit, delete or add an item and its attributes. Each save is a new sealed review version, as today.
- Confirm is enabled only when every item has been looked at (FRD M3 rule, per item instead of per field) and the
  document date is present (existing rule).
- Before confirm, **nothing** from the reading reaches the timeline, reminders, safety checks or the doctor.

### 2.4 Legacy integration at confirm (unchanged consumers)

A deterministic mapper turns the verified items into the existing check shape, then the **existing** `events_for()` and
confirm transaction run unchanged:

| Verified item | Becomes |
|---|---|
| `medication` | a `medications[]` row: `name_as_written` = label, `dose_instruction` / `duration` = the attributes' original text, others as written; a `not_mentioned` attribute stays empty. No reminder time is ever inferred. |
| `allergy` | `allergy_text` (all allergy items joined as written) |
| `follow_up` with a mechanical date | `follow_up_date`; otherwise its text goes into `advice_text` and no `follow_up` event is written |
| `advice` | `advice_text` |
| `doctor`, `facility`, `date` | prescriber name / registration, facility, prescription date |
| `diagnosis`, `symptom`, `investigation`, other | kept in the verified reading only; **no event** (D7 Q4 stands unless the owner changes it) |

The full verified reading is stored with the verification so the document view can show it.

## 3. Owner decisions needed first (conflicts with the FRD)

| # | Conflict | Proposal |
|---|---|---|
| R1 | FRD invariant 10 and 8.1.3: "no automatic fallback from one model to another". PR 31 added an OpenRouter `models` fallback list, and `cloud_ai` picks a provider by which key is set. | Either amend the invariant for the opt-in cloud reading (demo, synthetic data), or remove the fallback list and name one provider and model. |
| R2 | Invariant 10: models are chosen by the owner. The current model ids were picked by the developer from the free lists. | Owner approves the provider and model ids in DECISIONS.md Q5. |
| R3 | FRD M2/8.2: the vision adapter reads **low-confidence regions only** and fills fields. | Amend: for an opted-in patient, the vision adapter reads the whole document and returns a reading (2.1). |
| R4 | Invariant 3: summaries come from timeline events only. | The reading's summary is a review aid on unverified data: shown only to the patient on the review page, never to a doctor or in M5. M5 stays deterministic. |
| R5 | D7 Q4: the written diagnosis stays with the document. | Keep: diagnosis and symptom items are verified and stored, but are not events. |
| R6 | Testing with "real prescriptions" vs invariant 9 (synthetic data only) and free-tier data use. | Synthetic and public specimen prescriptions only (see 5); real ones only after a paid, no-training provider and the M2 privacy controls. |

## 4. Implementation steps (one PR each, existing behaviour kept)

| Step | Scope | Boundary | Done when |
|---|---|---|---|
| 0 | Cloud-AI outcome logs | M2 | **Done (PR 32).** |
| 1 | FRD and DECISIONS amendments for R1–R6 | docs | **Done**: FRD invariants 3 and 10, M2, 8.1, 8.2; DECISIONS Q5a. |
| 2 | Reading contract, validator, category registry, `document_readings` table | M2 (backend only) | Validator tests: false inference refused, missing attributes kept as `not_mentioned`, unknown category kept. |
| 3 | Whole-document reading call (prompt + provider), worker path for opted-in patients; OCR path unchanged otherwise | M2 | Fake-provider tests; a provider failure leaves the document in review with no items and the existing "could not read" notice. |
| 4 | Review API: read the reading, save item edits as review versions, confirm through the mapper into the existing `events_for` | M3 | Tests: reminders, safety job, allergy in the emergency profile and the timeline behave exactly as with a field check; no event before confirm; repeat confirm writes nothing. |
| 5 | Review page: image left, summary and dynamic items right, edit / delete / add, status chips, "show on page", bn/en copy, mock | M3 UI | vitest; the old field page still works for OCR-only documents. |
| 6 | Evaluation set and script | tests/evaluation | Per format: item precision and recall, missing-status accuracy, false-inference count, summary validator pass rate; run by the owner with a key, never in CI. |
| 7 | Deploy, owner walkthrough on the Space | ops | Owner sign-off. |

## 5. Testing

- Unit and API tests with fake providers (CI): the validator, the mapper, the review flow, and that legacy consumers are
  unchanged.
- Evaluation (owner-run, needs a provider key): a synthetic set in many formats — medicines only, symptoms and diagnosis,
  dose without duration, SOS / continue / চলবে / প্রয়োজনমতো, Bangla, English, mixed, handwritten-style fonts, missing
  sections — each with its expected items and statuses. Scored on extraction accuracy, missing-information handling,
  false inference (any value not on the page) and the verification workflow, not on whether the API answered.

## 6. Risks

- Free tiers: daily limits and busy models (429); a reading can fail and the patient types instead.
- Vision models invent text; the validator catches only what is mechanically checkable, so the patient's check is the
  real safeguard.
- Free tiers may keep or train on what is sent: synthetic documents only until R6 is resolved.

## 7. Phase 2: the 4-layer model and the verification screen (owner spec, 2026-12-17)

The owner's spec asks for Original → Summary → Dynamic items → Evidence & verification for every document type, the
safety rules below, and a full verification screen. Audit of `main` at 160a7bb first, then what changes.

### 7.1 Audit: what already exists for each layer

| Layer | Owner's name | Already in the schema (`capture/schema.sql`) | Gap |
|---|---|---|---|
| Original | `documents` | `documents` + `document_images`: immutable (guard trigger allows only status moves; images never change) | none |
| Summary + AI versions | `document_readings` | `document_readings`: append-only versions, sealed with `EXTRACTION_KEY`, provider, model, prompt and validator version | the review page does not show the version |
| Dynamic items + evidence | `document_items` | items live inside each sealed reading (`items[]` with `original_text`, `normalized`, `status`, `source.page`, `source.box`, attributes) | none in storage |
| Patient review + history | `document_verifications` | `document_reviews` (every saved check, append-only, versioned, sealed, `reading` column holds the checked items) and `verifications` (one row per confirm: who, when, corrections before/after sealed, the event ids) | on the reading path `corrections` are counted against the OCR fields, not against the AI's items |

Safety rules against the code:

| Rule | Today | Change |
|---|---|---|
| 1 Patient check ≠ doctor approval | timeline says "Checked by the patient" (`prov.patient`); the review page does not say it | say it on the review page, the confirm footer and the verified view |
| 2 Never infer | prompt + `reading.validate` (`false_inference` strips extra numbers, `not_mentioned` kept) | none |
| 3 Separate uncertainty states | statuses exist; page shows them only in a select box | a badge and icon per status; `not_mentioned` shown as "Not mentioned", never as "No"; no negative allergy text exists anywhere (`sum.none` = "Nothing recorded") |
| 4 Immutable history | all four tables append-only (triggers) | record item-level corrections (AI item → patient item) on confirm |
| 5 No unverified data in records | events only in `review.confirm`; readings and reviews never become events before it | none |
| 6 Reminders need schedule text | `reminders.generate_proposals` proposes a medication reminder from the name alone (the patient still sets the time) | propose only when written dose/frequency or duration text exists |

### 7.2 Rulings (no new tables)

- **R7 — no `document_items` or `document_verifications` table.** The four layers map onto the existing tables above. A
  separate item table would hold clinical text outside the sealed (encrypted) columns, or duplicate the sealed copy, and
  every consumer already reads events, not items. Cost if wrong: if per-item SQL queries are needed later, add an index
  table then (no data loss: every version is kept).
- **R8 — corrections on the reading path** are item-level: `{path: "items[<id>]…", before, after}` for every changed,
  added or deleted item and attribute, sealed in `verifications.corrections`.
- **R9 — reminder guard (rule 6), REVIEWER-PENDING.** A medication reminder is proposed only when the confirmed row has
  written `dose_instruction` or `duration` text. Stricter than today (fail closed); follow-up reminders unchanged. The
  clinical reviewer decides later what "enough schedule" means.
- **R10 — the extraction view says why there is no reading**: `cloud_ai: {opted_in, available}`; the page shows "AI
  reading is off, turn it on on the consent page" or "the AI could not read this".
- **R11 — no server-side drafts.** Undo works on the page; the history is the AI version, every saved check and the
  confirm record. Each item shows what the AI read when the patient changed it.
- **R12 — title** is the document type and date (`Prescription · 12 Nov 2026`); the spec's "#001" numbering is not
  stored anywhere and is not added.

### 7.3 Steps

1. Backend (one PR): R8, R9, R10, tests for each (corrections recorded, name-only medicine gives no reminder, flags).
2. Frontend (one PR): the verification screen — header (date · doctor · facility from the items, labelled unchecked),
   document viewer (page n of N, zoom, rotate, highlight of the page or box of the selected item), summary card with
   version and "not a diagnosis", compact item cards with category tags and status badges, medication attribute rows,
   "original text" and "view on image", Edit / Delete / Add, Undo, "checked" per item, filter (All, Medicines, Needs
   review) and search, sticky action bar, states (loading, empty, AI off, AI failed, verified read-only), bn/en, axe.
3. Report: migrations (none beyond `ADD COLUMN IF NOT EXISTS` already shipped), test and regression results.

### 7.4 One document date (live test, 2026-12-17)

On the DD Form 1289 specimen the AI listed three dates (form edition, prescription, expiry) and the mapper took the first.
Now: the prompt (`reading-prompt/2`) keeps any date other than the document's own in `other`; the mapper uses the date only
when exactly one date item is left, and the page warns and keeps confirm off until then. The same test found that a date
with no normalisation (or one the patient retyped) was never read from its text; fixed. "23 JAN 99" is not normalised to
1999-01-23 (the validator strips that as an inference: century and month name), so the patient writes 23/01/1999.

### 7.5 Supplied quantity is not a dose (live test, 2026-12-18)

On the same specimen the amounts to supply ("15 ml", "120 ml") were read as doses, so the timeline showed them as how to
take the medicine and reminders were proposed with them, while the written Sig was 5 ml. Now every medicine also has a
`quantity` attribute (`reading-prompt/3`): shown on the card and kept in the verified reading, never mapped to an event, so
it reaches neither the timeline nor a reminder. The prompt puts an amount that could be either in `quantity`, as ambiguous.
The model still decides which is which, so the patient's check remains necessary; records confirmed earlier do not change.
The page now waits up to 11 minutes for a reading (it stopped after 2; the server gives up after 10).

### 7.6 Durations and past medicines (live test, 2026-12-18)

On a printed Bangla sample (names, phone and QR masked) the durations ("০১ মাস") came back in the new `quantity` field, so
"how long" was empty, and the medicines under "Drug History" were listed as prescribed ones. Now `reading-prompt/4` says a
length of time is always `duration`, and a medicine listed only as past use is `other` (shown in the reading, not mapped to
an event). Code also marks an AI quantity such as "7 days" as ambiguous, so the card shows "Unclear"; it never moves the
text, and the patient's own status stands. Not solved by this: the model read "০৭ দিন" as "০৯ দিন" and garbled the Bangla
advice lines. Only the patient's check catches those; comparing other models is later work.

### 7.7 Each number of a medicine is matched on its own (model comparison, 2026-12-18)

On one printed Bangla page, read several times with OpenRouter's free vision models, the model that answers live got about
half of the numbers in dose, frequency and duration wrong. The models that read them better were nearly always busy or
unavailable, so the model list is unchanged. A misread digit looks right, and one tick per medicine let it pass. Now each
of dose, quantity, "how often" and "how long" that is written with a digit has its own "Same on the paper" tick; the
medicine can be ticked, and the page confirmed, only after all of them. Changing a number takes its tick back. This is a
page rule only: the server does not know about the ticks, and the app never judges whether a dose is right. Not covered: a
number in the medicine's name (its strength) or in the food or special instruction, and a number written as a word; the
medicine's own tick still covers those.

### 7.8 Asking for another AI reading (live test, 2026-12-18)

Twice in a row the free provider answered 503 and the page fell back to the fixed fields, as designed, but the only way to
try again was a new upload. Now the page shows "Read again with AI" under that notice when the server says it may
(`cloud_ai.can_reread`; rules in DECISIONS Q5a). Each try runs the OCR again and uses one of the document's 5 lifetime
executions, so there are at most 4 after the first. What was typed in the form but not saved is lost; the page says so.
Nothing retries by itself: a provider that is down for hours would only use up the budget.

### 7.9 One text instead of the cards (owner, 2026-12-25)

DECISIONS Q5c replaces the cards of 7 and the form with one editable text. The ticks of 7.7 moved to the last step before the
history: each medicine, and each of its lines with a number, is matched on its own. "Read again with AI" (7.8) became
"Reprocess" and no longer needs the opt-in.

### 7.10 Letterhead, medicine cards and near names (owner, 2026-12-25)

DECISIONS Q5d. Sorting is `structuring/3` (2, until 2026-12-29) with `capture/letterhead.py`; the reading item category `unread` holds what nobody could
read. The set in `tests/evaluation/rx_samples.py` has five made-up letterhead papers more (57 images).
