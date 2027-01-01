import hmac
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from swasthyoid import db
from swasthyoid.api import (admin, appointments, ask, caregivers, dependents, documents, emergency, entries, inbox, internal, m1, medicines, push, ratelimit, reminders, rules, safety, summary,
                            timeline, verifier, vitals, triage)
from swasthyoid.api.deps import ApiError, check_config


@asynccontextmanager
async def lifespan(app):
    check_config()
    ratelimit.limit()  # a bad RATE_LIMIT_PER_MINUTE stops the start, not the first request
    if "DATABASE_URL" in os.environ:
        with db.connect() as conn:
            db.apply_schema(conn)
    yield


app = FastAPI(title="SwasthyoID", lifespan=lifespan)
app.middleware("http")(ratelimit.middleware)


@app.middleware("http")  # added after the rate limit, so it runs before it
async def caller_address(request, call_next):
    """With PROXY_SECRET set, whom X-Forwarded-For is believed from. A caller can send any entries of their own and a host only
    adds to the end, so the first entry counts only with the secret our web proxy adds; otherwise the last one does."""
    secret = os.environ.get("PROXY_SECRET")
    entries = [e.strip() for e in ",".join(request.headers.getlist("x-forwarded-for")).split(",") if e.strip()]
    if secret and entries:
        ours = hmac.compare_digest(request.headers.get("x-proxy-secret", "").encode(), secret.encode())
        request.scope["client"] = (entries[0] if ours else entries[-1], 0)
    return await call_next(request)


@app.middleware("http")  # added last, so it is outermost: refusals and 429s get the header too
async def no_store(request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"  # answers are personal: no browser or CDN may keep one
    return response


app.include_router(m1.router, prefix="/api/v1")
app.include_router(caregivers.router, prefix="/api/v1")
app.include_router(dependents.router, prefix="/api/v1")
app.include_router(documents.router, prefix="/api/v1")
app.include_router(internal.router, prefix="/api/v1")
app.include_router(admin.router, prefix="/api/v1")
app.include_router(inbox.router, prefix="/api/v1")
app.include_router(timeline.router, prefix="/api/v1")
app.include_router(verifier.router, prefix="/api/v1")
app.include_router(rules.router, prefix="/api/v1")
app.include_router(safety.router, prefix="/api/v1")
app.include_router(summary.router, prefix="/api/v1")
app.include_router(emergency.router, prefix="/api/v1")
app.include_router(vitals.router, prefix="/api/v1")
app.include_router(triage.router, prefix="/api/v1")
app.include_router(reminders.router, prefix="/api/v1")
app.include_router(push.router, prefix="/api/v1")
app.include_router(medicines.router, prefix="/api/v1")
app.include_router(entries.router, prefix="/api/v1")
app.include_router(appointments.router, prefix="/api/v1")
app.include_router(ask.router, prefix="/api/v1")


@app.exception_handler(ApiError)
async def api_error(request, exc: ApiError):
    return JSONResponse({"code": exc.code, "message": exc.message, "details": exc.details}, status_code=exc.status)


@app.exception_handler(RequestValidationError)
async def refused_form(request, exc: RequestValidationError):
    """In the same shape, so the page has words for it. FastAPI's own answer repeats what was typed, a password too; this names only the fields."""
    fields = sorted({".".join(map(str, e["loc"])) for e in exc.errors()})
    return JSONResponse({"code": "invalid_request", "message": "Check these fields.", "details": {"fields": fields}}, status_code=422)


@app.get("/health")
def health():
    return {"status": "ok"}
