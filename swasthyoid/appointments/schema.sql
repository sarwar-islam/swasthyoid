-- Appointments (owner decision 2026-12-26). Idempotent. Applied after core/schema.sql and identity/schema.sql.
-- A doctor opens slots; a patient asks for one; the doctor approves or declines. A booking never opens the record: the doctor
-- reads only the request itself, under an APPOINTMENT consent that ends with the slot.

CREATE TABLE IF NOT EXISTS appointment_slots (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id  uuid NOT NULL REFERENCES users (id),
    starts_at  timestamptz NOT NULL,
    ends_at    timestamptz NOT NULL,
    removed_at timestamptz,                     -- taken back by the doctor; the row stays for the requests that name it
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS appointment_slots_doctor ON appointment_slots (doctor_id, starts_at) WHERE removed_at IS NULL;

CREATE TABLE IF NOT EXISTS appointments (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slot_id    uuid NOT NULL REFERENCES appointment_slots (id),
    patient_id uuid NOT NULL REFERENCES patients (id),
    consent_id uuid NOT NULL UNIQUE REFERENCES consents (id),
    reason_enc text,                            -- the patient's own words, encrypted; NULL when none
    status     text NOT NULL DEFAULT 'requested' CHECK (status IN (
                   'requested', 'approved', 'declined', 'cancelled_by_patient', 'cancelled_by_doctor')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- one slot, one patient at a time
CREATE UNIQUE INDEX IF NOT EXISTS appointments_one_per_slot ON appointments (slot_id) WHERE status IN ('requested', 'approved');
CREATE INDEX IF NOT EXISTS appointments_patient ON appointments (patient_id, created_at);
