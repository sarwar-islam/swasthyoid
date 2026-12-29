-- M2 capture schema (FRD ERD B). Idempotent. Applied after identity/schema.sql.

CREATE TABLE IF NOT EXISTS documents (
    id          uuid PRIMARY KEY,
    patient_id  uuid NOT NULL REFERENCES patients (id),   -- whose record this is
    doc_type    text NOT NULL CHECK (doc_type IN ('prescription', 'lab_report', 'discharge_summary', 'other')),
    status      text NOT NULL DEFAULT 'uploaded' CHECK (status IN (
                    'uploaded', 'extracting', 'needs_review', 'extraction_failed', 'verified', 'rejected')),
    uploaded_by uuid NOT NULL,                             -- the patient, or a caregiver acting for them
    verified_by uuid,
    created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS documents_patient ON documents (patient_id, status);

-- A document's origin never changes and it is never deleted; only its status moves on.
CREATE OR REPLACE FUNCTION documents_guard() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF being_erased(OLD.patient_id::text) THEN
            RETURN OLD;
        END IF;
        RAISE EXCEPTION 'documents cannot be deleted';
    END IF;
    IF (NEW.id, NEW.patient_id, NEW.doc_type, NEW.uploaded_by, NEW.created_at)
       IS DISTINCT FROM (OLD.id, OLD.patient_id, OLD.doc_type, OLD.uploaded_by, OLD.created_at) THEN
        RAISE EXCEPTION 'the origin of a document is immutable';
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS documents_guard ON documents;
CREATE TRIGGER documents_guard BEFORE UPDATE OR DELETE ON documents
    FOR EACH ROW EXECUTE FUNCTION documents_guard();
DROP TRIGGER IF EXISTS documents_no_truncate ON documents;
CREATE TRIGGER documents_no_truncate BEFORE TRUNCATE ON documents
    FOR EACH STATEMENT EXECUTE FUNCTION append_only();

-- The original images: append-only records with a SHA-256 of the uploaded bytes, checked
-- on every read. The ERD keeps keys in documents.image_keys; a separate append-only table
-- is used so the originals can never be edited or dropped while the status changes.
CREATE TABLE IF NOT EXISTS document_images (
    document_id  uuid NOT NULL REFERENCES documents (id),
    n            int NOT NULL CHECK (n >= 1),
    storage_key  text NOT NULL UNIQUE,
    content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png')),
    size_bytes   int NOT NULL CHECK (size_bytes > 0),
    sha256       text NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (document_id, n)
);

DROP TRIGGER IF EXISTS document_images_no_change ON document_images;
CREATE TRIGGER document_images_no_change BEFORE UPDATE OR DELETE ON document_images
    FOR EACH ROW EXECUTE FUNCTION append_only_until_erased();
DROP TRIGGER IF EXISTS document_images_no_truncate ON document_images;
CREATE TRIGGER document_images_no_truncate BEFORE TRUNCATE ON document_images
    FOR EACH STATEMENT EXECUTE FUNCTION append_only();

-- Extraction job state. The documents table is the queue: `uploaded` rows and `extracting`
-- rows whose retry time has come are due.
ALTER TABLE documents ADD COLUMN IF NOT EXISTS extraction_attempts int NOT NULL DEFAULT 0;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS next_extraction_at timestamptz;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS extraction_error text;  -- error type only, never document text
-- Fencing token of the attempt that holds the document; a new one on every claim. While set,
-- next_extraction_at is the end of that attempt's lease.
ALTER TABLE documents ADD COLUMN IF NOT EXISTS extraction_claim uuid;
-- An `extracting` document always has a time at which it is due (lease end or retry time),
-- so none can be stranded. Rows from before this rule are made due now.
UPDATE documents SET next_extraction_at = clock_timestamp()
    WHERE status = 'extracting' AND next_extraction_at IS NULL;
ALTER TABLE documents DROP CONSTRAINT IF EXISTS extracting_has_time;
ALTER TABLE documents ADD CONSTRAINT extracting_has_time
    CHECK (status <> 'extracting' OR next_extraction_at IS NOT NULL);

-- Lifetime attempt budget (owner decision 2026-11-14): the number of ACTUAL OCR executions a document has had,
-- ever. Only the worker adds to it, one at a time, just before the engine starts; nothing resets it (extraction_attempts
-- is the per-run claim counter and is reset by a patient retry; this one never is). The limit itself is
-- MAX_LIFETIME_ATTEMPTS in capture/extraction.py. A document that existed before this column starts from its
-- current run's claims (the only history kept); the backfill runs once, when the column is created, never again.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema()
                   AND table_name = 'documents' AND column_name = 'extraction_lifetime_attempts') THEN
        ALTER TABLE documents ADD COLUMN extraction_lifetime_attempts int NOT NULL DEFAULT 0
            CHECK (extraction_lifetime_attempts >= 0);
        UPDATE documents SET extraction_lifetime_attempts = extraction_attempts;
    END IF;
