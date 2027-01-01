// Shapes of /api/v1 (docs/FRD.md v4 section 7). "BUILT" = the FastAPI route exists today (swasthyoid/api/); "APPROVED" = an owner-approved contract not built yet; "FRD" = specified,
// not built (mocked from the FRD); "GAP" = needed by the UI but not in the FRD (mocked, owner to decide). Field names follow the
// backend exactly. Only in-scope modules: M1-M8, M10, M13.

/** Every error: `{ "code", "message", "details" }`. BUILT. */
export interface ApiErrorBody {
  code: string;
  message: string;
  details: Record<string, unknown>;
}

// ---- M1 identity

export interface PatientProfile {
  name: string;
  dob: string; // YYYY-MM-DD
  sex: string;
  language?: "bn" | "en";
}

/** Passwords, for every account (owner decisions 2026-12-15 and 2026-12-25). BUILT. POST /auth/password/login: 401 `invalid_password` (also when the number
 * has no account), 429 `too_many_passwords`. POST /auth/password/register (201): 409 `phone_registered`, 422 `weak_password`. */
export interface PasswordLoginBody {
  phone: string;
  password: string;
  device_id: string;
  account?: "patient" | "staff"; // one number may hold both; absent: patient
}

export interface SignUpBody extends PasswordLoginBody {
  policy_version: string; // of /privacy and /terms, as ticked (422 `policy_not_accepted` when it is not the current one)
  staff?: { role: "doctor" | "verifier"; name: string }; // with account "staff"
  profile?: PatientProfile;
}

/** POST /auth/password/login, /register, /me/password, /auth/refresh. BUILT. The access token is a JWT with `sub` (the user id) and `role`. */
export interface TokenPair {
  access_token: string;
  refresh_token?: string; // the web gets it as an HttpOnly cookie instead (W2)
}

/** The staff's second step (identity/second_factor.py). Until it is given, the access token carries `second_factor`: "verify" or
 * "enrol", and every other route answers 403 `second_factor_required`. Wrong codes: 403 `invalid_code`, then 429 `too_many_codes`.
 * GET /auth/2fa; POST /auth/2fa/enrol, /confirm {code}, /verify {code}, /disable {current_password}; POST /admin/users/{id}/2fa/reset
 * (204; the admin's own: 403 `own_second_factor`). */
export interface SecondFactorState { missing: "enrol" | "verify" | null; on: boolean; recovery_left: number }
export interface TotpSecret { secret: string; uri: string } // for the authenticator app: base32, and the otpauth:// address of the QR
export interface RecoveryCodes extends TokenPair { recovery_codes: string[] } // shown this once

/** GET /me. APPROVED contract (owner decision 2026-11-15), not built yet: the authenticated patient's own Health ID, profile
 * metadata and cloud-AI opt-in flag, for the Home card. Mocked until the backend implements it. */
export interface Me {
  id: string;
  health_id: string; // SID- + 10 digits
  name: string;
  language: "bn" | "en";
  cloud_ai_opt_in: boolean;
  ai_chat_opt_in: boolean; // questions to the cloud AI (PUT /me/ai-chat): a choice apart from the photos
  dob: string; // YYYY-MM-DD
  sex: string;
  phone_tail: string | null; // the last four digits only (UX-1); null for someone without a number (6.1)
  created_at: string;
  has_password: boolean; // false only for an account from before passwords
  deletion_due_at?: string | null; // the patient asked for the account to be deleted: the day it is done (erasure.py)
  cloud_ai_available?: boolean; // the server has a cloud AI (OpenRouter, Groq or Gemini) set up; only then can cloud_ai_opt_in be turned on
}

/** 6.1, someone without a phone whose record this patient keeps. GET, POST /dependents (201; 409 `too_many_dependents`, `deletion_waiting`);
 * POST /dependents/{id}/handover {current_password} -> the code; POST /auth/password/take-over (no session; 403 `invalid_code`, 409
 * `phone_registered`) -> TokenPair. Their record: every patient route with the header X-SwasthyoID-For. BUILT (api/dependents.py). */
export const RELATIONSHIPS = ["child", "parent", "spouse", "sibling", "other"] as const; // what they are to the guardian
export type Relationship = (typeof RELATIONSHIPS)[number];
export interface Dependent {
  id: string;
  health_id: string;
  name: string;
  dob: string;
  relationship: Relationship; // as the guardian said; nobody checked it
  created_at: string;
  unread: number; // notices in their inbox nobody has read
  deletion_due_at: string | null;
}
export interface NewDependent extends PatientProfile { relationship: Relationship; declared: true }
export interface HandoverCode { code: string; health_id: string; expires_at: string }
export interface TakeOverBody extends PasswordLoginBody { health_id: string; code: string; policy_version: string }

/** GET /me/deletion; POST /me/deletion { current_password } (403 `invalid_password`); POST /me/deletion/cancel (204). BUILT (erasure.py). */
export interface DeletionTerms { days: number } // how long the patient has to take it back
export interface DeletionDue { deletion_due_at: string }

/** POST /me/ask { question, previous, language } (api/ask.py, owner decision 2026-12-26). BUILT. The AI only picks entries and words the
 * sentence; every {event_id, field, value} is what the record holds. `parts` is null when its wording did not pass the server's checks
 * (the entries in `sources` still answer), and for "none" and "advice". 403 ai_chat_off, 429 ai_limit_reached, 503 ai_unavailable. */
export interface AiAnswer {
  kind: "record" | "none" | "advice";
  parts: Array<string | { event_id: string; field: string; value: string }> | null;
  sources: string[];
  left_out: number; // older entries the question was not asked about
}

// ---- appointments (api/appointments.py, owner decision 2026-12-26). BUILT.

