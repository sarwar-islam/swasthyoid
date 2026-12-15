"""M1 over HTTP: login, credentials, Consent Center. Synthetic people only."""
from datetime import timedelta
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from swasthyoid import pii
from swasthyoid.api import deps
from swasthyoid.api.main import app
from swasthyoid.core import consent_authz as c1
from swasthyoid.identity import accounts, otp

V1 = "/api/v1"
PATIENT, DOCTOR, ADMIN = "+8801700000001", "+8801900000002", "+8801900000001"
PROFILE = {"name": "Synthetic Patient 1", "dob": "1990-01-01", "sex": "F"}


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


def login(api, phone, **extra):
    assert api.http.post(f"{V1}/auth/otp/request", json={"phone": phone, "device_id": "dev-1"}).status_code == 204
    r = api.http.post(f"{V1}/auth/otp/verify",
                      json={"phone": phone, "code": api.codes[pii.normalize_phone(phone)], "device_id": "dev-1", **extra})
    assert r.status_code == 200, r.text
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
    phone = "+8801900000030"
    assert api.http.post(f"{V1}/auth/otp/request", json={"phone": phone, "device_id": "d"}).status_code == 204
    r = api.http.post(f"{V1}/auth/otp/verify", json={"phone": phone, "code": api.codes[phone], "device_id": "d",
                                                     "account": "staff", "staff": {"role": role, "name": "Synthetic"}})
    assert r.status_code == 422
    assert api.conn.execute("SELECT count(*) FROM users").fetchone()[0] == 0


def test_patient_registers_logs_in_and_refreshes(api):
    api.http.post(f"{V1}/auth/otp/request", json={"phone": PATIENT, "device_id": "d"})
    r = api.http.post(f"{V1}/auth/otp/verify", json={"phone": PATIENT, "code": api.codes[PATIENT], "device_id": "d"})
    assert (r.status_code, r.json()["code"]) == (409, "registration_required")

    headers = login(api, PATIENT, profile=PROFILE)
    assert api.http.get(f"{V1}/consents", headers=headers).json() == []
    login(api, "01700000001")  # returning patient needs no profile

    api.http.post(f"{V1}/auth/otp/request", json={"phone": PATIENT, "device_id": "d"})
    tokens = api.http.post(f"{V1}/auth/otp/verify",
                           json={"phone": PATIENT, "code": api.codes[PATIENT], "device_id": "d"}).json()
    again = api.http.post(f"{V1}/auth/refresh", json={"refresh_token": tokens["refresh_token"], "device_id": "d"})
    assert again.status_code == 200 and "access_token" in again.json()
    reused = api.http.post(f"{V1}/auth/refresh", json={"refresh_token": tokens["refresh_token"], "device_id": "d"})
    assert (reused.status_code, reused.json()["code"]) == (401, "invalid_session")


def test_login_failures(api):
    assert api.http.post(f"{V1}/auth/otp/request", json={"phone": "12345", "device_id": "d"}).json()["code"] == "invalid_phone"
    api.http.post(f"{V1}/auth/otp/request", json={"phone": PATIENT, "device_id": "d"})
    wrong = "000000" if api.codes[PATIENT] != "000000" else "111111"
    r = api.http.post(f"{V1}/auth/otp/verify", json={"phone": PATIENT, "code": wrong, "device_id": "d"})
    assert r.status_code == 401
    assert r.json() == {"code": "invalid_code", "message": "The code is wrong or has expired.", "details": {}}
    assert audit_reasons(api, "auth.otp_failed") == ["wrong_code"]

    for _ in range(otp.MAX_PER_NETWORK - 1):
        api.http.post(f"{V1}/auth/otp/request", json={"phone": PATIENT, "device_id": "d"})
    assert api.http.post(f"{V1}/auth/otp/request", json={"phone": PATIENT, "device_id": "d"}).status_code == 429


def test_a_code_locked_by_wrong_guesses_says_so(api):
    api.http.post(f"{V1}/auth/otp/request", json={"phone": PATIENT, "device_id": "d"})
    right = api.codes[PATIENT]
    wrong = "000000" if right != "000000" else "111111"

    def verify(code):
        r = api.http.post(f"{V1}/auth/otp/verify", json={"phone": PATIENT, "code": code, "device_id": "d"})
        return r.status_code, r.json()["code"]

    assert [verify(wrong) for _ in range(otp.MAX_ATTEMPTS)] == [(401, "invalid_code")] * otp.MAX_ATTEMPTS
    assert verify(right) == (429, "too_many_attempts")  # not "wrong code": only a new code helps now


@pytest.mark.parametrize("bad", [{"name": "   "}, {"name": "x" * 121}, {"dob": "2999-01-01"}, {"dob": "1899-12-31"},
                                 {"sex": "xyz"}, {"language": "zz"}])
def test_an_impossible_profile_is_refused_and_keeps_the_code(api, bad):
    api.http.post(f"{V1}/auth/otp/request", json={"phone": PATIENT, "device_id": "d"})
    body = {"phone": PATIENT, "code": api.codes[PATIENT], "device_id": "d"}
    assert api.http.post(f"{V1}/auth/otp/verify", json={**body, "profile": {**PROFILE, **bad}}).status_code == 422
    assert api.conn.execute("SELECT count(*) FROM patients").fetchone()[0] == 0
    ok = api.http.post(f"{V1}/auth/otp/verify", json={**body, "profile": {**PROFILE, "name": " Synthetic Patient 1 "}})
    assert ok.status_code == 200  # refused before the code was used, so the same code still works


