"""What the patient writes in their own record (owner decisions 2026-12-23 and 2026-12-26): the vaccinations they had, how they
feel, what they know about their own health, and one note for the next visit. Patients only; caregivers and staff write none.

- POST /vaccinations, /symptoms, /own-history and POST .../{event_id}/correct: an append-only event, always `patient_reported`, with the
  words as typed. A correction supersedes the old event and needs a reason. Nothing here judges a word or a number: which vaccine is
  due comes only from a schedule a clinician approved (GET /me/vaccine-schedule, vaccines.py); what a symptom means and how bad is bad are clinical rules (FRD Q7). An allergy told here is not a verified one: it is checked
  apart and labelled so (safety/reported.py). Read through the timeline, summary and search under the consent those need.
- GET, PUT /me/visit-note: one text, encrypted. It is a draft for a conversation, not a record event: saving replaces it and
  clearing removes it. A doctor reads it at the top of the summary (api/summary.py), under a consent covering `timeline`.
"""
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID

import psycopg
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_serializer, model_validator

from swasthyoid import pii, vaccines
from swasthyoid.api.deps import Actor, ApiError, client_info, get_conn, idempotent, require
from swasthyoid.api.timeline import event_view
from swasthyoid.core import audit, events_provenance
from swasthyoid.safety import reported

router = APIRouter()
patient_only = require("patient")
BD = timezone(timedelta(hours=6))


def _text(limit):
    return Annotated[str, StringConstraints(strip_whitespace=True, max_length=limit)]


def _required(limit):
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=limit)]


class Dated(BaseModel):
    model_config = ConfigDict(extra="forbid")
    date: date
    date_precision: Literal["day", "month", "year"] = "day"

    @model_validator(mode="after")
    def _possible_date(self):
        """A typing check only: from 1900 to today in Bangladesh. An unknown day or month is kept as the first, never as typed."""
        if not date(1900, 1, 1) <= self.date <= datetime.now(BD).date():
            raise ValueError("the date must be between 1900 and today")
        if self.date_precision != "day":
            self.date = self.date.replace(day=1, **({"month": 1} if self.date_precision == "year" else {}))
        return self


class Vaccination(Dated):
    name_as_written: _required(200)
    dose_label: _text(100) | None = None
    facility_name: _text(200) | None = None
    schedule_dose: _text(120) | None = None  # the dose of an approved schedule this was (vaccines.py): the patient says so, never a guess by name


class Symptom(Dated):
    symptom_text: _required(300)
    severity: Annotated[int, Field(strict=True, ge=0, le=10)] | None = None  # the patient's own number, never interpreted

    @field_serializer("severity")
    def _out_of_ten(self, value):
        return None if value is None else f"{value}/10"  # says what it is wherever the payload is shown as written


class OwnHistory(BaseModel):
    model_config = ConfigDict(extra="forbid")
    history_kind: Literal["allergy", "condition", "operation", "medicine", "family"]
    history_text: _required(300)
    since_text: _text(100) | None = None  # "since childhood", "2015": as typed. The event's date is the day it was told


class Reason(BaseModel):
    reason: _text(500) = ""


class VaccinationCorrection(Vaccination, Reason):
    pass


class SymptomCorrection(Symptom, Reason):
    pass


class OwnHistoryCorrection(OwnHistory, Reason):
    pass


def _save(conn, request, a, event_type, body, day, supersedes=None):
    payload = {k: v for k, v in body.model_dump(exclude={"date", "date_precision", "reason"}).items() if v}
    if supersedes:
        payload["correction_reason"] = body.reason
    with conn.transaction():
        event = events_provenance.append(
            conn, patient_id=a.id, event_type=event_type, event_date=day, date_precision=getattr(body, "date_precision", "day"), actor_id=a.id,
            actor_role=a.role, source_type="patient_entry", verification_status="patient_reported", payload=payload, supersedes=supersedes)
        audit.append(conn, action=f"{event_type}.correct" if supersedes else f"{event_type}.create", result="allow", actor_id=a.id,
                     actor_role=a.role, device_id=a.device_id, patient_id=a.id, resource_type="event", resource_id=event["id"],
                     **client_info(request))
        if event_type == "own_history":
            reported.mark_due(conn, a.id)  # an allergy told, or one that is now something else
    return event_view(event)