export interface Slot { id: string; starts_at: string; ends_at: string }
/** GET /appointments/slots: the doctor's own, from now on. */
export interface OwnSlot extends Slot { taken: boolean }
/** GET /appointments/doctors: verified doctors with a free slot. */
export interface DoctorSlots { doctor_id: string; name: string; slots: Slot[] }
/** GET /appointments for the patient, the latest time first. `lapsed` and `doctor_unavailable` are worked out when read. */
export interface Appointment {
  id: string;
  status: "requested" | "approved" | "declined" | "cancelled_by_patient" | "cancelled_by_doctor" | "lapsed" | "doctor_unavailable";
  starts_at: string;
  ends_at: string;
  reason: string | null;
  doctor_name: string;
}
/** GET /appointments for the doctor: waiting and approved ones, the next first; only what the patient sent. */
export interface DoctorAppointment extends Omit<Appointment, "doctor_name"> { patient_name: string; health_id: string }

// ---- C1 consent (M1 Consent Center)

export type ConsentPurpose = "APPOINTMENT" | "TIMELINE" | "EMERGENCY" | "CLOUD_AI" | "CAREGIVER" | "ASSISTED_CAPTURE";
export type ConsentStatus = "pending" | "active" | "expired" | "revoked" | "declined" | "suspended";

/** An item of GET /consents. BUILT. */
export interface Consent {
  id: string;
  grantee_id: string;
  grantee_role: string;
  purpose: ConsentPurpose;
  allowed_categories: string[]; // TIMELINE: timeline, documents, safety; CAREGIVER: upload_documents, view_documents, view_timeline
  status: ConsentStatus;
  activated_at: string | null;
  expires_at: string | null;
  created_at: string;
  grantee_name: string | null;
  grantee_phone_tail: string | null; // caregivers only
  requested_days: number | null; // caregiver requests
  method?: "otp" | "qr"; // GAP (F6): how a doctor's request is confirmed, so the patient is told the right way to answer
  code?: string | null; // a waiting request's one-time code, for the patient to read out: shown here and nowhere else
  code_expires_at?: string | null;
}

/** An item of GET /me/access-history (newest first). BUILT. */
export interface AccessEntry {
  at: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  purpose: string | null;
  result: "allow" | "deny";
  reason: string | null;
  consent_id: string | null;
  document_id?: string | null; // the document the entry is about, e.g. the one whose photos went to a cloud AI
  actor_name: string | null;
}

// ---- M2 capture

export type DocType = "prescription" | "lab_report" | "discharge_summary" | "other";
export type DocStatus = "uploaded" | "extracting" | "needs_review" | "extraction_failed" | "verified" | "rejected";
export type QualityCode = "image_blurry" | "image_glare" | "image_low_contrast" | "image_skewed" | "image_too_small";

export interface DocImage {
  n: number;
  content_type: string;
  size_bytes: number;
  sha256: string;
  quality_warnings: QualityCode[] | null;
}

/** POST /documents (multipart: doc_type, images[1-10], upload_anyway), GET /documents/{id}, GET /patients/{id}/documents. BUILT. */
export interface DocumentView {
  id: string;
  patient_id: string;
  doc_type: DocType;
  status: DocStatus;
  uploaded_by: string;
  created_at: string;
  images: DocImage[];
}

/** `details` of 422 image_quality_warning. BUILT. `bn` guidance is the approved text from capture/guidance.py. */
export interface QualityWarningDetails {
  pages: Array<{ page: number; reasons: QualityCode[]; guidance: Array<{ code: QualityCode; bn: string }> }>;
}

// ---- M2/M3 extraction and verification

/** One schema field (capture/extraction.py `_field`). BUILT. */
export interface ExtractedField {
  value: string | null;
  raw: string | null;
  confidence: number;
  source: "ocr" | "cloud_ai" | null;
  manual_entry: boolean;
  error?: string;
}

export type FieldRow = Record<string, ExtractedField>;
export type ExtractedFields = Record<string, ExtractedField | FieldRow[]>;

/** GET /documents/{id}/extraction (patient only). BUILT. `extraction` is null before any extraction exists. */
export interface ExtractionResponse {
  document_id: string;
  status: DocStatus;
  threshold: number; // the review threshold (0.85, FRD M3)
  extraction: null | {
    version: number;
    engine: string;
    fields: ExtractedFields;
    raw_text: string;
    raw_text_available: boolean;
    created_at: string;
    printed_name_check: "same_after_normalisation" | "not_the_same" | "not_checked";
  };
  /** The opt-in AI reading of the whole document (DECISIONS Q5a), unverified; null when there is none. */
  reading?: null | { version: number; provider: string; model: string; created_at: string; reading: Reading };
  /** The patient's latest saved check of that reading, if any. */
  reading_review?: null | { items: ReadingItem[] };
  /** Why there may be no reading (R10): the patient's opt-in, whether a provider is configured, and whether
   * /retry-extraction would read this document in review with the AI again. */
  cloud_ai?: { opted_in: boolean; available: boolean; can_reread?: boolean };
  /** What was read (or, once saved, checked), as one text with headings; an unsure place carries [অস্পষ্ট] / [Unclear]. Null
   * before anything was read; empty when nothing could be. DECISIONS Q5c, capture/reading_text.py. */
  text?: null | { bn: string; en: string };
  /** The same in short: only the written words. Sent to the patient alone (R4). */
  summary?: null | { bn: string | null; en: string | null };
  /** An already verified document with exactly the same photos: confirming this one is refused (422 duplicate_document). */
  duplicate_of?: string | null;
}

