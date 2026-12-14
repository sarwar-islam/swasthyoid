"""W4 API rate limit: off unless configured; past the limit a 429 with Retry-After; /health is never limited."""
from fastapi.testclient import TestClient

from swasthyoid.api import ratelimit
from swasthyoid.api.main import app


def test_past_the_limit_requests_get_429(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)  # no schema work: these requests never reach the database
    monkeypatch.setenv("RATE_LIMIT_PER_MINUTE", "3")
    monkeypatch.setattr(ratelimit, "_window", [0, {}])
    with TestClient(app) as http:
        codes = [http.get("/api/v1/nothing-here").status_code for _ in range(4)]
        assert codes[:3] == [404, 404, 404]
        assert codes[3] == 429
        r = http.get("/api/v1/nothing-here")
        assert r.json()["code"] == "too_many_requests" and 0 < int(r.headers["Retry-After"]) <= 60
        assert r.headers["Cache-Control"] == "no-store"  # every answer, refusals too
        assert http.get("/health").status_code == 200


def test_a_caller_cannot_choose_its_address(monkeypatch):
    """Only our web proxy, which knows PROXY_SECRET, is believed about who the visitor is; others get the host's own entry."""
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("RATE_LIMIT_PER_MINUTE", "100")
    monkeypatch.setenv("PROXY_SECRET", "synthetic-proxy-secret")
    monkeypatch.setattr(ratelimit, "_window", [0, {}])

    def seen(forwarded, **headers):
        ratelimit._window[1].clear()
        http.get("/api/v1/nothing-here", headers=[("x-forwarded-for", f) for f in forwarded] + list(headers.items()))
        return list(ratelimit._window[1])

    with TestClient(app) as http:
        assert seen(["203.0.113.7, 198.51.100.1"], **{"x-proxy-secret": "synthetic-proxy-secret"}) == ["203.0.113.7"]
        for wrong in ({}, {"x-proxy-secret": "guess"}, {"x-proxy-secret": "$PROXY_SECRET"}):
            assert seen(["203.0.113.7, 198.51.100.1"], **wrong) == ["198.51.100.1"]
        assert seen(["203.0.113.7", "198.51.100.1"]) == ["198.51.100.1"]  # sent as two headers
        assert seen([]) == ["testclient"]


def test_off_by_default_and_bad_values_refuse_to_start(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("RATE_LIMIT_PER_MINUTE", raising=False)
    assert ratelimit.limit() == 0
    monkeypatch.setenv("RATE_LIMIT_PER_MINUTE", "lots")
    try:
        with TestClient(app):
            raise AssertionError("started")
    except RuntimeError as e:
        assert "RATE_LIMIT_PER_MINUTE" in str(e)
