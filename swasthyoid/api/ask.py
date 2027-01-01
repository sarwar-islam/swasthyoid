"""The AI chat over the patient's own record (owner decision 2026-12-26; swasthyoid/ask.py says what is sent and what is checked).

Patient: PUT /me/ai-chat turns it on or off (a choice of its own, off at first), POST /me/ask asks one question. The answer is not
stored anywhere, so this POST keeps no idempotency record: a repeat asks again.
"""
import logging
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from swasthyoid import ask
from swasthyoid.api.deps import Actor, ApiError, client_info, get_conn, require
from swasthyoid.api.m1 import CloudAiBody, me
from swasthyoid.capture import cloud_ai
from swasthyoid.core import audit, consent_authz
from swasthyoid.summary.build import permitted_events

log = logging.getLogger(__name__)
router = APIRouter()
patient_only = require("patient")

# shortcut: counted for the whole server because OpenRouter's free plan gives one key about 50 requests a day and reading papers needs
# some of them; raise both when a provider with more room has a key. A question is one of the patient's, but one of the server's for
# every model it went to.
PER_PATIENT_A_DAY = 15
ALL_A_DAY = 30
Question = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=ask.MAX_QUESTION)]


class AskBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: Question
    previous: list[Question] = Field(default=[], max_length=ask.MAX_PREVIOUS)
    language: Literal["bn", "en"] = "bn"


@router.put("/me/ai-chat")
def set_ai_chat(body: CloudAiBody, request: Request, conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    if body.opt_in and not cloud_ai.configured(chat=True):
        raise ApiError(409, "cloud_ai_unavailable", "Cloud AI is not set up on this server.")
    consent_authz.set_cloud_ai(conn, a.id, body.opt_in, what="chat", device_id=a.device_id, context=client_info(request))
    return me(conn, a)


@router.post("/me/ask")
def ask_record(body: AskBody, conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    if not conn.execute("SELECT ai_chat_opt_in FROM patients WHERE id = %s", [a.id]).fetchone()[0]:
        raise ApiError(403, "ai_chat_off", "You have not turned the AI on.")
    asker = cloud_ai.asker()
    if asker is None:
        raise ApiError(503, "ai_unavailable", "The AI is not available now.")
    sent = sum(audit.count_last_day(conn, action) for action in ("cloud_ai.ask", "cloud_ai.ask_next"))
    if audit.count_last_day(conn, "cloud_ai.ask", a.id) >= PER_PATIENT_A_DAY or sent >= ALL_A_DAY:
        raise ApiError(429, "ai_limit_reached", "No more questions to the AI today.")
    known, left_out = ask.entries(permitted_events(conn, a.id))
    if not known:  # nothing to answer from, so nothing is sent
        return {"kind": "none", "parts": None, "sources": [], "left_out": 0}
    told = []

    def tell(provider):
        """Before anything leaves; no actor, as cloud_ai.send: the patient sees in the access history which service it went to, once
        for each model asked."""
        audit.append(conn, action="cloud_ai.ask_next" if told else "cloud_ai.ask", result="allow", reason=provider, patient_id=a.id, purpose="CLOUD_AI")
        told.append(provider)
    try:
        answer, _, _ = asker["ask"](ask.prompt(body.question, body.previous, body.language, known), lambda raw: ask.checked(raw, known, body.question),
                                 tell)
    except Exception as e:  # a fixed code or a type name only: any other message could hold content
        log.warning("ask: code=no_answer reason=%s", type(e).__name__)
        raise ApiError(503, "ai_unavailable", "The AI is not available now.") from None
    finally:
        cloud_ai.record(conn, asker["calls"])
    if answer.pop("withheld", None):
        log.info("ask: code=wording_withheld")
    return {**answer, "left_out": left_out}
