"""M1 endpoints: login, credentials and the Consent Center (FRD M1, section 7).

Handlers only orchestrate; the rules live in core/ and identity/.
"""
import hashlib
import os
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID, uuid4

import psycopg
from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from psycopg.rows import dict_row
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from swasthyoid import pii
from swasthyoid.api import entries, timeline
from swasthyoid.api.deps import (
    Actor, ApiError, actor, client_info, get_code_sender, get_conn, get_email_sender, idempotent, person_labels, require,
)
from swasthyoid.capture import cloud_ai, documents, imaging, storage
from swasthyoid.core import audit, consent_authz, events_provenance, notification
from swasthyoid.identity import accounts, otp, passwords, sessions
from swasthyoid.reminders import service as reminders
from swasthyoid.vitals import readings

router = APIRouter()

# LEGAL-PENDING (FRD open question 8): versions of the consent wording and policy the patient saw.
CONSENT_VERSION = 0
POLICY_VERSION = "PLACEHOLDER"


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

class PhoneBody(BaseModel):
    phone: str
    device_id: str = Field(min_length=1, max_length=200)  # the code works only with this device_id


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


class VerifyBody(BaseModel):
    phone: str
    code: str
    device_id: str = Field(min_length=1)
    # DECISION-PENDING: one phone may hold a patient and a staff account; the client says which.
    account: Literal["patient", "staff"] = "patient"
    profile: PatientProfile | None = None   # needed the first time a patient logs in
    staff: StaffProfile | None = None       # needed the first time a staff member logs in


class PasswordBody(BaseModel):
    phone: str
    password: str = Field(max_length=200)
    device_id: str = Field(min_length=1, max_length=200)


EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class SignUpProfile(PatientProfile):
    # only receives a code when the password is forgotten; a typing check, the address is not proved
    email: str | None = Field(None, max_length=254, pattern=EMAIL_PATTERN)


class ChangePasswordBody(BaseModel):
    current_password: str = Field(max_length=200)
    new_password: str = Field(max_length=200)


class ChangeEmailBody(BaseModel):
    current_password: str = Field(max_length=200)
    new_email: str = Field(max_length=254, pattern=EMAIL_PATTERN)


class ChangePhoneBody(BaseModel):
    current_password: str = Field(max_length=200)
    new_phone: str


class EmailCodeBody(BaseModel):
    code: str = Field(max_length=20)


class SignUpBody(PasswordBody):
    profile: SignUpProfile


class ResetBody(BaseModel):
    phone: str
    code: str
    new_password: str = Field(max_length=200)
    device_id: str = Field(min_length=1, max_length=200)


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


@router.post("/auth/otp/request", status_code=204)
def otp_request(body: PhoneBody, request: Request, conn=Depends(get_conn), send=Depends(get_code_sender)):
    try:
        otp.request_login_code(conn, body.phone, send, device_id=body.device_id, address=client_info(request)["ip"])
    except ValueError:
        raise ApiError(422, "invalid_phone", "Enter a Bangladesh mobile number.")
    except otp.TooManyRequests:
        raise ApiError(429, "too_many_requests", "Too many codes requested. Try again later.")
    return Response(status_code=204)