export type ReadingStatus = "present" | "illegible" | "ambiguous" | "conflicting";
export type AttributeStatus = ReadingStatus | "not_mentioned" | "not_applicable";
/** `second`: only where a second, independent reader read this differently (capture/crosscheck.py): its text, or null when it
 * found nothing there. The patient settles it against the paper; it is never sent back. */
export interface ReadingAttribute { original_text: string | null; normalized: string | null; status: AttributeStatus; second?: string | null }
/** One piece of information the AI found on the paper (capture/reading.py): only what is written, never a pre-made box. */
export interface ReadingItem {
  id: string;
  category: string; // open: unknown categories are kept and shown under "other"
  label: string | null;
  original_text: string;
  normalized: string | null;
  status: ReadingStatus;
  source: { page: number; box: number[] | null };
  attributes: Record<string, ReadingAttribute>;
  second?: string | null;
}
export interface Reading {
  version: string;
  summary: null | { bn: string; en: string };
  items: ReadingItem[];
  dropped: Array<{ index: number; reason: string }>;
  stripped: Array<{ item?: string; path: string; reason: string }>;
  /** The page's text line by line, with the OCR's own certainty about the letters (null: the reader gives none). */
  lines?: Array<{ page: number; text: string; confidence: number | null; box: number[] | null }>;
  /** What became of the second reader, when one was asked. */
  second?: { state: "compared"; differences: number } | { state: "failed"; reason: string };
}

/** PUT /documents/{id}/review then POST /documents/{id}/confirm or /reject. BUILT (B4a): confirm needs a saved check and the
 * document's date (422 review_required, date_required); a field that does not parse is 422 invalid_date or invalid_field. */
export interface ReviewBody {
  /** The page's text as the patient left it. 422 unclear_left (`details.lines`) while something for the record is unsure. */
  text: string;
}
/** The saved check: `fields` is what confirm would write into the history, `reading` the text as items. */
export interface ReviewResponse {
  document_id: string;
  status: DocStatus;
  fields: Record<string, string | null | Array<Record<string, string | null>>>;
  reading?: { items: ReadingItem[] };
}

// ---- M4 timeline

export type Provenance = "document_verified" | "patient_reported";
/** Who checked an entry against the paper (audit C-05); null: nobody, the patient reported it. */
export type CheckedBy = "staff" | "patient" | null;
export type EventType = "visit" | "diagnosis" | "medication" | "lab_result" | "allergy" | "follow_up" | "prescription" | "vital_reading"
  | "admission" | "discharge" | "vaccination" | "symptom" | "own_history";

/** An item of GET /patients/{id}/timeline?from&to&type. BUILT (B4a; C4 mandatory fields, trimmed to what the UI shows). */
export interface TimelineEvent {
  event_id: string;
  event_type: EventType;
  date: string;
  date_precision: "day" | "month" | "year";
  verification_status: Provenance;
  checked_by: CheckedBy;
  source_document_id: string | null;
  recorded_at: string;
  version: number;
  supersedes: string | null; // the event this one corrects
  payload: Record<string, string>;
}

// ---- what the patient writes themself (api/entries.py)

/** POST /vaccinations, POST /vaccinations/{event_id}/correct (`reason` required there): a `vaccination` timeline event, always
 * patient_reported. A day or month that is not known is sent as the first, with the precision saying so. */
export interface VaccinationEntry {
  name_as_written: string;
  dose_label: string | null;
  facility_name: string | null;
  schedule_dose?: string | null; // the `ref` of a VaccineSchedule dose; left out of a correction, the old one stays
  date: string;
  date_precision: "day" | "month" | "year";
  reason?: string;
}
/** POST /symptoms and /own-history (and `/{event_id}/correct`, with a `reason`): timeline events, always patient_reported, in the patient's
 * own words. `severity` is their own number from 0 to 10; its payload reads "6/10". An own history entry has no date of its own: the event's
 * date is the day it was told. */
export type HistoryKind = "allergy" | "condition" | "operation" | "medicine" | "family";
export interface SymptomEntry { symptom_text: string; severity: number | null; date: string; date_precision: "day" | "month" | "year"; reason?: string }
export interface OwnHistoryEntry { history_kind: HistoryKind; history_text: string; since_text: string | null; reason?: string }
/** GET, PUT /me/visit-note: one text for the next doctor; "" and null when there is none. */
export interface VisitNote { text: string; written_at: string | null }
/** POST /me/phone: a new sign-in number, with the current password; answers with the patient's own Me. */
export interface ChangePhoneBody { current_password: string; new_phone: string }

// ---- M13 home vitals (FRD section 7: POST /vitals, GET /vitals, POST /vitals/{id}/correct; BUILT in P6). The app makes the
// reading id: a retry with the same id and data returns the saved result, other data with that id is 409 reading_id_conflict.

export type VitalType = "bp" | "glucose" | "pulse" | "weight";
export type VitalUnit = "mmHg" | "mmol/L" | "mg/dL" | "bpm" | "kg";
export type VitalContext = "home" | "resting" | "fasting" | "post_meal" | "random";

export interface VitalEntry {
  id: string; // made by the app (a UUID), kept across retries of the same reading
  vital_type: VitalType;
  value: string; // "120/80" for BP, "6.2" for glucose; ASCII digits
  unit: VitalUnit;
  context: VitalContext;
  measured_at: string; // ISO
  confirmed?: boolean; // true after the patient confirmed a value the server called implausible (422 confirmation_required)
  reason?: string; // corrections only: required (422 reason_required)
}

/** A saved reading (a `vital_reading` event): always patient_reported, never device-verified. A correction is a new reading
 * that supersedes the original, which stays (409 already_corrected for an original that was corrected already). */
