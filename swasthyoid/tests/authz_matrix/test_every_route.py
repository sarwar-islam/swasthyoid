"""Every route of the API against every kind of caller, on the demo record and with its real ids (2.7). A new route fails here
until it says who may call it. Synthetic data only."""
import re
import uuid

import pytest
from fastapi.testclient import TestClient

from swasthyoid.api.main import app
from swasthyoid.core import consent_authz
from swasthyoid.devtools import seed
from swasthyoid.identity import accounts
from swasthyoid.tests.test_erasure import demo  # noqa: F401
from swasthyoid.tests.test_seed import dev_db  # noqa: F401

http = TestClient(app)

# Who may call what: (p)atient, (d)octor, (v)erifier, clinical (r)eviewer, (a)dmin. The first line that fits a route decides.
PUBLIC = r"^(GET /health|POST /auth/(password/(register|login|take-over)|refresh)|POST /push/(answer|renew)|POST /internal/dispatch)$"  # push and dispatch: proved by a token of their own
MAY = [(r"/me$|/me/password|/auth/(sessions|logout)", "pdvra"), (r"/auth/2fa", "dvra"),
       (r"/admin/emergency|/rules", "r"), (r"GET /credentials|/credentials/.*/(approve|reject)|/admin/|/audit|/catalog|/internal", "a"),
       (r"/credentials", "d"), (r"/consents/requests", "d"), (r"/verifier/", "v"),
       (r"GET /patients/{}/documents|GET /documents/{}(/images.*)?$", "pdv"), (r"/patients/{}/documents|/documents/", "pv"),
       (r"GET /patients/{}/timeline", "pd"), (r"POST /patients/{}/(vitals|triage)", "v"), (r"/reported-allergies", "pd"), (r"/patients/{}|/safety/alerts|/emergency/access", "d"),
       (r"/appointments(/{}/cancel)?$", "pd"), (r"/appointments/doctors", "p"), (r"/appointments", "d"),
       (r"/me/|/consents|/caregiver|/documents|/notifications|/vitals|/triage|/reminders|/push|/medicines|/lab-tests|/vaccinations|/first-aid|/symptoms|/own-history|/dependents", "p")]


def routes():
    for path, ops in app.openapi()["paths"].items():
        for method in ops:
            if "/_" not in path:
                yield method.upper(), path


def who_may(method, path):
    name = f"{method} {re.sub(r'{[^}]+}', '{}', path.removeprefix('/api/v1'))}"
    if re.search(PUBLIC, name):
        return None
    fits = [roles for pattern, roles in MAY if re.search(pattern, name)]
    assert fits, f"{name}: say in MAY who may call it"
    if name == "POST /appointments" or name.endswith("/appointments/slots"):  # only a patient asks; only a doctor opens times
        return "p" if name == "POST /appointments" else "d"
    return fits[0]


def send(method, path, headers, ids=None):
    """The route with these ids (a random one where none is given) and an empty body: enough to get past, or not past, the door."""
    url = re.sub(r"\{(\w+)\}", lambda k: str((ids or {}).get(k[1], "1" if k[1] == "n" else uuid.uuid4())), path)
    return http.request(method, url, headers=headers)


@pytest.fixture
def everyone(demo):  # noqa: F811
    staff = {k: demo.enter(getattr(seed.PHONES, name), "staff") for k, name in (("v", "verifier"), ("r", "reviewer"), ("a", "admin"))}
    return {"p": demo.patient, "d": demo.doctor, **staff}


