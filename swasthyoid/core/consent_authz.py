"""C1 — consent and authorization (FRD section 4.1).

First the pure decision logic, then the consent store. The caller loads the consent
with find(), calls authorize_access, and MUST write the C2 audit entry for every
decision, allow or deny.
"""
import secrets
from dataclasses import dataclass
from datetime import timedelta
from types import SimpleNamespace
from uuid import UUID, uuid4

import psycopg
from psycopg.rows import dict_row

from swasthyoid import pii
from swasthyoid.core import audit

# FRD v4: REFERRAL and DISPENSING went with M9 and M11 (DECISIONS.md, "Scope reduction"). APPOINTMENT came back on 2026-12-26 in
# a smaller form: a doctor reads one booking request, never the record (appointments/service.py).
# ASSISTED_CAPTURE (B4b, owner approval 2026-11-16): a verifier's short session for a present patient, opened by the code
# the patient reads out (FRD M3).
PURPOSES = {"TIMELINE", "EMERGENCY", "CLOUD_AI", "CAREGIVER", "ASSISTED_CAPTURE", "APPOINTMENT"}

# Consent state machine, FRD section 4.1, plus pending -> declined (the patient says no;
# FRD change recorded in docs/DECISIONS.md). expired, revoked and declined are terminal.
TRANSITIONS = {
    "pending": {"active", "expired", "declined"},
    "declined": set(),
    "active": {"expired", "revoked", "suspended"},
    "suspended": {"active", "revoked"},
    "expired": set(),
    "revoked": set(),
}


def transition(status, target):
    """Return target if the move is allowed by the state machine, else raise."""
    if target not in TRANSITIONS.get(status, ()):
        raise ValueError(f"illegal consent transition: {status} -> {target}")
    return target


@dataclass(frozen=True)
class AccessRequest:
    purpose: str
    data_categories: frozenset


@dataclass(frozen=True)
class Consent:
    id: str
    patient_id: str
    grantee_id: str
    purpose: str
    status: str
    allowed_categories: frozenset
    expires_at: object  # tz-aware datetime; a consent without an expiry is denied


@dataclass(frozen=True)
class Decision:
    allowed: bool
    reason: str | None = None
    consent_id: str | None = None


def deny(reason):
    return Decision(False, reason)


def authorize_access(req, user, patient, consent, now):
    """Decide one non-patient access. `now` is server time, never client time."""
    try:
        return _authorize(req, user, patient, consent, now)
    except Exception:
        return deny("authorization_error")  # fail closed (FRD invariant 8)


def _authorize(req, user, patient, consent, now):
    if not (user.is_verified is True and user.is_active is True):
        return deny("user_not_verified")
    if req.purpose not in PURPOSES:
        return deny("unknown_purpose")
    if req.purpose == "EMERGENCY":
        # Emergency access never rides on a consent: it goes through check_emergency below (M10, B7), and only while
        # the server flag is on. A consent-based request for it is always denied.
        return deny("emergency_not_enabled")
    if consent is None:
        return deny("consent_required")
    if consent.patient_id != patient.id:
        return deny("patient_mismatch")
    if consent.grantee_id != user.id:
        return deny("grantee_mismatch")
    if consent.purpose != req.purpose:
        return deny("purpose_mismatch")
    if consent.status != "active":
        return deny("not_active")
    if consent.expires_at is None or now > consent.expires_at:
        return deny("expired")
    if not req.data_categories or not req.data_categories <= consent.allowed_categories:
        return deny("category_not_allowed")
    return Decision(True, consent_id=consent.id)


# ---- Consent store (PostgreSQL). Every change is written to consent_events and to
# the C2 audit log in the same transaction: if the audit write fails, the change fails.

def _now(conn):
    return conn.execute("SELECT clock_timestamp()").fetchone()[0]  # server time only


def _log(conn, row, action, actor_id):
    conn.execute(
        "INSERT INTO consent_events (id, consent_id, action, actor_id) VALUES (%s, %s, %s, %s)",
        [uuid4(), row["id"], action, actor_id],
    )
    audit.append(
        conn, action=f"consent.{action}", result="allow", actor_id=actor_id, patient_id=row["patient_id"],
        consent_id=row["id"], purpose=row["purpose"],
    )


