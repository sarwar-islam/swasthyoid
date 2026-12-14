"""One-time codes by phone (FRD M1). Only a keyed hash of each code is stored.

A code is tied to a kind and a reference (login, one consent request, one caregiver
request) and works for nothing else: the code a patient reads out to a doctor or a
caregiver cannot log anyone in. Codes are never logged, audited or queued.

A login code also belongs to the device that asked for it. Nobody else can replace it, lock it with wrong guesses or use it,
and a device that has signed in to the account before has its own allowance, so a stranger who knows a phone number cannot
keep its owner out.

The limits below are configurable security defaults, not FRD values; change them here.
"""
import hmac
import ipaddress
import secrets
from datetime import timedelta
from uuid import uuid4

from swasthyoid import pii
from swasthyoid.core import audit

CODE_TTL = timedelta(minutes=5)
MAX_ATTEMPTS = 5                      # wrong guesses before a code is dead
MAX_REQUESTS = 5                      # codes per phone and kind ...
REQUEST_WINDOW = timedelta(minutes=15)  # ... within this window
MAX_PER_NETWORK = 3                   # of those, login codes asked for from one network by devices new to the account


class TooManyRequests(Exception):
    pass


def _new_code():
    return f"{secrets.randbelow(10**6):06d}"


def _code_hash(phone_hash, kind, ref, code):
    return pii.secret_hash(f"otp:{phone_hash}:{kind}:{ref}:{code}")


def _network_hash(address):
    """A keyed hash of the client's network: the address, or for IPv6 the /64 that one customer gets whole."""
    try:
        ip = ipaddress.ip_address(address)
        ip = getattr(ip, "ipv4_mapped", None) or ip
        address = ip if ip.version == 4 else ipaddress.ip_network((ip, 64), strict=False)
    except ValueError:
        pass  # no usable address: all such requests count as one network
    return pii.secret_hash(f"network:{address}")


def request_login_code(conn, phone, send, *, device_id, address):
    """Send a login code that works only on device_id. A device that signed in to this phone's account before is held to its
    own MAX_REQUESTS. All other devices together share the phone's MAX_REQUESTS, at most MAX_PER_NETWORK from one network."""
    phone = pii.normalize_phone(phone)
    h, network = pii.phone_hash(phone), _network_hash(address)
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", [h])  # requests sent at once are counted too
        known = [r[0] for r in conn.execute(
            "SELECT DISTINCT device_id FROM refresh_tokens WHERE subject_id IN "
            "(SELECT id FROM patients WHERE phone_hash = %s UNION ALL SELECT id FROM users WHERE phone_hash = %s)", [h, h])]
        if device_id not in known:
            total, here = conn.execute(
                "SELECT count(*), count(*) FILTER (WHERE network_hash = %s) FROM otp_codes "
                "WHERE phone_hash = %s AND kind = 'login' AND created_at > clock_timestamp() - %s AND ref <> ALL(%s)",
                [network, h, REQUEST_WINDOW, known]).fetchone()
            if total >= MAX_REQUESTS or here >= MAX_PER_NETWORK:
                raise TooManyRequests("too many codes requested, try again later")
        created = create_code(conn, phone, "login", device_id, network_hash=network)
    send(*created)


def create_code(conn, phone, kind="login", ref="", max_per_ref=None, network_hash=None):
    """Store a new code (hashed) and return (normalised phone, code) for the caller to deliver.
    Older codes for the same thing stop working. max_per_ref caps codes per reference."""
    phone = pii.normalize_phone(phone)
    h = pii.phone_hash(phone)
    code = _new_code()
    with conn.transaction():
        recent = conn.execute(
            "SELECT count(*) FROM otp_codes WHERE phone_hash = %s AND kind = %s AND created_at > clock_timestamp() - %s "
            "AND (kind <> 'login' OR ref = %s)",  # a login's ref is its device: see request_login_code for the rest
            [h, kind, REQUEST_WINDOW, ref],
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
            "UPDATE otp_codes SET used_at = clock_timestamp() "
            "WHERE phone_hash = %s AND kind = %s AND ref = %s AND used_at IS NULL",
            [h, kind, ref],
        )
        conn.execute(
            "INSERT INTO otp_codes (id, phone_hash, kind, ref, code_hash, expires_at, network_hash) "
            "VALUES (%s, %s, %s, %s, %s, clock_timestamp() + %s, %s)",
            [uuid4(), h, kind, ref, _code_hash(h, kind, ref, code), CODE_TTL, network_hash],
        )
    return phone, code


def request_code(conn, phone, send, kind="login", ref=""):
    """Create a code and hand it to send(phone, code)."""
    send(*create_code(conn, phone, kind, ref))


def verify_code(conn, phone, code, kind="login", ref="", **who):
    """True once for the right, unexpired code."""
    return check_code(conn, phone, code, kind, ref, **who) is None


def check_code(conn, phone, code, kind="login", ref="", **who):
    """None once for the right, unexpired code, otherwise why it failed. Every failure is audited, without the phone or
    the code. `who` adds audit context such as actor_id and patient_id."""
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
            conn.execute("UPDATE otp_codes SET used_at = clock_timestamp() WHERE id = %s", [row[0]])
        if reason:
            audit.append(conn, action="auth.otp_failed", result="deny", reason=reason, **who)
    return reason
