"""Operator endpoints (D13, owner decision 2026-11-15). Admin only: the caller must be a verified admin (RBAC; a refusal is
audited by the gateway chain like any other). Aggregate counts only, no document, patient or text, so there is no patient
consent to check.

shortcut: an allowed read is not audited (a metrics scraper would flood audit_logs); add it if the owner wants scrapes recorded.
"""
import hmac
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request, Response

from swasthyoid.api.deps import Actor, ApiError, get_conn, require
from swasthyoid.workers import dispatch, monitoring

router = APIRouter()


@router.get("/internal/metrics")
def metrics(response: Response, conn=Depends(get_conn), a: Actor = Depends(require("admin"))):
    """Documents per status, the worker counts (monitoring.METRICS) and the cloud-AI providers' state, read now. `adapter_unavailable_cycles` is known only
    inside a running worker and is not here."""
    response.headers["Cache-Control"] = "no-store"
    return {"at": datetime.now(timezone.utc).isoformat(), "documents": monitoring.by_status(conn),
            "worker": monitoring.snapshot(conn), "cloud_ai": monitoring.cloud_ai(conn)}


@router.post("/internal/dispatch")
def run_dispatch(request: Request, conn=Depends(get_conn)):
    """For a free scheduler where no delivery worker runs all the time: one round of what is due. The secret comes in a header, never in the
    address, where logs would keep it. Calling it twice at once sends nothing twice."""
    secret = dispatch.secret()
    if secret is None:
        raise ApiError(404, "not_found", "Not found.")
    if not hmac.compare_digest(request.headers.get("x-dispatch-secret", "").encode(), secret.encode()):
        raise ApiError(401, "wrong_secret", "Not allowed.")
    return dispatch.run_once(conn)