def _add(conn, request, a, event_type, body):
    day = getattr(body, "date", None) or datetime.now(BD).date()
    return idempotent(conn, request, a, body, lambda: _save(conn, request, a, event_type, body, day))


def _correct(conn, request, a, event_type, event_id, body):
    def work():
        if not body.reason:
            raise ApiError(422, "reason_required", "A correction needs a reason.")
        old = conn.execute("SELECT event_date FROM events WHERE id = %s AND patient_id = %s AND event_type = %s",
                           [event_id, a.id, event_type]).fetchone()
        if not old:
            raise ApiError(404, "not_found", "No entry of this kind with this id.")
        try:
            return _save(conn, request, a, event_type, body, getattr(body, "date", None) or old[0], supersedes=event_id)
        except psycopg.errors.UniqueViolation:  # one successor per event
            raise ApiError(409, "already_corrected", "This entry was already corrected. Correct the newest version.")

    return idempotent(conn, request, a, body, work)


def _known_dose(conn, a, ref):
    if ref and not vaccines.known(conn, a.id, ref):
        raise ApiError(422, "unknown_dose", "This dose is not in an approved schedule.")


@router.post("/vaccinations", status_code=201)
def add_vaccination(body: Vaccination, request: Request, conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    _known_dose(conn, a, body.schedule_dose)
    return _add(conn, request, a, "vaccination", body)


@router.post("/vaccinations/{event_id}/correct", status_code=201)
def correct_vaccination(event_id: UUID, body: VaccinationCorrection, request: Request, conn=Depends(get_conn),
                        a: Actor = Depends(patient_only)):
    before = conn.execute("SELECT payload->>'schedule_dose' FROM events WHERE id = %s AND patient_id = %s", [event_id, a.id]).fetchone()
    if "schedule_dose" not in body.model_fields_set:
        body.schedule_dose = before and before[0]
    elif body.schedule_dose != (before and before[0]):
        _known_dose(conn, a, body.schedule_dose)
    return _correct(conn, request, a, "vaccination", event_id, body)


@router.get("/me/vaccine-schedule")
def vaccine_schedule(conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    """The schedules a clinician approved, with this patient's own dates. Empty until there is one."""
    return vaccines.schedule(conn, a.id)


@router.post("/symptoms", status_code=201)
def add_symptom(body: Symptom, request: Request, conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    return _add(conn, request, a, "symptom", body)


@router.post("/symptoms/{event_id}/correct", status_code=201)
def correct_symptom(event_id: UUID, body: SymptomCorrection, request: Request, conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    return _correct(conn, request, a, "symptom", event_id, body)


@router.post("/own-history", status_code=201)
def add_own_history(body: OwnHistory, request: Request, conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    return _add(conn, request, a, "own_history", body)


@router.post("/own-history/{event_id}/correct", status_code=201)
def correct_own_history(event_id: UUID, body: OwnHistoryCorrection, request: Request, conn=Depends(get_conn),
                        a: Actor = Depends(patient_only)):
    return _correct(conn, request, a, "own_history", event_id, body)


class Note(BaseModel):
    text: _text(2000)


def visit_note(conn, patient_id):
    """The patient's note, or None. Raw read: a route serving a doctor has passed RBAC -> C1 -> C2."""
    text, at = conn.execute("SELECT visit_note_enc, visit_note_at FROM patients WHERE id = %s", [patient_id]).fetchone()
    return {"text": pii.decrypt(text), "written_at": at} if text else None


@router.get("/me/visit-note")
def read_note(conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    return visit_note(conn, a.id) or {"text": "", "written_at": None}


@router.put("/me/visit-note")
def write_note(body: Note, request: Request, conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    # no idempotency record: it would keep the text in plain form, and a repeated PUT changes nothing
    with conn.transaction():
        conn.execute("UPDATE patients SET visit_note_enc = %s, visit_note_at = CASE WHEN %s THEN clock_timestamp() END, "
                     "updated_at = clock_timestamp() WHERE id = %s", [body.text and pii.encrypt(body.text) or None, bool(body.text), a.id])
        audit.append(conn, action="patient.visit_note", result="allow", actor_id=a.id, actor_role=a.role, device_id=a.device_id,
                     patient_id=a.id, reason=None if body.text else "cleared", **client_info(request))
    return read_note(conn, a)
