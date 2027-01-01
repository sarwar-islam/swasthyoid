"""M1 endpoints: login, credentials and the Consent Center (FRD M1, section 7).

Handlers only orchestrate; the rules live in core/ and identity/.
"""
import hashlib
import json
import os
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID, uuid4

import psycopg
from fastapi import APIRouter, Depends, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse, StreamingResponse
from psycopg.rows import dict_row
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from swasthyoid import erasure, fhir, pii, takeout
from swasthyoid.api import entries, timeline
from swasthyoid.api.deps import (
    Actor, ApiError, actor, client_info, get_conn, idempotent, password_only, person_labels, require,
)
from swasthyoid.appointments import service as appointments
from swasthyoid.capture import cloud_ai, documents, imaging, storage
from swasthyoid.core import audit, consent_authz, events_provenance, guardians, notification, push
from swasthyoid.identity import accounts, otp, passwords, second_factor, sessions
from swasthyoid.reminders import service as reminders
from swasthyoid.vitals import readings

router = APIRouter()

# LEGAL-PENDING (FRD open question 8): versions of the consent wording and of the policy the patient saw. The policy is the web's
# /privacy and /terms (web/src/content/legal.ts); change this with web/src/policy.ts whenever those texts change.
CONSENT_VERSION = 0
POLICY_VERSION = "draft-2026-12-27"


def _consent_hours():
    # DECISION-PENDING: how long a TIMELINE consent lasts is not in the FRD, so there is no default.
    try:
        hours = float(os.environ["TIMELINE_CONSENT_HOURS"])
        if hours <= 0:
            raise ValueError
        return timedelta(hours=hours)
    except (KeyError, ValueError):
        raise ApiError(503, "not_configured", "TIMELINE_CONSENT_HOURS is not set.")


# ---- login

EVERYONE = ("patient", "doctor", "verifier", "clinical_reviewer", "admin")

PersonName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class PatientProfile(BaseModel):
    name: PersonName
    dob: date
    sex: Literal["F", "M", "O"]  # DECISION-PENDING: the FRD lists no values; these are the three the web offers
    language: Literal["bn", "en"] = "bn"

    @field_validator("dob")
    @classmethod
    def _possible_dob(cls, dob):
        """A typing check only: from 1900 to today in Bangladesh (UTC+6, no summer time)."""
        if not date(1900, 1, 1) <= dob <= datetime.now(timezone(timedelta(hours=6))).date():
            raise ValueError("date of birth must be between 1900 and today")
        return dob


class ProfileEdit(PatientProfile):
    model_config = ConfigDict(extra="forbid")  # the Health ID and the phone are not part of it, and are refused if sent


class StaffProfile(BaseModel):
    # Console roles (clinical_reviewer, admin) never self-register: an admin creates them (owner decision 2026-11-16).
    role: Literal["doctor", "verifier"]
    name: PersonName


class PasswordBody(BaseModel):
    phone: str
    password: str = Field(max_length=200)
    device_id: str = Field(min_length=1, max_length=200)
    # DECISION-PENDING: one phone may hold a patient and a staff account; the client says which.
    account: Literal["patient", "staff"] = "patient"


class ChangePasswordBody(BaseModel):
    current_password: str = Field(max_length=200)
    new_password: str = Field(max_length=200)


class ChangePhoneBody(BaseModel):
    current_password: str = Field(max_length=200)
    new_phone: str


class SignUpBody(PasswordBody):
    profile: PatientProfile | None = None    # a patient
    staff: StaffProfile | None = None       # a doctor or a verifier
    policy_version: str | None = Field(None, max_length=40)  # the version the person ticked

    @model_validator(mode="after")
    def _who(self):
        if (self.profile if self.account == "patient" else self.staff) is None:
            raise ValueError("send the profile of this kind of account")
        return self


class RefreshBody(BaseModel):
    refresh_token: str | None = None  # absent: the web's HttpOnly cookie for `account` is used instead
    device_id: str = Field(min_length=1)
    account: Literal["patient", "staff"] = "patient"


# W2 (owner decision S8, 2026-11-17): the web keeps its refresh token in an HttpOnly cookie that only /auth sees, one per
# kind of account so a patient tab and a doctor tab in one browser do not swap sessions. A request that says it is the web
# client (CSRF_HEADER, which a cross-site form cannot send) gets the cookie and no refresh token in the body; other
# clients keep the body token.
CSRF_HEADER = "x-swasthyoid-csrf"
COOKIE_PATH = "/api/v1/auth"


def _cookie(account):
    return f"sw_refresh_{account}"


def _account(role):
    return "patient" if role == "patient" else "staff"


def _web(request):
    return request.headers.get(CSRF_HEADER) == "1"


def _hand_over(request, response, tokens, account):
    """The token pair as the client should get it: for the web, the refresh token goes into the cookie only."""
    if not _web(request):
        return tokens
    response.set_cookie(_cookie(account), tokens["refresh_token"], max_age=int(sessions.REFRESH_TTL.total_seconds()),
                        path=COOKIE_PATH, secure=True, httponly=True, samesite="strict")
    return {"access_token": tokens["access_token"]}


