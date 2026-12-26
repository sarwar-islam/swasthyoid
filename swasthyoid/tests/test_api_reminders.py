"""M8 reminders API tests (P8; FRD M8): GET /reminders, PATCH /reminders/{id}, POST /reminders/{id}/log. Patient-only."""
from types import SimpleNamespace

import pytest

from swasthyoid.reminders import service
from swasthyoid.tests.test_api_m1 import DOCTOR, V1, login
from swasthyoid.tests.test_api_triage import PATIENT_PHONE, PROFILE, api  # noqa: F401
from swasthyoid.tests.test_reminders import _ev

AT = "2026-11-18T08:05:00Z"


@pytest.fixture
def me(api):  # noqa: F811
    headers = login(api, PATIENT_PHONE, profile=PROFILE)
    pid = api.conn.execute("SELECT id FROM patients").fetchone()[0]
    _ev(api.conn, pid, "medication", {"name_as_written": "SYNTH-MED-01", "dose_instruction": "1+0+1"})
    _ev(api.conn, pid, "medication", {"name_as_written": "UNVERIFIED-MED"}, status="patient_reported")
    return SimpleNamespace(id=pid, headers=headers)


def test_the_whole_path_from_proposal_to_log(api, me):  # noqa: F811
    [r] = api.http.get(f"{V1}/reminders", headers=me.headers).json()
    assert set(r) == {"id", "kind", "status", "as_written", "times", "push", "source_event_id", "stock", "log"}  # web/src/api/types.ts
    assert (r["kind"], r["status"], r["as_written"], r["log"]) == ("medicine", "proposed", "SYNTH-MED-01 · 1+0+1", [])
    assert [x["id"] for x in api.http.get(f"{V1}/reminders", headers=me.headers).json()] == [r["id"]]  # no duplicate

    url = f"{V1}/reminders/{r['id']}"
    early = api.http.post(f"{url}/log", headers=me.headers, json={"action": "taken", "at": AT})
    assert (early.status_code, early.json()["code"]) == (409, "not_allowed_state")  # never before the patient confirms
    on = api.http.patch(url, headers=me.headers, json={"status": "active"})
    assert (on.status_code, on.json()["status"]) == (200, "active")
    logged = api.http.post(f"{url}/log", headers=me.headers, json={"action": "taken", "at": AT})
    assert logged.status_code == 200
    assert [x["action"] for x in logged.json()["log"]] == ["taken"]
    export = api.http.get(f"{V1}/me/export", headers=me.headers).json()
    assert [x["id"] for x in export["reminders"]] == [r["id"]]


@pytest.mark.parametrize("body", [None, [], {}, {"status": "proposed"}, {"status": "paused"}, {"status": ["active"]}])
def test_an_illegal_status_is_409(api, me, body):  # noqa: F811
    rid = api.http.get(f"{V1}/reminders", headers=me.headers).json()[0]["id"]
    r = api.http.patch(f"{V1}/reminders/{rid}", headers=me.headers, json=body)
    assert (r.status_code, r.json()["code"]) == (409, "not_allowed_state")


@pytest.mark.parametrize("body, code", [({"action": "doubled", "at": AT}, "invalid_action"), (None, "invalid_action"),
                                        ({"action": "taken"}, "invalid_time")])
def test_a_bad_log_is_422(api, me, body, code):  # noqa: F811
    rid = api.http.get(f"{V1}/reminders", headers=me.headers).json()[0]["id"]
    api.http.patch(f"{V1}/reminders/{rid}", headers=me.headers, json={"status": "active"})
    r = api.http.post(f"{V1}/reminders/{rid}/log", headers=me.headers, json=body)
    assert (r.status_code, r.json()["code"]) == (422, code)


