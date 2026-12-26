"""Appointments (owner decision 2026-12-26; appointments/service.py). A patient asks a doctor for a free slot; the doctor approves.

Patient: GET /appointments/doctors, POST /appointments, GET /appointments, POST /appointments/{id}/cancel.
Doctor: GET and POST /appointments/slots, DELETE /appointments/slots/{id}, GET /appointments, POST /appointments/{id}/approve,
/decline and /cancel. A doctor's read or answer goes RBAC -> C1 (APPOINTMENT) -> C2 for each patient in it.
"""
from datetime import date, datetime, time, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, ConfigDict, StringConstraints, model_validator

from swasthyoid.api.deps import Actor, ApiError, authorize_patient_access, client_info, get_conn, idempotent, require
from swasthyoid.api.m1 import CONSENT_VERSION, POLICY_VERSION
from swasthyoid.appointments import service

router = APIRouter()
patient_only, doctor_only, either = require("patient"), require("doctor"), require("patient", "doctor")

REFUSED = {
    "slot_overlap": (409, "You already have slots in this time."),
    "slot_in_past": (422, "This time has passed."),
    "slot_taken": (409, "Someone already holds this slot."),
    "slot_not_open": (409, "This slot is no longer open."),
    "already_booked": (409, "You already have an appointment or a request with this doctor."),
    "too_many_open": (409, "Too many open requests. Cancel one first."),
    "appointment_closed": (409, "This appointment can no longer be changed."),
}


def _do(work, *args, **kwargs):
    try:
        return work(*args, **kwargs)
    except service.Refused as e:
        status, message = REFUSED[e.args[0]]
        raise ApiError(status, e.args[0], message)


class SlotsBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    date: date
    start: time
    end: time
    minutes: Literal[10, 15, 20, 30, 60]

    @model_validator(mode="after")
    def _possible(self):
        today = datetime.now(service.BD).date()
        if not today <= self.date <= today + timedelta(days=service.DAYS_AHEAD):
            raise ValueError("the day must be from today to 90 days ahead")
        if self.start.tzinfo or self.end.tzinfo or self.start.second or self.end.second:
            raise ValueError("write the times as HH:MM, in Bangladesh time")
        if (self.end.hour * 60 + self.end.minute) - (self.start.hour * 60 + self.start.minute) < self.minutes:
            raise ValueError("the end must be at least one slot after the start")
        return self


class RequestBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    slot_id: UUID
    reason: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""


@router.get("/appointments/doctors")
def doctors(conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    return service.free_slots(conn)


@router.get("/appointments/slots")
def list_slots(conn=Depends(get_conn), a: Actor = Depends(doctor_only)):
    return service.slots(conn, a.id)


@router.post("/appointments/slots", status_code=201)
def open_slots(body: SlotsBody, request: Request, conn=Depends(get_conn), a: Actor = Depends(doctor_only)):
    return idempotent(conn, request, a, body, lambda: {
        "opened": _do(service.open_slots, conn, a.id, body.date, body.start, body.end, body.minutes)})


@router.delete("/appointments/slots/{slot_id}", status_code=204)
def remove_slot(slot_id: UUID, conn=Depends(get_conn), a: Actor = Depends(doctor_only)):
    try:
        _do(service.remove_slot, conn, a.id, slot_id)
    except LookupError:
        raise ApiError(404, "not_found", "No slot with this id.")
    return Response(status_code=204)


def _consented(request, conn, a, row):
    """C1 then C2 for the doctor on one appointment's patient; False (and audited) when the consent does not allow it."""
    try:
        authorize_patient_access(request, conn, a, row["patient_id"], "APPOINTMENT", (service.CATEGORY,))
        return True
    except ApiError:
        return False


@router.get("/appointments")
def list_appointments(request: Request, conn=Depends(get_conn), a: Actor = Depends(either)):
    if a.role == "patient":
        return service.for_patient(conn, a.id)
    return [service.for_doctor(conn, r) for r in service.rows_for_doctor(conn, a.id) if _consented(request, conn, a, r)]


@router.post("/appointments", status_code=201)
def ask(body: RequestBody, request: Request, conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    # the answer holds no reason: an idempotency record would keep it in plain form
    return idempotent(conn, request, a, body, lambda: {"status": "requested", "id": _do(
        service.request, conn, a.id, body.slot_id, body.reason, consent_version=CONSENT_VERSION, policy_version=POLICY_VERSION,
        device_id=a.device_id, **client_info(request))})


def _answer(appointment_id, status, request, conn, a):
    def work():
        row = service.get(conn, appointment_id)
        mine = row and (row["patient_id"] if a.role == "patient" else row["doctor_id"]) == a.id
        if not mine or (a.role == "doctor" and not _consented(request, conn, a, row)):
            raise ApiError(404, "not_found", "No appointment with this id.")
        _do(service.answer, conn, appointment_id, status, actor_id=a.id, actor_role=a.role, device_id=a.device_id, **client_info(request))
        return {"id": appointment_id, "status": status}

    return idempotent(conn, request, a, None, work)


@router.post("/appointments/{appointment_id}/approve")
def approve(appointment_id: UUID, request: Request, conn=Depends(get_conn), a: Actor = Depends(doctor_only)):
    return _answer(appointment_id, "approved", request, conn, a)


@router.post("/appointments/{appointment_id}/decline")
def decline(appointment_id: UUID, request: Request, conn=Depends(get_conn), a: Actor = Depends(doctor_only)):
    return _answer(appointment_id, "declined", request, conn, a)


@router.post("/appointments/{appointment_id}/cancel")
def cancel(appointment_id: UUID, request: Request, conn=Depends(get_conn), a: Actor = Depends(either)):
    return _answer(appointment_id, f"cancelled_by_{a.role}", request, conn, a)