def _change(conn, consent_id, target, action, actor_id, patient_only=False, **cols):
    """Move one consent to `target` if the state machine allows it; return the new row."""
    with conn.transaction():
        cur = conn.cursor(row_factory=dict_row)
        row = cur.execute("SELECT * FROM consents WHERE id = %s FOR UPDATE", [consent_id]).fetchone()
        if row is None:
            raise LookupError("consent not found")
        if patient_only and (actor_id is None or UUID(str(actor_id)) != row["patient_id"]):
            raise PermissionError("only the patient may do this")
        cols["status"] = transition(row["status"], target)
        sets = ", ".join(f"{c} = %s" for c in cols)  # column names come from this module only
        row = cur.execute(
            f"UPDATE consents SET {sets}, updated_at = clock_timestamp() WHERE id = %s RETURNING *",
            [*cols.values(), consent_id],
        ).fetchone()
        _log(conn, row, action, actor_id)
        return row


def create(conn, *, patient_id, grantee_id, grantee_role, purpose, allowed_categories, consent_version,
           policy_version, actor_id, requested_ttl=None, method=None):
    """Record a consent request as `pending`. It grants nothing until activated. `method` is how the patient
    is to confirm it (OTP or QR), so they can be told how to answer; activation writes the method actually used."""
    with conn.transaction():
        row = conn.cursor(row_factory=dict_row).execute(
            """INSERT INTO consents (id, patient_id, grantee_id, grantee_role, purpose, allowed_categories, status,
                   consent_version, policy_version, requested_ttl, method)
               VALUES (%s, %s, %s, %s, %s, %s, 'pending', %s, %s, %s, %s) RETURNING *""",
            [uuid4(), patient_id, grantee_id, grantee_role, purpose, sorted(allowed_categories), consent_version,
             policy_version, requested_ttl, method],
        ).fetchone()
        _log(conn, row, "create", actor_id)
        return row


def activate(conn, consent_id, *, method, expires_at, actor_id):
    """pending -> active. The caller must already have verified the patient's confirmation
    (OTP or QR); that check arrives with M1 in slice 6."""
    with conn.transaction():
        now = _now(conn)
        if expires_at is None or expires_at <= now:
            raise ValueError("expires_at must be in the future")
        return _change(conn, consent_id, "active", "activate", actor_id,
                       method=method, activated_at=now, expires_at=expires_at)


def revoke(conn, consent_id, *, actor_id):
    """Patient revokes. Takes effect on the next request, which reads the new status."""
    with conn.transaction():
        return _change(conn, consent_id, "revoked", "revoke", actor_id, patient_only=True,
                       revoked_at=_now(conn), revoked_by=actor_id)


def _change_all(conn, where, params, target, action, actor_id):
    with conn.transaction():
        ids = conn.execute(f"SELECT id FROM consents WHERE {where} ORDER BY id FOR UPDATE", params).fetchall()
        for (consent_id,) in ids:
            _change(conn, consent_id, target, action, actor_id)
        return len(ids)


def end_all_of(conn, person_id):
    """This person's account is to be deleted: what others may see of them ends now, and what they may see as a caregiver."""
    mine = "(patient_id = %s OR grantee_id = %s)"
    _change_all(conn, f"{mine} AND status = 'pending'", [person_id] * 2, "declined", "decline", person_id)
    _change_all(conn, f"{mine} AND status IN ('active', 'suspended')", [person_id] * 2, "revoked", "revoke", person_id)


def suspend_grantee(conn, grantee_id, *, actor_id):
    """Grantee's credential was suspended: all their active consents stop working."""
    return _change_all(conn, "grantee_id = %s AND status = 'active'", [grantee_id], "suspended", "suspend", actor_id)


def restore_grantee(conn, grantee_id, *, actor_id):
    """Credential restored: suspended consents work again (if not expired meanwhile)."""
    return _change_all(conn, "grantee_id = %s AND status = 'suspended'", [grantee_id], "active", "restore", actor_id)


def expire_due(conn):
    """Mark active consents past their expiry as expired. For a periodic job; access is already
    denied by time in authorize_access before this runs."""
    return _change_all(conn, "status = 'active' AND expires_at < clock_timestamp()", [], "expired", "expire", None)