def test_only_the_patient_reaches_their_reminders(api, me):  # noqa: F811
    rid = api.http.get(f"{V1}/reminders", headers=me.headers).json()[0]["id"]
    doctor = login(api, DOCTOR, account="staff", staff={"role": "doctor", "name": "Synthetic Doctor"})
    stranger = login(api, "+8801700000009", profile=PROFILE)
    assert api.http.get(f"{V1}/reminders").status_code == 401
    assert api.http.get(f"{V1}/reminders", headers=doctor).status_code == 403
    assert api.http.get(f"{V1}/reminders", headers=stranger).json() == []
    for headers, status in ((doctor, 403), (stranger, 404)):
        assert api.http.patch(f"{V1}/reminders/{rid}", headers=headers, json={"status": "active"}).status_code == status
        assert api.http.post(f"{V1}/reminders/{rid}/log", headers=headers, json={"action": "taken", "at": AT}).status_code == status


def test_the_patients_own_times_reach_the_inbox(api, me):  # noqa: F811
    rid = api.http.get(f"{V1}/reminders", headers=me.headers).json()[0]["id"]
    url = f"{V1}/reminders/{rid}"
    assert api.http.patch(url, headers=me.headers, json={"times": ["08:00"]}).status_code == 409  # not switched on
    api.http.patch(url, headers=me.headers, json={"status": "active"})
    for bad in (None, "08:00", ["8:00"], ["24:00"], ["08:00\n"], [800], [f"0{h}:00" for h in range(7)]):
        r = api.http.patch(url, headers=me.headers, json={"times": bad})
        assert (r.status_code, r.json()["code"]) == (422, "invalid_times")
    assert api.http.patch(url, headers=me.headers, json={"times": ["20:00", "08:00"]}).json()["times"] == ["08:00", "20:00"]

    api.conn.execute("UPDATE reminders SET next_fire_at = next_fire_at - interval '1 day'")
    assert service.fire_due(api.conn) == 1
    [n] = [x for x in api.http.get(f"{V1}/notifications", headers=me.headers).json() if x["kind"] == "reminder"]
    assert n["time"] in ("08:00", "20:00")
    api.conn.execute("UPDATE notifications SET created_at = created_at - interval '2 days' WHERE template_id = 'REMINDER_PLACEHOLDER'")
    assert "reminder" not in {x["kind"] for x in api.http.get(f"{V1}/notifications", headers=me.headers).json()}


def test_the_patients_own_count_goes_down_and_tells_them_once(api, me):  # noqa: F811
    rid = api.http.get(f"{V1}/reminders", headers=me.headers).json()[0]["id"]
    url = f"{V1}/reminders/{rid}"
    stock = {"left": 3, "each": 0.5, "warn_at": 2}
    assert api.http.patch(url, headers=me.headers, json={"stock": stock}).status_code == 409  # not switched on
    assert api.http.patch(url, headers=me.headers, json={"status": "active"}).json()["stock"] is None
    for bad in ({}, [], "3", {**stock, "left": -1}, {**stock, "each": 0}, {**stock, "each": 0.001}, {**stock, "left": True}, {**stock, "left": "3"},
                {**stock, "warn_at": 10000}, {**stock, "name": "x"}, {"left": 3, "each": 1}):
        r = api.http.patch(url, headers=me.headers, json={"stock": bad})
        assert (r.status_code, r.json()["code"]) == (422, "invalid_stock"), bad
    assert api.http.patch(url, headers=me.headers, json={"stock": stock}).json()["stock"] == stock

    def take(action="taken"):
        left = api.http.post(f"{url}/log", headers=me.headers, json={"action": action, "at": AT}).json()["stock"]["left"]
        notices = [x for x in api.http.get(f"{V1}/notifications", headers=me.headers).json() if x["kind"] == "medicine_low"]
        return left, len(notices)

    assert [take("skipped"), take("snoozed"), take(), take(), take()] == [(3, 0), (3, 0), (2.5, 0), (2, 1), (1.5, 1)]
    assert [take(), take(), take(), take()] == [(1, 1), (0.5, 1), (0, 1), (0, 1)]  # never below nothing
    [payload] = api.conn.execute("SELECT payload FROM notifications WHERE template_id = 'MEDICINE_LOW_PLACEHOLDER'").fetchone()
    assert payload == {}  # not which medicine
    assert api.http.patch(url, headers=me.headers, json={"stock": None}).json()["stock"] is None
    assert api.http.post(f"{url}/log", headers=me.headers, json={"action": "taken", "at": AT}).json()["stock"] is None
