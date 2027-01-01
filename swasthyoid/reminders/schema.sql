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

-- What the patient wrote themself (owner decision 2027-01-01): a medicine with no paper, or something to do. It has no source event, and that
-- is what marks it; a follow-up or a test still needs its verified paper.
ALTER TABLE reminders ALTER COLUMN source_event_id DROP NOT NULL;
ALTER TABLE reminders DROP CONSTRAINT IF EXISTS reminders_kind_check;
ALTER TABLE reminders ADD CONSTRAINT reminders_kind_check CHECK (kind IN ('medicine', 'follow_up', 'test', 'task'));
ALTER TABLE reminders DROP CONSTRAINT IF EXISTS reminders_source;
ALTER TABLE reminders ADD CONSTRAINT reminders_source CHECK (kind = 'medicine' OR (kind = 'task') = (source_event_id IS NULL));

-- Reminders on the phone's own screen (core/push.py; owner request 2026-12-26). A device's address at its push service and its keys are
-- encrypted; the hash finds a device again. Deleting a device deletes what was still to be sent to it.
ALTER TABLE reminders ADD COLUMN IF NOT EXISTS push boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS push_settings (
    patient_id  uuid PRIMARY KEY REFERENCES patients (id),
    enabled     boolean NOT NULL DEFAULT false,
    show_names  boolean NOT NULL DEFAULT false,  -- a medicine's name on the lock screen: the patient's own choice, off until then
    quiet_from  text,  -- "HH:MM" in Bangladesh; both or neither
    quiet_to    text,
    updated_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK ((quiet_from IS NULL) = (quiet_to IS NULL))
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id        uuid NOT NULL REFERENCES patients (id),
    device_id         text NOT NULL,
    endpoint_hash     text NOT NULL UNIQUE,
    subscription_enc  text NOT NULL,
    device_label      text,
    lang              text NOT NULL DEFAULT 'bn' CHECK (lang IN ('bn', 'en')),
    created_at        timestamptz NOT NULL DEFAULT clock_timestamp(),
    last_tried_at     timestamptz,
    last_success_at   timestamptz,
    last_result       text CHECK (last_result IN ('sent', 'failed', 'late')),
    UNIQUE (patient_id, device_id)
);

CREATE TABLE IF NOT EXISTS push_deliveries (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    subscription_id  uuid NOT NULL REFERENCES push_subscriptions (id) ON DELETE CASCADE,
    patient_id       uuid NOT NULL REFERENCES patients (id),
    reminder_id      text NOT NULL REFERENCES reminders (id),
    due_at           timestamptz NOT NULL,
    status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'late', 'cancelled')),
    attempts         int NOT NULL DEFAULT 0,
    next_attempt_at  timestamptz NOT NULL,
    token_hash       text,  -- the lock-screen buttons of this message
    action           text CHECK (action IN ('taken', 'snoozed')),
    UNIQUE (reminder_id, due_at, subscription_id)
);
CREATE INDEX IF NOT EXISTS push_deliveries_due ON push_deliveries (status, next_attempt_at);
CREATE INDEX IF NOT EXISTS push_deliveries_token ON push_deliveries (token_hash);

-- 6.2: a date of an approved vaccination schedule, announced once (vaccines.py); on the phone it is a message with no reminder behind it.
CREATE TABLE IF NOT EXISTS vaccine_notices (
    patient_id  uuid NOT NULL REFERENCES patients (id),
    dose_ref    text NOT NULL,
    sent_at     timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (patient_id, dose_ref)
);
ALTER TABLE push_deliveries ALTER COLUMN reminder_id DROP NOT NULL;
ALTER TABLE push_deliveries ADD COLUMN IF NOT EXISTS notice text CHECK (notice IN ('vaccine'));
ALTER TABLE push_deliveries DROP CONSTRAINT IF EXISTS push_deliveries_about;
ALTER TABLE push_deliveries ADD CONSTRAINT push_deliveries_about CHECK ((reminder_id IS NULL) <> (notice IS NULL));