export interface VitalReading extends Omit<VitalEntry, "confirmed" | "reason"> {
  event_id: string;
  verification_status: "patient_reported";
  version: number;
  supersedes: string | null; // the event it replaced
  supersedes_reading_id: string | null;
  correction_reason: string | null;
  recorded_at: string;
  source: VitalSource; // who measured it; either way not verified
}

/** The patient's own entry, or a reading a verifier measured in an assisted session (primary care). */
export type VitalSource = "manual_entry" | "chw_measured";

/** Text a clinical reviewer approved, in both languages, or a REVIEWER-PENDING placeholder until one exists. */
export interface ReviewedText {
  bn: string;
  en: string;
  status: "approved" | "REVIEWER-PENDING";
}

/** The server's evaluation against the reviewer-approved threshold rules (M6 registry). The client never decides this. */
export interface VitalEvaluation {
  level: "within_range" | "flagged" | "critical" | "not_evaluated";
  rule_id: string | null;
  message: ReviewedText | null; // the fired rule version's approved text (flagged and critical)
  // not_evaluated only: no_applicable_threshold, rule_load_error or evaluation_unavailable. Never shown as "safe".
  reason: string | null;
}

export interface VitalSaved {
  reading: VitalReading;
  evaluation: VitalEvaluation;
}

// ---- M7 triage (FRD section 7: POST /triage/sessions, POST /triage/sessions/{id}/answer; shapes PROPOSED)

export interface TriageState {
  session_id: string;
  state: "question" | "emergency" | "suggestion";
  reason?: "red_flag" | "unavailable" | null; // an emergency's cause: a warning sign, or the check itself could not run
  question: { id: string; text: ReviewedText; options: Array<{ id: string; text: ReviewedText }> } | null;
  suggestion: { department: ReviewedText; reason: ReviewedText } | null;
}

// ---- M8 reminders (FRD section 7: GET /reminders, POST /reminders { kind: "medicine" | "task", text, times } for one the patient writes themself (201), PATCH /reminders/{id}, POST /reminders/{id}/log; shapes PROPOSED)

export type ReminderStatus = "proposed" | "active" | "paused" | "ended";
export type ReminderLogAction = "taken" | "skipped" | "snoozed";

export interface Reminder {
  id: string;
  kind: "medicine" | "follow_up" | "test" | "task"; // task: something to do, in the patient's own words
  status: ReminderStatus;
  as_written: string; // repeats the verified prescription, or what the patient typed; never a suggested dose
  times: string[]; // "08:00" in Bangladesh, picked by the patient; PATCH { times } while it is active
  push: boolean; // may its times come to the phones that are turned on (PushView)? PATCH { push }
  source_event_id: string | null; // a document_verified event; null: the patient wrote it themself
  // the patient's own count, in tablets, spoons or puffs: every "taken" lowers `left` by `each`. PATCH { stock } while it is active; null stops
  stock: { left: number; each: number; warn_at: number } | null;
  log: Array<{ action: ReminderLogAction; at: string }>;
}

// ---- reminders on the phone's own screen (api/push.py). GET /push; PUT /push/settings, 409 would_mute { times } without accept_muted;
// POST /push/subscriptions; DELETE /push/subscriptions/{id}; POST /push/test
export interface PushDevice {
  id: string;
  label: string | null; // a family such as "Chrome · Android"
  current: boolean;
  created_at: string;
  last_tried_at: string | null;
  last_success_at: string | null;
  last_result: "sent" | "failed" | "late" | null; // sent: the push service took it, which is not yet a notice on the screen
}
export interface PushView {
  public_key: string | null; // null: this server sends none
  enabled: boolean;
  show_names: boolean;
  quiet_from: string | null; // "22:00" in Bangladesh; both or neither
  quiet_to: string | null;
  devices: PushDevice[];
}

// ---- M10 emergency profile (FRD: PUT /me/emergency-profile. GAP: GET /me/emergency-profile, needed to show the current profile)
// BUILT in B7 (api/emergency.py), only with the server flag EMERGENCY_ACCESS_ENABLED=1 (else 403 emergency_not_enabled).
// The server keeps contacts' phones as Bangladesh mobile numbers (+880...); `available` holds only verified allergies, as
// written: blood group, active medications and conditions stay empty (REVIEWER-PENDING, owner decision 2026-11-17).

export type EmergencyField = "blood_group" | "allergies" | "reported_allergies" | "active_medications" | "conditions" | "emergency_contacts";

export interface EmergencyProfile {
  enabled: boolean;
  fields: EmergencyField[];
  contacts: Array<{ name: string; phone: string }>;
  /** What the card could show, built from verified events only (null: nothing verified for it yet). */
  available: { blood_group: string | null; allergies: string[]; reported_allergies: string[]; active_medications: string[]; conditions: string[] };
}

// ---- F3 doctor portal

export type StaffStatus = "pending" | "verified" | "suspended";

/** GET /me for a staff member (doctor, verifier, clinical_reviewer, admin). APPROVED contract (owner decisions 2026-11-16), not built
 * yet: a doctor needs their own credential status (BMDC) to know whether they may request consent; every staff app shows its
 * own pending or suspended status from it. Mocked. */
export interface StaffMe {
  id: string;
  role: "doctor" | "verifier" | "clinical_reviewer" | "admin";
  name: string;
  status: StaffStatus;
  emergency_enabled: boolean;
  credential: { id: string; type: "BMDC"; number: string; status: StaffStatus; has_document: boolean } | null;
}

/** POST /consents/requests { health_id, categories } and POST /consents/requests/{id}/confirm { code }. BUILT; `patient_id` and the
 * echoed `health_id` in both responses are an APPROVED addition (owner decision 2026-11-16), not built yet, so the doctor can open
 * the record. Mocked with both. */
