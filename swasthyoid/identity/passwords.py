"""Passwords, the one way to sign in for every account (patients: owner decision 2026-12-15; staff: 2026-12-25).

Everyone signs in with their number and password, on any device; no code. A forgotten staff password is replaced by
an admin (accounts.py); a forgotten patient password by nobody (owner decision 2026-12-25). Only a salted scrypt hash is
stored. One number may hold a patient and a staff account: each has its own password and its own count
of wrong ones.

Wrong passwords are counted per number for 15 minutes, apart for devices that signed in to the account before, so a stranger
who keeps guessing locks only the strangers out, not the owner on their own phone. Numbers without an account are counted the
same way and answered the same, so the answers do not tell who has an account.

Sign-ups and wrong passwords are also counted per address and per device, so one place cannot try many numbers to see which have an
account (sign-up has to say so: without a code it cannot be hidden). A phone network may put many people behind one address, so
that limit is wide; a device names itself, so its limit only slows an honest browser down.

The limits below are security defaults, not FRD values; change them here.
"""
import hashlib
import hmac
import secrets
import unicodedata
from datetime import timedelta

from swasthyoid import pii
from swasthyoid.core import audit, push
from swasthyoid.identity import sessions

MIN_LENGTH, MAX_LENGTH = 8, 128
MAX_FAILURES = 5                      # wrong passwords per number (and kind of device) before password sign-in pauses ...
PAUSE = timedelta(minutes=15)         # ... until the oldest of them is this old
LIMITS = {  # what is counted: (from one device, from one address) in this time
    "sign_up": (10, 60, timedelta(hours=1)), "sign_in": (20, 100, PAUSE)}
_SCRYPT = {"n": 2**14, "r": 8, "p": 5}
_UNUSED = "0" * 32 + "$" + "0" * 128  # checked against when there is no account, so that takes as long as a real check


def acceptable(password, phone):
    """False for a password of the wrong length or an obvious one. The web says the same before it sends anything."""
    p = unicodedata.normalize("NFKC", password)
    return (MIN_LENGTH <= len(p) <= MAX_LENGTH and len(set(p)) >= 4 and p not in "0123456789" * 2
            and p.removeprefix("+").removeprefix("88") != pii.normalize_phone(phone)[3:])


_TABLES = {"patient": "patients", "staff": "users"}  # the kind of account: the table that holds it


def _digest(password, salt):
    return hashlib.scrypt(unicodedata.normalize("NFKC", password).encode("utf-8", "surrogatepass"),
                          salt=bytes.fromhex(salt), **_SCRYPT).hex()


def hashed(password):
    salt = secrets.token_hex(16)
    return f"{salt}${_digest(password, salt)}"


def _matches(password, stored):
    salt, digest = stored.split("$")
    return hmac.compare_digest(_digest(password, salt), digest)


def _sources(ip, device_id):
    return [pii.secret_hash(f"device:{device_id}"), pii.secret_hash(f"address:{ip}")]


def too_many_tries(conn, what, *, device_id, ip=None, user_agent=None):
    """True (and audited) when this device or address has had its share. Ask before the number is looked at, so that the answer is
    the same whether it has an account or not."""
    *most, window = LIMITS[what]
    for source, limit in zip(_sources(ip, device_id), most):
        if conn.execute("SELECT count(*) FROM door_tries WHERE source = %s AND what = %s AND at > clock_timestamp() - %s",
                        [source, what, window]).fetchone()[0] >= limit:
            audit.append(conn, action=f"auth.{what}_limit", result="deny", reason="too_many_requests", device_id=device_id, ip=ip,
                         user_agent=user_agent)
            return True
    return False


def note_try(conn, what, *, device_id, ip=None, **_):
    """shortcut: tries sent at the same moment may pass the limit by a few; take a lock per address if that ever matters."""
    conn.execute("DELETE FROM door_tries WHERE at <= clock_timestamp() - %s", [max(w for *_, w in LIMITS.values())])
    conn.execute("INSERT INTO door_tries (what, source) SELECT %s, unnest(%s::text[])", [what, _sources(ip, device_id)])


def set_password(conn, who, password, *, role="patient", admin_id=None, **context):
    """Call only after the current password was checked, or for an admin who gives a staff member a
    new one (admin_id). Every session on every device ends."""
    account = "patient" if role == "patient" else "staff"
    by = {"actor_id": admin_id, "actor_role": "admin", "resource_type": "user", "resource_id": who} if admin_id else \
        {"actor_id": who, "actor_role": role}
    with conn.transaction():
        row = conn.execute(f"UPDATE {_TABLES[account]} SET password_hash = %s, updated_at = clock_timestamp() WHERE id = %s "
                           "RETURNING phone_hash", [hashed(password), who]).fetchone()
        conn.execute("DELETE FROM password_failures WHERE phone_hash = %s AND account = %s", [row[0], account])
        sessions.revoke_all(conn, who)
        push.forget(conn, who, but_device_id=context.get("device_id"))  # the device it was changed on stays signed in
        audit.append(conn, action="auth.password_set", result="allow", **by, **context)


def check(conn, phone, password, *, device_id, account="patient", **context):
    """(account id, None) for the right password, otherwise (None, "invalid_password" or "too_many_passwords").
    Raises ValueError for a number that is not a Bangladesh mobile number."""
    h = pii.phone_hash(phone)
    role = "'patient'" if account == "patient" else "role"
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 1))", [h])  # tries sent at once are counted too
        who, stored, role, known = conn.execute(
            f"SELECT id, password_hash, {role}, EXISTS (SELECT 1 FROM refresh_tokens t WHERE t.subject_id = p.id "
            f"AND t.device_id = %s) FROM {_TABLES[account]} p WHERE phone_hash = %s", [device_id, h]).fetchone() or \
            (None, None, None, False)
        conn.execute("DELETE FROM password_failures WHERE phone_hash = %s AND at <= clock_timestamp() - %s", [h, PAUSE])
        mine = [h, account, known]
        failures = conn.execute("SELECT count(*) FROM password_failures WHERE phone_hash = %s AND account = %s "
                                "AND known_device = %s", mine).fetchone()[0]
        right = _matches(password, stored or _UNUSED) and stored is not None
        if failures >= MAX_FAILURES:
            reason = "too_many_passwords"
        elif right:
            reason = None
            conn.execute("DELETE FROM password_failures WHERE phone_hash = %s AND account = %s AND known_device = %s", mine)
        else:
            reason = "invalid_password"
            conn.execute("INSERT INTO password_failures (phone_hash, account, known_device) VALUES (%s, %s, %s)", mine)
            note_try(conn, "sign_in", device_id=device_id, **context)
        if reason:
            audit.append(conn, action="auth.password_failed", result="deny", reason=reason, actor_id=who, actor_role=role,
                         device_id=device_id, **context)
    return (None, reason) if reason else (who, None)