END $$;

-- Upload-time image quality (decision D5, docs/DECISIONS.md "Phase 5"): the reason codes of the quality warnings that the
-- patient or caregiver saw and accepted with "upload anyway". NULL: the image was never checked (uploaded before this
-- column). '{}': checked, nothing to warn about. Non-empty: warnings accepted. Set at insert (the table is append-only).
ALTER TABLE document_images ADD COLUMN IF NOT EXISTS quality_warnings text[];
ALTER TABLE document_images DROP CONSTRAINT IF EXISTS document_images_quality_warnings;
ALTER TABLE document_images ADD CONSTRAINT document_images_quality_warnings CHECK (
    quality_warnings IS NULL OR (cardinality(quality_warnings) <= 5 AND quality_warnings <@ ARRAY[
        'image_blurry', 'image_glare', 'image_low_contrast', 'image_skewed', 'image_too_small']));

-- What was read from a document, for human review. Never the timeline: only M3's confirm
-- step writes events. One row per (document, version); a repeat of the same job is a no-op.
CREATE TABLE IF NOT EXISTS extractions (
    id          uuid PRIMARY KEY,
    document_id uuid NOT NULL REFERENCES documents (id),
    version     int NOT NULL CHECK (version >= 1),
    engine      text NOT NULL CHECK (engine <> ''),
    fields      jsonb NOT NULL CHECK (jsonb_typeof(fields) = 'object'),
    -- PRIVACY RISK (docs/DECISIONS.md): raw_text and fields hold unverified document text in
    -- plain form. Do not deploy with real patient data before the mitigation there is done.
    raw_text    text NOT NULL DEFAULT '',
    created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (document_id, version)
);

-- Which OCR adapter and model produced an extraction (M2 step 4A, docs/DECISIONS.md D17).
-- Additive and nullable, no backfill: rows from before 4A, manual entries and the deprecated
-- test-only engine path keep all five NULL. An OCR row fills the four required columns;
-- adapter_version is optional. Each branch below tests NULL explicitly, so a partly filled row
-- makes both branches FALSE (never UNKNOWN) and is rejected.
ALTER TABLE extractions ADD COLUMN IF NOT EXISTS engine_id text;
ALTER TABLE extractions ADD COLUMN IF NOT EXISTS model_version text;
ALTER TABLE extractions ADD COLUMN IF NOT EXISTS model_checksum text;
ALTER TABLE extractions ADD COLUMN IF NOT EXISTS adapter_interface_version int;
ALTER TABLE extractions ADD COLUMN IF NOT EXISTS adapter_version text;
ALTER TABLE extractions DROP CONSTRAINT IF EXISTS extraction_identity;
ALTER TABLE extractions ADD CONSTRAINT extraction_identity CHECK (
    (    engine_id IS NULL
     AND model_version IS NULL
     AND model_checksum IS NULL
     AND adapter_interface_version IS NULL
     AND adapter_version IS NULL)
    OR
    (    engine_id IS NOT NULL
     AND model_version IS NOT NULL
     AND model_checksum IS NOT NULL
     AND adapter_interface_version IS NOT NULL
     AND engine_id ~ '^[a-z0-9_-]{1,64}$'
     AND length(model_version) BETWEEN 1 AND 128
     AND model_checksum ~ '^[0-9a-f]{64}$'
     AND adapter_interface_version >= 0
     AND (adapter_version IS NULL OR length(adapter_version) BETWEEN 1 AND 64))
);