export interface DoctorConsent {
  id: string;
  purpose: "TIMELINE";
  allowed_categories: Array<"timeline" | "documents" | "safety">;
  status: "pending" | "active" | "expired" | "revoked" | "declined" | "suspended";
  activated_at: string | null;
  expires_at: string | null;
  created_at: string;
  patient_id: string; // APPROVED, not built
  health_id: string; // APPROVED, not built
}

/** One sentence of a summary, with the events it cites (invariant 3) and each value it states (`facts`, P3 correction 2).
 * The text is values as written: shown with their own digits (owner decision 2026-11-17). */
export interface Cited {
  text: string;
  citations: string[];
  checked_by: CheckedBy; // of several cited events, the weakest check
  facts: Array<{ event_id: string; field: string; value: string }>;
}

export type SummarySectionId = "medications_recorded" | "allergies" | "diagnoses" | "labs" | "visits" | "follow_ups";

/** GET /patients/{id}/summary. FRD (M5), BUILT in P3 (api/summary.py): a doctor under a consent covering `timeline`.
 * `mode: template` when no LLM adapter is configured or its text failed the validator (`fallback_reason`, a code). Diagnoses
 * are never recorded (D2): that section has `note: "not_recorded"`. Medications are "recorded", never "active" (D3). */
export interface Summary {
  mode: "llm" | "template";
  generated_at: string;
  model_id: string | null;
  fallback_reason: string | null;
  sections: Array<{ id: SummarySectionId; note: "not_recorded" | null; sentences: Cited[]; truncated: number }>;
  // what the patient measured or told: a separate section, never verified. `kind`: of an own history entry only
  patient_reported: Array<Cited & { event_type: EventType; source?: VitalSource | null; kind?: HistoryKind | null }>;
  // recorded after this doctor last read the record under an earlier consent; null when they never did
  new_since: { since: string; entries: Array<Cited & { event_type: EventType; kind?: HistoryKind | null }>; truncated: number } | null;
  patient_note: VisitNote | null; // the patient's own words for this visit, or null
}

/** GET /patients/{id}/search?q= : events, never generated answers. FRD (M5), BUILT in P3: a doctor under a consent covering
 * `timeline`; `source_document_id` is null unless the consent also covers `documents` (correction 3). 422 `query_required`,
 * `query_too_long`. */
export interface SearchHit {
  event_id: string;
  event_type: EventType;
  date: string;
  source_document_id: string | null;
  checked_by: CheckedBy;
  snippet: string;
  match: "keyword" | "semantic";
}

/** GET /patients/{id}/safety-checks: each verified prescription's M6 check (P3, D6; a proposal, not in FRD section 7 yet).
 * A doctor under a consent covering `safety`; names as written only when it also covers `timeline`. Patients never see it. */
export interface SafetyCheck {
  document_id: string;
  status: "queued" | "retrying" | "completed" | "blocked" | "failed";
  reason: string | null; // rule_load_error | catalog_unavailable | infrastructure_error
  attempts: number;
  queued_at: string;
  checked_at: string | null;
  alert_count: number;
  unrecognised: Array<{ event_id: string; reason: "not_in_catalog" | "ambiguous"; scope: "prescription" | "recorded"; name_as_written: string | null }>;
  not_run: Array<{ check: string; reason: string }>;
}

/** GET /patients/{id}/reported-allergies (3.1): the patient's own, or a doctor's under `safety` (the words only with `timeline` too). */
export interface ReportedAllergies {
  verified: false;
  checking: boolean; // something changed since the last check
  checked_at: string | null;
  reason: "catalog_unavailable" | null;
  allergies: Array<{ event_id: string; text: string | null; since_text: string | null; status: "match" | "no_match" | "not_checked"; partly: boolean;
    medicines: ReportedAllergies["unchecked_medicines"] }>;
  unchecked_medicines: Array<{ event_id: string; name_as_written: string | null }>;
}

export type Severity = "contraindicated" | "major" | "moderate" | "minor";

/** An M6 alert on a newly verified prescription. Ack: POST /safety/alerts/{id}/ack { action, reason } (FRD). Listing alerts:
 * `GET /patients/{id}/safety-alerts`, APPROVED contract (owner decision 2026-11-16). BUILT in B6 (api/safety.py): a doctor
 * under a consent covering `safety` only; `explanation` is the text of the rule version that fired. Written by the M6 check runner
 * (P3) from approved rules only; the server has none until the clinical reviewer approves one. */
export interface SafetyAlert {
  id: string;
  rule_id: string;
  severity: Severity;
  explanation: ReviewedText;
  evidence_event_ids: string[];
  source_document_id: string;
  created_at: string;
  status: "open" | "acknowledged" | "overridden";
  reason: string | null;
}

/** POST /emergency/access { health_id, reason, facility }. FRD (M10); only with VITE_FEATURE_EMERGENCY_ACCESS=1. BUILT in B7
 * behind the server flag: 403 emergency_not_enabled (flag off, or the doctor's capability off), 422 reason_required, 404
 * patient_not_found; the session lasts EMERGENCY_SESSION_MINUTES (default 120). */
export interface EmergencySession {
  session_id: string;
  expires_at: string;
  card: { blood_group?: string; allergies?: string[]; reported_allergies?: string[]; active_medications?: string[]; conditions?: string[];
          emergency_contacts?: Array<{ name: string; phone: string }> } | null; // null: the patient has no emergency profile on
}

// ---- F4 caregiver mode (M1/C1 caregiver routes, BUILT in swasthyoid/api/caregivers.py)

export type CaregiverScope = "upload_documents" | "view_documents" | "view_timeline";

