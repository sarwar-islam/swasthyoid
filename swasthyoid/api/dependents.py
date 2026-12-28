"""Someone without a phone, looked after by a patient (6.1): add them, list them, hand their record over (core/guardians.py).

Their record itself is read and written through the ordinary patient routes, with the header deps.DEPENDENT_HEADER.
Handing over: the guardian gives their password and gets a code to read out; the dependent, on their own phone, sends it with the Health
ID, their number and a new password. LEGAL-PENDING: who may look after whom, and from what age a person decides alone.
"""
from datetime import timedelta
from typing import Literal
from uuid import UUID

import psycopg
from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field

from swasthyoid import pii
from swasthyoid.api.deps import Actor, ApiError, client_info, get_conn, idempotent, require
from swasthyoid.api.m1 import (POLICY_VERSION, CurrentPasswordBody, PasswordBody, PatientProfile, _not_too_many, _recheck,
                               _signed_in, _strong_enough)
from swasthyoid.core import guardians, notification
from swasthyoid.identity import accounts, otp, passwords

router = APIRouter()
patient_only = require("patient")
HANDOVER_TTL = timedelta(minutes=30)  # long enough to fill in the form on another phone; an engineering default


class DependentBody(PatientProfile):
    relationship: Literal[guardians.RELATIONSHIPS]
    declared: Literal[True]  # "I look after this person": said by the guardian, checked by nobody


class TakeOverBody(PasswordBody):
    health_id: str = Field(max_length=40)
    code: str = Field(max_length=20)
    policy_version: str | None = Field(None, max_length=40)


def _mine(conn, a):
    rows = {r["patient_id"]: r for r in guardians.of(conn, a.id)}
    people = conn.execute("SELECT id, health_id, name_enc, dob, deletion_due_at FROM patients WHERE id = ANY(%s)", [list(rows)]).fetchall()
    return sorted(({"id": i, "health_id": h, "name": pii.decrypt(n), "dob": dob, "deletion_due_at": due, "relationship": rows[i]["relationship"],
                    "created_at": rows[i]["created_at"], "unread": sum(r["read_at"] is None and r["template_id"] in notification.INBOX_KINDS for r in notification.inbox(conn, i))}
                   for i, h, n, dob, due in people), key=lambda d: d["created_at"])


@router.get("/dependents")
def dependents(conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    return _mine(conn, a)


@router.post("/dependents", status_code=201)
def add_dependent(body: DependentBody, request: Request, conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    def work():
        try:
            row = accounts.add_dependent(conn, a.id, device_id=a.device_id, **client_info(request), **body.model_dump(exclude={"declared"}))
        except guardians.Refused as e:
            raise ApiError(409, e.args[0], "You cannot add another person now.")
        return next(d for d in _mine(conn, a) if d["id"] == row["id"])

    return idempotent(conn, request, a, body, work)


@router.post("/dependents/{patient_id}/handover")
def handover_code(patient_id: UUID, body: CurrentPasswordBody, request: Request, response: Response, conn=Depends(get_conn),
                  a: Actor = Depends(patient_only)):
    """The code the dependent types on their own phone. Shown once; a new one stops the old one."""
    if not guardians.check(conn, a.id, patient_id, action="guardian.handover_code", device_id=a.device_id, **client_info(request)):
        raise ApiError(404, "not_found", "You do not look after this record.")
    _recheck(conn, request, a, body.current_password)
    phone, health_id = conn.execute("SELECT phone_enc, health_id FROM patients WHERE id = %s", [patient_id]).fetchone()
    phone, ref = pii.decrypt(phone), str(patient_id)
    try:
        otp.create_code(conn, phone, "handover", ref, ttl=HANDOVER_TTL)
    except otp.TooManyRequests:
        raise ApiError(429, "too_many_requests", "Too many codes. Try again later.")
    code, expires_at = otp.waiting_codes(conn, phone, [ref])[ref]
    response.headers["Cache-Control"] = "no-store"
    return {"code": code, "health_id": health_id, "expires_at": expires_at}


@router.post("/auth/password/take-over")
def take_over(body: TakeOverBody, request: Request, response: Response, conn=Depends(get_conn)):
    """The dependent signs up for the record that is already theirs. A wrong Health ID, a wrong code and a record nobody looks after are
    one answer: 403 invalid_code."""
    if body.policy_version != POLICY_VERSION:
        raise ApiError(422, "policy_not_accepted", "Read and accept the current privacy policy and terms.")
    _strong_enough(body.password, body.phone)
    _not_too_many(conn, request, "sign_up", body.device_id)
    passwords.note_try(conn, "sign_up", device_id=body.device_id, **client_info(request))
    row = conn.execute("SELECT id, phone_enc FROM patients WHERE health_id = %s", [body.health_id.strip().upper()]).fetchone()
    right = False
    if row and guardians.guardian_of(conn, row[0]):
        try:
            with conn.transaction():  # a number that is taken gives the code back
                right = otp.verify_code(conn, pii.decrypt(row[1]), body.code, "handover", str(row[0]), patient_id=row[0])
                if right:
                    accounts.take_over(conn, row[0], phone=body.phone, password_hash=passwords.hashed(body.password),
                                       policy_version=body.policy_version, device_id=body.device_id, **client_info(request))
        except psycopg.errors.UniqueViolation:
            raise ApiError(409, "phone_registered", "This number already has an account.")
    if not right:
        raise ApiError(403, "invalid_code", "The Health ID or the code is wrong, or the code has expired.")
    return _signed_in(conn, request, response, row[0], body.device_id)
