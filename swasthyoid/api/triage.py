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
from swasthyoid.triage import engine

router = APIRouter()
patient_only = require("patient")

_TEXT = {
    "not_found": "No triage session with this id.",
}


@router.post("/triage/sessions", status_code=201)
def start(body: Any = Body(None), conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    message = (body or {}).get("message") if isinstance(body, dict) else None
    try:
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