def find(conn, *, grantee_id, patient_id, purpose):
    """The consent to judge a request against, or None. Prefers an active one, then the newest."""
    row = conn.cursor(row_factory=dict_row).execute(
        """SELECT * FROM consents
           WHERE grantee_id = %s AND patient_id = %s AND purpose = %s
           ORDER BY (status = 'active') DESC, created_at DESC LIMIT 1""",
        [grantee_id, patient_id, purpose],
    ).fetchone()
    if row is None:
        return None
    return Consent(
        id=row["id"], patient_id=row["patient_id"], grantee_id=row["grantee_id"], purpose=row["purpose"],
        status=row["status"], allowed_categories=frozenset(row["allowed_categories"]), expires_at=row["expires_at"],
    )


def get(conn, consent_id):
    """One consent row, or None."""
    return conn.cursor(row_factory=dict_row).execute("SELECT * FROM consents WHERE id = %s", [consent_id]).fetchone()


def list_for_patient(conn, patient_id):
    """Every consent the patient has been asked for or given, newest first (Consent Center)."""
    return conn.cursor(row_factory=dict_row).execute(
        "SELECT * FROM consents WHERE patient_id = %s ORDER BY created_at DESC, id", [patient_id]).fetchall()


def check_access(conn, *, user, patient_id, purpose, categories, action, **client):
    """C1 then C2 for one non-patient read: decide, write the audit entry, return the Decision.

    The entry is written for allow and deny alike, before any data is read. If the consent
    lookup or the audit write fails this raises, and the caller must not return data.
    `client` is the audit context: device_id, ip, user_agent.
    """
    consent = find(conn, grantee_id=user.id, patient_id=patient_id, purpose=purpose)
    decision = authorize_access(
        AccessRequest(purpose, frozenset(categories)), user, SimpleNamespace(id=patient_id), consent, _now(conn),
    )
    audit.append(
        conn, action=action, result="allow" if decision.allowed else "deny", reason=decision.reason,
        actor_id=user.id, actor_role=user.role, patient_id=patient_id, consent_id=consent and consent.id,
        purpose=purpose, **client,
    )
    return decision


def covers(conn, *, user, patient_id, purpose, category):
    """Whether the caller's consent, already checked and audited by check_access, ALSO covers `category` (P3: source
    document links need `documents`). Writes no audit entry: it only narrows what an allowed read returns. Fails closed."""
    try:
        consent = find(conn, grantee_id=user.id, patient_id=patient_id, purpose=purpose)
        return authorize_access(AccessRequest(purpose, frozenset({category})), user, SimpleNamespace(id=patient_id),
                                consent, _now(conn)).allowed
    except Exception:
        return False


# ---- Emergency policy (purpose EMERGENCY; FRD 4.1 and M10, B7, owner decisions 2026-11-16/17)

def check_emergency(conn, *, user, patient_id, reason, facility, enabled, action, **client):
    """C1 emergency policy then C2 for one break-glass request: decide, write the audit entry FIRST, return the Decision.

    Allowed only while the server flag is on (`enabled`), for a verified, active doctor whose emergency capability is
    on, with a reason and a facility, for a known patient. The entry is written for allow and deny alike, before any
    card is built; it says `reason_given`, never the reason. FRD question 14 (a write-ahead buffer when the audit store
    is down) is open, so a failed audit write raises and no card is returned (fail closed).
    """
    try:
        capable = conn.execute("SELECT emergency_enabled FROM users WHERE id = %s AND role = 'doctor'",
                               [user.id]).fetchone()
        if not enabled:
            decision = deny("emergency_not_enabled")
        elif not (user.is_verified is True and user.is_active is True):
            decision = deny("user_not_verified")
        elif not (capable and capable[0] is True):
            decision = deny("emergency_not_enabled")
        elif not (isinstance(reason, str) and reason.strip() and isinstance(facility, str) and facility.strip()):
            decision = deny("reason_required")
        elif patient_id is None:
            decision = deny("patient_not_found")
        else:
            decision = Decision(True)
    except Exception:
        decision = deny("authorization_error")  # fail closed (FRD invariant 8)
    audit.append(
        conn, action=action, result="allow" if decision.allowed else "deny", reason=decision.reason or "reason_given",
        actor_id=user.id, actor_role=user.role, patient_id=patient_id, purpose="EMERGENCY", **client,
    )
    return decision


# ---- Verifier assisted sessions (purpose ASSISTED_CAPTURE; B4b, owner decisions 2026-11-16). A consent row: pending until
# the verifier enters the code the present patient read out, then active for ASSIST_SESSION_MINUTES (set by the caller).

# documents: upload, list unverified documents, check them. vitals: record a reading the verifier measured. triage: run the
# symptom guide with the patient. Never the timeline, verified content or readings already saved.
ASSIST_CATEGORIES = frozenset({"documents", "vitals", "triage"})