-- Which pre-processing operations were APPLIED to the working copy the engine read for this extraction, in the order they ran
-- ("applied" = the operation's switch was on in imaging.process(), not that pixels changed). NULL: not recorded (rows from
-- before this column, manual entries). '{}': the engine read the stored pages as they are. The row is written once, so a
-- retry's extraction records its own list and never changes an earlier one.
ALTER TABLE extractions ADD COLUMN IF NOT EXISTS preprocessing text[];
ALTER TABLE extractions DROP CONSTRAINT IF EXISTS extraction_preprocessing;
ALTER TABLE extractions ADD CONSTRAINT extraction_preprocessing CHECK (
    preprocessing IS NULL OR (cardinality(preprocessing) <= 4
                              AND preprocessing <@ ARRAY['exif', 'deskew', 'denoise', 'contrast']));

-- D2 (owner decision 2026-11-14, option b): `fields` is stored sealed ({"v": 1, "enc": <Fernet token>}) and the
-- append-only row keeps only the SHA-256 of the raw text; the text itself is a Fernet token in the table below,
-- whose rows the trigger extraction_raw_texts_retention (below) deletes when the document is verified or rejected.
-- Rows from before this change keep plain fields and raw_text (the table is append-only); raw_text_sha256 NULL.
-- The version of SCHEMAS (capture/extraction.py SCHEMA_VERSION) the fields were shaped by, set on every new row. NULL: written
-- before this column; the reader refuses such a row (and any version it does not support) instead of guessing its field list.
ALTER TABLE extractions ADD COLUMN IF NOT EXISTS schema_version text;
ALTER TABLE extractions DROP CONSTRAINT IF EXISTS extraction_schema_version;
ALTER TABLE extractions ADD CONSTRAINT extraction_schema_version
    CHECK (schema_version IS NULL OR schema_version ~ '^[1-9][0-9]{0,8}$');

ALTER TABLE extractions ADD COLUMN IF NOT EXISTS raw_text_sha256 text;
ALTER TABLE extractions DROP CONSTRAINT IF EXISTS extraction_raw_hash;
ALTER TABLE extractions ADD CONSTRAINT extraction_raw_hash
    CHECK (raw_text_sha256 IS NULL OR raw_text_sha256 ~ '^[0-9a-f]{64}$');

