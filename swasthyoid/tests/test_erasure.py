"""Deleting a patient's account (owner request 2026-12-26, 2.2), over the real routes on the demo seed. Synthetic data only."""
import os
import pathlib

import psycopg
import pytest
from fastapi.testclient import TestClient

from swasthyoid import db, erasure
from swasthyoid.api.main import app
from swasthyoid.capture import storage
from swasthyoid.core import audit, consent_authz
from swasthyoid.devtools import seed
from swasthyoid.tests.test_api_m1 import give_second_factor
from swasthyoid.tests.test_seed import dev_db  # noqa: F401

V1 = "/api/v1"


@pytest.fixture
def demo(dev_db, monkeypatch):  # noqa: F811
    """The seeded patient with a doctor's access, a caregiver and an active reminder; `call` speaks to the API."""
    monkeypatch.setenv("TIMELINE_CONSENT_HOURS", "24")
    summary = seed.run(out=lambda *_: None)
    http = TestClient(app)

    class Demo:
        client = http
        password = summary["password"]
        conn = db.connect(autocommit=True)

        def call(self, method, path, headers=None, status=200, **kw):
            r = http.request(method, V1 + path, headers=headers, **kw)
            assert r.status_code == status, f"{method} {path}: {r.status_code} {r.text}"
            return r.json() if r.content else None

        def enter(self, phone, account="patient", device="t", status=200):
            tokens = self.call("POST", "/auth/password/login", status=status, json={"phone": phone, "device_id": device, "password": self.password, "account": account})
            if account == "staff":
                give_second_factor(self.conn, phone)
            return {"Authorization": f"Bearer {tokens['access_token']}"} if status == 200 else None

    d = Demo()
    d.patient, d.doctor, d.caregiver = d.enter(seed.PHONES.patient), d.enter(seed.PHONES.doctor, "staff"), d.enter(seed.PHONES.caregiver)
    d.me = d.call("GET", "/me", d.patient)
    d.other = d.call("GET", "/me", d.caregiver)
    asked = d.call("POST", "/consents/requests", d.doctor, 201, json={"health_id": d.me["health_id"], "categories": ["timeline"], "method": "qr"})
    d.call("POST", f"/consents/qr/{asked['qr']['token']}/approve", d.patient)
    d.reminder = d.call("GET", "/reminders", d.patient)[0]["id"]
    d.call("PATCH", f"/reminders/{d.reminder}", d.patient, json={"status": "active"})
    yield d
    d.conn.close()


def ask(d, status=200, password=None):
    return d.call("POST", "/me/deletion", d.patient, status, json={"current_password": password or d.password})


def day_has_come(d):
    d.conn.execute("UPDATE patients SET deletion_due_at = clock_timestamp() - interval '1 second' WHERE id = %s", [d.me["id"]])


def rows_with(conn, text):
    """Every table that holds this text in any column: also finds a table somebody adds later and forgets in erasure.py."""
    tables = [r[0] for r in conn.execute("SELECT tablename FROM pg_tables WHERE schemaname = current_schema()")]
    return {t for t in tables if conn.execute(f"SELECT 1 FROM {t} x WHERE x::text LIKE %s LIMIT 1", [f"%{text}%"]).fetchone()}


def test_the_request_needs_the_password_and_ends_every_access_at_once(demo):
    record = f"/patients/{demo.me['id']}/timeline"
    demo.call("GET", record, demo.doctor)
    second = demo.enter(seed.PHONES.patient, device="tablet")
    cares, _ = consent_authz.request_caregiver(demo.conn, patient_id=demo.other["id"], caregiver_id=demo.me["id"], scopes={"view_timeline"}, days=1,
                                               consent_version=0, policy_version="T")
    consent_authz.approve_caregiver(demo.conn, cares["id"], patient_id=demo.other["id"], method="OTP")
    demo.call("GET", f"/patients/{demo.other['id']}/timeline", demo.patient)
    assert ask(demo, 403, "not the password")["code"] == "invalid_password"
    assert demo.call("GET", "/me", demo.patient)["deletion_due_at"] is None
    assert demo.call("GET", "/me/deletion", demo.patient) == {"days": 14}

    due = ask(demo)["deletion_due_at"]
    assert demo.conn.execute("SELECT deletion_due_at - deletion_requested_at BETWEEN interval '13 days 23 hours' AND interval '14 days 1 hour' "
                             "FROM patients WHERE id = %s", [demo.me["id"]]).fetchone()[0]
    assert demo.call("GET", "/me", demo.patient)["deletion_due_at"] == due == ask(demo)["deletion_due_at"]  # asking twice moves nothing
    assert demo.call("GET", record, demo.doctor, 403)["code"]
    demo.call("GET", f"/patients/{demo.other['id']}/timeline", demo.patient, 403)  # nor as someone's caregiver
    demo.call("GET", "/me", second, 401)  # the other device is signed out, this one is not
    assert {c["status"] for c in demo.call("GET", "/consents", demo.patient)} <= {"revoked", "declined", "expired"}
    assert not [r for r in demo.call("GET", "/reminders", demo.patient) if r["status"] == "active"]
    assert "account_deletion" in {n["kind"] for n in demo.call("GET", "/notifications", demo.patient)}
    demo.call("GET", "/me/export", demo.patient)  # their file can still be taken
    assert erasure.erase_due(demo.conn) == 0  # nothing goes before its day