def expire_pending_sessions(conn, *, grantee_id, patient_id):
    """A new request replaces this verifier's waiting ones for the same patient."""
    return _change_all(conn, "purpose = 'ASSISTED_CAPTURE' AND status = 'pending' AND grantee_id = %s AND patient_id = %s",
                       [grantee_id, patient_id], "expired", "expire", grantee_id)


def end_session(conn, consent_id, *, grantee_id, purpose="ASSISTED_CAPTURE"):
    """The grantee gives up their own access (active -> revoked): a verifier's session, or a doctor's view of an appointment they
    declined or cancelled. Raises LookupError for anyone else's."""
    with conn.transaction():
        row = get(conn, consent_id)
        if row is None or row["purpose"] != purpose or row["grantee_id"] != UUID(str(grantee_id)):
            raise LookupError("session not found")
        if row["status"] != "active":
            return row
        return _change(conn, consent_id, "revoked", "end", grantee_id, revoked_at=_now(conn), revoked_by=grantee_id)


def end_sessions_of(conn, grantee_id, *, actor_id):
    """Every active session of a verifier ends (suspension): revoked, so a later restore never brings one back."""
    with conn.transaction():
        return _change_all(conn, "purpose = 'ASSISTED_CAPTURE' AND status = 'active' AND grantee_id = %s", [grantee_id],
                           "revoked", "end", actor_id)


# ---- Consent by QR (owner decisions 2026-11-16): the doctor shows a QR (a link holding a random token) and an 8-character
# short code; the patient named in the request answers in their own signed-in app. Only keyed hashes are stored, each QR
# works once, and it lives as long as a one-time code (the caller passes otp.CODE_TTL).

QR_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O or 1/I/L: read and typed by hand
QR_CODE_LENGTH = 8


def _qr_hash(kind, value):
    return pii.secret_hash(f"consent-qr:{kind}:{value}")


def create_qr(conn, consent_id, *, ttl):
    """Give a pending request its QR. Returns (token, short_code, expires_at): the only time either is in plain form."""
    for _ in range(5):  # a short code clashing with another open one is retried with a fresh pair
        token = secrets.token_urlsafe(32)
        code = "".join(secrets.choice(QR_ALPHABET) for _ in range(QR_CODE_LENGTH))
        try:
            with conn.transaction():
                expires_at = conn.execute(
                    "INSERT INTO consent_qr (consent_id, token_hash, code_hash, expires_at) "
                    "VALUES (%s, %s, %s, clock_timestamp() + %s) RETURNING expires_at",
                    [consent_id, _qr_hash("token", token), _qr_hash("code", code), ttl],
                ).fetchone()[0]
            return token, code, expires_at
        except psycopg.errors.UniqueViolation as e:
            if e.diag.constraint_name != "consent_qr_open_code":
                raise
    raise RuntimeError("could not allocate a unique QR short code")


def find_qr(conn, ref, *, patient_id):
    """The consent a QR token or short code (any case) points at, with its QR state, or None. Only ever for the
    patient the request names: anyone else gets None, exactly as for an unknown ref."""
    ref = str(ref).strip()
    row = conn.cursor(row_factory=dict_row).execute(
        """SELECT c.*, q.expires_at AS qr_expires_at, q.used_at AS qr_used_at,
                  q.expires_at <= clock_timestamp() AS qr_expired
           FROM consent_qr q JOIN consents c ON c.id = q.consent_id
           WHERE q.token_hash = %s OR q.code_hash = %s
           ORDER BY (q.used_at IS NULL) DESC, q.created_at DESC LIMIT 1""",
        [_qr_hash("token", ref), _qr_hash("code", ref.upper())],
    ).fetchone()
    if row is None or row["patient_id"] != UUID(str(patient_id)):
        return None
    return row


def answer_qr(conn, consent_id, *, patient_id, approve, lifetime):
    """The named patient approves (active for `lifetime`, method QR) or declines an open QR request. Single use:
    raises ValueError if the QR is used, expired or the request is no longer pending."""
    with conn.transaction():
        q = conn.cursor(row_factory=dict_row).execute(
            "SELECT q.used_at, q.expires_at <= clock_timestamp() AS expired, c.patient_id FROM consent_qr q "
            "JOIN consents c ON c.id = q.consent_id WHERE q.consent_id = %s FOR UPDATE OF q", [consent_id]).fetchone()
        if q is None or q["patient_id"] != UUID(str(patient_id)):
            raise LookupError("QR request not found")
        if q["used_at"] is not None or q["expired"]:
            raise ValueError("QR request is not open")
        conn.execute("UPDATE consent_qr SET used_at = clock_timestamp() WHERE consent_id = %s", [consent_id])
        if approve:
            return activate(conn, consent_id, method="QR", expires_at=_now(conn) + lifetime, actor_id=patient_id)
        return decline(conn, consent_id, actor_id=patient_id)


