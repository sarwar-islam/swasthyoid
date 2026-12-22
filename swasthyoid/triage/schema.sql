-- M7 schema (P8; FRD M7): triage sessions. Idempotent. Applied after core/schema.sql.
-- INVARIANT: No patient free-text symptom is stored in the database (FRD M7 ephemeral privacy).

CREATE TABLE IF NOT EXISTS triage_sessions (
    id          text PRIMARY KEY,
    patient_id  uuid NOT NULL REFERENCES patients (id),
    step_count  int NOT NULL DEFAULT 0,
    status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'emergency', 'completed')),
    created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS triage_sessions_patient ON triage_sessions (patient_id, created_at DESC);

-- Primary care (2026-12-22): who runs the session (the patient, or a verifier in an assisted session) and which approved
-- triage_guide rule version it follows (NULL: the built-in placeholder guide). Still no free text.
ALTER TABLE triage_sessions ADD COLUMN IF NOT EXISTS actor_id uuid;
ALTER TABLE triage_sessions ADD COLUMN IF NOT EXISTS guide_id uuid REFERENCES rules (id);
