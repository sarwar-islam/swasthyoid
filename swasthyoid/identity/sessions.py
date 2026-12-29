"""Short-lived JWT access tokens and device-bound, rotating refresh tokens (FRD M1).

JWT_SECRET comes from the environment; there is no default.
The lifetimes are security defaults, not FRD values; change them here.
"""
import os
import secrets
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import jwt
from psycopg.rows import dict_row

from swasthyoid import pii
from swasthyoid.core import audit, notification, push

ACCESS_TTL = timedelta(minutes=15)
REFRESH_TTL = timedelta(days=30)
# W2 owner decision (a), 2026-11-17: a session with no request for this long ends (audited "session_idle").
IDLE_TIMEOUT = {"patient": timedelta(minutes=30)}
STAFF_IDLE_TIMEOUT = timedelta(minutes=15)


# owner request 2026-12-26: a second step after the password (identity/second_factor.py). Always for these two; for doctors and
# verifiers too, unless the role is named in SECOND_FACTOR_OPTIONAL_ROLES. Someone who set it up is always asked for it.
_ALWAYS_SECOND_FACTOR = {"clinical_reviewer", "admin"}


def optional_second_factor():
    """The roles in SECOND_FACTOR_OPTIONAL_ROLES (comma-separated; doctor and verifier only). RuntimeError for any other."""
    roles = {r.strip() for r in os.environ.get("SECOND_FACTOR_OPTIONAL_ROLES", "").split(",") if r.strip()}
    if roles - {"doctor", "verifier"}:
        raise RuntimeError("SECOND_FACTOR_OPTIONAL_ROLES may name only doctor and verifier")
    return roles


def missing_factor(conn, subject_id, role, session_id):
    """What this session still lacks before it may do anything: "verify" (the code), "enrol" (no second step set up yet, and the
    role needs one) or None. A patient has none."""
    if role == "patient":
        return None
    enrolled, given = conn.execute(
        "SELECT EXISTS (SELECT 1 FROM staff_totp WHERE user_id = %s AND confirmed_at IS NOT NULL), EXISTS (SELECT 1 FROM "
        "refresh_tokens WHERE subject_id = %s AND session_id = %s AND second_factor_at IS NOT NULL AND revoked_at IS NULL)",
        [subject_id, subject_id, session_id]).fetchone()
    if enrolled:
        return None if given else "verify"
    return "enrol" if role in _ALWAYS_SECOND_FACTOR or role not in optional_second_factor() else None


def factor_given(conn, subject_id, session_id):
    conn.execute("UPDATE refresh_tokens SET second_factor_at = clock_timestamp() WHERE subject_id = %s AND session_id = %s "
                 "AND revoked_at IS NULL", [subject_id, session_id])


def idle_timeout(role):
    return IDLE_TIMEOUT.get(role, STAFF_IDLE_TIMEOUT)


class InvalidSession(Exception):
    pass


def _token_hash(token):
    return pii.secret_hash("refresh:" + token)


# UX-3c: (marker in the user-agent, name), first match wins; order matters (Edge and Opera also say "Chrome").
_BROWSERS = (("Edg/", "Edge"), ("OPR/", "Opera"), ("SamsungBrowser/", "Samsung Internet"), ("Firefox/", "Firefox"),
             ("Chrome/", "Chrome"), ("Safari/", "Safari"))
_SYSTEMS = (("Android", "Android"), ("iPhone", "iOS"), ("iPad", "iOS"), ("Windows", "Windows"), ("Mac OS X", "macOS"),
            ("CrOS", "ChromeOS"), ("Linux", "Linux"))


def device_label(user_agent):
    """A device family such as "Chrome · Android", or None. Only this label is stored or shown, never the user-agent."""
    ua = user_agent or ""
    browser = next((name for mark, name in _BROWSERS if mark in ua), None)
    system = next((name for mark, name in _SYSTEMS if mark in ua), None)
    return " · ".join(p for p in (browser, system) if p) or None


def access_token(conn, subject_id, role, device_id, session_id):
    """`second_factor` tells the page what to ask for next; the server never reads it back (deps.actor asks the database)."""
    now, missing = datetime.now(timezone.utc), missing_factor(conn, subject_id, role, session_id)
    return jwt.encode(
        {"sub": str(subject_id), "role": role, "device_id": device_id, "sid": str(session_id), "iat": now, "exp": now + ACCESS_TTL,
         **({"second_factor": missing} if missing else {})},
        os.environ["JWT_SECRET"], algorithm="HS256",
    )


