"""Someone without a phone, looked after by a patient (6.1): their own record, consents and trail, no way in for anybody else, and the
handover to their own number. Synthetic data only."""
import re
from datetime import timedelta
from types import SimpleNamespace

import pytest

from swasthyoid import erasure
from swasthyoid.api.main import app
from swasthyoid.core import audit, guardians, push
from swasthyoid.reminders import service
from swasthyoid.tests.test_api_m1 import PASSWORD, POLICY_VERSION, V1, login
from swasthyoid.tests.test_api_triage import PATIENT_PHONE, PROFILE, api  # noqa: F401
from swasthyoid.tests.test_erasure import rows_with
from swasthyoid.tests.test_push import NOW, Browser, Service, _due, _on, key  # noqa: F401
from swasthyoid.tests.test_reminders import _ev

CHILD = {"name": "Synthetic Child", "dob": "2024-02-29", "sex": "F", "relationship": "child", "declared": True}
PULSE = {"id": "00000000-0000-4000-8000-000000000001", "vital_type": "pulse", "value": "88", "unit": "bpm", "context": "resting", "measured_at": (NOW() - timedelta(hours=1)).isoformat()}
CHILD_PHONE, STRANGER_PHONE = "+8801700000061", "+8801700000062"


@pytest.fixture
def home(api):  # noqa: F811
    """A guardian, the child's record, and a stranger; `call(method, path, who)` speaks to the API."""
    def call(method, path, headers, status=200, **kw):
        r = api.http.request(method, V1 + path, headers=headers, **kw)
        assert r.status_code == status, f"{method} {path}: {r.status_code} {r.text}"
        return r.json() if r.content else None

    guardian = login(api, PATIENT_PHONE, profile=PROFILE)
    stranger = login(api, STRANGER_PHONE, profile={**PROFILE, "name": "Synthetic Stranger"})
    child = call("POST", "/dependents", guardian, 201, json=CHILD)
    return SimpleNamespace(call=call, conn=api.conn, http=api.http, guardian=guardian, stranger=stranger, child=child, me=call("GET", "/me", guardian),
                           as_child={**guardian, "x-swasthyoid-for": child["id"]})


def handover(home, status=200, who=None, password=PASSWORD):
    return home.call("POST", f"/dependents/{home.child['id']}/handover", who or home.guardian, status, json={"current_password": password})


def take_over(home, given, status=200, **over):
    return home.call("POST", "/auth/password/take-over", None, status, json={
        "phone": CHILD_PHONE, "password": "another synthetic pass", "device_id": "child-phone", "policy_version": POLICY_VERSION,
        "health_id": given["health_id"], "code": given["code"], **over})


def test_the_dependent_has_a_record_and_a_trail_of_their_own(home):
    assert home.child["relationship"] == "child" and home.child["health_id"] != home.me["health_id"]
    me = home.call("GET", "/me", home.as_child)
    assert (me["id"], me["name"], me["phone_tail"]) == (home.child["id"], CHILD["name"], None)
    home.call("POST", "/vitals", home.as_child, 201, json=PULSE)
    assert len(home.call("GET", "/vitals", home.as_child)) == 1 and home.call("GET", "/vitals", home.guardian) == []
    seen = home.call("GET", "/me/access-history", home.as_child)
    assert {h["actor_id"] for h in seen} == {home.me["id"]} and {h["actor_role"] for h in seen} == {"guardian"}
    assert {h["actor_name"] for h in seen} == {PROFILE["name"]}
    assert {"guardian.add", "GET /me", "POST /vitals"} <= {h["action"] for h in seen}
    assert not [h for h in home.call("GET", "/me/access-history", home.guardian) if h["actor_role"] == "guardian"]
    assert audit.verify_stored(home.conn) is None


def test_nobody_else_gets_in(home):
    theirs = {**home.stranger, "x-swasthyoid-for": home.child["id"]}
    assert home.call("GET", "/me", theirs, 403)["code"] == "not_guardian"
    assert home.call("GET", "/me", {**home.guardian, "x-swasthyoid-for": home.call("GET", "/me", home.stranger)["id"]}, 403)["code"] == "not_guardian"
    assert home.call("GET", "/me", {**home.guardian, "x-swasthyoid-for": "everyone"}, 422)["code"] == "invalid_dependent"
    home.call("GET", f"/patients/{home.child['id']}/timeline", home.guardian, 403)  # without the header it is another patient's
    handover(home, 404, who=home.stranger)
    assert home.call("GET", "/dependents", home.stranger) == []
    for typed in (f"dependent:{home.child['id']}", home.child["health_id"]):  # nothing signs in to it
        home.call("POST", "/auth/password/login", None, 422, json={"phone": typed, "password": PASSWORD, "device_id": "x"})


def test_what_belongs_to_the_person_is_refused_for_the_dependent_and_the_rest_is_not(home):
    own = r"/auth/(sessions|password/)|/me/(password|phone)$|/push|/dependents|/caregiver-authorizations(/confirm)?$"
    for path, ops in app.openapi()["paths"].items():
        url = re.sub(r"\{\w+\}", "00000000-0000-0000-0000-000000000001", path)
        for method in map(str.upper, ops):
            if re.search(r"/auth/(password|refresh|logout|2fa)|/push/(answer|renew)|/internal|/health$|/me/deletion$", path):
                continue
            r = home.http.request(method, url, headers=home.as_child)
            code = r.json().get("code") if r.status_code == 403 else None
            assert (code == "own_account_only") == bool(re.search(own, path)), (method, path, r.status_code, code)


@pytest.mark.parametrize("over", [{"declared": False}, {"relationship": "friend"}, {"dob": "2999-01-01"}, {"name": " "}])
def test_the_relationship_must_be_declared_and_possible(home, over):
    home.call("POST", "/dependents", home.guardian, 422, json={**CHILD, **over})


