-- Takes back what the release "end-to-end improvements" (December 2026) added to the database, for a return to the release
-- before it. How to run it: docs/DEPLOYMENT.md, "Going back a release". Only with the API and the workers stopped, in one
-- transaction. The older release puts its own triggers and functions back when it starts (every schema.sql is applied again).
--
-- It refuses while it would lose what cannot be made again, until the operator says that a backup exists:
--   PGOPTIONS='-c swasthyoid.backup_taken=yes'
DO $$
BEGIN
    IF coalesce(current_setting('swasthyoid.backup_taken', true), '') <> 'yes' AND (
        EXISTS (SELECT 1 FROM guardianships)
        OR EXISTS (SELECT 1 FROM patients WHERE deletion_due_at IS NOT NULL OR policy_version IS NOT NULL)
        OR EXISTS (SELECT 1 FROM rules WHERE rule_type IN ('first_aid', 'vaccine_schedule'))) THEN
        RAISE EXCEPTION 'family links, accepted policies, waiting deletions or approved content would be lost: take a backup first (docs/DEPLOYMENT.md)';
    END IF;
EXCEPTION WHEN undefined_table OR undefined_column THEN
    NULL;  -- already taken back
END $$;

DROP TABLE IF EXISTS push_deliveries, push_subscriptions, push_settings, vaccine_notices, reported_allergy_checks,
    door_tries, staff_recovery_codes, staff_totp, second_factor_failures, guardianships;

ALTER TABLE reminders DROP COLUMN IF EXISTS push;
ALTER TABLE refresh_tokens DROP COLUMN IF EXISTS second_factor_at;
ALTER TABLE users DROP COLUMN IF EXISTS policy_version, DROP COLUMN IF EXISTS policy_accepted_at;
ALTER TABLE patients DROP COLUMN IF EXISTS policy_version, DROP COLUMN IF EXISTS policy_accepted_at,
    DROP COLUMN IF EXISTS deletion_requested_at, DROP COLUMN IF EXISTS deletion_due_at;

-- the older release does not know these fields and kinds of rule, and its checks would stop it from starting
UPDATE emergency_profiles SET fields = array_remove(fields, 'reported_allergies') WHERE 'reported_allergies' = ANY (fields);
ALTER TABLE emergency_profiles DROP CONSTRAINT IF EXISTS emergency_profiles_fields_check;
ALTER TABLE emergency_profiles ADD CONSTRAINT emergency_profiles_fields_check
    CHECK (fields <@ ARRAY['blood_group', 'allergies', 'active_medications', 'conditions', 'emergency_contacts']);

ALTER TABLE rules DISABLE TRIGGER rules_guard;
DELETE FROM rules WHERE rule_type IN ('first_aid', 'vaccine_schedule');
ALTER TABLE rules ENABLE TRIGGER rules_guard;
ALTER TABLE rules DROP COLUMN IF EXISTS withdrawn_by, DROP COLUMN IF EXISTS withdrawn_at;
ALTER TABLE rules DROP CONSTRAINT IF EXISTS rules_status_check;
ALTER TABLE rules ADD CONSTRAINT rules_status_check CHECK (status IN ('draft', 'approved', 'rejected', 'superseded'));