def _clear(response, account):
    response.delete_cookie(_cookie(account), path=COOKIE_PATH, secure=True, httponly=True, samesite="strict")


# ---- passwords, the same for every account (owner decisions 2026-12-15 and 2026-12-25): no code to sign up or sign in. A
# staff member's forgotten one is replaced by an admin (api/admin.py); a patient's cannot be, by anyone: they open a new
# account with another number (owner decision 2026-12-25)

def _strong_enough(password, phone):
    try:
        good = passwords.acceptable(password, phone)
    except ValueError:
        raise ApiError(422, "invalid_phone", "Enter a Bangladesh mobile number.")
    if not good:
        raise ApiError(422, "weak_password", "Choose a password of 8 characters or more that is not easy to guess.")


def _signed_in(conn, request, response, who, device_id, role="patient", second_factor=False):
    tokens = sessions.issue_tokens(conn, subject_id=who, role=role, device_id=device_id, second_factor=second_factor,
                                   **client_info(request))
    return _hand_over(request, response, tokens, _account(role))


def _not_too_many(conn, request, what, device_id):
    if passwords.too_many_tries(conn, what, device_id=device_id, **client_info(request)):
        raise ApiError(429, "too_many_requests", "Too many tries. Wait a little and try again.")


@router.post("/auth/password/register", status_code=201)
def password_register(body: SignUpBody, request: Request, response: Response, conn=Depends(get_conn)):
    """A new patient, doctor or verifier: profile, number and password. The number is not checked (there is no SMS); 409 if it
    has an account of this kind. A doctor or verifier can do nothing until an admin approves them. The person must have agreed to
    the current privacy policy and terms; the version and the time are kept."""
    if body.policy_version != POLICY_VERSION:
        raise ApiError(422, "policy_not_accepted", "Read and accept the current privacy policy and terms.")
    _strong_enough(body.password, body.phone)
    _not_too_many(conn, request, "sign_up", body.device_id)
    passwords.note_try(conn, "sign_up", device_id=body.device_id, **client_info(request))
    create, profile = ((accounts.register_patient, body.profile) if body.account == "patient"
                       else (accounts.register_user, body.staff))
    try:
        row = create(conn, phone=body.phone, password_hash=passwords.hashed(body.password), policy_version=body.policy_version,
                     **profile.model_dump())
    except psycopg.errors.UniqueViolation:
        raise ApiError(409, "phone_registered", "This number already has an account. Sign in.")
    return _signed_in(conn, request, response, row["id"], body.device_id, row.get("role", "patient"))


@router.post("/auth/password/login")
def password_login(body: PasswordBody, request: Request, response: Response, conn=Depends(get_conn)):
    """A number and its password, on any device. A number without an account is answered as a wrong password."""
    _not_too_many(conn, request, "sign_in", body.device_id)
    try:
        who, failed = passwords.check(conn, body.phone, body.password, device_id=body.device_id, account=body.account,
                                      **client_info(request))
    except ValueError:
        raise ApiError(422, "invalid_phone", "Enter a Bangladesh mobile number.")
    if failed == "too_many_passwords":
        raise ApiError(429, failed, "Too many wrong passwords. Try again in 15 minutes.")
    if failed:
        raise ApiError(401, failed, "The number or the password is wrong.")
    role = "patient"
    if body.account == "staff":
        role, status = conn.execute("SELECT role, status FROM users WHERE id = %s", [who]).fetchone()
        if status == "suspended":  # said only to someone who knows the password
            audit.append(conn, action="auth.login", result="deny", reason="user_suspended", actor_id=who,
                         actor_role=role, device_id=body.device_id, **client_info(request))
            raise ApiError(403, "user_suspended", "This account is suspended.")
    return _signed_in(conn, request, response, who, body.device_id, role)


def _recheck(conn, request, a, password):
    """The signed-in person's phone, once their current password is right: the account page asks for it again, so an
    unattended screen cannot change the password or the number. Wrong tries count as at sign-in (this device's own count)."""
    phone_enc, stored = conn.execute(  # for a dependent's record: the guardian's own password
        f"SELECT phone_enc, password_hash FROM {'patients' if a.role == 'patient' else 'users'} WHERE id = %s", [a.guardian_id or a.id]).fetchone()
    if stored is None:
        raise ApiError(409, "password_not_set", "This account has no password.")
    phone = pii.decrypt(phone_enc)
    _, failed = passwords.check(conn, phone, password, device_id=a.device_id, account=_account(a.role), **client_info(request))
    if failed == "too_many_passwords":
        raise ApiError(429, "too_many_passwords", "Too many wrong passwords. Try again in 15 minutes.")
    if failed:
        # 403, as for a wrong code on any signed-in request: a 401 would say the session ended
        raise ApiError(403, "invalid_password", "The current password is wrong.")
    return phone