@router.post("/auth/otp/verify")
def otp_verify(body: VerifyBody, request: Request, response: Response, conn=Depends(get_conn)):
    failed = otp.check_code(conn, body.phone, body.code, ref=body.device_id)
    if failed == "too_many_attempts":
        raise ApiError(429, "too_many_attempts", "Too many wrong codes. Request a new code.")
    if failed:
        raise ApiError(401, "invalid_code", "The code is wrong or has expired.")
    h = pii.phone_hash(body.phone)
    needs_profile = ApiError(409, "registration_required", "Request a new code and send your profile with it.")
    if body.account == "patient":
        row = conn.execute("SELECT id FROM patients WHERE phone_hash = %s", [h]).fetchone()
        if row is None:
            if body.profile is None:
                raise needs_profile
            row = (accounts.register_patient(conn, phone=body.phone, **body.profile.model_dump())["id"],)
        who, role = row[0], "patient"
        if conn.execute("SELECT password_hash IS NOT NULL FROM patients WHERE id = %s", [who]).fetchone()[0]:
            raise ApiError(403, "password_required", "This account signs in with its password.")  # one way in, not two
    else:
        row = conn.execute("SELECT id, role, status FROM users WHERE phone_hash = %s", [h]).fetchone()
        if row is None:
            if body.staff is None:
                raise needs_profile
            new = accounts.register_user(conn, phone=body.phone, **body.staff.model_dump())
            row = (new["id"], new["role"], new["status"])
        who, role, status = row
        if status == "suspended":
            audit.append(conn, action="auth.login", result="deny", reason="user_suspended", actor_id=who,
                         actor_role=role, device_id=body.device_id, **client_info(request))
            raise ApiError(403, "user_suspended", "This account is suspended.")
    tokens = sessions.issue_tokens(conn, subject_id=who, role=role, device_id=body.device_id, **client_info(request))
    return _hand_over(request, response, tokens, body.account)


# ---- patient passwords (owner decision 2026-12-15): no code to sign up or sign in; a forgotten one is reset by email

def _strong_enough(password, phone):
    try:
        good = passwords.acceptable(password, phone)
    except ValueError:
        raise ApiError(422, "invalid_phone", "Enter a Bangladesh mobile number.")
    if not good:
        raise ApiError(422, "weak_password", "Choose a password of 8 characters or more that is not easy to guess.")


def _signed_in(conn, request, response, who, device_id):
    tokens = sessions.issue_tokens(conn, subject_id=who, role="patient", device_id=device_id, **client_info(request))
    return _hand_over(request, response, tokens, "patient")


@router.post("/auth/password/register", status_code=201)
def password_register(body: SignUpBody, request: Request, response: Response, conn=Depends(get_conn)):
    """A new patient: profile, number and password. The number is not checked (there is no SMS); 409 if it has an account."""
    _strong_enough(body.password, body.phone)
    try:
        row = accounts.register_patient(conn, phone=body.phone, password_hash=passwords.hashed(body.password),
                                        **body.profile.model_dump())
    except psycopg.errors.UniqueViolation:
        raise ApiError(409, "phone_registered", "This number already has an account. Sign in, or reset the password.")
    return _signed_in(conn, request, response, row["id"], body.device_id)


@router.post("/auth/password/login")
def password_login(body: PasswordBody, request: Request, response: Response, conn=Depends(get_conn)):
    """A patient's number and password, on any device. A number without an account is answered as a wrong password."""
    try:
        who, failed = passwords.check(conn, body.phone, body.password, device_id=body.device_id, **client_info(request))
    except ValueError:
        raise ApiError(422, "invalid_phone", "Enter a Bangladesh mobile number.")
    if failed == "too_many_passwords":
        raise ApiError(429, failed, "Too many wrong passwords. Try again in 15 minutes, or reset the password.")
    if failed:
        raise ApiError(401, failed, "The number or the password is wrong.")
    return _signed_in(conn, request, response, who, body.device_id)


@router.post("/auth/password/forgot", status_code=204)
def password_forgot(body: PhoneBody, background: BackgroundTasks, conn=Depends(get_conn),
                    send=Depends(get_email_sender)):
    """Send a reset code to the email of this number's account. The answer is the same whether there is an account or an
    email: the code is made either way, and sent after the answer."""
    if send is None:
        raise ApiError(503, "email_unavailable", "Email is not set up on this server.")
    try:
        phone, code = otp.create_code(conn, body.phone, "reset")
    except ValueError:
        raise ApiError(422, "invalid_phone", "Enter a Bangladesh mobile number.")
    except otp.TooManyRequests:
        raise ApiError(429, "too_many_requests", "Too many codes requested. Try again later.")
    row = conn.execute("SELECT email_enc FROM patients WHERE phone_hash = %s", [pii.phone_hash(phone)]).fetchone()
    if row and row[0]:
        background.add_task(send, pii.decrypt(row[0]), "reset", code)
    return Response(status_code=204)


