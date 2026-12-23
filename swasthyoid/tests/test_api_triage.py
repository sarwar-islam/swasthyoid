"""M7 Triage API tests (FRD §6 M7; P8).

POST /triage/sessions and POST /triage/sessions/{id}/answer.
Patient-only, fail-safe to emergency card on any engine error.
"""
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from swasthyoid.api import deps
from swasthyoid.api.main import app
from swasthyoid.tests.test_api_m1 import V1, login

PATIENT_PHONE = "+8801700000001"
PROFILE = {"name": "Synthetic Triage Patient", "dob": "1990-01-01", "sex": "F"}


@pytest.fixture
def api(connect, monkeypatch):
    conn = connect()
    conn.autocommit = True
    codes = {}
    app.dependency_overrides[deps.get_conn] = lambda: conn
    app.dependency_overrides[deps.get_code_sender] = lambda: codes.__setitem__
    monkeypatch.setenv("TIMELINE_CONSENT_HOURS", "24")
    yield SimpleNamespace(http=TestClient(app), conn=conn, codes=codes)
    app.dependency_overrides.clear()


@pytest.fixture
def patient(api):
    return login(api, PATIENT_PHONE, profile=PROFILE)


def test_triage_requires_auth(api):
    r = api.http.post(f"{V1}/triage/sessions", json={"message": "headache"})
    assert r.status_code == 401


def test_start_triage_normal(api, patient):
    r = api.http.post(f"{V1}/triage/sessions", json={"message": "Mild headache for 2 days"}, headers=patient)
    assert r.status_code == 201
    data = r.json()
    assert data["state"] == "question"
    assert data["question"]["id"] == "q1"
    assert data["suggestion"] is None
    assert data["session_id"].startswith("t-")


def test_start_triage_red_flag(api, patient):
    r = api.http.post(f"{V1}/triage/sessions", json={"message": "SYNTH-RED-FLAG collapse"}, headers=patient)
    assert r.status_code == 201
    data = r.json()
    assert data["state"] == "emergency"
    assert data["question"] is None
    assert data["suggestion"] is None


def test_answer_triage_session_flow(api, patient):
    r1 = api.http.post(f"{V1}/triage/sessions", json={"message": "stomachache"}, headers=patient)
    sid = r1.json()["session_id"]

    r2 = api.http.post(f"{V1}/triage/sessions/{sid}/answer", json={"answer": "no"}, headers=patient)
    assert r2.status_code == 200
    assert r2.json()["state"] == "question"
    assert r2.json()["question"]["id"] == "q2"

    r3 = api.http.post(f"{V1}/triage/sessions/{sid}/answer", json={"answer": "no"}, headers=patient)
    assert r3.status_code == 200
    assert r3.json()["state"] == "suggestion"
    assert r3.json()["suggestion"]["department"]["status"] in ("approved", "REVIEWER-PENDING")


def test_answer_unknown_session(api, patient):
    r = api.http.post(f"{V1}/triage/sessions/t-nonexistent/answer", json={"answer": "yes"}, headers=patient)
    assert r.status_code == 404
    assert r.json()["code"] == "not_found"


def test_engine_error_fails_safe(api, patient, monkeypatch):
    """FRD M7 fail-safe: if the rule engine is unavailable, show the emergency card, never 500."""
    from swasthyoid.triage import engine

    def broken_start(*_a, **_kw):
        raise RuntimeError("database unavailable")

    monkeypatch.setattr(engine, "start_session", broken_start)
    r = api.http.post(f"{V1}/triage/sessions", json={"message": "headache"}, headers=patient)
    assert r.status_code == 201  # never 500
    assert r.json()["state"] == "emergency"


def test_too_many_starts_route_to_the_emergency_card(api, patient, monkeypatch):
    """Audit M-16: a per-patient cap on new triage sessions. Over it the fail-safe answer is the 999 card, never an
    error, so a real emergency is never blocked; no session is stored and the refusal is audited."""
    from swasthyoid.api import triage as triage_api
    monkeypatch.setattr(triage_api, "STARTS_PER_HOUR", 2)
    for _ in range(2):
        assert api.http.post(f"{V1}/triage/sessions", json={"message": "Mild headache"}, headers=patient).json()["state"] == "question"
    r = api.http.post(f"{V1}/triage/sessions", json={"message": "Mild headache"}, headers=patient)
    assert r.status_code == 201
    assert r.json() == {"session_id": "emergency", "state": "emergency", "reason": "unavailable", "question": None,
                        "suggestion": None}
    assert api.conn.execute("SELECT count(*) FROM triage_sessions").fetchone()[0] == 2
    assert api.conn.execute("SELECT reason FROM audit_logs WHERE action = 'triage.limit'").fetchall() == [("too_many_sessions",)]