# ---- Caregiver authorization (purpose CAREGIVER). A caregiver is an ordinary person account
# acting for a patient under scopes the patient explicitly approved. Scopes never change on a
# row: more scopes or more time is a new request that the patient approves again.

CAREGIVER_SCOPES = frozenset({"upload_documents", "view_documents", "view_timeline"})  # no verify scope
# PROVISIONAL (docs/DECISIONS.md): not FRD values. The maximum is also in schema.sql (caregiver_shape).
CAREGIVER_DEFAULT_DAYS = 30
CAREGIVER_MAX_DAYS = 90
CAREGIVER_PENDING_TTL = timedelta(hours=24)  # an unapproved request closes after this


def decline(conn, consent_id, *, actor_id):
    """The patient says no to a pending request. Distinct from `expired` (nobody answered)."""
    return _change(conn, consent_id, "declined", "decline", actor_id, patient_only=True)


# Audit M-07: a doctor's pending TIMELINE request can only become active by its code or its QR, and both last
# identity.otp.CODE_TTL (5 minutes; the test checks they match). After that it can never be approved, so it is closed as
# expired instead of staying pending forever. One extra minute covers a code sent a moment after the request was made.
# Not a new policy: the code lifetime already decides it.
TIMELINE_PENDING_TTL = timedelta(minutes=6)

# Audit M-16: technical caps on doctors' TIMELINE requests (no clinical meaning). PROVISIONAL, docs/DECISIONS.md.
REQUESTS_PER_PATIENT = 5   # by one doctor for one patient in 15 minutes, the same as the codes one number may get
REQUESTS_PER_DOCTOR = 30   # by one doctor for all patients in an hour


def too_many_requests(conn, *, grantee_id, patient_id):
    """True when this doctor has reached a cap on new TIMELINE requests (audit M-16).
    shortcut: counted, then created, without a lock: two requests at the same instant can both pass; fine for a cap."""
    per_patient, per_doctor = conn.execute(
        "SELECT count(*) FILTER (WHERE patient_id = %s AND created_at > clock_timestamp() - interval '15 minutes'), "
        "count(*) FROM consents WHERE purpose = 'TIMELINE' AND grantee_id = %s "
        "AND created_at > clock_timestamp() - interval '1 hour'", [patient_id, grantee_id]).fetchone()
    return per_patient >= REQUESTS_PER_PATIENT or per_doctor >= REQUESTS_PER_DOCTOR


def expire_stale_requests(conn, patient_id, grantee_id=None):
    """Close requests nobody approved in time: caregiver requests after a day, a doctor's or health worker's once its
    code and QR are gone. Called at request time, so this never depends on a background job."""
    where = ("status = 'pending' AND patient_id = %s AND ((purpose = 'CAREGIVER' AND created_at <= clock_timestamp() - %s) "
             "OR (purpose IN ('TIMELINE', 'ASSISTED_CAPTURE') AND created_at <= clock_timestamp() - %s))")
    params = [patient_id, CAREGIVER_PENDING_TTL, TIMELINE_PENDING_TTL]
    if grantee_id is not None:
        where += " AND grantee_id = %s"
        params.append(grantee_id)
    return _change_all(conn, where, params, "expired", "expire", None)


def pending_caregiver_request(conn, *, patient_id, caregiver_id):
    """The pair's open request, or None. Stale ones are closed first."""
    expire_stale_requests(conn, patient_id, caregiver_id)
    return conn.cursor(row_factory=dict_row).execute(
        "SELECT * FROM consents WHERE purpose = 'CAREGIVER' AND status = 'pending' "
        "AND patient_id = %s AND grantee_id = %s",
        [patient_id, caregiver_id],
    ).fetchone()


