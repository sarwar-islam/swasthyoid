"""Dates from an approved vaccination schedule (6.2): only from an approved version, once, and never a verdict. Every vaccine and age is SYNTH."""
from datetime import date, datetime, timedelta, timezone

import pytest

from swasthyoid import vaccines
from swasthyoid.core import push
from swasthyoid.tests.test_api_b2 import cast  # noqa: F401
from swasthyoid.tests.test_api_b5 import b5, draft  # noqa: F401
from swasthyoid.tests.test_api_m1 import V1, api, people  # noqa: F401
from swasthyoid.tests.test_first_aid import SOURCE, do
from swasthyoid.tests.test_push import Browser, Service, _on, key  # noqa: F401

BOTH = {"en": "SYNTH-VAX", "bn": "সিনথেটিক-টিকা"}


def dose(name, value, unit="days"):
    return {"id": name, "vaccine": BOTH, "dose": BOTH, "age": {"unit": unit, "value": value}}


def body(*doses):
    return {"rule_type": "vaccine_schedule", "severity": None, "explanation": BOTH, "definition": {"schema": 1, "doses": list(doses), "source": SOURCE}}


def approved(api, b5, *doses, **more):  # noqa: F811
    r = draft(api, b5.reviewer, {**body(*doses), **more})
    assert r.status_code == 201, r.text
    do(api, b5.reviewer2, r.json(), "approve")
    return r.json()


def mine(api, b5):  # noqa: F811
    return api.http.get(f"{V1}/me/vaccine-schedule", headers=b5.patient).json()


@pytest.fixture
def born(api, b5):  # noqa: F811
    """The patient, born 100 days ago, and today at noon in Bangladesh."""
    noon = datetime.now(vaccines.BD).replace(hour=12, minute=0, second=0, microsecond=0)
    pid = api.http.get(f"{V1}/me", headers=b5.patient).json()["id"]
    api.conn.execute("UPDATE patients SET dob = '1950-01-01'")
    api.conn.execute("UPDATE patients SET dob = %s WHERE id = %s", [noon.date() - timedelta(days=100), pid])
    return pid, noon


def test_dates_show_only_from_an_approved_schedule(api, b5, born):  # noqa: F811
    assert mine(api, b5) == []
    rule = draft(api, b5.reviewer, body(dose("a", 100), dose("b", 101), dose("c", 0))).json()
    assert mine(api, b5) == [] and vaccines.fire_due(api.conn, born[1]) == 0
    do(api, b5.reviewer2, rule, "approve")
    [s] = mine(api, b5)
    assert s["source"] == SOURCE and [(d["ref"].split("/")[1], d["state"]) for d in s["doses"]] == [("c", "reached"), ("a", "reached"), ("b", "upcoming")]
    assert s["doses"][1]["due"] == born[1].date().isoformat()
    do(api, b5.reviewer, rule, "withdraw", reason="SYNTH")
    assert mine(api, b5) == []


def test_a_month_is_a_calendar_month(api, b5, born):  # noqa: F811
    api.conn.execute("UPDATE patients SET dob = '2024-01-31' WHERE id = %s", [born[0]])
    approved(api, b5, dose("m", 1, "months"), dose("w", 6, "weeks"), dose("y", 2, "years"))
    assert [d["due"] for d in mine(api, b5)[0]["doses"]] == ["2024-02-29", "2024-03-13", "2026-01-31"]


def test_the_patient_says_which_dose_it_was_and_a_correction_keeps_it(api, b5, born):  # noqa: F811
    rule = approved(api, b5, dose("a", 1))
    ref, state = f"{rule['rule_id']}/a", lambda: mine(api, b5)[0]["doses"][0]["state"]
    post = lambda path, **b: api.http.post(f"{V1}/vaccinations{path}", headers=b5.patient, json={"name_as_written": "SYNTH", "date": date.today().isoformat(), **b})  # noqa: E731
    assert post("").status_code == 201 and state() == "reached"  # the same name alone is no proof
    assert post("", schedule_dose="RULE-00000000/a").json()["code"] == "unknown_dose"
    e = post("", schedule_dose=ref).json()
    assert state() == "recorded"
    e = post(f"/{e['event_id']}/correct", reason="SYNTH").json()
    assert state() == "recorded"
    assert post(f"/{e['event_id']}/correct", reason="SYNTH", schedule_dose=None).status_code == 201 and state() == "reached"


def test_one_notice_on_the_day_in_the_inbox_and_on_the_phone(api, b5, born, key):  # noqa: F811
    pid, noon = born
    phone, post = Browser(), Service(201)
    _on(api, b5.patient, phone)
    rule = approved(api, b5, dose("a", 100), dose("b", 99), dose("later", 101), dose("old", 1))
    assert vaccines.fire_due(api.conn, noon.replace(hour=8)) == 0
    now = datetime.now(timezone.utc)
    if now.astimezone(vaccines.BD).hour < vaccines.NOTICE_HOUR:
        now = noon
    assert (vaccines.fire_due(api.conn, now), vaccines.fire_due(api.conn, now)) == (1, 0)  # both doses, one notice, once
    notices = [n for n in api.http.get(f"{V1}/notifications", headers=b5.patient).json() if n["kind"] == "vaccine_date"]
    assert len(notices) == 1 and "SYNTH-VAX" not in str(notices)
    row = api.conn.execute("SELECT count(*) FROM push_deliveries WHERE notice = 'vaccine' AND patient_id = %s", [pid]).fetchone()
    assert row[0] == 1
    api.conn.execute("UPDATE push_deliveries SET due_at = clock_timestamp(), next_attempt_at = clock_timestamp()")
    assert push.send_due(api.conn, post) == 1 and push.send_due(api.conn, post) == 0
    [(_, message, _, _)] = post.got
    assert set(message) == {"k", "l", "g"} and message["k"] == "vaccine"
    # the next day's dose, already recorded: nothing to say
    api.http.post(f"{V1}/vaccinations", headers=b5.patient, json={"name_as_written": "SYNTH", "date": date.today().isoformat(), "schedule_dose": f"{rule['rule_id']}/later"})
    assert vaccines.fire_due(api.conn, noon + timedelta(days=1)) == 0


@pytest.mark.parametrize("doses", [[], [dose("a", 1), dose("a", 2)], [dose("A b", 1)], [dose("a", -1)], [dose("a", 1.5)], [dose("a", True)], [dose("a", 1, "hours")],
                                   [{**dose("a", 1), "vaccine": {"en": "SYNTH", "bn": ""}}]])
def test_a_schedule_that_does_not_fit_is_refused(api, b5, doses):  # noqa: F811
    assert draft(api, b5.reviewer, body(*doses)).json()["code"] == "invalid_content"
