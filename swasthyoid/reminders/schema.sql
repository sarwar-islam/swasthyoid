-- M8 reminders (P8; FRD M8). Idempotent. Applied after core/schema.sql and identity/schema.sql.
-- One reminder per verified source event, so a dismissed one is never proposed again. The adherence log is append-only.

CREATE TABLE IF NOT EXISTS reminders (
    id               text PRIMARY KEY,
    patient_id       uuid NOT NULL REFERENCES patients (id),
    kind             text NOT NULL CHECK (kind IN ('medicine', 'follow_up', 'test')),
    status           text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'active', 'paused', 'ended')),
    as_written       text NOT NULL CHECK (btrim(as_written) <> ''),
    -- "HH:MM" in Bangladesh, chosen by the patient. REVIEWER-PENDING: which times a written frequency such as 1+0+1 means
    times            jsonb NOT NULL DEFAULT '[]'::jsonb,
    source_event_id  uuid NOT NULL UNIQUE REFERENCES events (id),
    created_at       timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at       timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS reminders_patient ON reminders (patient_id, status);
ALTER TABLE reminders ADD COLUMN IF NOT EXISTS next_fire_at timestamptz;
CREATE INDEX IF NOT EXISTS reminders_due ON reminders (status, next_fire_at);

-- The patient's own count of a medicine: how many are left, how many they take each time, and how many left is few. All three are
-- typed by the patient, never read from the prescription; all NULL when they do not count.
ALTER TABLE reminders ADD COLUMN IF NOT EXISTS stock_left numeric(7,2) CHECK (stock_left >= 0);
ALTER TABLE reminders ADD COLUMN IF NOT EXISTS stock_each numeric(7,2) CHECK (stock_each > 0);
ALTER TABLE reminders ADD COLUMN IF NOT EXISTS stock_warn_at numeric(7,2) CHECK (stock_warn_at >= 0);

CREATE TABLE IF NOT EXISTS reminder_logs (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    reminder_id  text NOT NULL REFERENCES reminders (id),
    patient_id   uuid NOT NULL REFERENCES patients (id),
    action       text NOT NULL CHECK (action IN ('taken', 'skipped', 'snoozed')),
    at           timestamptz NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS reminder_logs_reminder ON reminder_logs (reminder_id, at DESC);

DROP TRIGGER IF EXISTS reminder_logs_no_change ON reminder_logs;
CREATE TRIGGER reminder_logs_no_change BEFORE UPDATE OR DELETE ON reminder_logs
    FOR EACH ROW EXECUTE FUNCTION append_only_until_erased();
DROP TRIGGER IF EXISTS reminder_logs_no_truncate ON reminder_logs;
CREATE TRIGGER reminder_logs_no_truncate BEFORE TRUNCATE ON reminder_logs
    FOR EACH STATEMENT EXECUTE FUNCTION append_only();
