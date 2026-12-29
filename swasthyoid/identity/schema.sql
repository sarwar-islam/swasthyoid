-- M1 identity schema (FRD ERD A). Idempotent. Applied after core/schema.sql.
-- PENDING: foreign keys from the core tables (audit_logs, events, consents, notifications)
-- to patients and users are not added yet; they come with the end-to-end fixtures in slice 7.

CREATE TABLE IF NOT EXISTS patients (
    id              uuid PRIMARY KEY,
    health_id       text NOT NULL UNIQUE,
    phone_hash      text NOT NULL UNIQUE,       -- lookup only; the number itself is in phone_enc
    phone_enc       text NOT NULL,
    name_enc        text NOT NULL,
    dob             date NOT NULL,
    sex             text NOT NULL CHECK (sex <> ''),  -- DECISION-PENDING: allowed values not in the FRD
    language        text NOT NULL DEFAULT 'bn',
    cloud_ai_opt_in boolean NOT NULL DEFAULT false,
    created_at      timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at      timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- A patient's password (identity/passwords.py): salt and scrypt hash.
ALTER TABLE patients ADD COLUMN IF NOT EXISTS password_hash text;
-- may a question and the entries it is about go to a cloud AI (swasthyoid/ask.py): a choice of its own, off until the patient says yes
ALTER TABLE patients ADD COLUMN IF NOT EXISTS ai_chat_opt_in boolean NOT NULL DEFAULT false;
-- what the patient wants to tell the next doctor (api/entries.py): one text, encrypted; NULL when there is none
ALTER TABLE patients ADD COLUMN IF NOT EXISTS visit_note_enc text;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS visit_note_at timestamptz;
-- the privacy policy and terms the person agreed to at sign-up, and when; NULL for an account from before, or made by an admin
ALTER TABLE patients ADD COLUMN IF NOT EXISTS policy_version text;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS policy_accepted_at timestamptz;
-- the patient asked for the account to be deleted (swasthyoid/erasure.py); both NULL when not, or when they took it back
ALTER TABLE patients ADD COLUMN IF NOT EXISTS deletion_requested_at timestamptz;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS deletion_due_at timestamptz;
-- 6.1: who looks after whom (core/guardians.py). A dependent's record has no number: phone_enc holds "dependent:<id>", no password.
CREATE TABLE IF NOT EXISTS guardianships (
    id            uuid PRIMARY KEY,
    patient_id    uuid NOT NULL REFERENCES patients (id),
    guardian_id   uuid NOT NULL REFERENCES patients (id),
    relationship  text NOT NULL CHECK (relationship IN ('child', 'parent', 'spouse', 'sibling', 'other')),  -- as the guardian says; nobody checks it
    created_at    timestamptz NOT NULL DEFAULT clock_timestamp(),
    ended_at      timestamptz,
    CHECK (patient_id <> guardian_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS guardianships_one ON guardianships (patient_id) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS guardianships_guardian ON guardianships (guardian_id) WHERE ended_at IS NULL;

-- Wrong passwords of the last 15 minutes per number, also for numbers without an account; known_device: the device had signed
-- in to the account before
CREATE TABLE IF NOT EXISTS password_failures (
    phone_hash   text NOT NULL,
    known_device boolean NOT NULL,
    at           timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- 'patient' or 'staff': one number may hold both, each with its own password
ALTER TABLE password_failures ADD COLUMN IF NOT EXISTS account text NOT NULL DEFAULT 'patient';
CREATE INDEX IF NOT EXISTS password_failures_phone ON password_failures (phone_hash, known_device);

-- Sign-ups and wrong passwords per address and per device of the last hour (identity/passwords.py LIMITS); source: a keyed
-- hash of the address or the device, never the address itself
CREATE TABLE IF NOT EXISTS door_tries (
    what   text NOT NULL CHECK (what IN ('sign_up', 'sign_in')),
    source text NOT NULL,
    at     timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS door_tries_source ON door_tries (source, what);

CREATE TABLE IF NOT EXISTS users (
    id                uuid PRIMARY KEY,
    role              text NOT NULL CHECK (role IN ('doctor', 'verifier', 'clinical_reviewer', 'admin')),
    name              text NOT NULL CHECK (name <> ''),
    status            text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'suspended')),
    clinic_id         uuid,                     -- clinics table arrives with the module that needs it
    emergency_enabled boolean NOT NULL DEFAULT false,
    -- DECISION-PENDING: the ERD gives users no phone, but every role logs in with its number.
    phone_hash        text NOT NULL UNIQUE,
    phone_enc         text NOT NULL,
    created_at        timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at        timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- FRD v4: the pharmacist role went with M11 (also for a database created before v4).
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('doctor', 'verifier', 'clinical_reviewer', 'admin'));

CREATE TABLE IF NOT EXISTS credentials (
    id          uuid PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES users (id),
    type        text NOT NULL CHECK (type <> ''),      -- e.g. BMDC number
    number      text NOT NULL CHECK (number <> ''),    -- unique among credentials not rejected (index below)
    doc_key     text,                                  -- object-storage key of the credential document
    status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'suspended', 'rejected')),
    reviewed_by uuid REFERENCES users (id),
    created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- B2 (owner decision 2026-11-16): a rejected credential is kept with the admin's reason, and its number may be submitted
-- again. Also upgrades a database created before B2.
ALTER TABLE credentials ADD COLUMN IF NOT EXISTS review_reason text;
ALTER TABLE credentials DROP CONSTRAINT IF EXISTS credentials_number_key;
CREATE UNIQUE INDEX IF NOT EXISTS credentials_number_live ON credentials (number) WHERE status <> 'rejected';
ALTER TABLE credentials DROP CONSTRAINT IF EXISTS credentials_status_check;
ALTER TABLE credentials ADD CONSTRAINT credentials_status_check CHECK (status IN ('pending', 'verified', 'suspended', 'rejected'));
-- The admin's reason for the last status change of a staff account (suspension). Never written to the audit log.
ALTER TABLE users ADD COLUMN IF NOT EXISTS status_reason text;
-- As patients.password_hash (owner decision 2026-12-25). NULL: cannot sign in until an admin sets one.
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash text;
-- As patients.policy_version.
ALTER TABLE users ADD COLUMN IF NOT EXISTS policy_version text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS policy_accepted_at timestamptz;

-- One-time codes, checked by a keyed hash. code_enc is the code sealed for the patient's own app, NULL once used.
CREATE TABLE IF NOT EXISTS otp_codes (
    id         uuid PRIMARY KEY,
    phone_hash text NOT NULL,
    kind       text NOT NULL,                   -- 'consent', 'assist' or 'caregiver'
    ref        text NOT NULL DEFAULT '',        -- what the code confirms, e.g. a consent id
    code_hash  text NOT NULL,
    expires_at timestamptz NOT NULL,
    attempts   int NOT NULL DEFAULT 0,
    used_at    timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE otp_codes ADD COLUMN IF NOT EXISTS code_enc text;
CREATE INDEX IF NOT EXISTS otp_codes_phone ON otp_codes (phone_hash, created_at);

-- Refresh tokens, bound to a device. Only a keyed hash of the token is stored.
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id         uuid PRIMARY KEY,
    subject_id uuid NOT NULL,                   -- a patient id or a user id
    role       text NOT NULL,
    device_id  text NOT NULL CHECK (device_id <> ''),
    token_hash text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS refresh_tokens_subject ON refresh_tokens (subject_id);
-- W2: every request checks that its device's session is live (identity/sessions.py touch)
CREATE INDEX IF NOT EXISTS refresh_tokens_live ON refresh_tokens (subject_id, device_id) WHERE revoked_at IS NULL;
-- W2 idle timeout: the last request of the session this token belongs to (carried over when the token rotates)
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT clock_timestamp();
-- UX-3c active sessions: one login is one session (its id carried over when the token rotates); the device is kept only as
-- a family label such as "Chrome · Android", never the raw user-agent
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS session_id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS device_label text;
CREATE INDEX IF NOT EXISTS refresh_tokens_session ON refresh_tokens (subject_id, session_id);

-- The staff's second step (identity/second_factor.py). When this session gave its code (carried over when the token rotates):
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS second_factor_at timestamptz;
CREATE TABLE IF NOT EXISTS staff_totp (
    user_id      uuid PRIMARY KEY REFERENCES users (id),
    secret_enc   text NOT NULL,                 -- the authenticator app's secret, encrypted
    confirmed_at timestamptz,                   -- NULL until the first right code: not in force yet
    last_step    bigint NOT NULL DEFAULT 0      -- the last 30-second step whose code was used: each works once
);
CREATE TABLE IF NOT EXISTS staff_recovery_codes (
    user_id   uuid NOT NULL REFERENCES users (id),
    code_hash text NOT NULL,
    used_at   timestamptz,
    PRIMARY KEY (user_id, code_hash)
);
CREATE TABLE IF NOT EXISTS second_factor_failures (
    user_id uuid NOT NULL,
    at      timestamptz NOT NULL DEFAULT clock_timestamp()
);
