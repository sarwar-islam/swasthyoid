"""What the patient writes in their own record (owner decision 2026-12-23): the vaccinations they had, and one note for the
next visit. Patients only; caregivers and staff write neither.

- POST /vaccinations, POST /vaccinations/{event_id}/correct: an append-only `vaccination` event, always `patient_reported`,
  with the name, dose and place as typed. A correction supersedes the old event and needs a reason. Which vaccine is due, and
  when, is a clinical rule and is not here (FRD Q7). Read through the timeline, summary and search under the consent those need.
- GET, PUT /me/visit-note: one text, encrypted. It is a draft for a conversation, not a record event: saving replaces it and
  clearing removes it. A doctor reads it at the top of the summary (api/summary.py), under a consent covering `timeline`.
"""
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID

import psycopg
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, StringConstraints, model_validator

from swasthyoid import pii
from swasthyoid.api.deps import Actor, ApiError, client_info, get_conn, idempotent, require
from swasthyoid.api.timeline import event_view
from swasthyoid.core import audit, events_provenance

router = APIRouter()
patient_only = require("patient")
BD = timezone(timedelta(hours=6))


def _text(limit):
    return Annotated[str, StringConstraints(strip_whitespace=True, max_length=limit)]


class Vaccination(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name_as_written: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    dose_label: _text(100) | None = None
    facility_name: _text(200) | None = None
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


class Correction(Vaccination):
    reason: _text(500) = ""


def _save(conn, request, a, body, supersedes=None):
    payload = {k: v for k, v in body.model_dump(include={"name_as_written", "dose_label", "facility_name"}).items() if v}
    if supersedes:
        payload["correction_reason"] = body.reason
    with conn.transaction():
        event = events_provenance.append(
            conn, patient_id=a.id, event_type="vaccination", event_date=body.date, date_precision=body.date_precision, actor_id=a.id,
            actor_role=a.role, source_type="patient_entry", verification_status="patient_reported", payload=payload, supersedes=supersedes)
        audit.append(conn, action="vaccination.correct" if supersedes else "vaccination.create", result="allow", actor_id=a.id,
                     actor_role=a.role, device_id=a.device_id, patient_id=a.id, resource_type="event", resource_id=event["id"],
                     **client_info(request))
    return event_view(event)


@router.post("/vaccinations", status_code=201)
def add_vaccination(body: Vaccination, request: Request, conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    return idempotent(conn, request, a, body, lambda: _save(conn, request, a, body))


@router.post("/vaccinations/{event_id}/correct", status_code=201)
def correct_vaccination(event_id: UUID, body: Correction, request: Request, conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    def work():
        if not body.reason:
            raise ApiError(422, "reason_required", "A correction needs a reason.")
        if not conn.execute("SELECT 1 FROM events WHERE id = %s AND patient_id = %s AND event_type = 'vaccination'",
                            [event_id, a.id]).fetchone():
            raise ApiError(404, "not_found", "No vaccination with this id.")
        try:
            return _save(conn, request, a, body, supersedes=event_id)
        except psycopg.errors.UniqueViolation:  # one successor per event
            raise ApiError(409, "already_corrected", "This entry was already corrected. Correct the newest version.")

    return idempotent(conn, request, a, body, work)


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
