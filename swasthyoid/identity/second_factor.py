"""The staff's second step after the password: a six-digit code from any free authenticator app (TOTP, RFC 6238), or one of
ten recovery codes that each work once.

A session that has only given the password can do nothing but set the second step up, give it, or sign out: api/deps.py actor()
asks sessions.missing_factor() on every request. A code works once (also within its 30 seconds). Wrong codes are counted per
person for 15 minutes. The secret is kept encrypted, the recovery codes only as keyed hashes.

    python -m swasthyoid.identity.second_factor reset +8801XXXXXXXXX

is for the server's operator when the only admin has lost both the phone and the recovery codes: that person then sets it up
again at the next sign-in, with their password. It is written to the audit log like the rest.
"""
import base64
import hashlib
import hmac
import re
import secrets
import sys
import time
from datetime import timedelta
from urllib.parse import quote, urlencode

from swasthyoid import db, pii
from swasthyoid.core import audit
from swasthyoid.identity import sessions

STEP, DIGITS = 30, 6                 # what every authenticator app assumes (RFC 6238's defaults, SHA-1)
DRIFT = 1                            # a phone clock may be one step off either way
MAX_FAILURES, PAUSE = 5, timedelta(minutes=15)  # security defaults, as for passwords
RECOVERY_CODES = 10


class AlreadyEnrolled(Exception):
    """The second step is set up; turn it off first to set it up on another phone."""


class NotEnrolled(Exception):
    pass


class TooManyCodes(Exception):
    pass


class WrongCode(Exception):
    pass


def code_at(secret, step=None):
    """The code of this 30-second step (the current one by default) for a base32 secret (RFC 4226 section 5.3)."""
    step = int(time.time()) // STEP if step is None else step
    digest = hmac.new(base64.b32decode(secret), step.to_bytes(8, "big"), hashlib.sha1).digest()
    at = digest[-1] & 15
    return str((int.from_bytes(digest[at:at + 4], "big") & 0x7FFFFFFF) % 10**DIGITS).zfill(DIGITS)


def _recovery_hash(user_id, code):
    return pii.secret_hash(f"recovery:{user_id}:{code}")


def begin(conn, user_id):
    """A new secret, not in force until confirm(). Asking again replaces it. {"secret", "uri"}; the page draws the QR itself."""
    secret = base64.b32encode(secrets.token_bytes(20)).decode()
    row = conn.execute(
        "INSERT INTO staff_totp (user_id, secret_enc) VALUES (%s, %s) ON CONFLICT (user_id) DO UPDATE "
        "SET secret_enc = excluded.secret_enc, last_step = 0 WHERE staff_totp.confirmed_at IS NULL RETURNING "
        "(SELECT name FROM users WHERE id = user_id)", [user_id, pii.encrypt(secret)]).fetchone()
    if row is None:
        raise AlreadyEnrolled()
    return {"secret": secret, "uri": f"otpauth://totp/{quote('SwasthyoID:' + row[0])}?"
                                     + urlencode({"secret": secret, "issuer": "SwasthyoID"})}


def _totp_right(conn, user_id, code):
    """Whether this is the app's code now. Its step is used up with it, so the same code never works twice."""
    secret_enc, last = conn.execute("SELECT secret_enc, last_step FROM staff_totp WHERE user_id = %s", [user_id]).fetchone()
    secret, now = pii.decrypt(secret_enc), int(time.time()) // STEP
    for step in range(now - DRIFT, now + DRIFT + 1):
        if step > last and hmac.compare_digest(code_at(secret, step), code):
            conn.execute("UPDATE staff_totp SET last_step = %s WHERE user_id = %s", [step, user_id])
            return True
    return False


def _check(conn, who, code, *, confirmed, **context):
    """Raises unless `code` is right now. `who` is the signed-in Actor; one person's tries are looked at one at a time."""
    digits = re.sub(r"[\s-]", "", code).upper()
    failed = None
    with conn.transaction():
        row = conn.execute("SELECT confirmed_at IS NOT NULL FROM staff_totp WHERE user_id = %s FOR UPDATE", [who.id]).fetchone()
        if row is None or row[0] != confirmed:
            raise AlreadyEnrolled() if row and row[0] else NotEnrolled()
        conn.execute("DELETE FROM second_factor_failures WHERE at <= clock_timestamp() - %s", [PAUSE])
        tries = conn.execute("SELECT count(*) FROM second_factor_failures WHERE user_id = %s", [who.id]).fetchone()[0]
        if tries >= MAX_FAILURES:
            failed = TooManyCodes
        elif re.fullmatch(r"[0-9]{%d}" % DIGITS, digits):
            failed = None if _totp_right(conn, who.id, digits) else WrongCode
        else:
            used = confirmed and conn.execute(
                "UPDATE staff_recovery_codes SET used_at = clock_timestamp() WHERE user_id = %s AND code_hash = %s "
                "AND used_at IS NULL RETURNING 1", [who.id, _recovery_hash(who.id, digits)]).fetchone()
            failed = None if used else WrongCode
        if failed is WrongCode:
            conn.execute("INSERT INTO second_factor_failures (user_id) VALUES (%s)", [who.id])
        elif failed is None:
            conn.execute("DELETE FROM second_factor_failures WHERE user_id = %s", [who.id])
        if failed:
            _log(conn, "auth.2fa_failed", who, result="deny",
                 reason="too_many_codes" if failed is TooManyCodes else "wrong_code", **context)
    if failed:  # after the block, so the count and the audit entry stay
        raise failed()