@router.post("/me/password")
def change_password(body: ChangePasswordBody, request: Request, response: Response, conn=Depends(get_conn),
                    a: Actor = Depends(require(*EVERYONE, verified=False))):
    """A new password, with the current one. Every session ends, this device's too, and it is signed in again. A patient
    is told in the inbox (staff have none)."""
    phone = _recheck(conn, request, a, body.current_password)
    _strong_enough(body.new_password, phone)
    passwords.set_password(conn, a.id, body.new_password, role=a.role, device_id=a.device_id, **client_info(request))
    if a.role == "patient":
        notification.enqueue(conn, recipient_id=a.id, template_id="PASSWORD_CHANGED_PLACEHOLDER", payload={})
    return _signed_in(conn, request, response, a.id, a.device_id, a.role, second_factor=a.role != "patient")


# ---- the staff's second step (identity/second_factor.py): the only routes, with signing out, open to a password alone

class CodeBody(BaseModel):
    code: str = Field(min_length=6, max_length=20)


class CurrentPasswordBody(BaseModel):
    current_password: str = Field(max_length=200)


def _staff_only(a: Actor = Depends(password_only)) -> Actor:
    if a.role == "patient":
        raise ApiError(403, "role_not_allowed", "Only staff accounts have a second step.")
    return a


def _step(work, *args, **context):
    try:
        return work(*args, **context)
    except second_factor.AlreadyEnrolled:
        raise ApiError(409, "second_factor_on", "The second step is already set up.")
    except second_factor.NotEnrolled:
        raise ApiError(409, "second_factor_off", "Set the second step up first.")
    except second_factor.TooManyCodes:
        raise ApiError(429, "too_many_codes", "Too many wrong codes. Try again in 15 minutes.")
    except second_factor.WrongCode:
        raise ApiError(403, "invalid_code", "The code is wrong, or was used already.")


def _next_token(conn, a):
    return sessions.access_token(conn, a.id, a.role, a.device_id, a.session_id)


@router.get("/auth/2fa")
def second_factor_state(conn=Depends(get_conn), a: Actor = Depends(_staff_only)):
    return {"missing": sessions.missing_factor(conn, a.id, a.role, a.session_id), "on": second_factor.is_on(conn, a.id),
            "recovery_left": second_factor.recovery_left(conn, a.id)}


@router.post("/auth/2fa/enrol")
def second_factor_enrol(conn=Depends(get_conn), a: Actor = Depends(_staff_only)):
    """A new secret for the authenticator app; in force only after its first right code (confirm)."""
    return _step(second_factor.begin, conn, a.id)


@router.post("/auth/2fa/confirm")
def second_factor_confirm(body: CodeBody, request: Request, conn=Depends(get_conn), a: Actor = Depends(_staff_only)):
    codes = _step(second_factor.confirm, conn, a, body.code, **client_info(request))
    return {"recovery_codes": codes, "access_token": _next_token(conn, a)}


@router.post("/auth/2fa/verify")
def second_factor_verify(body: CodeBody, request: Request, conn=Depends(get_conn), a: Actor = Depends(_staff_only)):
    _step(second_factor.verify, conn, a, body.code, **client_info(request))
    return {"access_token": _next_token(conn, a), "recovery_left": second_factor.recovery_left(conn, a.id)}


@router.post("/auth/2fa/disable")
def second_factor_disable(body: CurrentPasswordBody, request: Request, conn=Depends(get_conn),
                          a: Actor = Depends(require("doctor", "verifier", "clinical_reviewer", "admin", verified=False))):
    """Off, with the password (to set it up on another phone). Where the role needs it, the session must set it up again."""
    _recheck(conn, request, a, body.current_password)
    second_factor.disable(conn, a, **client_info(request))
    return {"access_token": _next_token(conn, a)}


@router.post("/me/phone")
def change_phone(body: ChangePhoneBody, request: Request, conn=Depends(get_conn),
                 a: Actor = Depends(require("patient"))):
    """A new sign-in number, with the current password. As at sign-up the number is not checked (there is no SMS). The patient is
    told in the inbox; the Health ID and the sessions stay."""
    _recheck(conn, request, a, body.current_password)
    try:
        new = pii.normalize_phone(body.new_phone)
    except ValueError:
        raise ApiError(422, "invalid_phone", "Enter a Bangladesh mobile number.")
    _strong_enough(body.current_password, new)
    try:
        with conn.transaction():
            conn.execute("UPDATE patients SET phone_hash = %s, phone_enc = %s, updated_at = clock_timestamp() WHERE id = %s",
                         [pii.phone_hash(new), pii.encrypt(new), a.id])
            notification.enqueue(conn, recipient_id=a.id, template_id="PHONE_CHANGED_PLACEHOLDER", payload={})
            audit.append(conn, action="auth.phone_changed", result="allow", actor_id=a.id, actor_role="patient",
                         patient_id=a.id, device_id=a.device_id, **client_info(request))
    except psycopg.errors.UniqueViolation:
        raise ApiError(409, "phone_registered", "This number already has an account.")
    return me(conn, a)


@router.get("/me/deletion")
def deletion_terms(a: Actor = Depends(require("patient"))):
    """How many days the patient has to change their mind."""
    return {"days": erasure.waiting_days()}


@router.post("/me/deletion")
def ask_deletion(body: CurrentPasswordBody, request: Request, conn=Depends(get_conn), a: Actor = Depends(require("patient"))):
    """Delete this account after the waiting time (erasure.py), with the current password. 403 invalid_password."""
    _recheck(conn, request, a, body.current_password)
    try:
        return {"deletion_due_at": erasure.request(conn, a, **client_info(request))}
    except erasure.HasDependents:
        raise ApiError(409, "has_dependents", "Hand over or delete the records you look after first.")


