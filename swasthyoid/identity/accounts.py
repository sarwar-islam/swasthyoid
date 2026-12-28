"""Patients, staff users and their credentials (FRD M1, section 2).

Nobody's phone is checked at sign-up (owner decisions 2026-12-15 and 2026-12-25): whoever opens an account first holds the
number. A staff account can do nothing until an admin, who must know the person, approves it.
Status of a staff user: pending -> verified -> suspended.
"""
from uuid import uuid4

import psycopg
from psycopg.rows import dict_row

from swasthyoid import pii
from swasthyoid.core import audit, consent_authz, guardians, notification
from swasthyoid.identity import health_id, passwords, sessions


def add_dependent(conn, guardian_id, *, relationship, name, dob, sex, language, **context):
    """A record for someone without a phone, looked after by this patient (core/guardians.py). guardians.Refused when they may not."""
    patient_id = uuid4()
    with conn.transaction():
        row = _insert_patient(conn, patient_id, f"dependent:{patient_id}", name, dob, sex, language)
        guardians.add(conn, guardian_id, patient_id, relationship)
        audit.append(conn, action="guardian.add", result="allow", reason=relationship, actor_id=guardian_id, actor_role="guardian",
                     patient_id=patient_id, purpose="GUARDIAN", **context)
    return row


def take_over(conn, patient_id, *, phone, password_hash, policy_version, **context):
    """The dependent has a number of their own now: the same record becomes their account and the guardian's access ends. Call only
    after the guardian's code was checked. UniqueViolation when the number already has an account."""
    phone = pii.normalize_phone(phone)
    with conn.transaction():
        conn.execute("UPDATE patients SET phone_hash = %s, phone_enc = %s, password_hash = %s, policy_version = %s, "
                     "policy_accepted_at = clock_timestamp(), updated_at = clock_timestamp() WHERE id = %s",
                     [pii.phone_hash(phone), pii.encrypt(phone), password_hash, policy_version, patient_id])
        guardian_id = guardians.end(conn, patient_id)
        audit.append(conn, action="guardian.handover", result="allow", actor_id=patient_id, actor_role="patient", patient_id=patient_id,
                     purpose="GUARDIAN", **context)
        notification.enqueue(conn, recipient_id=guardian_id, template_id="HANDOVER_PLACEHOLDER", payload={})


def register_patient(conn, *, phone, name, dob, sex, language="bn", password_hash=None, policy_version=None):
    """Create a patient with a new Health ID. Raises UniqueViolation if the phone is already registered."""
    return _insert_patient(conn, uuid4(), pii.normalize_phone(phone), name, dob, sex, language, password_hash, policy_version)


def _insert_patient(conn, patient_id, phone, name, dob, sex, language, password_hash=None, policy_version=None):
    for _ in range(5):  # a Health ID collision is retried with a fresh random ID
        try:
            with conn.transaction():
                return conn.cursor(row_factory=dict_row).execute(
                    """INSERT INTO patients (id, health_id, phone_hash, phone_enc, name_enc, dob, sex, language, password_hash,
                                             policy_version, policy_accepted_at)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CASE WHEN %s THEN clock_timestamp() END) RETURNING *""",
                    [patient_id, health_id.generate(), pii.stored_hash(phone), pii.encrypt(phone),
                     pii.encrypt(name), dob, sex, language, password_hash, policy_version, policy_version is not None],
                ).fetchone()
        except psycopg.errors.UniqueViolation as e:
            if e.diag.constraint_name != "patients_health_id_key":
                raise
    raise RuntimeError("could not allocate a unique Health ID")


def update_patient_profile(conn, patient_id, *, name, dob, sex, language):
    """A patient's own details. The Health ID and the phone are never changed here."""
    conn.execute("UPDATE patients SET name_enc = %s, dob = %s, sex = %s, language = %s WHERE id = %s",
                 [pii.encrypt(name), dob, sex, language, patient_id])


def _insert_user(conn, phone, role, name, status, password_hash, policy_version=None):
    phone = pii.normalize_phone(phone)
    return conn.cursor(row_factory=dict_row).execute(
        "INSERT INTO users (id, role, name, status, phone_hash, phone_enc, password_hash, policy_version, policy_accepted_at) "
        "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, CASE WHEN %s THEN clock_timestamp() END) RETURNING *",
        [uuid4(), role, name, status, pii.phone_hash(phone), pii.encrypt(phone), password_hash, policy_version, policy_version is not None],
    ).fetchone()


SELF_REGISTER_ROLES = ("doctor", "verifier")  # console roles are created by an admin (owner decision 2026-11-16)