def _log(conn, action, who, result="allow", **fields):
    audit.append(conn, action=action, result=result, actor_id=who.id, actor_role=who.role, device_id=who.device_id, **fields)


def confirm(conn, who, code, **context):
    """The first right code puts the second step in force. Returns the recovery codes, shown this once. Sessions on other devices,
    which never gave a code, end."""
    _check(conn, who, code, confirmed=False, **context)
    codes = [base64.b32encode(secrets.token_bytes(7)).decode()[:10] for _ in range(RECOVERY_CODES)]
    with conn.transaction():
        conn.execute("UPDATE staff_totp SET confirmed_at = clock_timestamp() WHERE user_id = %s", [who.id])
        conn.execute("DELETE FROM staff_recovery_codes WHERE user_id = %s", [who.id])
        for c in codes:
            conn.execute("INSERT INTO staff_recovery_codes (user_id, code_hash) VALUES (%s, %s)", [who.id, _recovery_hash(who.id, c)])
        sessions.revoke_others(conn, who.id, who.session_id)
        sessions.factor_given(conn, who.id, who.session_id)
        _log(conn, "auth.2fa_enrol", who, **context)
    return [f"{c[:5]}-{c[5:]}" for c in codes]


def verify(conn, who, code, **context):
    """The app's code, or a recovery code that was not used before, opens this session."""
    _check(conn, who, code, confirmed=True, **context)
    sessions.factor_given(conn, who.id, who.session_id)
    _log(conn, "auth.2fa_verify", who, **context)


def is_on(conn, user_id):
    return conn.execute("SELECT 1 FROM staff_totp WHERE user_id = %s AND confirmed_at IS NOT NULL", [user_id]).fetchone() is not None


def recovery_left(conn, user_id):
    return conn.execute("SELECT count(*) FROM staff_recovery_codes WHERE user_id = %s AND used_at IS NULL", [user_id]).fetchone()[0]


def _forget(conn, user_id):
    conn.execute("DELETE FROM staff_recovery_codes WHERE user_id = %s", [user_id])
    return conn.execute("DELETE FROM staff_totp WHERE user_id = %s", [user_id]).rowcount


def disable(conn, who, **context):
    """The person turns their own second step off (their password was checked before). Where it is required, this session must
    set it up again before anything else."""
    with conn.transaction():
        _forget(conn, who.id)
        sessions.revoke_others(conn, who.id, who.session_id)
        _log(conn, "auth.2fa_disable", who, **context)


def reset(conn, user_id, *, admin=None, **context):
    """An admin clears another staff member's second step (lost phone); every session of theirs ends. admin=None: the operator's
    command below. Raises LookupError for an unknown person, PermissionError for an admin's own."""
    if admin and admin.id == user_id:
        raise PermissionError("an admin's own second step is reset by another admin")
    with conn.transaction():
        if conn.execute("SELECT 1 FROM users WHERE id = %s", [user_id]).fetchone() is None:
            raise LookupError("no such staff member")
        _forget(conn, user_id)
        conn.execute("DELETE FROM second_factor_failures WHERE user_id = %s", [user_id])
        sessions.revoke_all(conn, user_id)
        audit.append(conn, action="auth.2fa_reset", result="allow", resource_type="user", resource_id=user_id,
                     **({"actor_id": admin.id, "actor_role": admin.role, "device_id": admin.device_id} if admin
                        else {"actor_role": "server", "reason": "operator_command"}), **context)


def main(argv):
    if len(argv) != 2 or argv[0] != "reset":
        print("usage: python -m swasthyoid.identity.second_factor reset +8801XXXXXXXXX", file=sys.stderr)
        return 2
    with db.connect(autocommit=True) as conn:
        try:
            row = conn.execute("SELECT id FROM users WHERE phone_hash = %s", [pii.phone_hash(argv[1])]).fetchone()
        except ValueError:
            row = None
        if row is None:
            print("no staff account with this number", file=sys.stderr)
            return 1
        reset(conn, row[0])
    print("the second step is cleared; the person sets it up again at the next sign-in")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