CREATE TABLE IF NOT EXISTS extraction_raw_texts (
    extraction_id uuid PRIMARY KEY REFERENCES extractions (id),
    document_id   uuid NOT NULL REFERENCES documents (id),
    ciphertext    text NOT NULL,   -- a Fernet token, never the text
    created_at    timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS extraction_raw_texts_document ON extraction_raw_texts (document_id);

-- Retention (D2, Q8): the raw text goes when a document becomes verified or rejected, whoever makes it so.
CREATE OR REPLACE FUNCTION extraction_raw_texts_retention() RETURNS trigger AS $$
BEGIN
    DELETE FROM extraction_raw_texts WHERE document_id = NEW.id;
    RETURN NULL;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS extraction_raw_texts_retention ON documents;
CREATE TRIGGER extraction_raw_texts_retention AFTER UPDATE OF status ON documents
    FOR EACH ROW WHEN (NEW.status IN ('verified', 'rejected') AND OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION extraction_raw_texts_retention();

DROP TRIGGER IF EXISTS extractions_no_change ON extractions;
CREATE TRIGGER extractions_no_change BEFORE UPDATE OR DELETE ON extractions
    FOR EACH ROW EXECUTE FUNCTION append_only_until_erased();
DROP TRIGGER IF EXISTS extractions_no_truncate ON extractions;
CREATE TRIGGER extractions_no_truncate BEFORE TRUNCATE ON extractions
    FOR EACH STATEMENT EXECUTE FUNCTION append_only();

-- M3 verification (B4a; owner decisions 2026-11-16). Each saved check is a new append-only version; its values are sealed
-- like extractions.fields (EXTRACTION_KEY). Confirming writes one verifications row per document (the primary key makes a
-- second confirm impossible) with the per-field correction counts and the sealed before/after of every correction.
CREATE TABLE IF NOT EXISTS document_reviews (
    id            uuid PRIMARY KEY,
    document_id   uuid NOT NULL REFERENCES documents (id),
    version       int NOT NULL CHECK (version >= 1),
    fields        jsonb NOT NULL,          -- sealed {"v", "enc"}
    reviewed_by   uuid NOT NULL,
    reviewer_role text NOT NULL CHECK (reviewer_role <> ''),
    created_at    timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (document_id, version)
);

-- The patient's checked reading items for a reading check (DECISIONS Q5a, step 4), sealed; NULL for a field check.
ALTER TABLE document_reviews ADD COLUMN IF NOT EXISTS reading jsonb;

CREATE TABLE IF NOT EXISTS verifications (
    document_id        uuid PRIMARY KEY REFERENCES documents (id),
    review_id          uuid NOT NULL REFERENCES document_reviews (id),
    extraction_version int,                -- the extraction the corrections are counted against (null: none)
    verified_by        uuid NOT NULL,
    verifier_role      text NOT NULL CHECK (verifier_role <> ''),
    fields_total       int NOT NULL CHECK (fields_total >= 0),
    fields_corrected   int NOT NULL CHECK (fields_corrected >= 0 AND fields_corrected <= fields_total),
    corrections        jsonb NOT NULL,     -- sealed [{path, before, after}]
    event_ids          uuid[] NOT NULL,
    verified_at        timestamptz NOT NULL DEFAULT clock_timestamp()
);

DROP TRIGGER IF EXISTS document_reviews_no_change ON document_reviews;
CREATE TRIGGER document_reviews_no_change BEFORE UPDATE OR DELETE ON document_reviews
    FOR EACH ROW EXECUTE FUNCTION append_only_until_erased();
DROP TRIGGER IF EXISTS document_reviews_no_truncate ON document_reviews;
CREATE TRIGGER document_reviews_no_truncate BEFORE TRUNCATE ON document_reviews
    FOR EACH STATEMENT EXECUTE FUNCTION append_only();
DROP TRIGGER IF EXISTS verifications_no_change ON verifications;
CREATE TRIGGER verifications_no_change BEFORE UPDATE OR DELETE ON verifications
    FOR EACH ROW EXECUTE FUNCTION append_only_until_erased();
DROP TRIGGER IF EXISTS verifications_no_truncate ON verifications;
CREATE TRIGGER verifications_no_truncate BEFORE TRUNCATE ON verifications
    FOR EACH STATEMENT EXECUTE FUNCTION append_only();

-- The dynamic reading of a whole document by the opt-in cloud AI (DECISIONS Q5a, docs/PRESCRIPTION_READING_PLAN.md).
-- Unverified: append-only versions, sealed like extractions.fields (EXTRACTION_KEY); only the patient's confirm turns
-- verified items into events.
CREATE TABLE IF NOT EXISTS document_readings (
    id                uuid PRIMARY KEY,
    document_id       uuid NOT NULL REFERENCES documents (id),
    version           int NOT NULL CHECK (version >= 1),
    provider          text NOT NULL CHECK (provider <> ''),
    model             text NOT NULL CHECK (model <> ''),
    prompt_version    text NOT NULL CHECK (prompt_version <> ''),
    validator_version text NOT NULL CHECK (validator_version <> ''),
    reading           jsonb NOT NULL,          -- sealed {"v", "enc"}
    created_at        timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (document_id, version)
);

-- One row per request to a cloud-AI provider (DECISIONS Q5b), for the administrator's status page. No document, patient or
-- content: which document was sent is in the audit log (cloud_ai.send).
CREATE TABLE IF NOT EXISTS cloud_ai_calls (
    id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    provider text NOT NULL CHECK (provider <> ''),
    model    text NOT NULL CHECK (model <> ''),
    outcome  text NOT NULL CHECK (outcome <> ''),  -- 'ok' or a fixed failure code
    ms       int NOT NULL CHECK (ms >= 0),
    at       timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS cloud_ai_calls_recent ON cloud_ai_calls (provider, at DESC);

DROP TRIGGER IF EXISTS document_readings_no_change ON document_readings;
CREATE TRIGGER document_readings_no_change BEFORE UPDATE OR DELETE ON document_readings
    FOR EACH ROW EXECUTE FUNCTION append_only_until_erased();
DROP TRIGGER IF EXISTS document_readings_no_truncate ON document_readings;
CREATE TRIGGER document_readings_no_truncate BEFORE TRUNCATE ON document_readings
    FOR EACH STATEMENT EXECUTE FUNCTION append_only();