/** An item of GET /caregiver-authorizations (active, unexpired only; pending requests are never listed), and the answer of
 * POST /caregiver-authorizations/confirm { patient_health_id, code }. BUILT. */
export interface CaregiverAuthorization {
  id: string;
  patient_id: string;
  caregiver_id: string;
  scopes: CaregiverScope[];
  status: ConsentStatus;
  requested_days: number;
  activated_at: string | null;
  expires_at: string | null;
  patient_name: string;
}

// ---- F4 verifier/CHW assisted capture (M2/M3). GAP, FRD open question 3: the backend gives a verifier no access to uploads or
// extractions yet. Proposed here and mocked: the verifier enters the Health ID, a one-time code shows in the patient's own app, the
// present patient reads it out, and a short session opens for this verifier and patient only. While it is active the verifier may
// upload (POST /patients/{id}/documents), list the documents not yet verified (GET /patients/{id}/documents, filtered by the
// server), and check one beside its image (GET /documents/{id}, /images/{n}, /extraction; PUT /documents/{id}/review;
// POST /documents/{id}/confirm, /reject, /manual-entry, /retry-extraction). Never the timeline, verified documents or consent.

/** POST /verifier/sessions { health_id } -> 201 (pending; the code shows only in the patient's app);
 * POST /verifier/sessions/{id}/confirm { code } -> active (403 invalid_code for a wrong, expired, used or dead code);
 * POST /verifier/sessions/{id}/end. BUILT (B4b, owner approval 2026-11-16), C1 purpose `ASSISTED_CAPTURE`. The
 * session length is REVIEWER-PENDING (the server sets `expires_at`). */
export interface AssistSession {
  id: string;
  purpose: "ASSISTED_CAPTURE"; // C1 purpose (B4b)
  status: "pending" | "active" | "expired" | "revoked";
  health_id: string;
  patient_id: string | null; // only once active
  activated_at: string | null;
  expires_at: string | null;
}

// ---- F5 clinical reviewer console (staff role `clinical_reviewer`, the backend's name). Never a patient's record.

export type RuleType = "ddi" | "allergy" | "duplicate" | "drug_disease" | "class_lookback" | "vital_threshold" | "vital_plausibility"
  | "red_flag" | "emergency_message" | "triage_guide" | "first_aid" | "vaccine_schedule";
export type RuleStatus = "draft" | "approved" | "rejected" | "superseded" | "withdrawn"; // withdrawn: content only (6.3)

/** One version of a rule in the one registry (FRD M6: every change is a new version; only `approved` runs). Shape GAP.
 * `definition` is the reviewer's own structured content; the UI never holds a clinical rule, it only shows what the server has. */
export interface Rule {
  id: string; // this version
  rule_id: string; // the rule across versions, e.g. SYNTH-DDI-0001
  version: number;
  rule_type: RuleType;
  severity: Severity | null;
  status: RuleStatus;
  definition: Record<string, unknown>;
  explanation: { en: string; bn: string };
  created_by_name: string;
  created_at: string;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  withdrawn_by_name?: string | null;
  withdrawn_at?: string | null;
  reason: string | null; // why it was rejected or withdrawn
}

export interface BothLanguages { en: string; bn: string }
export interface ContentSource { name: string; date: string; url: string | null }
/** The definition of a `first_aid` version (safety/definitions.py parse_content). */
export interface CardContent { schema: 1; title: BothLanguages; steps: BothLanguages[]; source: ContentSource }
/** The definition of a `vaccine_schedule` version. `value` is null only while it is being typed. */
export interface ScheduleContent { schema: 1; source: ContentSource;
  doses: Array<{ id: string; vaccine: BothLanguages; dose: BothLanguages; age: { unit: "days" | "weeks" | "months" | "years"; value: number | null } }> }
/** GET /me/vaccine-schedule: the approved schedules with this patient's own dates. `reached` is not "missed": only the patient knows. */
export interface VaccineSchedule { id: string; version: number; about: BothLanguages; source: ContentSource; approved_at: string;
  doses: Array<{ ref: string; vaccine: BothLanguages; dose: BothLanguages; due: string; state: "recorded" | "upcoming" | "reached" }> }
/** GET /first-aid: the approved cards, as the clinician wrote them. POST /rules/{id}/withdraw { reason } takes one away. */
export interface FirstAidCard extends Omit<CardContent, "schema"> { id: string; version: number; about: BothLanguages; approved_at: string }

/** GET /rules?type= : GAP (the FRD has no list route). POST /rules (a draft, or a new version of `rule_id`): FRD, body GAP.
 * POST /rules/{id}/approve: FRD. POST /rules/{id}/reject { reason }: GAP. Approving a version supersedes the rule's approved one. */
export interface RuleDraftBody {
  rule_id?: string; // a new version of this rule; absent: a new rule
  rule_type: RuleType;
  severity: Severity | null;
  definition: Record<string, unknown>;
  explanation: { en: string; bn: string };
}

/** A closed break-glass session waiting for post-hoc review (FRD M10; only with VITE_FEATURE_EMERGENCY_ACCESS=1).
 * GET /admin/emergency/reviews and POST /admin/emergency/reviews/{id}/review { decision, note }: FRD routes, shapes GAP. The
 * reviewer sees who opened it, why, where, when and which card FIELDS were shown, never the patient or the values.
 * BUILT in B7 behind the server flag: a session is listed only once its time box has ended; 409 not_pending, 422
 * invalid_decision, 422 reason_required ("unjustified" without a note), 404 for an unknown or still open session. */
export interface EmergencyReview {
  id: string;
  doctor_id: string;
  doctor_name: string;
  reason: string;
  facility: string;
  opened_at: string;
  closed_at: string;
  fields_shown: EmergencyField[];
  status: "review_pending" | "justified" | "unjustified";
  note: string | null;
  reviewed_at: string | null;
  capability_suspended: boolean; // true after "unjustified": the doctor's emergency capability is off
}

