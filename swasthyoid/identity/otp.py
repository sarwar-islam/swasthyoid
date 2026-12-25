"""One-time codes a patient reads out (FRD M1). Nothing is sent: there is no SMS, email or push (owner decision 2026-12-25).

The code waits in the patient's own signed-in app (GET /consents), sealed until it is used, and is checked by its keyed
hash. It is tied to a kind and a reference (one consent request, assisted session or caregiver request) and works for
nothing else. No code signs anyone in: every account uses its password (identity/passwords.py). Codes are never logged,
audited or queued, and nobody but the patient gets them from the API.

The limits below are configurable security defaults, not FRD values; change them here.
"""
import hmac
import secrets
from datetime import timedelta
from uuid import uuid4

from swasthyoid import pii
from swasthyoid.core import audit

CODE_TTL = timedelta(minutes=5)
MAX_ATTEMPTS = 5                      # wrong guesses before a code is dead
MAX_REQUESTS = 5                      # codes per phone and kind ...
REQUEST_WINDOW = timedelta(minutes=15)  # ... within this window


class TooManyRequests(Exception):
    pass


def _new_code():
    return f"{secrets.randbelow(10**6):06d}"


def _code_hash(phone_hash, kind, ref, code):
    return pii.secret_hash(f"otp:{phone_hash}:{kind}:{ref}:{code}")


def create_code(conn, phone, kind, ref="", max_per_ref=None):
    """Store a new code for the patient's app to show (waiting_codes). It is returned to nobody, so no caller can leak it.
    Older codes for the same thing stop working. max_per_ref caps codes per reference."""
    phone = pii.normalize_phone(phone)
    h = pii.phone_hash(phone)
    code = _new_code()
    with conn.transaction():
        recent = conn.execute(
            "SELECT count(*) FROM otp_codes WHERE phone_hash = %s AND kind = %s AND created_at > clock_timestamp() - %s",
            [h, kind, REQUEST_WINDOW],
        ).fetchone()[0]
        if recent >= MAX_REQUESTS:
            raise TooManyRequests("too many codes requested, try again later")
        if max_per_ref is not None:
            for_ref = conn.execute(
                "SELECT count(*) FROM otp_codes WHERE phone_hash = %s AND kind = %s AND ref = %s", [h, kind, ref],
            ).fetchone()[0]
            if for_ref >= max_per_ref:
                raise TooManyRequests("too many codes for this request")
        conn.execute(
            "UPDATE otp_codes SET used_at = clock_timestamp(), code_enc = NULL "
            "WHERE phone_hash = %s AND kind = %s AND ref = %s AND used_at IS NULL",
            [h, kind, ref],
        )
        conn.execute(
            "INSERT INTO otp_codes (id, phone_hash, kind, ref, code_hash, code_enc, expires_at) "
            "VALUES (%s, %s, %s, %s, %s, %s, clock_timestamp() + %s)",
            [uuid4(), h, kind, ref, _code_hash(h, kind, ref, code), pii.encrypt(code), CODE_TTL],
        )


def waiting_codes(conn, phone, refs):
    """{ref: (code, expires_at)} of the codes that still work, for the signed-in patient whose phone this is."""
    return {ref: (pii.decrypt(sealed), expires_at) for ref, sealed, expires_at in conn.execute(
        "SELECT ref, code_enc, expires_at FROM otp_codes WHERE phone_hash = %s AND ref = ANY(%s) AND code_enc IS NOT NULL "
        "AND used_at IS NULL AND attempts < %s AND expires_at > clock_timestamp()",
        [pii.phone_hash(phone), refs, MAX_ATTEMPTS])}


def verify_code(conn, phone, code, kind, ref="", **who):
    """True once for the right, unexpired code. Every failure is audited, without the phone or the code. `who` adds audit
    context such as actor_id and patient_id."""
    try:
        h = pii.phone_hash(phone)
    except ValueError:
        h = None
    with conn.transaction():
        row = h and conn.execute(
            """SELECT id, code_hash, attempts FROM otp_codes
               WHERE phone_hash = %s AND kind = %s AND ref = %s AND used_at IS NULL
                 AND expires_at > clock_timestamp()
               ORDER BY created_at DESC LIMIT 1 FOR UPDATE""",
            [h, kind, ref],
        ).fetchone()
        if not row:
            reason = "no_valid_code"
        elif row[2] >= MAX_ATTEMPTS:
            reason = "too_many_attempts"
        elif not hmac.compare_digest(row[1], _code_hash(h, kind, ref, str(code))):
            reason = "wrong_code"
            conn.execute("UPDATE otp_codes SET attempts = attempts + 1 WHERE id = %s", [row[0]])
        else:
            reason = None
            conn.execute("UPDATE otp_codes SET used_at = clock_timestamp(), code_enc = NULL WHERE id = %s", [row[0]])
        if reason:
            audit.append(conn, action="auth.otp_failed", result="deny", reason=reason, **who)
    return reason is None