def test_there_is_a_limit(home, monkeypatch):
    monkeypatch.setattr(guardians, "MAX_DEPENDENTS", 1)
    assert home.call("POST", "/dependents", home.guardian, 409, json=CHILD)["code"] == "too_many_dependents"
    assert home.conn.execute("SELECT count(*) FROM patients").fetchone()[0] == 3  # no record is left over


def test_the_dependent_takes_the_record_over_and_the_guardian_is_out(home):
    home.call("POST", "/vitals", home.as_child, 201, json=PULSE)
    handover(home, 403, password="not the password")
    old = handover(home)
    given = handover(home)
    if old["code"] != given["code"]:
        take_over(home, old, 403)
    assert take_over(home, {**given, "health_id": home.me["health_id"]}, 403) == take_over(home, {**given, "health_id": "SID-0"}, 403)
    assert take_over(home, given, 409, phone=PATIENT_PHONE)["code"] == "phone_registered"
    assert take_over(home, given, 422, policy_version=None)["code"] == "policy_not_accepted"
    home.call("GET", "/me", home.as_child)  # nothing has changed yet

    token = {"Authorization": f"Bearer {take_over(home, given)['access_token']}"}  # the taken number did not use the code up
    me = home.call("GET", "/me", token)
    assert (me["id"], me["health_id"], me["phone_tail"]) == (home.child["id"], given["health_id"], CHILD_PHONE[-4:])
    assert len(home.call("GET", "/vitals", token)) == 1
    assert home.call("GET", "/me", home.as_child, 403)["code"] == "not_guardian"
    assert home.call("GET", "/dependents", home.guardian) == []
    handover(home, 404)
    take_over(home, given, 403)
    assert "handover" in {n["kind"] for n in home.call("GET", "/notifications", home.guardian)}
    history = home.call("GET", "/me/access-history", token)
    assert {(h["actor_role"], h["actor_name"]) for h in history} >= {("guardian", PROFILE["name"])}  # what the guardian did stays readable
    home.call("POST", "/auth/password/login", None, json={"phone": CHILD_PHONE, "password": "another synthetic pass", "device_id": "x"})
    codes = "".join(str(r) for r in home.conn.execute("SELECT * FROM audit_logs").fetchall())
    assert given["code"] not in [w.strip("'") for w in codes.split()]


def test_five_wrong_codes_end_it(home):
    given = handover(home)
    wrong = f"{(int(given['code']) + 1) % 10**6:06d}"
    for _ in range(5):
        take_over(home, given, 403, code=wrong)
    take_over(home, given, 403)


def test_deleting_starts_with_the_dependents(home):
    ask = {"json": {"current_password": PASSWORD}}
    assert home.call("POST", "/me/deletion", home.guardian, 409, **ask)["code"] == "has_dependents"
    home.call("POST", "/me/deletion", home.as_child, 403, json={"current_password": "not the password"})
    home.call("POST", "/me/deletion", home.as_child, **ask)
    home.call("GET", "/me", home.guardian)  # the guardian is still signed in, with nothing of theirs gone
    assert home.call("GET", "/me", home.guardian)["deletion_due_at"] is None
    home.call("POST", "/me/deletion/cancel", home.as_child, 204)
    home.call("POST", "/me/deletion", home.as_child, **ask)
    home.call("POST", "/me/deletion", home.guardian, **ask)
    assert home.call("POST", "/dependents", home.guardian, 409, json=CHILD)["code"] == "deletion_waiting"
    home.call("POST", "/me/deletion/cancel", home.as_child, 409)  # it would outlive its guardian's account
    home.conn.execute("UPDATE patients SET deletion_due_at = clock_timestamp() - interval '1 second' WHERE deletion_due_at IS NOT NULL")
    assert erasure.erase_due(home.conn) == 2
    assert rows_with(home.conn, home.child["id"]) == rows_with(home.conn, home.me["id"]) == {"audit_logs"}


def test_reminders_reach_the_guardians_phone_and_say_for_whom_not_whose(api, home):  # noqa: F811
    browser, child = Browser(), SimpleNamespace(id=home.child["id"], headers=home.as_child)
    _ev(api.conn, child.id, "medication", {"name_as_written": "SYNTH-MED-01", "dose_instruction": "1+0+1"})
    _on(api, home.guardian, browser)
    _due(api, child)
    assert service.fire_due(api.conn) == 1
    post = Service()
    assert push.send_due(api.conn, post) == 1
    message = post.got[0][1]
    assert message["k"] == "dose" and message["f"] == 1 and CHILD["name"] not in str(message)
    assert api.http.post(f"{V1}/push/answer", json={"token": message["a"], "action": "taken"}).json() == {"written": True}
    [line] = [h for h in home.call("GET", "/me/access-history", home.as_child) if h["action"] == "reminders.adherence_log"]
    assert (line["actor_id"], line["actor_role"]) == (home.me["id"], "guardian")
    # the guardian's quiet hours are about the child's doses too
    quiet = {"enabled": True, "show_names": False, "quiet_from": "07:00", "quiet_to": "09:00"}
    assert home.call("PUT", "/push/settings", home.guardian, 409, json=quiet)["code"]

    # once handed over, nothing more goes to the guardian, not even what was already waiting
    api.conn.execute("UPDATE reminders SET next_fire_at = %s WHERE patient_id = %s", [NOW().replace(second=0, microsecond=0) - timedelta(minutes=1), child.id])
    assert service.fire_due(api.conn) == 1
    take_over(home, handover(home))
    assert push.send_due(api.conn, post) == 0 and len(post.got) == 1
    assert api.http.post(f"{V1}/push/answer", json={"token": message["a"], "action": "taken"}).status_code in (200, 404)