def test_no_role_calls_another_roles_route_and_nobody_without_signing_in(demo, everyone):  # noqa: F811
    wrong, ids = [], record_ids(demo)
    for method, path in routes():
        roles = who_may(method, path)
        if roles is None:
            continue
        if send(method, path, None).status_code != 401:
            wrong.append((method, path, "without signing in"))
        for role, headers in everyone.items():
            if path.endswith(("/logout", "/logout-all")):
                continue  # everyone may, and it would end the test's own session
            # real ids where it must not open; a patient may act on their own record, so theirs is another patient's
            r = send(method, path, headers, {"patient_id": demo.me["id"]} if role in roles else
                     {**ids, "patient_id": demo.other["id"]} if role == "p" else ids)
            refused = r.status_code == 403 and r.json()["code"] == "role_not_allowed"
            hidden = r.status_code == 404 and "{document_id}" in path  # said to be unknown, which tells even less
            if refused if role in roles else not (refused or hidden):
                wrong.append((method, path, role, r.status_code))
    assert not wrong, "\n".join(map(str, wrong))


def record_ids(d):
    """The real ids of the demo patient's own things, by the names the routes use."""
    one = lambda sql: d.conn.execute(sql, [d.me["id"]]).fetchone()[0]  # noqa: E731
    return {"patient_id": d.me["id"], "reminder_id": d.reminder,
            "document_id": one("SELECT id FROM documents WHERE patient_id = %s AND status = 'verified' ORDER BY created_at LIMIT 1"),
            "consent_id": one("SELECT id FROM consents WHERE patient_id = %s AND status = 'active' LIMIT 1"),
            "notification_id": one("SELECT id FROM notifications WHERE recipient_id = %s LIMIT 1"),
            "reading_id": one("SELECT id FROM vital_readings WHERE patient_id = %s LIMIT 1"),
            "event_id": one("SELECT id FROM events WHERE patient_id = %s LIMIT 1"), "n": 1}


BODIES = {"/reminders/{reminder_id}": {"status": "paused"}}


def test_another_patients_ids_open_and_change_nothing(demo):  # noqa: F811
    ids, wrong, tried = record_ids(demo), [], 0
    stranger = demo.caregiver  # another patient's account; no access was given
    before = demo.call("GET", "/me/export", demo.patient)
    for method, path in routes():
        names = set(re.findall(r"\{(\w+)\}", path)) - {"n"}
        if not names or not names <= set(ids) or "p" not in (who_may(method, path) or ""):
            continue
        url = re.sub(r"\{(\w+)\}", lambda k: str(ids[k[1]]), path)
        r = http.request(method, url, headers=stranger, json=BODIES.get(path.removeprefix("/api/v1")))
        tried += 1
        if r.status_code not in (403, 404, 422) or demo.me["name"] in r.text:
            wrong.append((method, path, r.status_code))
    assert wrong == [] and tried >= 15
    after = demo.call("GET", "/me/export", demo.patient)
    assert {k: v for k, v in after.items() if k not in ("exported_at", "access_history")} == \
        {k: v for k, v in before.items() if k not in ("exported_at", "access_history")}


def staff_reads():
    return [(m, p) for m, p in routes() if m == "GET" and "d" in (who_may(m, p) or "") and re.search(r"{(patient|document)_id}", p)]


@pytest.mark.parametrize("ending", ["revoked", "expired"])
def test_a_doctor_reads_with_consent_leaves_a_line_each_time_and_nothing_on_the_first_request_after_it_ends(demo, ending):  # noqa: F811
    asked = demo.call("POST", "/consents/requests", demo.doctor, 201, json={
        "health_id": demo.me["health_id"], "categories": ["timeline", "documents", "safety"], "method": "qr"})
    demo.call("POST", f"/consents/qr/{asked['qr']['token']}/approve", demo.patient)
    ids, count = record_ids(demo), lambda: demo.conn.execute(
        "SELECT count(*) FROM audit_logs WHERE patient_id = %s AND result = 'allow' AND actor_role = 'doctor' AND action LIKE 'GET %%'",
        [demo.me["id"]]).fetchone()[0]
    reads, seen = staff_reads(), 0
    assert len(reads) >= 8
    for method, path in reads:
        lines = count()
        r = send(method, path + ("?q=SYNTH" if path.endswith("/search") else ""), demo.doctor, ids)
        if r.status_code == 200:
            seen += 1
            assert count() == lines + 1, path
    assert seen >= 7, "the test must really have read the record"

    if ending == "revoked":
        for c in demo.call("GET", "/consents", demo.patient):
            if c["status"] == "active":
                demo.call("POST", f"/consents/{c['id']}/revoke", demo.patient)
    else:
        demo.conn.execute("UPDATE consents SET activated_at = activated_at - interval '2 days', expires_at = clock_timestamp() - interval '1 second' "
                          "WHERE patient_id = %s AND status = 'active'", [demo.me["id"]])
    lines = count()
    for method, path in reads:
        r = send(method, path + ("?q=SYNTH" if path.endswith("/search") else ""), demo.doctor, ids)
        assert r.status_code in (403, 404), (path, r.status_code)
    assert count() == lines


