"""Patient passwords (owner decision 2026-12-15). Staff keep signing in with a one-time code only.

A patient signs up with a password and signs in with their number and that password, on any device; no code. A forgotten
password is replaced with a code sent to the email the patient gave at sign-up (api/m1.py). Only a salted scrypt hash is
stored.

Wrong passwords are counted per number for 15 minutes, apart for devices that signed in to the account before, so a stranger
who keeps guessing locks only the strangers out, not the owner on their own phone. Numbers without an account are counted the
same way and answered the same, so the answers do not tell who has an account.

The limits below are security defaults, not FRD values; change them here.
"""
import hashlib
import hmac
import secrets
import unicodedata
from datetime import timedelta

from swasthyoid import pii
from swasthyoid.core import audit
from swasthyoid.identity import sessions

MIN_LENGTH, MAX_LENGTH = 8, 128
MAX_FAILURES = 5                      # wrong passwords per number (and kind of device) before password sign-in pauses ...
PAUSE = timedelta(minutes=15)         # ... until the oldest of them is this old; a reset by email still works
_SCRYPT = {"n": 2**14, "r": 8, "p": 5}
_UNUSED = "0" * 32 + "$" + "0" * 128  # checked against when there is no account, so that takes as long as a real check


def acceptable(password, phone):
    """False for a password of the wrong length or an obvious one. The web says the same before it sends anything."""
    p = unicodedata.normalize("NFKC", password)
    return (MIN_LENGTH <= len(p) <= MAX_LENGTH and len(set(p)) >= 4 and p not in "0123456789" * 2
            and p.removeprefix("+").removeprefix("88") != pii.normalize_phone(phone)[3:])


def _digest(password, salt):
    return hashlib.scrypt(unicodedata.normalize("NFKC", password).encode("utf-8", "surrogatepass"),
                          salt=bytes.fromhex(salt), **_SCRYPT).hex()


def hashed(password):
    salt = secrets.token_hex(16)
    return f"{salt}${_digest(password, salt)}"


def _matches(password, stored):
    salt, digest = stored.split("$")
    return hmac.compare_digest(_digest(password, salt), digest)


def set_password(conn, patient_id, password, **context):
    """Call only after a code sent to the patient's email was verified, or the current password was checked. Every session
    on every device ends."""
    with conn.transaction():
        row = conn.execute("UPDATE patients SET password_hash = %s, updated_at = clock_timestamp() WHERE id = %s "
                           "RETURNING phone_hash", [hashed(password), patient_id]).fetchone()
        conn.execute("DELETE FROM password_failures WHERE phone_hash = %s", [row[0]])
        sessions.revoke_all(conn, patient_id)
        audit.append(conn, action="auth.password_set", result="allow", actor_id=patient_id, actor_role="patient", **context)


def check(conn, phone, password, *, device_id, **context):
    """(patient id, None) for the right password, otherwise (None, "invalid_password" or "too_many_passwords").
    Raises ValueError for a number that is not a Bangladesh mobile number."""
    h = pii.phone_hash(phone)
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 1))", [h])  # tries sent at once are counted too
        patient_id, stored, known = conn.execute(
            "SELECT id, password_hash, EXISTS (SELECT 1 FROM refresh_tokens t WHERE t.subject_id = p.id AND t.device_id = %s) "
            "FROM patients p WHERE phone_hash = %s", [device_id, h]).fetchone() or (None, None, False)
        conn.execute("DELETE FROM password_failures WHERE phone_hash = %s AND at <= clock_timestamp() - %s", [h, PAUSE])
        failures = conn.execute("SELECT count(*) FROM password_failures WHERE phone_hash = %s AND known_device = %s",
                                [h, known]).fetchone()[0]
        right = _matches(password, stored or _UNUSED) and stored is not None
        if failures >= MAX_FAILURES:
            reason = "too_many_passwords"
        elif right:
            reason = None
            conn.execute("DELETE FROM password_failures WHERE phone_hash = %s AND known_device = %s", [h, known])
        else:
            reason = "invalid_password"
            conn.execute("INSERT INTO password_failures (phone_hash, known_device) VALUES (%s, %s)", [h, known])
        if reason:
            audit.append(conn, action="auth.password_failed", result="deny", reason=reason, actor_id=patient_id,
                         actor_role="patient" if patient_id else None, device_id=device_id, **context)
    return (None, reason) if reason else (patient_id, None)