def stranger(n=9):
    """Someone on another network, talking to the same API."""
    return TestClient(app, client=(f"203.0.113.{n}", 50000))


def ask(http, device, phone=PATIENT):
    return http.post(f"{V1}/auth/otp/request", json={"phone": phone, "device_id": device}).status_code


def enter(http, device, code, phone=PATIENT, **extra):
    return http.post(f"{V1}/auth/otp/verify", json={"phone": phone, "code": code, "device_id": device, **extra})


def test_a_stranger_cannot_use_up_the_codes_of_a_device_that_signed_in_before(api):
    login(api, PATIENT, profile=PROFILE)  # on dev-1
    for n in range(40):
        ask(stranger(n), f"attacker-{n}")  # many devices and networks, far over every limit
    assert ask(stranger(99), "attacker-99") == 429
    assert ask(api.http, "dev-1") == 204
    assert enter(api.http, "dev-1", api.codes[PATIENT]).status_code == 200


def test_one_network_cannot_use_up_a_number_for_a_new_device(api):
    assert [ask(stranger(), f"attacker-{n}") for n in range(6)] == [204] * 3 + [429] * 3
    assert ask(api.http, "new-phone") == 204  # a sign-up from elsewhere still gets its code
    assert enter(api.http, "new-phone", api.codes[PATIENT], profile=PROFILE).status_code == 200


def test_an_ipv6_household_counts_as_one_network(api):
    asked = [ask(TestClient(app, client=(f"2001:db8:1:2::{n}", 50000)), f"attacker-{n}") for n in range(4)]
    assert asked == [204] * 3 + [429]


def test_a_stranger_cannot_replace_or_lock_a_code_already_sent(api):
    assert ask(api.http, "dev-1") == 204
    mine = api.codes[PATIENT]
    assert ask(stranger(), "attacker") == 204  # would have replaced it
    theirs = api.codes[PATIENT]
    wrong = next(c for c in ("000000", "111111", "222222") if c not in (mine, theirs))
    for _ in range(otp.MAX_ATTEMPTS + 1):  # would have locked it
        assert enter(stranger(), "attacker", wrong).status_code in (401, 429)
    if mine != theirs:
        assert enter(stranger(), "attacker-2", mine).status_code == 401  # a code works only on the device that asked
    assert enter(api.http, "dev-1", mine, profile=PROFILE).status_code == 200


def test_requests_without_a_valid_token_are_rejected_and_audited(api):
    for headers in ({}, {"Authorization": "Bearer garbage"}, {"Authorization": "Basic abc"}):
        r = api.http.get(f"{V1}/consents", headers=headers)
        assert (r.status_code, r.json()["code"]) == (401, "unauthenticated")
    assert audit_reasons(api, "auth.token_rejected") == ["invalid_token"] * 3


def test_nobody_can_register_as_admin(api):
    api.http.post(f"{V1}/auth/otp/request", json={"phone": ADMIN, "device_id": "d"})
    r = api.http.post(f"{V1}/auth/otp/verify", json={
        "phone": ADMIN, "code": api.codes[ADMIN], "device_id": "d", "account": "staff",
        "staff": {"role": "admin", "name": "Sneaky"}})
    assert r.status_code == 422
    assert api.conn.execute("SELECT count(*) FROM users").fetchone()[0] == 0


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

    api.http.post(f"{V1}/auth/otp/request", json={"phone": DOCTOR, "device_id": "d"})
    again = api.http.post(f"{V1}/auth/otp/verify", json={
        "phone": DOCTOR, "code": api.codes[DOCTOR], "device_id": "d", "account": "staff"})
    assert (again.status_code, again.json()["code"]) == (403, "user_suspended")


# ---- Consent Center

def test_consent_request_confirm_list_revoke(api, people):
    approve(api, people)
    r = request_consent(api, people, categories=["timeline", "safety"])
    assert r.status_code == 201 and r.json()["status"] == "pending"
    consent_id, code = r.json()["id"], api.codes[PATIENT]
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


def test_a_consent_code_cannot_log_in_and_a_login_code_cannot_confirm(api, people):
    approve(api, people)
    consent_id = request_consent(api, people).json()["id"]
    consent_code = api.codes[PATIENT]
    stolen = api.http.post(f"{V1}/auth/otp/verify", json={"phone": PATIENT, "code": consent_code, "device_id": "evil"})
    assert stolen.status_code == 401  # the doctor cannot become the patient

    api.http.post(f"{V1}/auth/otp/request", json={"phone": PATIENT, "device_id": "d"})
    login_code = api.codes[PATIENT]
    if login_code != consent_code:
        r = api.http.post(f"{V1}/consents/requests/{consent_id}/confirm", headers=people.doctor, json={"code": login_code})
        assert r.status_code == 403
    assert api.conn.execute("SELECT status FROM consents").fetchone()[0] == "pending"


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