def _new_tokens(conn, subject_id, role, device_id, last_seen_at=None, session_id=None, label=None, second_factor_at=None):
    refresh_token, session_id = secrets.token_urlsafe(32), session_id or uuid4()
    conn.execute(  # a rotated token keeps its session's last activity: a silent refresh is not activity
        "INSERT INTO refresh_tokens (id, subject_id, role, device_id, token_hash, expires_at, last_seen_at, session_id, "
        "device_label, second_factor_at) VALUES (%s, %s, %s, %s, %s, clock_timestamp() + %s, coalesce(%s, clock_timestamp()), %s, %s, %s)",
        [uuid4(), subject_id, role, device_id, _token_hash(refresh_token), REFRESH_TTL, last_seen_at,
         session_id, label, second_factor_at],
    )
    return {"access_token": access_token(conn, subject_id, role, device_id, session_id), "refresh_token": refresh_token}


def issue_tokens(conn, *, subject_id, role, device_id, ip=None, user_agent=None, second_factor=False):
    """Log a subject in on a device. Call only after their password was checked. A patient is told in their inbox when
    the device is new to the account (not for the very first one; staff have no inbox). `second_factor`: the session this one
    follows had given it (a changed password)."""
    with conn.transaction():
        known = conn.execute("SELECT bool_or(device_id = %s) FROM refresh_tokens WHERE subject_id = %s",
                             [device_id, subject_id]).fetchone()[0]  # None: the first sign-in ever
        if role == "patient" and known is False:
            notification.enqueue(conn, recipient_id=subject_id, template_id="NEW_DEVICE_PLACEHOLDER",
                                 payload={"device": device_label(user_agent)})
        push.forget_others_here(conn, subject_id, device_id)
        tokens = _new_tokens(conn, subject_id, role, device_id, label=device_label(user_agent),
                             second_factor_at=datetime.now(timezone.utc) if second_factor else None)
        audit.append(conn, action="auth.login", result="allow", actor_id=subject_id, actor_role=role,
                     device_id=device_id, ip=ip, user_agent=user_agent)
    return tokens


def read_access_token(token):
    """Claims of a valid access token; raises jwt.InvalidTokenError otherwise."""
    return jwt.decode(token, os.environ["JWT_SECRET"], algorithms=["HS256"],
                      options={"require": ["sub", "role", "device_id", "exp"]})


def refresh(conn, refresh_token, device_id):
    """Swap a refresh token for a new pair. Each token works once and only on its device."""
    with conn.transaction():
        row = conn.cursor(row_factory=dict_row).execute(
            "SELECT *, expires_at <= clock_timestamp() AS expired, "
            "last_seen_at <= clock_timestamp() - CASE WHEN role = 'patient' THEN %s ELSE %s END AS idle "
            "FROM refresh_tokens WHERE token_hash = %s FOR UPDATE",
            [IDLE_TIMEOUT["patient"], STAFF_IDLE_TIMEOUT, _token_hash(str(refresh_token))],
        ).fetchone()
        tokens = reason = None
        if row is None:
            reason = "unknown_token"
        elif row["device_id"] != device_id:
            reason = "device_mismatch"
        elif row["revoked_at"] is not None:
            reason = "token_reused"  # a used token came back: assume theft, end this device's sessions
            conn.execute(
                "UPDATE refresh_tokens SET revoked_at = clock_timestamp() "
                "WHERE subject_id = %s AND device_id = %s AND revoked_at IS NULL",
                [row["subject_id"], row["device_id"]],
            )
        elif row["expired"]:
            reason = "expired"
        elif row["idle"]:
            reason = "session_idle"
            revoke_device(conn, row["subject_id"], row["device_id"])
        else:
            conn.execute("UPDATE refresh_tokens SET revoked_at = clock_timestamp() WHERE id = %s", [row["id"]])
            tokens = _new_tokens(conn, row["subject_id"], row["role"], device_id, row["last_seen_at"], row["session_id"],
                                 row["device_label"], row["second_factor_at"])
        if reason:
            audit.append(conn, action="auth.refresh_failed", result="deny", reason=reason,
                         actor_id=row and row["subject_id"], device_id=device_id)
    if reason:  # raised after the block so the audit entry and revocations are kept
        raise InvalidSession(reason)
    return tokens