def test_a_caregiver_with_every_right_still_cannot_check_documents_or_touch_consent_or_history(demo):  # noqa: F811
    row, _ = consent_authz.request_caregiver(demo.conn, patient_id=demo.me["id"], caregiver_id=demo.other["id"], days=1, consent_version=0,
                                             scopes={"view_timeline", "view_documents", "upload_documents"}, policy_version="T")
    consent_authz.approve_caregiver(demo.conn, row["id"], patient_id=demo.me["id"], method="OTP")
    ids = record_ids(demo)
    may = {("GET", "/patients/{patient_id}/timeline"), ("GET", "/patients/{patient_id}/documents"), ("POST", "/patients/{patient_id}/documents"),
           ("GET", "/documents/{document_id}"), ("GET", "/documents/{document_id}/images/{n}")}
    for method, path in routes():
        short = path.removeprefix("/api/v1")
        if re.search(r"^/(patients|documents|consents|caregiver-authorizations|reminders|vitals|vaccinations)/\{(?!ref|session)", short):
            r = send(method, path, demo.caregiver, ids)
            if (method, short) in may:
                assert r.status_code in (200, 422), (method, path, r.text)
            else:
                assert r.status_code in (403, 404, 422), (method, path, r.status_code)
    mine = demo.call("GET", "/me/access-history", demo.caregiver)  # their own history, never the patient's
    assert demo.doctor and not [e for e in mine if e["actor_role"] == "doctor"]
    assert not [c for c in demo.call("GET", "/consents", demo.caregiver) if c["id"] == str(ids["consent_id"])]


@pytest.mark.parametrize("role", ["doctor", "verifier"])
def test_an_unapproved_doctor_or_verifier_reaches_no_patient(demo, role):  # noqa: F811
    phone = {"doctor": seed.PHONES.doctor, "verifier": seed.PHONES.verifier}[role]
    headers = demo.doctor if role == "doctor" else demo.enter(phone, "staff")
    demo.conn.execute("UPDATE users SET status = 'pending' WHERE phone_hash = %s", [accounts.pii.phone_hash(phone)])
    ids, tried = record_ids(demo), 0
    for method, path in routes():
        if re.search(r"\{(patient|document|alert)_id\}|/consents/requests|/verifier/|/appointments", path):
            r = send(method, path, headers, ids)
            assert r.status_code == 403 or (r.status_code == 404 and "/documents/" in path), (method, path, r.status_code)  # even with an active consent
            tried += 1
    assert tried > 20


def test_a_consent_reference_is_long_random_and_used_once(demo):  # noqa: F811
    asked = demo.call("POST", "/consents/requests", demo.doctor, 201, json={"health_id": demo.me["health_id"], "categories": ["documents"], "method": "qr"})
    token = asked["qr"]["token"]
    assert len(token) >= 32  # nobody finds one by trying; wrong ones all get the same answer, and only the named patient a right one
    demo.call("GET", f"/consents/qr/{token}", demo.caregiver, 404)
    demo.call("POST", f"/consents/qr/{token}/approve", demo.patient)
    assert http.post(f"/api/v1/consents/qr/{token}/approve", headers=demo.patient).status_code in (404, 409)