@router.post("/auth/password/reset")
def password_reset(body: ResetBody, request: Request, response: Response, conn=Depends(get_conn)):
    """The code from the email and a new password. Every other session ends; this device is signed in."""
    _strong_enough(body.new_password, body.phone)  # before the code is spent
    failed = otp.check_code(conn, body.phone, body.code, "reset", device_id=body.device_id)
    if failed == "too_many_attempts":
        raise ApiError(429, "too_many_attempts", "Too many wrong codes. Request a new code.")
    row = None if failed else conn.execute("SELECT id FROM patients WHERE phone_hash = %s",
                                           [pii.phone_hash(body.phone)]).fetchone()
    if row is None:
        raise ApiError(401, "invalid_code", "The code is wrong or has expired.")
    passwords.set_password(conn, row[0], body.new_password, device_id=body.device_id, **client_info(request))
    return _signed_in(conn, request, response, row[0], body.device_id)


def _recheck(conn, request, a, password):
    """The signed-in patient's phone, once their current password is right: the account page asks for it again, so an
    unattended screen cannot change the password or the email. Wrong tries count as at sign-in (this device's own count)."""
    phone_enc, stored = conn.execute("SELECT phone_enc, password_hash FROM patients WHERE id = %s", [a.id]).fetchone()
    if stored is None:
        raise ApiError(409, "password_not_set", "This account has no password yet. Use “Forgot your password?”.")
    phone = pii.decrypt(phone_enc)
    _, failed = passwords.check(conn, phone, password, device_id=a.device_id, **client_info(request))
    if failed == "too_many_passwords":
        raise ApiError(429, "too_many_passwords", "Too many wrong passwords. Try again in 15 minutes.")
    if failed:
        # 403, as for a wrong code on any signed-in request: a 401 would say the session ended
        raise ApiError(403, "invalid_password", "The current password is wrong.")
    return phone


def _email_ref(email):
    return pii.secret_hash(f"email:{email.strip().lower()}")  # the code works only for the address it was sent to


def _email_of(conn, patient_id):
    row = conn.execute("SELECT email_enc FROM patients WHERE id = %s", [patient_id]).fetchone()
    return row and row[0] and pii.decrypt(row[0])


@router.post("/me/password")
def change_password(body: ChangePasswordBody, request: Request, response: Response, background: BackgroundTasks,
                    conn=Depends(get_conn), a: Actor = Depends(require("patient")), send=Depends(get_email_sender)):
    """A new password, with the current one. Every session ends, this device's too, and it is signed in again; the patient
    is told in the inbox and, when the account has an email, by email."""
    phone = _recheck(conn, request, a, body.current_password)
    _strong_enough(body.new_password, phone)
    passwords.set_password(conn, a.id, body.new_password, device_id=a.device_id, **client_info(request))
    notification.enqueue(conn, recipient_id=a.id, template_id="PASSWORD_CHANGED_PLACEHOLDER", payload={})
    email = _email_of(conn, a.id)
    if email and send:
        background.add_task(send, email, "password_changed")
    return _signed_in(conn, request, response, a.id, a.device_id)


@router.post("/me/phone")
def change_phone(body: ChangePhoneBody, request: Request, background: BackgroundTasks, conn=Depends(get_conn),
                 a: Actor = Depends(require("patient")), send=Depends(get_email_sender)):
    """A new sign-in number, with the current password. As at sign-up the number is not checked (there is no SMS). The patient is
    told in the inbox and, when the account has an email, by email; the Health ID and the sessions stay."""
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
    email = _email_of(conn, a.id)
    if email and send:
        background.add_task(send, email, "phone_changed")
    return me(conn, a)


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