def test_it_can_be_taken_back_until_the_day(demo):
    assert demo.call("POST", "/me/deletion/cancel", demo.patient, 409)["code"] == "not_allowed_state"
    ask(demo)
    demo.call("POST", "/me/deletion/cancel", demo.patient, 204)
    assert demo.call("GET", "/me", demo.patient)["deletion_due_at"] is None
    ask(demo)
    day_has_come(demo)
    demo.call("POST", "/me/deletion/cancel", demo.patient, 409)
    assert [r[0] for r in demo.conn.execute("SELECT action FROM audit_logs WHERE action LIKE 'account.%%' ORDER BY seq")] == [
        "account.delete_request", "account.delete_cancel", "account.delete_request"]


def test_on_the_day_everything_about_the_patient_goes_and_nobody_elses(demo):
    documents = [str(r[0]) for r in demo.conn.execute("SELECT id FROM documents WHERE patient_id = %s", [demo.me["id"]])]
    files = [r[0] for r in demo.conn.execute("SELECT storage_key FROM document_images")]
    store = pathlib.Path(os.environ["DOCUMENT_STORE"])
    assert documents and files and all((store / f).exists() for f in files)
    others = demo.conn.execute("SELECT count(*) FROM patients").fetchone()[0]
    ask(demo)
    day_has_come(demo)
    assert (erasure.erase_due(demo.conn), erasure.erase_due(demo.conn)) == (1, 0)
    assert rows_with(demo.conn, demo.me["id"]) == {"audit_logs"}
    assert rows_with(demo.conn, demo.me["health_id"]) == set()
    for document in documents:
        assert rows_with(demo.conn, document) <= {"audit_logs"}
    assert not any((store / f).exists() for f in files)
    assert audit.verify_stored(demo.conn) is None  # the chain is whole
    last = demo.conn.execute("SELECT action, actor_id, ip, device_id FROM audit_logs ORDER BY seq DESC LIMIT 1").fetchone()
    assert last == ("account.deleted", None, None, None)
    demo.call("GET", "/me", demo.patient, 401)
    demo.enter(seed.PHONES.patient, status=401)
    assert demo.conn.execute("SELECT count(*) FROM patients").fetchone()[0] == others - 1
    assert demo.call("GET", "/me", demo.caregiver)["id"] == demo.other["id"]


def test_a_failure_half_way_leaves_it_for_the_next_run(demo, monkeypatch):
    ask(demo)
    day_has_come(demo)
    real, seen = storage.discard, []

    def once(key):
        seen.append(key)
        if len(seen) == 2:
            raise OSError("disk")
        real(key)

    monkeypatch.setattr(storage, "discard", once)
    with pytest.raises(OSError):
        erasure.erase_due(demo.conn)
    assert "documents" in rows_with(demo.conn, demo.me["id"])  # one image is gone, no row is
    assert erasure.erase_due(demo.conn) == 1
    assert rows_with(demo.conn, demo.me["id"]) == {"audit_logs"}


def test_the_append_only_guards_open_for_that_patient_only(demo):
    """The database itself refuses a deletion that is not due, names someone else, or touches the audit log."""
    def refused(setting, sql):
        with pytest.raises(psycopg.errors.RaiseException), demo.conn.transaction():
            demo.conn.execute("SELECT set_config('swasthyoid.erase', %s, true)", [setting])
            demo.conn.execute(sql)

    for table in ("events", "documents", "document_images", "consent_events", "vital_readings", "document_reviews"):
        refused("", f"DELETE FROM {table}")
        refused(demo.me["id"], f"DELETE FROM {table}")  # not asked for
    ask(demo)
    refused(demo.me["id"], "DELETE FROM events")  # asked for, not due
    day_has_come(demo)
    refused(demo.other["id"], "DELETE FROM events")
    refused(demo.me["id"], "DELETE FROM audit_logs")
    refused(demo.me["id"], "UPDATE events SET patient_id = patient_id")


def test_the_waiting_time_is_a_setting_and_a_wrong_one_stops_the_start(monkeypatch):
    monkeypatch.setenv("ACCOUNT_DELETION_DAYS", "30")
    assert erasure.waiting_days() == 30
    for bad in ("0", "-1", "two", "1.5", "366"):
        monkeypatch.setenv("ACCOUNT_DELETION_DAYS", bad)
        with pytest.raises(RuntimeError):
            erasure.waiting_days()