@router.post("/me/deletion/cancel", status_code=204)
def cancel_deletion(request: Request, conn=Depends(get_conn), a: Actor = Depends(require("patient"))):
    if not erasure.cancel(conn, a, **client_info(request)):
        raise ApiError(409, "not_allowed_state", "There is no deletion to take back.")


class CloudAiBody(BaseModel):
    opt_in: bool = Field(strict=True)


@router.put("/me/cloud-ai")
def set_cloud_ai(body: CloudAiBody, request: Request, conn=Depends(get_conn), a: Actor = Depends(require("patient"))):
    """The patient turns the cloud-AI reading of unreadable pages on or off (core/consent_authz.set_cloud_ai)."""
    if body.opt_in and not cloud_ai.available():
        raise ApiError(409, "cloud_ai_unavailable", "Cloud AI is not set up on this server.")
    consent_authz.set_cloud_ai(conn, a.id, body.opt_in, device_id=a.device_id, context=client_info(request))
    return me(conn, a)


@router.put("/me/profile")
def edit_profile(body: ProfileEdit, request: Request, conn=Depends(get_conn), a: Actor = Depends(require("patient"))):
    """The patient's own name, date of birth, sex and language. Audited in the same transaction."""
    with conn.transaction():
        accounts.update_patient_profile(conn, a.id, name=body.name, dob=body.dob, sex=body.sex, language=body.language)
        audit.append(conn, action="patient.profile_update", result="allow", actor_id=a.id, actor_role=a.role,
                     patient_id=a.id, device_id=a.device_id, **client_info(request))
    return me(conn, a)


@router.post("/auth/refresh")
def refresh(body: RefreshBody, request: Request, response: Response, conn=Depends(get_conn)):
    token = body.refresh_token
    if token is None:  # the cookie: only for the web client, which proves it with the custom header
        if not _web(request):
            raise ApiError(403, "csrf_required", "This request must come from the SwasthyoID web app.")
        token = request.cookies.get(_cookie(body.account))
    try:
        if not token:
            raise sessions.InvalidSession("no_token")
        tokens = sessions.refresh(conn, token, body.device_id)
    except sessions.InvalidSession:
        if body.refresh_token is not None:
            raise ApiError(401, "invalid_session", "Log in again.")
        failed = JSONResponse({"code": "invalid_session", "message": "Log in again.", "details": {}}, status_code=401)
        _clear(failed, body.account)  # a dead cookie is dropped, so the browser stops sending it
        return failed
    return _hand_over(request, response, tokens, body.account) if body.refresh_token is None else tokens


@router.post("/auth/logout", status_code=204)
def logout(request: Request, conn=Depends(get_conn), a: Actor = Depends(password_only)):
    """End this device's session now: its refresh tokens are revoked and its access token stops working (W2)."""
    sessions.revoke_device(conn, a.id, a.device_id)
    push.forget(conn, a.id, device_id=a.device_id)
    audit.append(conn, action="auth.logout", result="allow", actor_id=a.id, actor_role=a.role, device_id=a.device_id,
                 **client_info(request))
    response = Response(status_code=204)
    _clear(response, _account(a.role))
    return response


@router.post("/auth/logout-all", status_code=204)
def logout_all(request: Request, conn=Depends(get_conn), a: Actor = Depends(actor)):
    """End every session of this account on every device (a lost phone)."""
    sessions.revoke_all(conn, a.id)
    push.forget(conn, a.id)
    audit.append(conn, action="auth.logout_all", result="allow", actor_id=a.id, actor_role=a.role, device_id=a.device_id,
                 **client_info(request))
    response = Response(status_code=204)
    _clear(response, _account(a.role))
    return response


@router.get("/auth/sessions")
def list_sessions(conn=Depends(get_conn), a: Actor = Depends(actor)):
    """UX-3c: where this account is signed in. Device family labels only, never the user-agent."""
    return {"items": sessions.list_sessions(conn, a.id, a.device_id)}


@router.post("/auth/sessions/{session_id}/revoke", status_code=204)
def revoke_session(session_id: UUID, request: Request, conn=Depends(get_conn), a: Actor = Depends(actor)):
    """End one other session of this account. Another account's session is a 404; this device's is a 409 (Sign out)."""
    with conn.transaction():
        try:
            ended = sessions.revoke_session(conn, a.id, session_id, a.device_id)
        except sessions.NotYourSession:
            raise ApiError(404, "not_found", "No such session.")
        except sessions.CurrentSession:
            raise ApiError(409, "current_session", "This is the device you are using. Use Sign out instead.")
        audit.append(conn, action="auth.session_revoke", result="allow", reason=None if ended else "already_ended",
                     actor_id=a.id, actor_role=a.role, device_id=a.device_id, resource_type="session",
                     resource_id=session_id, **client_info(request))
    return Response(status_code=204)


# ---- credentials

class CredentialBody(BaseModel):
    type: str = Field(min_length=1)
    number: str = Field(min_length=1)
    # no doc_key: the document comes only through POST /credentials/{id}/document, never as a storage key from the client