@router.post("/me/email", status_code=204)
def change_email(body: ChangeEmailBody, request: Request, background: BackgroundTasks, conn=Depends(get_conn),
                 a: Actor = Depends(require("patient")), send=Depends(get_email_sender)):
    """Ask to use a new email, with the current password: a code goes to the new address. Until it comes back the account
    keeps its old email; a newer request replaces this one."""
    if send is None:
        raise ApiError(503, "email_unavailable", "Email is not set up on this server.")
    phone = _recheck(conn, request, a, body.current_password)
    new = body.new_email.strip()
    try:
        _, code = otp.create_code(conn, phone, "email", _email_ref(new))
    except otp.TooManyRequests:
        raise ApiError(429, "too_many_requests", "Too many codes requested. Try again later.")
    conn.execute("UPDATE patients SET email_pending_enc = %s, updated_at = clock_timestamp() WHERE id = %s",
                 [pii.encrypt(new), a.id])
    audit.append(conn, action="auth.email_change_requested", result="allow", actor_id=a.id, actor_role="patient",
                 device_id=a.device_id, **client_info(request))
    background.add_task(send, new, "verify", code)
    return Response(status_code=204)


@router.post("/me/email/confirm")
def confirm_email(body: EmailCodeBody, request: Request, background: BackgroundTasks, conn=Depends(get_conn),
                  a: Actor = Depends(require("patient")), send=Depends(get_email_sender)):
    """The code sent to the new address: only then does it replace the old one, which is told."""
    phone_enc, pending = conn.execute("SELECT phone_enc, email_pending_enc FROM patients WHERE id = %s",
                                      [a.id]).fetchone()
    new = pending and pii.decrypt(pending)
    failed = otp.check_code(conn, pii.decrypt(phone_enc), body.code, "email", _email_ref(new), actor_id=a.id,
                            actor_role="patient", device_id=a.device_id) if new else "no_valid_code"
    if failed == "too_many_attempts":
        raise ApiError(429, "too_many_attempts", "Too many wrong codes. Request a new code.")
    if failed:
        raise ApiError(403, "invalid_code", "The code is wrong or has expired.")
    old = _email_of(conn, a.id)
    with conn.transaction():
        conn.execute("UPDATE patients SET email_enc = email_pending_enc, email_pending_enc = NULL, "
                     "updated_at = clock_timestamp() WHERE id = %s", [a.id])
        notification.enqueue(conn, recipient_id=a.id, template_id="EMAIL_CHANGED_PLACEHOLDER", payload={})
        audit.append(conn, action="auth.email_changed", result="allow", actor_id=a.id, actor_role="patient",
                     device_id=a.device_id, **client_info(request))
    if old and send:
        background.add_task(send, old, "email_changed")
    return {"email": new}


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
def logout(request: Request, conn=Depends(get_conn), a: Actor = Depends(actor)):
    """End this device's session now: its refresh tokens are revoked and its access token stops working (W2)."""
    sessions.revoke_device(conn, a.id, a.device_id)
    audit.append(conn, action="auth.logout", result="allow", actor_id=a.id, actor_role=a.role, device_id=a.device_id,
                 **client_info(request))
    response = Response(status_code=204)
    _clear(response, _account(a.role))
    return response


@router.post("/auth/logout-all", status_code=204)
def logout_all(request: Request, conn=Depends(get_conn), a: Actor = Depends(actor)):
    """End every session of this account on every device (a lost phone)."""
    sessions.revoke_all(conn, a.id)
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
                    send=Depends(get_code_sender), a: Actor = Depends(require("doctor"))):
    """A verified doctor asks for TIMELINE access by Health ID. By default the patient gets a one-time code to read out;
    with method "qr" no code is sent and the doctor shows a QR the patient answers in their own app."""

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
            otp.request_code(conn, pii.decrypt(patient[1]), send, kind="consent", ref=str(row["id"]))
        except otp.TooManyRequests:
            raise ApiError(429, "too_many_requests", "Too many codes sent to this patient. Try again later.")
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
        if row["method"] == "QR":  # no code was sent: only the patient's own app can answer a QR request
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
    consent_authz.expire_stale_requests(conn, a.id)
    rows = consent_authz.list_for_patient(conn, a.id)
    names = _names(conn, {r["grantee_id"] for r in rows})
    people = person_labels(conn, {r["grantee_id"] for r in rows if r["purpose"] == "CAREGIVER"})
    return [{
        **_view(r),
        "grantee_name": names.get(r["grantee_id"]) or people.get(r["grantee_id"], {}).get("name"),
        "grantee_phone_tail": people.get(r["grantee_id"], {}).get("phone_tail"),
        "requested_days": r["requested_ttl"] and r["requested_ttl"].days,
        "method": _method(r),
    } for r in rows]