// ---- F5 admin console (staff role `admin`). Never clinical content.

/** GET /credentials?status= : GAP (the FRD has no list route). POST /credentials/{id}/approve -> { user_id, status: "verified" }:
 * BUILT. POST /credentials/{id}/reject { reason }: GAP. POST /admin/users/{user_id}/suspend { reason }: GAP (FRD section 2:
 * suspension suspends every active grant at once). */
export interface CredentialReview {
  id: string;
  user_id: string;
  name: string;
  role: "doctor";
  type: "BMDC";
  number: string;
  status: StaffStatus | "rejected"; // a rejected credential stays as rejected (B2); the doctor may submit a new one
  user_status: StaffStatus;
  has_document: boolean; // W2: the doctor uploaded a photo or scan of the certificate
}

/** Staff accounts an admin manages: verifiers and clinical reviewers (doctors go through their BMDC credential). GAP routes for
 * the owner decision of 2026-11-16 (console roles never self-register; no staff role may stay pending with nobody able to approve
 * it): GET /admin/staff?status=, POST /admin/staff { role, name, phone } (the account starts verified), POST
 * /admin/staff/{id}/approve (a verifier's own registration). Suspension is POST /admin/users/{id}/suspend { reason } for any of them.
 * The list carries the phone's last four digits only. */
export interface StaffAccount {
  id: string;
  role: "verifier" | "clinical_reviewer";
  name: string;
  status: StaffStatus;
  phone_tail: string | null;
}
export interface StaffCreateBody {
  role: "verifier" | "clinical_reviewer";
  name: string;
  phone: string;
  password: string; // their first one; 422 `weak_password`
}

/** POST /catalog/import (multipart: file, source). BUILT (B5; owner decision: validate and report only while FRD question 1,
 * the licence, is open). The server reads the CSV in memory with the existing loader and keeps only its hash, size, these
 * counts and the admin's `source` statement; no catalog data is stored and the worker's catalog is unchanged. 422
 * `source_required`, `invalid_file`, or `invalid_catalog` (details.reason: a fixed word such as missing_column). */
export interface CatalogImport {
  id: string;
  status: "validated";
  file_name: string;
  size_bytes: number;
  sha256: string;
  report: {
    rows: number; matchable: number; unmatchable: number; duplicate_groups: number; near_duplicate_groups: number;
    brands_with_several_generics: number; products_with_several_manufacturers: number;
  };
}

/** GET /audit?action=&result=&role= : FRD route (admin), shape GAP. Metadata only: no name, phone, IP, device, free text or
 * clinical content; people and records appear as short pseudonymous references. `chain` is the server's verification of the
 * whole hash chain (core/audit.py verify_chain), not something the browser recomputes. */
export interface AuditEntry {
  id: string;
  at: string;
  actor_role: string | null;
  actor_ref: string | null;
  action: string;
  purpose: string | null;
  result: "allow" | "deny";
  reason: string | null; // a reason code, or "free_text_hidden"
  patient_ref: string | null;
  consent_ref: string | null;
  prev_hash: string;
  entry_hash: string;
}
export interface AuditPage {
  chain: { status: "intact" | "broken"; checked_at: string; entries_checked: number; first_broken_id: string | null };
  entries: AuditEntry[]; // newest first
}

// ---- F6 (owner decisions 2026-11-16). Every route here is GAP: proposed by the frontend, mocked, not in the backend or the FRD table.

/** Consent by QR (M1: "the patient confirms by OTP or QR"; owner decision 2026-11-16: the doctor shows the QR, the patient approves
 * in their own signed-in app). GAP: POST /consents/requests { health_id, categories, method: "qr" } -> DoctorQrConsent (no code
 * is made; `method` absent or "otp" is the BUILT flow); GET /consents/requests/{id} -> DoctorConsent, which the doctor's screen
 * checks until the patient answers. The token is signed by the server and opaque to the browser; token and short code expire with
 * the backend's OTP lifetime (5 minutes) and work once. */
export interface ConsentQr {
  token: string; // goes into the QR as a link to /patient/consent/qr/{token}
  short_code: string; // typed by a patient whose phone cannot scan
  expires_at: string;
}
export interface DoctorQrConsent extends DoctorConsent {
  qr: ConsentQr;
}

/** GET /consents/qr/{ref} (ref: the token or the short code), POST /consents/qr/{ref}/approve, POST /consents/qr/{ref}/decline.
 * GAP. Patient only, and only the patient whose Health ID the doctor entered: anyone else, an unknown or a used ref all get 404
 * not_found. Approving makes the TIMELINE consent active for the backend's consent length (`access_hours`). */
export interface QrConsentRequest {
  consent_id: string;
  doctor_name: string;
  categories: Array<"timeline" | "documents" | "safety">;
  status: "pending" | "active" | "declined" | "expired";
  expires_at: string; // the QR's own expiry, not the consent's
  access_hours: number;
}

/** The patient's C3 in-app inbox. GAP: GET /notifications (newest first), POST /notifications/{id}/read. Consent and
 * emergency-access notices are security notices: they cannot be switched off (FRD C3), only marked read. The inbox never grants
 * anything: a doctor's consent still needs the code read out or the QR; caregiver requests are answered in the Consent Center.
 * `emergency_access` exists only where M10 is enabled (the server writes one for every break-glass session, FRD M10).
 * BUILT in B3, with `consent_granted` and `caregiver_granted` added (owner decision 2026-11-16). A notice about a request that
 * later closed stays as history. */