def touch(conn, subject_id, role, device_id):
    """"live" (and the request counts as activity), "idle" (no request within idle_timeout: the session is ended now) or
    "ended". A device's session is live while it holds an unrevoked, unexpired refresh token that was active recently.
    Logging out, a reused refresh token and suspension revoke them, so the access token stops at once, not at ACCESS_TTL."""
    live = "subject_id = %s AND device_id = %s AND revoked_at IS NULL AND expires_at > clock_timestamp()"
    # shortcut: one write per request; throttle it (only when last_seen_at is a minute old) if it shows up under load
    if conn.execute(f"UPDATE refresh_tokens SET last_seen_at = clock_timestamp() WHERE {live} "
                    "AND last_seen_at > clock_timestamp() - %s RETURNING 1",
                    [subject_id, device_id, idle_timeout(role)]).fetchone():
        return "live"
    idle = conn.execute(f"UPDATE refresh_tokens SET revoked_at = clock_timestamp() WHERE {live} RETURNING 1",
                        [subject_id, device_id]).fetchone()
    return "idle" if idle else "ended"


def revoke_device(conn, subject_id, device_id):
    """End this device's session (logout, or idle: then its reminders still come, core/push.py)."""
    return conn.execute(
        "UPDATE refresh_tokens SET revoked_at = clock_timestamp() "
        "WHERE subject_id = %s AND device_id = %s AND revoked_at IS NULL", [subject_id, device_id]).rowcount


class NotYourSession(Exception):
    """No such session for this account (someone else's looks the same: 404)."""


class CurrentSession(Exception):
    """The session of the device asking; Sign out ends it."""


_LIVE = "revoked_at IS NULL AND expires_at > clock_timestamp()"


def list_sessions(conn, subject_id, device_id):
    """This account's live sessions, most recently active first. `current` marks the asking device."""
    rows = conn.cursor(row_factory=dict_row).execute(
        f"SELECT session_id AS id, max(device_label) AS device, min(created_at) AS started_at, "
        f"max(last_seen_at) AS last_seen_at, bool_or(device_id = %s) AS current FROM refresh_tokens "
        f"WHERE subject_id = %s GROUP BY session_id HAVING bool_or({_LIVE}) ORDER BY current DESC, last_seen_at DESC",
        [device_id, subject_id]).fetchall()
    return rows


def revoke_session(conn, subject_id, session_id, device_id):
    """End one of this account's other sessions. Idempotent: an ended session stays ended. Returns tokens revoked."""
    row = conn.execute("SELECT bool_or(device_id = %s) FROM refresh_tokens WHERE subject_id = %s AND session_id = %s",
                       [device_id, subject_id, session_id]).fetchone()
    if row[0] is None:
        raise NotYourSession()
    if row[0]:
        raise CurrentSession()
    push.forget(conn, subject_id, device_id=conn.execute("SELECT max(device_id) FROM refresh_tokens WHERE session_id = %s", [session_id]).fetchone()[0])
    return conn.execute("UPDATE refresh_tokens SET revoked_at = clock_timestamp() "
                        "WHERE subject_id = %s AND session_id = %s AND revoked_at IS NULL", [subject_id, session_id]).rowcount


def revoke_others(conn, subject_id, session_id):
    """End every session of a subject but this one."""
    push.forget(conn, subject_id, but_device_id=conn.execute("SELECT max(device_id) FROM refresh_tokens WHERE session_id = %s", [session_id]).fetchone()[0])
    return conn.execute("UPDATE refresh_tokens SET revoked_at = clock_timestamp() WHERE subject_id = %s "
                        "AND session_id IS DISTINCT FROM %s AND revoked_at IS NULL", [subject_id, session_id]).rowcount


def revoke_all(conn, subject_id):
    """End every session of a subject (suspension, phone change). Access tokens run out within ACCESS_TTL."""
    return conn.execute(
        "UPDATE refresh_tokens SET revoked_at = clock_timestamp() WHERE subject_id = %s AND revoked_at IS NULL",
        [subject_id],
    ).rowcount
