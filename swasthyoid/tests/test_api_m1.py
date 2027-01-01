"""M1 over HTTP: login, credentials, Consent Center. Synthetic people only."""
from datetime import timedelta
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from swasthyoid import pii
from swasthyoid.api import deps
from swasthyoid.api.m1 import POLICY_VERSION
from swasthyoid.api.main import app
from swasthyoid.core import consent_authz as c1
from swasthyoid.identity import accounts, otp, passwords

V1 = "/api/v1"
PATIENT, DOCTOR, ADMIN = "+8801700000001", "+8801900000002", "+8801900000001"
PROFILE = {"name": "Synthetic Patient 1", "dob": "1990-01-01", "sex": "F"}


def record_codes(monkeypatch):
    """{phone: the last code made for it}, read the way the patient's app gets it."""
    codes, create = {}, otp.create_code

    def recording(conn, phone, kind, ref="", **kw):
        create(conn, phone, kind, ref, **kw)
        codes[phone] = otp.waiting_codes(conn, phone, [ref])[ref][0]
    monkeypatch.setattr(otp, "create_code", recording)
    return codes


@pytest.fixture
def api(connect, monkeypatch):
    conn = connect()
    conn.autocommit = True
    codes = record_codes(monkeypatch)
    app.dependency_overrides[deps.get_conn] = lambda: conn
    monkeypatch.setenv("TIMELINE_CONSENT_HOURS", "24")
    yield SimpleNamespace(http=TestClient(app), conn=conn, codes=codes)
    app.dependency_overrides.clear()


PASSWORD = "synthetic pass 1"


def enter(http, way, phone, device="dev-1", headers=None, **extra):
    """Sign in ("login") or sign up ("register") with PASSWORD."""
    return http.post(f"{V1}/auth/password/{way}", headers=headers,
                     json={"phone": phone, "password": PASSWORD, "device_id": device, "policy_version": POLICY_VERSION, **extra})


def give_second_factor(conn, phone):
    """A staff member's second step is set up and every session of theirs has given it (the step itself: test_second_factor.py)."""
    who = conn.execute("SELECT id FROM users WHERE phone_hash = %s", [pii.phone_hash(phone)]).fetchone()[0]
    conn.execute("INSERT INTO staff_totp (user_id, secret_enc, confirmed_at) VALUES (%s, %s, clock_timestamp()) ON CONFLICT DO NOTHING",
                 [who, pii.encrypt("A" * 32)])
    conn.execute("UPDATE refresh_tokens SET second_factor_at = clock_timestamp() WHERE subject_id = %s", [who])


def login(api, phone, account="patient", **profile):
    """Headers of a signed-in person: signed up when `profile` or `staff` is given and the number is new. An account a test
    made without a password gets PASSWORD first."""
    table = "patients" if account == "patient" else "users"
    known = api.conn.execute(f"SELECT 1 FROM {table} WHERE phone_hash = %s", [pii.phone_hash(phone)]).fetchone()
    api.conn.execute(f"UPDATE {table} SET password_hash = %s WHERE phone_hash = %s AND password_hash IS NULL",
                     [passwords.hashed(PASSWORD), pii.phone_hash(phone)])
    r = enter(api.http, "login", phone, account=account) if known else enter(api.http, "register", phone, account=account, **profile)
    assert r.status_code in (200, 201), r.text
    if account == "staff":
        give_second_factor(api.conn, phone)
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def audit_reasons(api, action):
    return [r[0] for r in api.conn.execute("SELECT reason FROM audit_logs WHERE action = %s ORDER BY seq", [action])]


@pytest.fixture
def people(api):
    """A registered patient, a verified doctor and an admin, each logged in."""
    patient = login(api, PATIENT, profile=PROFILE)
    doctor = login(api, DOCTOR, account="staff", staff={"role": "doctor", "name": "Synthetic Doctor"})
    accounts.seed_admin(api.conn, phone=ADMIN, name="Synthetic Admin")
    admin = login(api, ADMIN, account="staff")
    cred = api.http.post(f"{V1}/credentials", headers=doctor, json={"type": "BMDC", "number": "SYNTH-BMDC-0001"})
    assert cred.status_code == 201
    health_id = api.conn.execute("SELECT health_id FROM patients").fetchone()[0]
    return SimpleNamespace(patient=patient, doctor=doctor, admin=admin, credential=cred.json()["id"],
                           health_id=health_id)


def give_document(api, credential_id):
    """The doctor's credential document, stored as uploads store it (an admin approves only with one: audit H-03)."""
    api.conn.execute("UPDATE credentials SET doc_key = 'credentials/synthetic.jpg' WHERE id = %s", [credential_id])