def request_caregiver(conn, *, patient_id, caregiver_id, scopes, days, consent_version, policy_version):
    """A caregiver asks to act for a patient. Returns (row, created). Grants nothing.

    One open request per pair: asking again returns the same request, scopes unchanged.
    """
    scopes = frozenset(scopes)
    if not scopes or not scopes <= CAREGIVER_SCOPES:
        raise ValueError("scopes must be a non-empty subset of the caregiver scopes")
    if type(days) is not int or not 1 <= days <= CAREGIVER_MAX_DAYS:
        raise ValueError(f"days must be 1 to {CAREGIVER_MAX_DAYS}")
    if UUID(str(patient_id)) == UUID(str(caregiver_id)):
        raise ValueError("a patient cannot be their own caregiver")
    with conn.transaction():
        # Serialise per pair, so two simultaneous requests see each other.
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))",
                     [f"caregiver:{patient_id}:{caregiver_id}"])
        row = pending_caregiver_request(conn, patient_id=patient_id, caregiver_id=caregiver_id)
        if row is not None:
            return row, False
        row = create(
            conn, patient_id=patient_id, grantee_id=caregiver_id, grantee_role="caregiver", purpose="CAREGIVER",
            allowed_categories=scopes, consent_version=consent_version, policy_version=policy_version,
            actor_id=caregiver_id, requested_ttl=timedelta(days=days),
        )
        return row, True


def approve_caregiver(conn, consent_id, *, patient_id, method):
    """Explicit patient approval of a pending request: in the app, or by the code sent to the
    patient's own phone. In one transaction the pair's current grant (if any) is ended and the
    new one starts with exactly the scopes that were requested; nothing is merged.

    Locks the request row, then the current grant, always in that order.
    """
    stale, result = False, None
    with conn.transaction():
        cur = conn.cursor(row_factory=dict_row)
        row = cur.execute(
            "SELECT * FROM consents WHERE id = %s AND purpose = 'CAREGIVER' FOR UPDATE", [consent_id]).fetchone()
        if row is None or row["patient_id"] != UUID(str(patient_id)):
            raise LookupError("caregiver request not found")
        if row["status"] != "pending":
            raise ValueError("request is not pending")
        now = _now(conn)
        if row["created_at"] <= now - CAREGIVER_PENDING_TTL:
            _change(conn, consent_id, "expired", "expire", None)
            stale = True
        else:
            old = cur.execute(
                "SELECT id FROM consents WHERE purpose = 'CAREGIVER' AND status = 'active' "
                "AND patient_id = %s AND grantee_id = %s FOR UPDATE",
                [row["patient_id"], row["grantee_id"]],
            ).fetchone()
            if old is not None:
                _change(conn, old["id"], "revoked", "replace", patient_id, revoked_at=now, revoked_by=patient_id)
            result = _change(conn, consent_id, "active", "activate", patient_id, method=method,
                             activated_at=now, expires_at=now + row["requested_ttl"])
    if stale:  # raised after the block so the request stays closed
        raise ValueError("request expired")
    return result


def list_for_caregiver(conn, caregiver_id):
    """Grants this caregiver can use right now. Pending requests are deliberately not listed:
    listing them would tell a caregiver whether a Health ID they guessed exists."""
    return conn.cursor(row_factory=dict_row).execute(
        "SELECT * FROM consents WHERE purpose = 'CAREGIVER' AND status = 'active' AND grantee_id = %s "
        "AND expires_at > clock_timestamp() ORDER BY created_at, id",
        [caregiver_id],
    ).fetchall()


_AI_CHOICES = {"pages": ("cloud_ai_opt_in", "cloud_ai."), "chat": ("ai_chat_opt_in", "cloud_ai.chat_")}


def set_cloud_ai(conn, patient_id, opt_in, *, what="pages", device_id=None, context=None):
    """The patient's own choice to let unreadable pages (capture/gemini.py) or, apart from it, questions about the record ("chat",
    swasthyoid/ask.py) go to the cloud AI. The change and its audit entry (cloud_ai.opt_in, cloud_ai.chat_opt_out) are written together. Off is always allowed; the caller checks that a
    provider is configured before allowing on."""
    column, action = _AI_CHOICES[what]
    with conn.transaction():
        conn.execute(f"UPDATE patients SET {column} = %s WHERE id = %s", [opt_in, patient_id])
        audit.append(conn, action=action + ("opt_in" if opt_in else "opt_out"), result="allow", actor_id=patient_id,
                     actor_role="patient", patient_id=patient_id, purpose="CLOUD_AI", device_id=device_id, **(context or {}))
