"""Deleting a patient's account (owner request 2026-12-26): asked for with the password, waits ACCOUNT_DELETION_DAYS, then everything goes.

On the request, at once: every consent and caregiver access ends in both directions, appointments are cancelled, reminders are paused and
every other device is signed out. The patient can still sign in, take their file, and take the request back until the last day; what
ended stays ended. After that the delivery worker (workers/deliver.py) deletes the stored images and every row about them.

What stays is the audit log, which is append-only (CLAUDE.md): it names the patient by a random id, and no row says any more whose it was.
LEGAL-PENDING: the waiting time and what the audit log may keep (device, address) are for the lawyer.
"""
import logging
import os

from swasthyoid.appointments import service as appointments
from swasthyoid.capture import storage
from swasthyoid.core import audit, consent_authz, notification, push
from swasthyoid.identity import sessions
from swasthyoid.reminders import service as reminders

log = logging.getLogger(__name__)


def waiting_days():
    """ACCOUNT_DELETION_DAYS, 14 when not set. LEGAL-PENDING."""
    raw = os.environ.get("ACCOUNT_DELETION_DAYS") or "14"
    if not raw.isdecimal() or not 1 <= int(raw) <= 365:
        raise RuntimeError("ACCOUNT_DELETION_DAYS must be a whole number of days, 1 to 365")
    return int(raw)


class HasDependents(Exception):
    """This person looks after someone whose record is neither handed over nor about to be deleted."""


def request(conn, actor, **context):
    """The patient (their password already checked) asks for the deletion. Returns the day it is done; asking again changes nothing."""
    with conn.transaction():
        due = conn.execute("SELECT deletion_due_at FROM patients WHERE id = %s FOR UPDATE", [actor.id]).fetchone()[0]
        if due is not None:
            return due
        # nobody could open the record of someone without a phone any more: it is handed over or deleted first
        if conn.execute("SELECT 1 FROM guardianships g JOIN patients p ON p.id = g.patient_id WHERE g.guardian_id = %s AND g.ended_at IS NULL "
                        "AND p.deletion_due_at IS NULL", [actor.id]).fetchone():
            raise HasDependents()
        due = conn.execute("UPDATE patients SET deletion_requested_at = clock_timestamp(), "
                           "deletion_due_at = clock_timestamp() + make_interval(days => %s) WHERE id = %s RETURNING deletion_due_at",
                           [waiting_days(), actor.id]).fetchone()[0]
        appointments.close_all(conn, actor.id)
        consent_authz.end_all_of(conn, actor.id)
        reminders.pause_all(conn, actor.id, actor)
        sessions.revoke_others(conn, actor.id, actor.session_id)
        push.forget(conn, actor.id)
        notification.enqueue(conn, recipient_id=actor.id, template_id="ACCOUNT_DELETION_PLACEHOLDER", payload={})
        audit.append(conn, action="account.delete_request", result="allow", actor_id=actor.id, actor_role=actor.role, patient_id=actor.id,
                     device_id=actor.device_id, **context)
        return due


def cancel(conn, actor, **context):
    """The patient takes the request back. False when there is none, or its day has come."""
    with conn.transaction():
        if not conn.execute("UPDATE patients SET deletion_requested_at = NULL, deletion_due_at = NULL WHERE id = %s "
                            "AND deletion_due_at > clock_timestamp() "
                            # a dependent's record cannot outlive its guardian's account
                            "AND NOT EXISTS (SELECT 1 FROM guardianships g JOIN patients w ON w.id = g.guardian_id WHERE g.patient_id = patients.id "
                            "AND g.ended_at IS NULL AND w.deletion_due_at IS NOT NULL)", [actor.id]).rowcount:
            return False
        audit.append(conn, action="account.delete_cancel", result="allow", actor_id=actor.id, actor_role=actor.role, patient_id=actor.id,
                     device_id=actor.device_id, **context)
        return True


_DOCS = "document_id IN (SELECT id FROM documents WHERE patient_id = %(me)s)"
_CONSENTS = "consent_id IN (SELECT id FROM consents WHERE patient_id = %(me)s)"
_NOTICES = "notification_id IN (SELECT id FROM notifications WHERE recipient_id = %(me)s)"
_PHONE = "phone_hash = (SELECT phone_hash FROM patients WHERE id = %(me)s)"
# Every row about a patient, in an order the foreign keys allow. test_erasure.py looks through every table for what is left out.
_ROWS = [("guardianships", "patient_id = %(me)s OR guardian_id = %(me)s"), ("vaccine_notices", None), ("push_deliveries", None), ("push_subscriptions", None), ("push_settings", None), ("reminder_logs", None), ("reminders", None), ("vital_readings", None), ("appointments", None), ("triage_sessions", None),
         ("emergency_sessions", None), ("emergency_profiles", None), ("patient_thresholds", None), ("safety_checks", None),
         ("reported_allergy_checks", None),
         ("safety_check_jobs", None), ("safety_alerts", None), ("document_readings", _DOCS), ("verifications", _DOCS),
         ("document_reviews", _DOCS), ("extraction_raw_texts", _DOCS), ("extractions", _DOCS), ("document_images", _DOCS),
         ("documents", None), ("events", None), ("consent_qr", _CONSENTS), ("consent_events", _CONSENTS), ("consents", None),
         ("notification_deliveries", _NOTICES), ("notifications", "recipient_id = %(me)s"),
         ("idempotency_keys", "actor_id = %(me)s OR endpoint LIKE '%%' || %(me)s || '%%'"), ("refresh_tokens", "subject_id = %(me)s"),
         ("otp_codes", _PHONE), ("password_failures", _PHONE), ("patients", "id = %(me)s")]


def erase_due(conn):
    """Delete every account whose day has come; returns how many. Safe to run again and from several workers: the images go first,
    and if anything fails the rows are all still there, so the next run starts over."""
    done = 0
    for (patient_id,) in conn.execute("SELECT id FROM patients WHERE deletion_due_at <= clock_timestamp() ORDER BY deletion_due_at").fetchall():
        with conn.transaction():
            if conn.execute("SELECT 1 FROM patients WHERE id = %s AND deletion_due_at <= clock_timestamp() FOR UPDATE SKIP LOCKED",
                            [patient_id]).fetchone() is None:
                continue  # another worker has it, or it is done
            conn.execute("SELECT set_config('swasthyoid.erase', %s, true)", [str(patient_id)])  # opens the append-only guards for this one
            for (key,) in conn.execute("SELECT storage_key FROM document_images JOIN documents d ON d.id = document_id "
                                       "WHERE d.patient_id = %s", [patient_id]).fetchall():
                storage.discard(key)
            for table, where in _ROWS:
                conn.execute(f"DELETE FROM {table} WHERE {where or 'patient_id = %(me)s'}", {"me": str(patient_id)})
            audit.append(conn, action="account.deleted", result="allow", actor_role="system", patient_id=patient_id)
        done += 1
        log.info("an account was deleted at its patient's request")
    return done
