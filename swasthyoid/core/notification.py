"""C3 — notification queue and delivery (FRD section 4.3).

enqueue() only writes a row, inside the caller's transaction, so the health event
or audit record it belongs to never depends on delivery (invariant 7). A worker
calls deliver_due() to send: each channel in order, retry with backoff, and after
the last attempt an in-app fallback plus an audit entry.

A channel is (name, send) where send(notification_row) raises on failure. Real push
and SMS gateways are not chosen yet; tests pass fakes.

PLACEHOLDER: message text. Rows carry template_id and payload only. Bangla wording
needs the lawyer (consent notices) and the clinical reviewer (vitals, emergency).
PLACEHOLDER: quiet hours (Asia/Dhaka) are not implemented; the FRD gives no hours.
W3: workers/deliver.py runs deliver_due in a loop. Each attempt is claim -> send -> record: the claim commits the
attempt number and pushes the row out of reach for CLAIM_LEASE, the gateway is called with no lock held, and the result is
recorded only if this worker's claim still stands. The attempt key (notification id : attempt) goes to the gateway so it
can drop a repeat; a worker that dies after sending leaves the row due again once the lease ends (at-least-once).
"""
import json
import logging
import os
import urllib.error
import urllib.request
from datetime import timedelta
from uuid import uuid4

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from swasthyoid import pii
from swasthyoid.core import audit

CLAIM_LEASE = timedelta(minutes=5)  # longer than any gateway call; a claim older than this is taken again
log = logging.getLogger(__name__)


def send_code_dev(phone, code, context=None):
    """DEV ONLY one-time-code sender: writes the code to the log instead of sending an SMS.
    Reachable only with DEV_LOG_CODES=1 and APP_ENV=development (see api/deps.py).

    PLACEHOLDER: the real SMS gateway is not chosen. Codes do not go through the queue
    below, because a queued row would store the code and a new phone has no recipient id yet.
    """
    logging.getLogger(__name__).warning("DEV one-time code for ...%s: %s", phone[-3:], code)


# The patient's emails: a code (reset, or proving a new address) or a security notice with none. Bangla, then English.
EMAILS = {
    "reset": ("SwasthyoID password reset code",
              "SwasthyoID: পাসওয়ার্ড বদলানোর কোড {code}। ৫ মিনিট কাজ করবে। কাউকে বলবেন না।\n\n"
              "SwasthyoID: your password reset code is {code}. It works for 5 minutes. Do not share it.\n\n"
              "এই অনুরোধ আপনি না করে থাকলে কিছু করতে হবে না। / If you did not ask for this, do nothing."),
    "verify": ("SwasthyoID email confirmation code",
               "SwasthyoID: এই ইমেইল আপনার অ্যাকাউন্টে যোগ করার কোড {code}। ৫ মিনিট কাজ করবে। কাউকে বলবেন না।\n\n"
               "SwasthyoID: the code to add this email to your account is {code}. It works for 5 minutes. Do not share it.\n\n"
               "এই অনুরোধ আপনি না করে থাকলে কিছু করতে হবে না। / If you did not ask for this, do nothing."),
    "password_changed": ("Your SwasthyoID password was changed",
                         "আপনার SwasthyoID পাসওয়ার্ড বদলানো হয়েছে, আর সব ডিভাইস থেকে লগআউট হয়েছে। আপনি না করে থাকলে "
                         "“পাসওয়ার্ড ভুলে গেছেন?” দিয়ে এখনই নতুন পাসওয়ার্ড দিন।\n\n"
                         "Your SwasthyoID password was changed and every device was signed out. If this was not you, set a "
                         "new one now with “Forgot your password?”."),
    "email_changed": ("Your SwasthyoID email was changed",
                      "আপনার SwasthyoID অ্যাকাউন্টের ইমেইল বদলানো হয়েছে। পাসওয়ার্ড ভুলে গেলে কোড এখন নতুন ঠিকানায় যাবে। "
                      "আপনি না করে থাকলে আপনার পাসওয়ার্ড অন্য কেউ জানে।\n\n"
                      "The email of your SwasthyoID account was changed. Reset codes now go to the new address. If this "
                      "was not you, someone else knows your password."),
    "phone_changed": ("Your SwasthyoID mobile number was changed",
                      "আপনার SwasthyoID অ্যাকাউন্টের মোবাইল নম্বর বদলানো হয়েছে। এখন থেকে নতুন নম্বর দিয়ে সাইন ইন করতে হবে। "
                      "আপনি না করে থাকলে আপনার পাসওয়ার্ড অন্য কেউ জানে।\n\n"
                      "The mobile number of your SwasthyoID account was changed. Sign in with the new number from now on. If this "
                      "was not you, someone else knows your password."),
}