export type NotificationKind = "consent_request" | "consent_granted" | "assist_request" | "caregiver_request" | "caregiver_granted" | "emergency_access"
  | "new_device" // a sign-in from a device new to the account
  | "password_changed" | "phone_changed" | "account_deletion" // from the account page; security notices
  | "handover" // someone this patient looked after has their record now
  | "appointment_approved" | "appointment_declined" | "appointment_cancelled" // what the doctor decided
  | "reminder" // M8: a clock time the patient picked has come
  | "reported_allergy" // an allergy the patient told of fits a medicine on their papers; not which one
  | "vaccine_date" // a date of an approved vaccination schedule has come; not which one
  | "medicine_low" // the patient's own count of a medicine reached the number they chose; not which one
  | "vital_critical" | "vital_flagged"; // M13 (P6): a home reading an approved threshold rule fired on
export interface PatientNotification {
  id: string;
  kind: NotificationKind;
  created_at: string;
  read_at: string | null;
  actor_name: string | null; // the doctor or caregiver
  categories: string[]; // what was asked for (consent and caregiver requests)
  facility: string | null; // emergency_access only; never the reason or the card's values
  reading_id?: string | null; // vital notices only
  device?: string | null; // new_device only: a family such as "Chrome · Android", null when not recognised
  time?: string | null; // reminder only: "08:00"
  starts_at?: string | null; // appointment notices only
  message?: ReviewedText | null; // vital notices only: the approved text of the rule version that fired
}

/** One patient's vital thresholds (M13: per-patient override by the treating doctor under active consent; defaults are the
 * reviewer-approved M6 rules). GAP: GET /patients/{id}/vital-thresholds (the FRD lists only the PUT) and the shapes of
 * PUT /patients/{id}/vital-thresholds { version, overrides } -> VitalThresholds. Under a consent covering `safety`. The server
 * decides which fields exist and their limits; unknown fields are 422 invalid_threshold, a stale version is 409
 * version_conflict. Every change is a new version and audited. BUILT in B6 (api/safety.py): one field per approved
 * `vital_threshold` rule (none yet, so `fields` is empty), `default_value` always null (REVIEWER-PENDING), and a patient
 * with no change is at version 0. The mock does the same from its synthetic approved rules (B8b). */
export interface ThresholdField {
  key: string; // opaque to the UI
  vital_type: VitalType;
  unit: VitalUnit;
  label: ReviewedText;
  default_value: number | null; // null: no approved rule yet (REVIEWER-PENDING)
  override_value: number | null; // this patient's override, set by a treating doctor
}
export interface VitalThresholds {
  patient_id: string;
  version: number;
  updated_at: string | null;
  updated_by_name: string | null;
  fields: ThresholdField[];
}

/** One cloud-AI provider, by the calls really made: a key alone is "untested", never "working". */
export interface ProviderState {
  provider: string;
  state: "no_key" | "untested" | "working" | "rate_limited" | "refused" | "failing";
  model: string | null;
  last_success: string | null;
  last_outcome: string | null;
  calls_24h: number;
  failed_24h: number;
  average_ms_24h: number | null;
}

/** GET /internal/metrics (admin). BUILT (api/internal.py, workers/monitoring.py; owner decision D13). Counts only. */
export interface WorkerMetrics {
  cloud_ai?: ProviderState[]; // in the order they are asked; a server from before 2026-12-24 does not send it
  at: string;
  documents: Record<DocStatus, number>;
  worker: {
    due: number; in_flight: number; lease_expired: number; failed: number; failed_permanent: number; failed_budget_exhausted: number;
    failed_retryable: number; waiting_backoff: number; attempts_open_runs: number; ocr_executions_total: number;
    failed_no_retry_last_hour: number; due_over_15_minutes: number;
  };
}

// ---- the account page (POST /me/password, any role)
export interface ChangePasswordBody { current_password: string; new_password: string } // answer: a TokenPair, as at sign-in

/** A product in the DGDA registry (POST /medicines/search), as registered. */
export interface Medicine {
  name: string;
  ingredients: string[];
  strength: string;
  form: string;
  company: string;
}
export interface MedicineSearch {
  items: Medicine[]; // closest first; never one chosen answer
  more: boolean;
}
/** A registered name that looks like one that was misread (POST /medicines/similar): something to compare with the paper, never the answer. */
export interface SimilarMedicine {
  name: string;
  ingredients: string[];
  forms: string[];
  strengths: string[]; // what is registered, not what was prescribed
  form_fits: boolean | null; // null: the paper says nothing about it
  strength_fits: boolean | null;
}
/** What MedlinePlus says about one ingredient, used this way; nulls when it has no exact page (POST /medicines/about). */
export interface MedicineInfo {
  ingredient: string;
  title: string | null;
  summary: string | null;
  url: string | null;
  antibiotic: boolean; // true only when the source says so; false is also "not known"
}
/** Registered products with the very same ingredients, strength and form (POST /medicines/brands). */
export interface SameMedicines {
  items: Array<{ name: string; company: string }>;
  more: boolean;
}
/** Which written names contain the same ingredient (POST /medicines/shared, at most 16 names). Names only: no clinical judgement. */
export interface SharedIngredients {
  shared: Array<{ ingredient: string; names: string[] }>;
  unknown: string[]; // not found, so not compared
}
/** A lab test that can be explained (GET /lab-tests). */
export interface LabTest {
  id: string;
  name: string;
  name_bn: string;
  also: string[]; // other names on reports, for searching
}
/** What MedlinePlus says a test is and is used for; nulls when its page did not come back (POST /lab-tests/about). */
export interface LabTestInfo {
  title: string | null;
  parts: Array<{ heading: string; lines: string[] }>;
  url: string | null;
}