def approve(api, people):
    give_document(api, people.credential)
    r = api.http.post(f"{V1}/credentials/{people.credential}/approve", headers=people.admin)
    assert r.status_code == 200, r.text


def request_consent(api, people, **over):
    body = {"health_id": people.health_id, "categories": ["timeline"], **over}
    return api.http.post(f"{V1}/consents/requests", headers=people.doctor, json=body)


# ---- login

@pytest.mark.parametrize("role", ["clinical_reviewer", "admin", "pharmacist"])
def test_console_and_removed_roles_cannot_self_register(api, role):
    r = enter(api.http, "register", ADMIN, account="staff", staff={"role": role, "name": "Synthetic"})
    assert r.status_code == 422
    assert api.conn.execute("SELECT count(*) FROM users").fetchone()[0] == 0


def test_patient_registers_logs_in_and_refreshes(api):
    headers = login(api, PATIENT, profile=PROFILE)
    assert api.http.get(f"{V1}/consents", headers=headers).json() == []
    tokens = enter(api.http, "login", "01700000001", "d").json()  # the same number, spelled another way
    again = api.http.post(f"{V1}/auth/refresh", json={"refresh_token": tokens["refresh_token"], "device_id": "d"})
    assert again.status_code == 200 and "access_token" in again.json()
    reused = api.http.post(f"{V1}/auth/refresh", json={"refresh_token": tokens["refresh_token"], "device_id": "d"})
    assert (reused.status_code, reused.json()["code"]) == (401, "invalid_session")


def test_no_code_signs_anyone_in(api):
    for path in ("request", "verify"):
        r = api.http.post(f"{V1}/auth/otp/{path}", json={"phone": PATIENT, "code": "123456", "device_id": "d"})
        assert r.status_code == 404


@pytest.mark.parametrize("bad", [{"name": "   "}, {"name": "x" * 121}, {"dob": "2999-01-01"}, {"dob": "1899-12-31"},
                                 {"sex": "xyz"}, {"language": "zz"}])
def test_an_impossible_profile_is_refused(api, bad):
    assert enter(api.http, "register", PATIENT, profile={**PROFILE, **bad}).status_code == 422
    assert enter(api.http, "register", PATIENT).status_code == 422  # none at all
    assert enter(api.http, "register", PATIENT, account="staff", profile=PROFILE).status_code == 422  # of the other kind
    assert api.conn.execute("SELECT count(*) FROM patients").fetchone()[0] == 0
    ok = enter(api.http, "register", PATIENT, profile={**PROFILE, "name": " Synthetic Patient 1 "})
    assert ok.status_code == 201


def test_a_form_the_server_refuses_gets_a_code_the_page_has_words_for_and_nothing_typed_back(api):
    r = api.http.post(f"{V1}/auth/password/login", json={"phone": PATIENT, "password": ["synthetic secret 77"]})
    assert r.status_code == 422 and r.json()["code"] == "invalid_request"
    assert r.json()["details"]["fields"] == ["body.device_id", "body.password"]
    assert "synthetic secret" not in r.text and PATIENT not in r.text


def test_requests_without_a_valid_token_are_rejected_and_audited(api):
    for headers in ({}, {"Authorization": "Bearer garbage"}, {"Authorization": "Basic abc"}):
        r = api.http.get(f"{V1}/consents", headers=headers)
        assert (r.status_code, r.json()["code"]) == (401, "unauthenticated")
    assert audit_reasons(api, "auth.token_rejected") == ["invalid_token"] * 3


# ---- roles and credentials

def test_unverified_doctor_cannot_request_consent(api, people):
    r = request_consent(api, people)
    assert (r.status_code, r.json()["code"]) == (403, "user_not_verified")
    assert audit_reasons(api, "rbac.deny") == ["user_not_verified: POST /consents/requests"]
    assert api.conn.execute("SELECT count(*) FROM consents").fetchone()[0] == 0


def test_role_checks(api, people):
    approve(api, people)
    denied = [
        api.http.get(f"{V1}/consents", headers=people.doctor),
        api.http.get(f"{V1}/me/access-history", headers=people.admin),
        request_consent(SimpleNamespace(http=api.http), SimpleNamespace(doctor=people.patient, health_id=people.health_id)),
        api.http.post(f"{V1}/credentials/{people.credential}/approve", headers=people.doctor),
        api.http.post(f"{V1}/credentials", headers=people.patient, json={"type": "BMDC", "number": "X"}),
    ]
    assert [(r.status_code, r.json()["code"]) for r in denied] == [(403, "role_not_allowed")] * 5
    assert len(audit_reasons(api, "rbac.deny")) == 5