def send_email_dev(email, purpose, code=None):
    """DEV ONLY: writes the email's purpose and code to the log instead of sending it (same opt-in as send_code_dev)."""
    log.warning("DEV %s email to an address at ...%s: %s", purpose, email.rsplit("@", 1)[-1][-6:], code or "-")


def send_email(email, purpose, code=None):
    """One of EMAILS through Brevo's API (owner decision 2026-12-15: no paid service; its free plan is a daily allowance).
    BREVO_API_KEY and EMAIL_FROM come from the environment (api/deps.py get_email_sender). A failure is logged without the
    address or the code; the patient asks again."""
    subject, text = EMAILS[purpose]
    body = {"sender": {"name": "SwasthyoID", "email": os.environ["EMAIL_FROM"]}, "to": [{"email": email}],
            "subject": subject, "textContent": text.format(code=code)}
    request = urllib.request.Request("https://api.brevo.com/v3/smtp/email", data=json.dumps(body).encode(), method="POST",
                                     headers={"api-key": os.environ["BREVO_API_KEY"], "Content-Type": "application/json",
                                              "Accept": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=15):
            pass
    except (urllib.error.URLError, TimeoutError) as e:
        log.error("%s email not sent: %s", purpose, getattr(e, "code", type(e).__name__))


def enqueue(conn, *, recipient_id, template_id, payload):
    """Persist one notification as queued and return the row. Sends nothing."""
    return conn.cursor(row_factory=dict_row).execute(
        "INSERT INTO notifications (id, recipient_id, template_id, payload) VALUES (%s, %s, %s, %s) RETURNING *",
        [uuid4(), recipient_id, template_id, Jsonb(payload)],
    ).fetchone()


def _record(conn, notification_id, channel, attempt, error):
    conn.execute(
        "INSERT INTO notification_deliveries (id, notification_id, channel, attempt, status, error) "
        "VALUES (%s, %s, %s, %s, %s, %s) ON CONFLICT (notification_id, channel, attempt) DO NOTHING",
        [uuid4(), notification_id, channel, attempt, "failed" if error else "sent", error],
    )


def attempt_key(n):
    """The idempotency key a gateway gets for this attempt: the same notification and attempt never send twice."""
    return f"{n['id']}:{n['attempts']}"


def _claim(conn, lease):
    """Take the next due notification for one attempt: commit the attempt number and hide the row for `lease`."""
    with conn.transaction():
        return conn.cursor(row_factory=dict_row).execute(
            """UPDATE notifications SET attempts = attempts + 1, next_attempt_at = clock_timestamp() + %s
               WHERE id = (SELECT id FROM notifications WHERE status = 'queued' AND next_attempt_at <= clock_timestamp()
                           ORDER BY created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED)
               RETURNING *""", [lease]).fetchone()


def _deliver_one(conn, channels, max_attempts, backoff, lease=CLAIM_LEASE):
    n = _claim(conn, lease)
    if n is None:
        return False
    attempt = n["attempts"]
    results, error = [], "no channels configured"
    for name, send in channels:  # no transaction or lock held while a gateway is called
        try:
            send(n)
            error = None
        except Exception as e:  # any gateway failure moves on to the next channel
            error = f"{type(e).__name__}: {e}"[:500]
        results.append((name, error))
        if error is None:
            break
    with conn.transaction():
        # Record only if the claim still stands: a worker whose lease ran out lost the row to another one.
        if conn.execute("SELECT 1 FROM notifications WHERE id = %s AND attempts = %s AND status = 'queued' FOR UPDATE",
                        [n["id"], attempt]).fetchone() is None:
            return True
        for name, err in results:
            _record(conn, n["id"], name, attempt, err)
        status = "queued"
        if error is None:
            status = "delivered"
        elif attempt >= max_attempts:
            status = "fallback_in_app"
            _record(conn, n["id"], "in_app", attempt, None)
            audit.append(conn, action="notification.failure", result="failed", reason=error,
                         resource_type="notification", resource_id=n["id"])
        conn.execute("UPDATE notifications SET status = %s, next_attempt_at = clock_timestamp() + %s WHERE id = %s",
                     [status, backoff * 2 ** (attempt - 1), n["id"]])
    return True


def in_app_channel(n):
    """The inbox already shows every notification (B3), so this channel has nothing to send."""


def _phone(conn, recipient_id):
    row = conn.execute("SELECT phone_enc FROM patients WHERE id = %s UNION ALL SELECT phone_enc FROM users WHERE id = %s",
                       [recipient_id, recipient_id]).fetchone()
    if row is None:
        raise LookupError("recipient has no phone")
    return pii.decrypt(row[0])


def sms_console_channel(conn):
    """DEV/DEMO SMS channel: logs the template id and the phone's last three digits only, never the number, the
    payload or any text. PLACEHOLDER (S2): the real SMS gateway is not chosen; it gets attempt_key(n) to drop repeats."""
    def send(n):
        log.info("sms_console template=%s to=...%s key=%s", n["template_id"], _phone(conn, n["recipient_id"])[-3:],
                 attempt_key(n))
    return send


def deliver_due(conn, channels, *, max_attempts=3, backoff=timedelta(minutes=1), limit=100):
    """Try every due notification once and return how many were tried. Safe to run from
    several workers. Delivery is at-least-once: a crash after sending resends later."""
    done = 0
    while done < limit and _deliver_one(conn, channels, max_attempts, backoff):
        done += 1
    return done


# The in-app kind of each template the patient's inbox shows (B3; owner decisions 2026-11-16). Consent, caregiver,
# emergency-access, new-device, password and email notices are security notices: there is no setting to switch them off (FRD 4.3). Others stay out.
INBOX_KINDS = {
    "CONSENT_REQUEST_PLACEHOLDER": "consent_request",
    "CONSENT_GRANTED_PLACEHOLDER": "consent_granted",
    "CAREGIVER_REQUEST_PLACEHOLDER": "caregiver_request",
    "CAREGIVER_GRANTED_PLACEHOLDER": "caregiver_granted",
    "EMERGENCY_ACCESS_PLACEHOLDER": "emergency_access",  # written by M10 (B7)
    "NEW_DEVICE_PLACEHOLDER": "new_device",  # a sign-in from a device new to the account (identity/sessions.py)
    "PASSWORD_CHANGED_PLACEHOLDER": "password_changed",  # from the account page (api/m1.py), not by a reset code
    "EMAIL_CHANGED_PLACEHOLDER": "email_changed",
    "PHONE_CHANGED_PLACEHOLDER": "phone_changed",
    # M13 (P6): a home reading an approved threshold rule called critical or flagged. The text is that rule version's own
    # approved explanation, read when shown. No quiet-hours bypass: there is no approved policy (safeguard 2).
    "VITAL_CRITICAL_PLACEHOLDER": "vital_critical",
    "VITAL_FLAGGED_PLACEHOLDER": "vital_flagged",
    "REMINDER_PLACEHOLDER": "reminder",  # M8: a clock time the patient picked has come (reminders/service.py fire_due)
}
INBOX_LIMIT = 100


def inbox(conn, recipient_id, limit=INBOX_LIMIT):
    """In-app inbox: the recipient's newest notifications, whatever happened to push or SMS delivery (B3). The in-app
    copy is always there; a delivery failure only adds the audit entry."""
    return conn.cursor(row_factory=dict_row).execute(
        # an old reminder says nothing, and several a day would push the security notices out of the limit
        "SELECT * FROM notifications WHERE recipient_id = %s "
        "AND (template_id <> 'REMINDER_PLACEHOLDER' OR created_at > clock_timestamp() - interval '1 day') ORDER BY created_at DESC, id LIMIT %s",
        [recipient_id, limit],
    ).fetchall()


def mark_read(conn, notification_id, recipient_id):
    """Mark one of the recipient's notifications read (once; a repeat keeps the first time). None if not theirs."""
    return conn.cursor(row_factory=dict_row).execute(
        "UPDATE notifications SET read_at = COALESCE(read_at, clock_timestamp()) "
        "WHERE id = %s AND recipient_id = %s RETURNING *",
        [notification_id, recipient_id],
    ).fetchone()