def register_user(conn, *, phone, role, name, password_hash=None, policy_version=None):
    """Create a staff user as `pending`. They can do nothing until an admin approves them. Without a password (here and below)
    nobody can sign in until an admin sets one."""
    if role not in SELF_REGISTER_ROLES:
        raise PermissionError(f"{role} accounts cannot self-register")
    return _insert_user(conn, phone, role, name, "pending", password_hash, policy_version)


def seed_admin(conn, *, phone, name, password_hash=None):
    """Create a verified admin. For deployment seeding only; never expose this over HTTP."""
    return _insert_user(conn, phone, "admin", name, "verified", password_hash)


def _require_admin(conn, admin_id):
    ok = conn.execute(
        "SELECT 1 FROM users WHERE id = %s AND role = 'admin' AND status = 'verified'", [admin_id]).fetchone()
    if not ok:
        raise PermissionError("a verified admin is required")


def _log(conn, action, admin_id, user_id, reason=None):
    audit.append(conn, action=action, result="allow", actor_id=admin_id, actor_role="admin",
                 resource_type="user", resource_id=user_id, reason=reason)


ADMIN_CREATED_ROLES = ("verifier", "clinical_reviewer")  # doctors register and are approved through their credential


def create_staff(conn, *, admin_id, role, name, phone, password_hash=None):
    """An admin creates a verifier or clinical reviewer account, already verified (owner decision 2026-11-16: console
    roles never self-register). Raises PermissionError for other roles, UniqueViolation if the phone has an account."""
    if role not in ADMIN_CREATED_ROLES:
        raise PermissionError(f"admins cannot create {role} accounts")
    with conn.transaction():
        _require_admin(conn, admin_id)
        row = _insert_user(conn, phone, role, name, "verified", password_hash)
        _log(conn, "staff.create", admin_id, row["id"])
        return row


def reset_staff_password(conn, user_id, password, *, admin_id, **context):
    """An admin gives a staff member who forgot theirs a new password; every session of theirs ends. Never another admin's.
    Raises LookupError for an unknown user or an admin, ValueError for a password that is too easy."""
    with conn.transaction():
        _require_admin(conn, admin_id)
        row = conn.execute("SELECT phone_enc, role FROM users WHERE id = %s AND role <> 'admin'", [user_id]).fetchone()
        if row is None:
            raise LookupError("no such staff member")
        if not passwords.acceptable(password, pii.decrypt(row[0])):
            raise ValueError("weak password")
        passwords.set_password(conn, user_id, password, role=row[1], admin_id=admin_id, **context)


def approve_staff(conn, user_id, *, admin_id):
    """An admin approves a verifier who registered themselves (pending -> verified)."""
    with conn.transaction():
        _require_admin(conn, admin_id)
        row = conn.cursor(row_factory=dict_row).execute(
            "UPDATE users SET status = 'verified', updated_at = clock_timestamp() "
            "WHERE id = %s AND role = 'verifier' AND status = 'pending' RETURNING *", [user_id]).fetchone()
        if row is None:
            raise ValueError("no pending verifier with this id")
        _log(conn, "staff.approve", admin_id, user_id)
        return row


def list_staff(conn, status=None):
    """Verifier and clinical reviewer accounts, oldest first, optionally of one status."""
    return conn.cursor(row_factory=dict_row).execute(
        "SELECT * FROM users WHERE role IN ('verifier', 'clinical_reviewer') AND (%s::text IS NULL OR status = %s) "
        "ORDER BY created_at, id", [status, status]).fetchall()


def list_credentials(conn, status=None):
    """Credentials with their owner's name and account status, oldest first, optionally of one status."""
    return conn.cursor(row_factory=dict_row).execute(
        "SELECT c.*, u.name, u.role, u.status AS user_status FROM credentials c JOIN users u ON u.id = c.user_id "
        "WHERE (%s::text IS NULL OR c.status = %s) ORDER BY c.created_at, c.id", [status, status]).fetchall()


def current_credential(conn, user_id):
    """The user's newest credential that was not rejected, or None."""
    return conn.cursor(row_factory=dict_row).execute(
        "SELECT * FROM credentials WHERE user_id = %s AND status <> 'rejected' ORDER BY created_at DESC LIMIT 1",
        [user_id]).fetchone()


def reject_credential(conn, credential_id, *, admin_id, reason):
    """An admin rejects a pending credential. The row is kept with the reason; the number may be submitted again.
    The audit entry says only that a reason was given (free text may hold personal detail)."""
    if not reason or not reason.strip():
        raise ValueError("a reason is required")
    with conn.transaction():
        _require_admin(conn, admin_id)
        row = conn.execute(
            "UPDATE credentials SET status = 'rejected', reviewed_by = %s, review_reason = %s, updated_at = clock_timestamp() "
            "WHERE id = %s AND status = 'pending' RETURNING user_id",
            [admin_id, reason.strip(), credential_id]).fetchone()
        if row is None:
            raise LookupError("no pending credential with this id")
        _log(conn, "credential.reject", admin_id, row[0], reason="reason_given")
        return row[0]