@router.post("/credentials", status_code=201)
def submit_credential(body: CredentialBody, request: Request, conn=Depends(get_conn),
                      a: Actor = Depends(require("doctor", verified=False))):
    def work():
        try:
            row = accounts.submit_credential(conn, user_id=a.id, **body.model_dump())
        except psycopg.errors.UniqueViolation:
            raise ApiError(409, "credential_exists", "This credential number is already registered.")
        return {"id": row["id"], "status": row["status"]}

    return idempotent(conn, request, a, body, work)


@router.post("/credentials/{credential_id}/document", status_code=201)
async def upload_credential_document(credential_id: UUID, request: Request, conn=Depends(get_conn),
                                     a: Actor = Depends(require("doctor", verified=False))):
    """A photo or scan of the doctor's own pending credential, for the admin who reviews it (W2). JPEG or PNG only (owner
    decision b, 2026-11-17); only a copy without EXIF, GPS, XMP or other metadata is stored. Reads the body itself, after
    the role check, like the document uploads."""
    length = request.headers.get("content-length", "")
    if not length.isdigit():
        raise ApiError(411, "length_required", "Content-Length is required.")
    if int(length) > documents.MAX_IMAGE_BYTES + 64 * 1024:
        raise ApiError(413, "too_large", "The upload is too large.")
    try:
        form = await request.form(max_files=1, max_fields=0)
        upload = form.get("file")
        data = await upload.read(documents.MAX_IMAGE_BYTES + 1)
    except Exception:
        raise ApiError(422, "invalid_upload", "Send one image as multipart form data in the field `file`.")
    if len(data) > documents.MAX_IMAGE_BYTES:
        raise ApiError(422, "image_file_too_large", "This image file is too large.")
    if not data.startswith((b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n")):  # a PDF or anything else: say so plainly
        raise ApiError(422, "image_unsupported", _IMAGE_MESSAGES["image_unsupported"])
    try:
        data, content_type = imaging.strip_metadata(data)
    except imaging.ImageRejected as e:
        code = e.args[0] if e.args and e.args[0] in _IMAGE_MESSAGES else "image_unsupported"
        raise ApiError(422, code, _IMAGE_MESSAGES[code])

    def work():
        key = f"credentials/{a.id}/{uuid4()}.{'png' if content_type == 'image/png' else 'jpg'}"
        storage.put(key, data)
        if not accounts.attach_credential_document(conn, credential_id=credential_id, user_id=a.id, doc_key=key):
            storage.discard(key)
            raise ApiError(404, "not_found", "No pending credential of yours with this id.")
        return {"id": credential_id, "status": "pending", "has_document": True}

    fingerprint = f"{credential_id}:" + hashlib.sha256(data).hexdigest()
    return await run_in_threadpool(idempotent, conn, request, a, fingerprint, work)


_IMAGE_MESSAGES = {
    "image_unsupported": "Only JPEG and PNG images are accepted.",
    "image_undecodable": "This file is not a readable image (it may be damaged).",
    "image_too_large": "This image has too many pixels.",
}


@router.post("/credentials/{credential_id}/approve")
def approve_credential(credential_id: UUID, request: Request, conn=Depends(get_conn),
                       a: Actor = Depends(require("admin"))):
    def work():
        try:
            user_id = accounts.approve_credential(conn, credential_id, admin_id=a.id)
        except accounts.DocumentRequired:
            raise ApiError(409, "document_required", "The doctor has not uploaded the credential document yet.")
        except ValueError:
            raise ApiError(404, "not_found", "No pending credential with this id.")
        return {"user_id": user_id, "status": "verified"}

    return idempotent(conn, request, a, None, work)


# ---- Consent Center

class ConsentRequestBody(BaseModel):
    health_id: str
    categories: list[Literal["timeline", "documents", "safety"]] = Field(min_length=1)
    method: Literal["otp", "qr"] = "otp"  # GAP approved in B2: "qr" sends no SMS and returns the QR once


class CodeBody(BaseModel):
    code: str


def _view(row):
    keys = ("id", "grantee_id", "grantee_role", "purpose", "allowed_categories", "status",
            "activated_at", "expires_at", "created_at")
    return {k: row[k] for k in keys}


def _doctor_view(conn, row):
    """What the requesting doctor sees: the consent plus the patient it opens (APPROVED contract, 2026-11-16)."""
    health_id = conn.execute("SELECT health_id FROM patients WHERE id = %s", [row["patient_id"]]).fetchone()[0]
    return {**_view(row), "patient_id": row["patient_id"], "health_id": health_id}


def _method(row):
    return row["method"].lower() if row["purpose"] == "TIMELINE" and row["method"] in ("OTP", "QR") else None


@router.post("/consents/requests", status_code=201)
def request_consent(body: ConsentRequestBody, request: Request, conn=Depends(get_conn),
                    a: Actor = Depends(require("doctor"))):
    """A verified doctor asks for TIMELINE access by Health ID. By default a one-time code waits in the
    patient's own app (GET /consents) for them to read out; with method "qr" there is no code and the doctor shows a QR the patient answers in their own app."""

    def work():
        _consent_hours()
        patient = conn.execute("SELECT id, phone_enc FROM patients WHERE health_id = %s", [body.health_id]).fetchone()
        if patient is None:
            raise ApiError(404, "patient_not_found", "No patient has this Health ID.")
        if consent_authz.too_many_requests(conn, grantee_id=a.id, patient_id=patient[0]):
            raise ApiError(429, "too_many_requests", "Too many access requests. Try again later.")
        with conn.transaction():
            row = consent_authz.create(
                conn, patient_id=patient[0], grantee_id=a.id, grantee_role=a.role, purpose="TIMELINE",
                allowed_categories=set(body.categories), consent_version=CONSENT_VERSION,
                policy_version=POLICY_VERSION, actor_id=a.id, method=body.method.upper(),
            )
            # C3 security notice (B3): the consent id only, never a code, token or name
            notification.enqueue(conn, recipient_id=patient[0], template_id="CONSENT_REQUEST_PLACEHOLDER",
                                 payload={"consent_id": str(row["id"])})
            if body.method == "qr":
                token, code, expires_at = consent_authz.create_qr(conn, row["id"], ttl=otp.CODE_TTL)
                return {**_doctor_view(conn, row), "qr": {"token": token, "short_code": code, "expires_at": expires_at}}
        try:
            otp.create_code(conn, pii.decrypt(patient[1]), "consent", str(row["id"]))
        except otp.TooManyRequests:
            raise ApiError(429, "too_many_requests", "Too many codes for this patient. Try again later.")
        return _doctor_view(conn, row)

    if body.method == "qr":  # never replayed: a stored response would keep the QR token and code in plain form
        return work()
    return idempotent(conn, request, a, body, work)


@router.get("/consents/requests/{consent_id}")
def get_request(consent_id: UUID, conn=Depends(get_conn), a: Actor = Depends(require("doctor"))):
    """The doctor's own request, so a QR screen can see when the patient has answered."""
    row = consent_authz.get(conn, consent_id)
    if row is None or row["grantee_id"] != a.id or row["purpose"] != "TIMELINE":
        raise ApiError(404, "not_found", "No consent request with this id.")
    return _doctor_view(conn, row)


@router.post("/consents/requests/{consent_id}/confirm")
def confirm_consent(consent_id: UUID, body: CodeBody, request: Request, conn=Depends(get_conn),
                    a: Actor = Depends(require("doctor"))):
    """The doctor enters the code the patient told them; only then does the consent become active."""

    def work():
        lifetime = _consent_hours()
        row = consent_authz.get(conn, consent_id)
        if row is None or row["grantee_id"] != a.id or row["status"] != "pending":
            raise ApiError(404, "not_found", "No pending consent request with this id.")
        if row["method"] == "QR":  # there is no code: only the patient's own app can answer a QR request
            audit.append(conn, action="auth.otp_failed", result="deny", reason="qr_request", actor_id=a.id,
                         actor_role=a.role, patient_id=row["patient_id"], consent_id=consent_id)
            raise ApiError(403, "invalid_code", "The code is wrong or has expired.")
        phone = pii.decrypt(
            conn.execute("SELECT phone_enc FROM patients WHERE id = %s", [row["patient_id"]]).fetchone()[0])
        if not otp.verify_code(conn, phone, body.code, kind="consent", ref=str(consent_id)):
            raise ApiError(403, "invalid_code", "The code is wrong or has expired.")
        with conn.transaction():
            now = conn.execute("SELECT clock_timestamp()").fetchone()[0]
            row = consent_authz.activate(conn, consent_id, method="OTP", expires_at=now + lifetime,
                                         actor_id=row["patient_id"])
            notification.enqueue(conn, recipient_id=row["patient_id"], template_id="CONSENT_GRANTED_PLACEHOLDER",
                                 payload={"consent_id": str(consent_id)})
        return _doctor_view(conn, row)

    return idempotent(conn, request, a, body, work)


# ---- consent by QR, the patient's side (GAP approved in B2)

def _qr_view(conn, row):
    names = _names(conn, [row["grantee_id"]])
    status = "expired" if row["status"] == "pending" and (row["qr_expired"] or row["qr_used_at"]) else row["status"]
    return {"consent_id": row["id"], "doctor_name": names.get(row["grantee_id"]), "categories": row["allowed_categories"],
            "status": status, "expires_at": row["qr_expires_at"],
            "access_hours": _consent_hours().total_seconds() / 3600}


def _qr_lookup(conn, a, ref):
    """The request a QR or short code names, for this patient only; every lookup is audited, found or not."""
    row = consent_authz.find_qr(conn, ref, patient_id=a.id)
    audit.append(conn, action="consent.qr.read", result="allow" if row else "deny", reason=None if row else "not_found",
                 actor_id=a.id, actor_role=a.role, patient_id=a.id, consent_id=row and row["id"],
                 purpose=row and row["purpose"])
    if row is None:
        raise ApiError(404, "not_found", "This request is not open.")
    return row


@router.get("/consents/qr/{ref}")
def qr_request(ref: str, conn=Depends(get_conn), a: Actor = Depends(require("patient"))):
    return _qr_view(conn, _qr_lookup(conn, a, ref))


def _qr_answer(request, conn, a, ref, approve):
    """A successful answer is audited by C1 (consent.activate or consent.decline); a refused one here."""
    def work():
        lifetime = _consent_hours()
        row = _qr_lookup(conn, a, ref)
        try:
            with conn.transaction():
                consent_authz.answer_qr(conn, row["id"], patient_id=a.id, approve=approve, lifetime=lifetime)
                if approve:
                    notification.enqueue(conn, recipient_id=a.id, template_id="CONSENT_GRANTED_PLACEHOLDER",
                                         payload={"consent_id": str(row["id"])})
        except (LookupError, ValueError):  # used, expired or no longer pending: the same answer as unknown
            audit.append(conn, action=f"consent.qr.{'approve' if approve else 'decline'}", result="deny",
                         reason="not_open", actor_id=a.id, actor_role=a.role, patient_id=a.id, consent_id=row["id"],
                         purpose=row["purpose"])
            raise ApiError(404, "not_found", "This request is not open.")
        return _qr_view(conn, consent_authz.find_qr(conn, ref, patient_id=a.id))

    return idempotent(conn, request, a, None, work)


@router.post("/consents/qr/{ref}/approve")
def qr_approve(ref: str, request: Request, conn=Depends(get_conn), a: Actor = Depends(require("patient"))):
    return _qr_answer(request, conn, a, ref, approve=True)


@router.post("/consents/qr/{ref}/decline")
def qr_decline(ref: str, request: Request, conn=Depends(get_conn), a: Actor = Depends(require("patient"))):
    return _qr_answer(request, conn, a, ref, approve=False)


def _names(conn, ids):
    return dict(conn.execute("SELECT id, name FROM users WHERE id = ANY(%s)", [list(ids)]).fetchall())


@router.get("/consents")
def list_consents(conn=Depends(get_conn), a: Actor = Depends(require("patient"))):
    """The patient's own consents. A request that waits for a code carries it here, the only place it is ever shown."""
    consent_authz.expire_stale_requests(conn, a.id)
    rows = consent_authz.list_for_patient(conn, a.id)
    names = _names(conn, {r["grantee_id"] for r in rows})
    people = person_labels(conn, {r["grantee_id"] for r in rows if r["purpose"] == "CAREGIVER"})
    phone = pii.decrypt(conn.execute("SELECT phone_enc FROM patients WHERE id = %s", [a.id]).fetchone()[0])
    codes = otp.waiting_codes(conn, phone, [str(r["id"]) for r in rows if r["status"] == "pending"])
    return [{
        **_view(r),
        "grantee_name": names.get(r["grantee_id"]) or people.get(r["grantee_id"], {}).get("name"),
        "grantee_phone_tail": people.get(r["grantee_id"], {}).get("phone_tail"),
        "requested_days": r["requested_ttl"] and r["requested_ttl"].days,
        "method": _method(r),
        "code": codes.get(str(r["id"]), (None, None))[0], "code_expires_at": codes.get(str(r["id"]), (None, None))[1],
    } for r in rows]


# ---- who am I (APPROVED contract: patient 2026-11-15, every staff role 2026-11-16)

@router.get("/me")
def me(conn=Depends(get_conn),
       a: Actor = Depends(require(*EVERYONE, verified=False))):
    if a.role == "patient":
        p = conn.cursor(row_factory=dict_row).execute(
            "SELECT id, health_id, name_enc, phone_enc, dob, sex, language, cloud_ai_opt_in, ai_chat_opt_in, created_at, "
            "password_hash IS NOT NULL AS has_password, deletion_due_at FROM patients WHERE id = %s",
            [a.id]).fetchone()
        phone = pii.decrypt(p["phone_enc"])
        # UX-1 profile: the phone leaves the server only as its last four digits
        return {"id": p["id"], "health_id": p["health_id"], "name": pii.decrypt(p["name_enc"]), "language": p["language"],
                "cloud_ai_opt_in": p["cloud_ai_opt_in"], "ai_chat_opt_in": p["ai_chat_opt_in"], "dob": p["dob"], "sex": p["sex"],
                "phone_tail": None if pii.is_dependent(phone) else phone[-4:], "created_at": p["created_at"],
                "has_password": p["has_password"] or a.guardian_id is not None, "deletion_due_at": p["deletion_due_at"],
                # whether the cloud AI step is configured on this server (the worker reads the same variable)
                "cloud_ai_available": cloud_ai.available()}
    u = conn.cursor(row_factory=dict_row).execute(
        "SELECT id, role, name, status, emergency_enabled FROM users WHERE id = %s", [a.id]).fetchone()
    cred = accounts.current_credential(conn, a.id)
    return {**u, "credential": cred and {"id": cred["id"], "type": cred["type"], "number": cred["number"],
                                         "status": cred["status"], "has_document": cred["doc_key"] is not None}}


@router.post("/consents/{consent_id}/revoke")
def revoke_consent(consent_id: UUID, request: Request, conn=Depends(get_conn),
                   a: Actor = Depends(require("patient"))):
    def work():
        try:
            with conn.transaction():
                row = consent_authz.revoke(conn, consent_id, actor_id=a.id)
                appointments.close(conn, consent_id, "cancelled_by_patient")  # a booking cannot outlive its consent
            return _view(row)
        except (LookupError, PermissionError):
            raise ApiError(404, "not_found", "No consent with this id.")  # never reveal another patient's consent
        except ValueError:
            raise ApiError(409, "not_revocable", "This consent is not active.")

    return idempotent(conn, request, a, None, work)


@router.get("/me/access-history")
def access_history(conn=Depends(get_conn), a: Actor = Depends(require("patient"))):
    rows = audit.history_for_patient(conn, a.id)
    names = _names(conn, {r["actor_id"] for r in rows if r["actor_id"]})
    # People are named only if this patient has (or had) a caregiver request from them.
    known = [r[0] for r in conn.execute(
        "SELECT DISTINCT grantee_id FROM consents WHERE patient_id = %s AND purpose = 'CAREGIVER'", [a.id])]
    names.update({k: v["name"] for k, v in person_labels(conn, known + guardians.ever(conn, a.id)).items()})
    return [{**r, "actor_name": names.get(r["actor_id"])} for r in rows]


# ---- W2: the patient's own data as one file (owner decisions c and d, 2026-11-17)

@router.get("/me/export")
def export(request: Request, conn=Depends(get_conn), a: Actor = Depends(require("patient"))):
    """Everything this patient may already see, in one JSON file: profile, timeline events, reminders with their log,
    appointments, consents and access history.
    Home vitals are a separate `patient_reported` section, not mixed with verified events (c). The document images are in the ZIP
    file below (d). Audited before anything is read, so it fails closed."""
    audit.append(conn, action="patient.export", result="allow", actor_id=a.id, actor_role=a.role, patient_id=a.id,
                 device_id=a.device_id, **client_info(request))
    return JSONResponse(_record(conn, a, not_included=["document_images"]), headers={
        "Cache-Control": "no-store", "Content-Disposition": 'attachment; filename="swasthyoid-export.json"'})


def _record(conn, a, not_included):
    vitals = readings.listing(conn, a.id, limit=None)
    own = {key: [timeline.event_view(r) for r in events_provenance.timeline(conn, a.id, event_type=kind)]
           for key, kind in (("vaccinations", "vaccination"), ("symptoms", "symptom"), ("own_history", "own_history"))}
    home = {v["event_id"] for v in sum(own.values(), vitals)}
    return jsonable_encoder({
        "format": "swasthyoid-export",
        "exported_at": conn.execute("SELECT clock_timestamp()").fetchone()[0],
        "profile": me(conn, a),
        "events": [timeline.event_view(r) for r in events_provenance.timeline(conn, a.id) if r["id"] not in home],
        "patient_reported": {"vitals": vitals, **own, "visit_note": entries.visit_note(conn, a.id)},
        "reminders": reminders.list_reminders(conn, a.id),
        "appointments": appointments.for_patient(conn, a.id),
        "consents": [{k: v for k, v in c.items() if not k.startswith("code")} for c in list_consents(conn, a)],
        "access_history": access_history(conn, a),
        "not_included": not_included,
    })


@router.get("/me/export/fhir")
def export_fhir(request: Request, conn=Depends(get_conn), a: Actor = Depends(require("patient"))):
    """The current entries in the form other health software reads (swasthyoid/fhir.py). Audited first, as the export above."""
    audit.append(conn, action="patient.export", result="allow", reason="fhir", actor_id=a.id, actor_role=a.role, patient_id=a.id,
                 device_id=a.device_id, **client_info(request))
    return JSONResponse(_fhir(conn, a), media_type="application/fhir+json", headers={
        "Cache-Control": "no-store", "Content-Disposition": 'attachment; filename="swasthyoid-fhir.json"'})


def _fhir(conn, a):
    events = [e for e in events_provenance.current_events(conn, a.id) if e["verification_status"] in events_provenance.TIMELINE_STATUSES]
    return fhir.bundle(me(conn, a), events, conn.execute("SELECT clock_timestamp()").fetchone()[0])


@router.post("/me/export/zip")
def export_zip(body: CurrentPasswordBody, request: Request, conn=Depends(get_conn), a: Actor = Depends(require("patient"))):
    """Both files above and the original photos, as one ZIP (swasthyoid/takeout.py). It asks for the password again, because an unattended phone
    would otherwise hand over every paper at once. The answer is the file itself: there is no link to keep or to share. Audited first.
    The page names the file: with a Content-Disposition, Internet Download Manager takes the answer away and the page waits in vain."""
    _recheck(conn, request, a, body.current_password)
    audit.append(conn, action="patient.export", result="allow", reason="zip", actor_id=a.id, actor_role=a.role, patient_id=a.id,
                 device_id=a.device_id, **client_info(request))
    files = [(name, json.dumps(data, ensure_ascii=False, indent=1).encode()) for name, data in (
        ("swasthyoid-export.json", _record(conn, a, not_included=[])), ("swasthyoid-fhir.json", _fhir(conn, a)))]
    return StreamingResponse(takeout.zipped(files, documents.originals(conn, a.id)), media_type="application/zip", headers={"Cache-Control": "no-store"})