def test_credential_approval_over_http(api, people):
    dup = api.http.post(f"{V1}/credentials", headers=people.doctor, json={"type": "BMDC", "number": "SYNTH-BMDC-0001"})
    assert (dup.status_code, dup.json()["code"]) == (409, "credential_exists")
    approve(api, people)
    again = api.http.post(f"{V1}/credentials/{people.credential}/approve", headers=people.admin)
    assert again.status_code == 404
    assert request_consent(api, people).status_code == 201


def test_a_pending_timeline_request_expires_with_its_code(api, people):
    """Audit M-07: once its code and QR are gone a request can never be approved, so the patient's list closes it."""
    assert c1.TIMELINE_PENDING_TTL - otp.CODE_TTL == timedelta(minutes=1)  # tied to the code lifetime, plus a minute
    approve(api, people)
    fresh = request_consent(api, people).json()["id"]
    old = request_consent(api, people, method="qr").json()["id"]
    api.conn.execute("UPDATE consents SET created_at = created_at - interval '7 minutes' WHERE id = %s", [old])
    statuses = {c["id"]: c["status"] for c in api.http.get(f"{V1}/consents", headers=people.patient).json()}
    assert statuses == {fresh: "pending", old: "expired"}
    assert api.conn.execute("SELECT action FROM consent_events WHERE consent_id = %s ORDER BY at DESC LIMIT 1",
                            [old]).fetchone()[0] == "expire"


def test_too_many_consent_requests(api, people, monkeypatch):
    """Audit M-16: a doctor's TIMELINE requests are capped per patient and overall; over a cap the answer is 429 and the
    patient gets no further request or notice."""
    approve(api, people)
    monkeypatch.setattr(c1, "REQUESTS_PER_PATIENT", 2)
    for _ in range(2):
        assert request_consent(api, people, method="qr").status_code == 201
    r = request_consent(api, people, method="qr")
    assert (r.status_code, r.json()["code"]) == (429, "too_many_requests")
    assert api.conn.execute("SELECT count(*) FROM consents WHERE purpose = 'TIMELINE'").fetchone()[0] == 2

    monkeypatch.setattr(c1, "REQUESTS_PER_PATIENT", 10)
    monkeypatch.setattr(c1, "REQUESTS_PER_DOCTOR", 2)
    r = request_consent(api, people, method="qr")
    assert (r.status_code, r.json()["code"]) == (429, "too_many_requests")


def test_credential_without_document_cannot_be_approved(api, people):
    other = login(api, "+8801900000004", account="staff", staff={"role": "doctor", "name": "Synthetic Doctor 4"})
    cred = api.http.post(f"{V1}/credentials", headers=other, json={"type": "BMDC", "number": "SYNTH-BMDC-0004"}).json()
    r = api.http.post(f"{V1}/credentials/{cred['id']}/approve", headers=people.admin)
    assert (r.status_code, r.json()["code"]) == (409, "document_required")
    status = api.conn.execute("SELECT u.status, c.status FROM credentials c JOIN users u ON u.id = c.user_id "
                              "WHERE c.id = %s", [cred["id"]]).fetchone()
    assert status == ("pending", "pending")
    give_document(api, cred["id"])
    assert api.http.post(f"{V1}/credentials/{cred['id']}/approve", headers=people.admin).status_code == 200


def test_suspended_user_is_locked_out_at_once(api, people):
    approve(api, people)
    doctor_id, admin_id = (api.conn.execute("SELECT id FROM users WHERE role = %s", [r]).fetchone()[0]
                           for r in ("doctor", "admin"))
    accounts.suspend_user(api.conn, doctor_id, admin_id=admin_id)
    r = request_consent(api, people)  # the old access token no longer works
    assert (r.status_code, r.json()["code"]) == (401, "unauthenticated")
    assert audit_reasons(api, "auth.token_rejected") == ["account_not_active"]

    again = enter(api.http, "login", DOCTOR, account="staff")
    assert (again.status_code, again.json()["code"]) == (403, "user_suspended")


# ---- Consent Center

def test_a_saved_export_never_holds_a_waiting_code(api, people):
    approve(api, people)
    consent_id = request_consent(api, people).json()["id"]
    [exported] = api.http.get(f"{V1}/me/export", headers=people.patient).json()["consents"]
    assert exported["id"] == consent_id and "code" not in exported