def submit_credential(conn, *, user_id, type, number, doc_key=None):
    """Record a credential (e.g. BMDC number) as `pending` for admin review."""
    return conn.cursor(row_factory=dict_row).execute(
        "INSERT INTO credentials (id, user_id, type, number, doc_key) VALUES (%s, %s, %s, %s, %s) RETURNING *",
        [uuid4(), user_id, type, number, doc_key],
    ).fetchone()


def attach_credential_document(conn, *, credential_id, user_id, doc_key):
    """Point the owner's pending credential at its stored document (a newer upload replaces the older one). Returns False
    if there is no such pending credential of this user."""
    with conn.transaction():
        row = conn.execute(
            "UPDATE credentials SET doc_key = %s, updated_at = clock_timestamp() "
            "WHERE id = %s AND user_id = %s AND status = 'pending' RETURNING id", [doc_key, credential_id, user_id]).fetchone()
        if row:
            audit.append(conn, action="credential.document.upload", result="allow", actor_id=user_id, actor_role="doctor",
                         resource_type="user", resource_id=user_id)
        return row is not None


class DocumentRequired(Exception):
    """The credential has no document yet, so it cannot be approved (audit H-03)."""


def approve_credential(conn, credential_id, *, admin_id):
    """Admin approves a pending credential that has its document; its owner becomes `verified`."""
    with conn.transaction():
        _require_admin(conn, admin_id)
        row = conn.execute(
            "UPDATE credentials SET status = 'verified', reviewed_by = %s, updated_at = clock_timestamp() "
            "WHERE id = %s AND status = 'pending' AND doc_key IS NOT NULL RETURNING user_id",
            [admin_id, credential_id],
        ).fetchone()
        if row is None:
            if conn.execute("SELECT 1 FROM credentials WHERE id = %s AND status = 'pending'", [credential_id]).fetchone():
                raise DocumentRequired()
            raise ValueError("no pending credential with this id")
        conn.execute(
            "UPDATE users SET status = 'verified', updated_at = clock_timestamp() WHERE id = %s AND status = 'pending'",
            [row[0]],
        )
        _log(conn, "credential.approve", admin_id, row[0])
        return row[0]


def _set_status(conn, user_id, admin_id, old, new, action, reason=None):
    _require_admin(conn, admin_id)
    changed = conn.execute(
        "UPDATE users SET status = %s, status_reason = %s, updated_at = clock_timestamp() "
        "WHERE id = %s AND status = %s AND role <> 'admin'",  # an admin never changes another admin's status
        [new, reason, user_id, old],
    ).rowcount
    if not changed:
        raise ValueError(f"user is not a {old} staff member")
    conn.execute(
        "UPDATE credentials SET status = %s, updated_at = clock_timestamp() WHERE user_id = %s AND status = %s",
        [new, user_id, old],
    )
    _log(conn, action, admin_id, user_id, reason="reason_given" if reason else None)


def suspend_user(conn, user_id, *, admin_id, reason=None):
    """verified -> suspended, for any staff role but admin. Their active grants stop working and every session ends.
    The reason is kept on the account; the audit entry says only that one was given."""
    with conn.transaction():
        _set_status(conn, user_id, admin_id, "verified", "suspended", "credential.suspend", reason)
        consent_authz.end_sessions_of(conn, user_id, actor_id=admin_id)  # a verifier's assisted sessions end for good
        consent_authz.suspend_grantee(conn, user_id, actor_id=admin_id)
        sessions.revoke_all(conn, user_id)


def set_emergency(conn, user_id, *, admin_id, enabled):
    """Switch a verified doctor's emergency capability (M10, B7; owner decision 1, 2026-11-17). Also how a doctor is
    restored after an unjustified review. Raises ValueError for anyone but a verified doctor."""
    with conn.transaction():
        row = conn.execute("UPDATE users SET emergency_enabled = %s, updated_at = clock_timestamp() "
                           "WHERE id = %s AND role = 'doctor' AND status = 'verified' RETURNING id",
                           [enabled, user_id]).fetchone()
        if row is None:
            raise ValueError("not a verified doctor")
        audit.append(conn, action=f"user.emergency.{'enable' if enabled else 'disable'}", result="allow",
                     actor_id=admin_id, actor_role="admin", resource_type="user", resource_id=user_id)


def restore_user(conn, user_id, *, admin_id):
    """suspended -> verified. Suspended grants work again; the user must log in again."""
    with conn.transaction():
        _set_status(conn, user_id, admin_id, "suspended", "verified", "credential.restore")
        consent_authz.restore_grantee(conn, user_id, actor_id=admin_id)
