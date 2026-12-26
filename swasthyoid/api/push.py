"""Reminders on the phone's own screen (core/push.py): the patient's own switches and devices.

GET /push, PUT /push/settings, POST /push/subscriptions (this device), DELETE /push/subscriptions/{id}, POST /push/test (this device).
Without signing in, because a closed app has no session: POST /push/answer (a lock-screen button, by the token of that notice)
and POST /push/renew (the browser changed its subscription, proved by the whole old one). Nothing here names a medicine.
"""
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Body, Depends, Request, Response

from swasthyoid.api.deps import Actor, ApiError, get_conn, require
from swasthyoid.core import audit, push
from swasthyoid.identity.sessions import device_label
from swasthyoid.reminders import service

router = APIRouter()
patient_only = require("patient")
_TEXT = {"invalid_subscription": "This is not a subscription from a known push service.",
         "invalid_settings": "Send enabled and show_names as true or false, and quiet_from and quiet_to as HH:MM or null.",
         "invalid_action": "Use taken (for one medicine) or snoozed."}


def _refused(e):
    return ApiError(422, e.args[0], _TEXT[e.args[0]])


def _body(body):
    return body if isinstance(body, dict) else {}


def _record(conn, a, action, reason=None):
    audit.append(conn, action=action, result="allow", reason=reason, actor_id=a.id, actor_role=a.role, device_id=a.device_id, patient_id=a.id)


@router.get("/push")
def view(conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    """`public_key` is null when this server has no key: then no device can be turned on."""
    return push.view(conn, a.id, a.device_id)


@router.put("/push/settings")
def settings(body: Any = Body(None), conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    with conn.transaction():
        try:
            push.save_settings(conn, a.id, _body(body))
        except push.WouldMute as e:
            raise ApiError(409, "would_mute", "These dose times fall in the quiet hours. Send accept_muted to go on.", times=e.args[0])
        except push.Invalid as e:
            raise _refused(e)
        _record(conn, a, "reminders.push_settings", "on" if body["enabled"] else "off")
    return push.view(conn, a.id, a.device_id)


@router.post("/push/subscriptions", status_code=201)
def subscribe(request: Request, body: Any = Body(None), conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    if push.public_key() is None:
        raise ApiError(503, "push_off", "This server does not send reminders to phones.")
    with conn.transaction():
        try:
            push.subscribe(conn, a.id, a.device_id, _body(body), device_label(request.headers.get("user-agent")), _body(body).get("lang"))
        except push.Invalid as e:
            raise _refused(e)
        _record(conn, a, "reminders.push_device", "added")
    return push.view(conn, a.id, a.device_id)


@router.delete("/push/subscriptions/{subscription_id}", status_code=204)
def remove(subscription_id: UUID, conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    with conn.transaction():
        if not push.forget(conn, a.id, subscription_id=subscription_id):
            raise ApiError(404, "not_found", "No such device.")
        _record(conn, a, "reminders.push_device", "removed")
    return Response(status_code=204)


@router.post("/push/test")
def test(conn=Depends(get_conn), a: Actor = Depends(patient_only)):
    """`result`: sent (the push service took it, which is not yet a notice on the screen), failed or gone."""
    result = push.send_test(conn, a.id, a.device_id)
    if result is None:
        raise ApiError(409, "no_test", "This device is not turned on, or was tested a moment ago.")
    return {"result": result}


@router.post("/push/answer")
def answer(body: Any = Body(None), conn=Depends(get_conn)):
    try:
        return {"written": service.answer(conn, _body(body).get("token"), _body(body).get("action"))}
    except (LookupError, service.Conflict):  # unknown, too old, signed out, paused or stopped: one answer for all
        raise ApiError(404, "not_found", "This notice can no longer be answered here. Open the app.")
    except push.Invalid as e:
        raise _refused(e)


@router.post("/push/renew", status_code=204)
def renew(body: Any = Body(None), conn=Depends(get_conn)):
    try:
        known = push.replace(conn, _body(body).get("old"), _body(body).get("new"))
    except push.Invalid as e:
        raise _refused(e)
    if not known:
        raise ApiError(404, "not_found", "No such device.")
    return Response(status_code=204)