def test_consent_request_confirm_list_revoke(api, people):
    approve(api, people)
    r = request_consent(api, people, categories=["timeline", "safety"])
    assert r.status_code == 201 and r.json()["status"] == "pending"
    consent_id, code = r.json()["id"], api.codes[PATIENT]
    waiting = api.http.get(f"{V1}/consents", headers=people.patient)
    assert (waiting.json()[0]["code"], waiting.headers["cache-control"]) == (code, "no-store")  # only the patient sees it
    assert waiting.json()[0]["code_expires_at"] and code not in r.text
    assert code not in api.http.get(f"{V1}/consents/requests/{consent_id}", headers=people.doctor).text
    confirm = f"{V1}/consents/requests/{consent_id}/confirm"

    wrong = "000000" if code != "000000" else "111111"
    bad = api.http.post(confirm, headers=people.doctor, json={"code": wrong})
    assert (bad.status_code, bad.json()["code"]) == (403, "invalid_code")
    ok = api.http.post(confirm, headers=people.doctor, json={"code": code})
    assert ok.status_code == 200 and ok.json()["status"] == "active" and ok.json()["expires_at"]
    assert api.http.post(confirm, headers=people.doctor, json={"code": code}).status_code == 404  # not pending now

    listed = api.http.get(f"{V1}/consents", headers=people.patient).json()
    assert [(c["id"], c["status"], c["grantee_name"], c["purpose"]) for c in listed] == [
        (consent_id, "active", "Synthetic Doctor", "TIMELINE")]
    assert listed[0]["code"] is None
    assert sorted(listed[0]["allowed_categories"]) == ["safety", "timeline"]
    # B3: the request itself is a notice too, before the grant
    assert api.conn.execute("SELECT template_id FROM notifications ORDER BY created_at").fetchall() == [
        ("CONSENT_REQUEST_PLACEHOLDER",), ("CONSENT_GRANTED_PLACEHOLDER",)]

    history = api.http.get(f"{V1}/me/access-history", headers=people.patient).json()
    assert [h["action"] for h in history] == ["consent.activate", "consent.create"]
    assert history[1]["actor_name"] == "Synthetic Doctor"

    doctor_id, patient_id = api.conn.execute("SELECT grantee_id, patient_id FROM consents").fetchone()

    def next_request():
        consent = c1.find(api.conn, grantee_id=doctor_id, patient_id=patient_id, purpose="TIMELINE")
        now = api.conn.execute("SELECT clock_timestamp()").fetchone()[0]
        return c1.authorize_access(c1.AccessRequest("TIMELINE", frozenset({"timeline"})),
                                   SimpleNamespace(id=doctor_id, is_verified=True, is_active=True),
                                   SimpleNamespace(id=patient_id), consent, now)

    assert next_request().allowed
    revoked = api.http.post(f"{V1}/consents/{consent_id}/revoke", headers=people.patient)
    assert revoked.status_code == 200 and revoked.json()["status"] == "revoked"
    assert next_request().reason == "not_active"  # revoke blocks the very next request
    again = api.http.post(f"{V1}/consents/{consent_id}/revoke", headers=people.patient)
    assert (again.status_code, again.json()["code"]) == (409, "not_revocable")


def test_consent_requests_are_private_to_their_doctor_and_patient(api, people):
    approve(api, people)
    consent_id = request_consent(api, people).json()["id"]
    code = api.codes[PATIENT]

    other_phone = "+8801900000003"
    other = login(api, other_phone, account="staff", staff={"role": "doctor", "name": "Synthetic Doctor 2"})
    cred = api.http.post(f"{V1}/credentials", headers=other, json={"type": "BMDC", "number": "SYNTH-BMDC-0002"}).json()
    give_document(api, cred["id"])
    api.http.post(f"{V1}/credentials/{cred['id']}/approve", headers=people.admin)
    hijack = api.http.post(f"{V1}/consents/requests/{consent_id}/confirm", headers=other, json={"code": code})
    assert hijack.status_code == 404

    assert api.http.post(f"{V1}/consents/requests/{consent_id}/confirm", headers=people.doctor,
                         json={"code": code}).status_code == 200
    stranger = login(api, "+8801700000002", profile=PROFILE)
    assert api.http.post(f"{V1}/consents/{consent_id}/revoke", headers=stranger).status_code == 404
    assert api.http.get(f"{V1}/consents", headers=stranger).json() == []
    assert api.http.get(f"{V1}/me/access-history", headers=stranger).json() == []
    assert api.conn.execute("SELECT status FROM consents").fetchone()[0] == "active"


def test_consent_request_edge_cases(api, people, monkeypatch):
    approve(api, people)
    assert request_consent(api, people, health_id="SID-0000000000").status_code == 404
    assert request_consent(api, people, categories=[]).status_code == 422
    assert request_consent(api, people, categories=["everything"]).status_code == 422
    monkeypatch.delenv("TIMELINE_CONSENT_HOURS")
    r = request_consent(api, people)
    assert (r.status_code, r.json()["code"]) == (503, "not_configured")
    assert api.conn.execute("SELECT count(*) FROM consents").fetchone()[0] == 0