# ---- who am I (APPROVED contract: patient 2026-11-15, every staff role 2026-11-16)

@router.get("/me")
def me(conn=Depends(get_conn),
       a: Actor = Depends(require("patient", "doctor", "verifier", "clinical_reviewer", "admin", verified=False))):
    if a.role == "patient":
        p = conn.cursor(row_factory=dict_row).execute(
            "SELECT id, health_id, name_enc, phone_enc, dob, sex, language, cloud_ai_opt_in, created_at, email_enc, "
            "email_pending_enc, password_hash IS NOT NULL AS has_password FROM patients WHERE id = %s",
            [a.id]).fetchone()
        # UX-1 profile: the phone leaves the server only as its last four digits
        return {"id": p["id"], "health_id": p["health_id"], "name": pii.decrypt(p["name_enc"]), "language": p["language"],
                "cloud_ai_opt_in": p["cloud_ai_opt_in"], "dob": p["dob"], "sex": p["sex"],
                "phone_tail": pii.decrypt(p["phone_enc"])[-4:], "created_at": p["created_at"],
                # their own email, and one still waiting for its code (never counted as theirs until then)
                "email": p["email_enc"] and pii.decrypt(p["email_enc"]),
                "email_pending": p["email_pending_enc"] and pii.decrypt(p["email_pending_enc"]),
                "has_password": p["has_password"],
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
            return _view(consent_authz.revoke(conn, consent_id, actor_id=a.id))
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
    names.update({k: v["name"] for k, v in person_labels(conn, known).items()})
    return [{**r, "actor_name": names.get(r["actor_id"])} for r in rows]


# ---- W2: the patient's own data as one file (owner decisions c and d, 2026-11-17)

@router.get("/me/export")
def export(request: Request, conn=Depends(get_conn), a: Actor = Depends(require("patient"))):
    """Everything this patient may already see, in one JSON file: profile, timeline events, reminders with their log,
    consents and access history.
    Home vitals are a separate `patient_reported` section, not mixed with verified events (c). Document images are left
    out for now (d); deletion waits for the legal rules (S4). Audited before anything is read, so it fails closed."""
    audit.append(conn, action="patient.export", result="allow", actor_id=a.id, actor_role=a.role, patient_id=a.id,
                 device_id=a.device_id, **client_info(request))
    vitals = readings.listing(conn, a.id, limit=None)
    vaccinations = [timeline.event_view(r) for r in events_provenance.timeline(conn, a.id, event_type="vaccination")]
    home = {v["event_id"] for v in vitals + vaccinations}
    data = {
        "format": "swasthyoid-export",
        "exported_at": conn.execute("SELECT clock_timestamp()").fetchone()[0],
        "profile": me(conn, a),
        "events": [timeline.event_view(r) for r in events_provenance.timeline(conn, a.id) if r["id"] not in home],
        "patient_reported": {"vitals": vitals, "vaccinations": vaccinations, "visit_note": entries.visit_note(conn, a.id)},
        "reminders": reminders.list_reminders(conn, a.id),
        "consents": list_consents(conn, a),
        "access_history": access_history(conn, a),
        "not_included": ["document_images"],
    }
    return JSONResponse(jsonable_encoder(data), headers={
        "Cache-Control": "no-store", "Content-Disposition": 'attachment; filename="swasthyoid-export.json"'})
