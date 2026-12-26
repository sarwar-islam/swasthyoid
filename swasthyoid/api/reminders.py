"""M8 reminders routes (P8; FRD section 7): the patient's own reminders only.

GET /reminders (also proposes from verified events), PATCH /reminders/{id} with a status, with the
patient's own clock times, with their own count of the medicine or with whether it may come to the phone's screen (push), POST /reminders/{id}/log. Another patient's id is
simply not found.
"""
from typing import Any

from fastapi import APIRouter, Body, Depends

from swasthyoid.api.deps import Actor, ApiError, get_conn, require
from swasthyoid.reminders import service

router = APIRouter()
patient_only = require("patient")
_TEXT = {"not_allowed_state": "The reminder is not in a state that allows this.",
         "invalid_times": "Send up to 6 times as HH:MM.",
         "invalid_stock": "Send left, each and warn_at as numbers from 0 to 9999, with each above 0; or null to stop counting.",
         "invalid_push": "Send push as true or false.",
         "invalid_action": "Use taken, skipped or snoozed.",
         "invalid_time": "Send the time with its time zone, not in the future."}


def _call(fn, *args):
    try:
        return fn(*args)
    except LookupError:
        raise ApiError(404, "not_found", "No reminder with this id.")
    except service.Conflict as e:
        raise ApiError(409, e.args[0], _TEXT[e.args[0]])
    except service.Invalid as e:
        raise ApiError(422, e.args[0], _TEXT[e.args[0]])


@router.get("/reminders")
def list_reminders(conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    service.generate_proposals(conn, a.id)
    return service.list_reminders(conn, a.id)


@router.patch("/reminders/{reminder_id}")
def set_status(reminder_id: str, body: Any = Body(None), conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    body = body if isinstance(body, dict) else {}
    if "times" in body:
        return _call(service.set_times, conn, reminder_id, a.id, body["times"], a)
    if "push" in body:
        return _call(service.set_push, conn, reminder_id, a.id, body["push"], a)
    if "stock" in body:
        return _call(service.set_stock, conn, reminder_id, a.id, body["stock"], a)
    return _call(service.update_status, conn, reminder_id, a.id, body.get("status"), a)


@router.post("/reminders/{reminder_id}/log")
def log(reminder_id: str, body: Any = Body(None), conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    body = body if isinstance(body, dict) else {}
    return _call(service.log_adherence, conn, reminder_id, a.id, body.get("action"), body.get("at"), a)
