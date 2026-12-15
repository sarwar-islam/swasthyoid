"""M7 Triage API routes (FRD §6 M7; P8).

POST /triage/sessions and POST /triage/sessions/{id}/answer.
Patient-only. Any engine failure routes to the emergency card (fail-safe), never an HTTP 500.
"""
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Body
from fastapi.responses import JSONResponse
from fastapi.encoders import jsonable_encoder
from fastapi import Depends

from swasthyoid.api.deps import Actor, ApiError, get_conn, require
from swasthyoid.core import audit
from swasthyoid.triage import engine

router = APIRouter()
patient_only = require("patient")

STARTS_PER_HOUR = 30  # audit M-16: a technical cap on new sessions per patient, no clinical meaning (DECISIONS.md)

_TEXT = {
    "not_found": "No triage session with this id.",
}


@router.post("/triage/sessions", status_code=201)
def start(body: Any = Body(None), conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    message = (body or {}).get("message") if isinstance(body, dict) else None
    try:
        started = conn.execute("SELECT count(*) FROM triage_sessions WHERE patient_id = %s "
                               "AND created_at > clock_timestamp() - interval '1 hour'", [a.id]).fetchone()[0]
        if started >= STARTS_PER_HOUR:  # over the cap: the fail-safe 999 card, never an error that could block an emergency
            audit.append(conn, action="triage.limit", result="deny", reason="too_many_sessions", actor_id=a.id,
                         actor_role=a.role, patient_id=a.id)
            res = engine.fail_safe_emergency()
        else:
            res = engine.start_session(conn, a.id, str(message or ""))
    except Exception:
        # FRD M7 fail-safe: rule engine down -> emergency card, never 500
        res = engine.fail_safe_emergency()
    return JSONResponse(jsonable_encoder(res), status_code=201)


@router.post("/triage/sessions/{session_id}/answer", status_code=200)
def answer(session_id: str, body: Any = Body(None), conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    answer = (body or {}).get("answer") if isinstance(body, dict) else None
    try:
        res = engine.answer_session(conn, session_id, a.id, str(answer or ""))
    except LookupError:
        raise ApiError(404, "not_found", _TEXT["not_found"])
    except Exception:
        # FRD M7 fail-safe: rule engine down -> emergency card, never 500
        res = engine.fail_safe_emergency(session_id)
    return JSONResponse(jsonable_encoder(res), status_code=200)