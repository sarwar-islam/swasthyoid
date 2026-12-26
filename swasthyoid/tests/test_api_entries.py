"""What the patient writes themself: vaccinations, symptoms and own history (append-only, patient_reported), and the note for the next
visit. Synthetic only."""
from datetime import date, datetime, timedelta, timezone
from uuid import uuid4

import pytest

from swasthyoid.api.entries import BD
from swasthyoid.summary import build
from swasthyoid.tests.test_api_b2 import cast  # noqa: F401
from swasthyoid.tests.test_api_b5 import b5  # noqa: F401
from swasthyoid.tests.test_api_b6 import consent
from swasthyoid.tests.test_api_m1 import V1, api, people  # noqa: F401

SHOT = {"name_as_written": "SYNTH-VACCINE-1", "dose_label": "SYNTH dose 1", "facility_name": "SYNTH Clinic", "date": "2021-08-17",
        "date_precision": "month"}


def add(api, b5, body=SHOT, path="/vaccinations", headers=None):  # noqa: F811
    return api.http.post(f"{V1}{path}", headers=headers or b5.patient, json=body)


def shots(api, b5, headers=None):  # noqa: F811
    r = api.http.get(f"{V1}/patients/{b5.patient_id}/timeline?type=vaccination", headers=headers or b5.patient)
    assert r.status_code == 200, r.text
    return r.json()


def test_a_vaccination_is_the_patients_own_word_and_a_correction_keeps_the_first_version(api, b5):  # noqa: F811
    r = add(api, b5)
    assert r.status_code == 201, r.text
    first = r.json()
    assert (first["event_type"], first["verification_status"], first["date"], first["date_precision"]) == (
        "vaccination", "patient_reported", "2021-08-01", "month")  # the day was not known, so none is kept
    fix = {**SHOT, "dose_label": None, "date": "2021-08-17", "date_precision": "day"}
    assert add(api, b5, fix, f"/vaccinations/{first['event_id']}/correct").json()["code"] == "reason_required"
    second = add(api, b5, {**fix, "reason": "SYNTH typed wrongly"}, f"/vaccinations/{first['event_id']}/correct")
    assert second.status_code == 201 and second.json()["supersedes"] == first["event_id"]
    assert "dose_label" not in second.json()["payload"]
    assert [e["event_id"] for e in shots(api, b5)] == [first["event_id"], second.json()["event_id"]]
    again = add(api, b5, {**fix, "reason": "SYNTH"}, f"/vaccinations/{first['event_id']}/correct")
    assert (again.status_code, again.json()["code"]) == (409, "already_corrected")


@pytest.mark.parametrize("change", [{"name_as_written": "  "}, {"name_as_written": "x" * 201}, {"date_precision": "week"},
                                    {"date": "1899-12-31"}, {"date": "not a date"}, {"due": "2030-01-01"},
                                    {"date": (datetime.now(BD) + timedelta(days=1)).date().isoformat(), "date_precision": "day"}])
def test_an_impossible_vaccination_is_refused(api, b5, change):  # noqa: F811
    assert add(api, b5, {**SHOT, **change}).status_code == 422
    assert shots(api, b5) == []


def test_only_the_patient_writes_and_a_doctor_reads_only_with_consent(api, b5):  # noqa: F811
    eid = add(api, b5).json()["event_id"]
    for who in (b5.doctor, b5.verifier, b5.admin):
        assert add(api, b5, headers=who).status_code == 403
        assert api.http.put(f"{V1}/me/visit-note", headers=who, json={"text": "x"}).status_code == 403
    assert api.http.put(f"{V1}/me/visit-note", headers=b5.patient, json={"text": "  SYNTH question?  "}).json()["text"] == "SYNTH question?"
    url = f"{V1}/patients/{b5.patient_id}/summary"
    assert api.http.get(url, headers=b5.doctor).status_code == 403
    consent(api, b5, ("timeline",))
    summary = api.http.get(url, headers=b5.doctor).json()
    assert summary["patient_note"]["text"] == "SYNTH question?" and summary["patient_note"]["written_at"]
    [line] = summary["patient_reported"]
    assert line["citations"] == [eid] and line["text"] == "SYNTH-VACCINE-1 · SYNTH dose 1 · SYNTH Clinic · 2021-08"  # no made-up day
    found = api.http.get(f"{V1}/patients/{b5.patient_id}/search?q=synth-vaccine-1", headers=b5.doctor).json()
    assert [h["event_id"] for h in found] == [eid]


def test_a_cleared_note_is_gone_and_is_never_stored_readable(api, b5):  # noqa: F811
    def put(text):
        r = api.http.put(f"{V1}/me/visit-note", headers=b5.patient, json={"text": text})
        return r.status_code, r.json()

    assert api.http.get(f"{V1}/me/visit-note", headers=b5.patient).json() == {"text": "", "written_at": None}
    assert put("SYNTH secret worry")[0] == 200
    stored = api.conn.execute("SELECT visit_note_enc FROM patients WHERE id = %s", [b5.patient_id]).fetchone()[0]
    assert "SYNTH" not in stored
    assert "SYNTH" not in str(api.conn.execute("SELECT action, reason FROM audit_logs").fetchall())
    export = api.http.get(f"{V1}/me/export", headers=b5.patient).json()
    assert export["patient_reported"]["visit_note"]["text"] == "SYNTH secret worry"
    assert put("x" * 2001)[0] == 422
    assert put(" ") == (200, {"text": "", "written_at": None})
    assert api.conn.execute("SELECT visit_note_enc FROM patients WHERE id = %s", [b5.patient_id]).fetchone()[0] is None


def test_the_export_keeps_vaccinations_apart_from_verified_events(api, b5):  # noqa: F811
    eid = add(api, b5).json()["event_id"]
    data = api.http.get(f"{V1}/me/export", headers=b5.patient).json()
    assert [e["event_id"] for e in data["patient_reported"]["vaccinations"]] == [eid]
    assert all(e["event_id"] != eid for e in data["events"])


FEELING = {"symptom_text": "SYNTH dizzy", "severity": 6, "date": "2026-12-01"}
TOLD = {"history_kind": "allergy", "history_text": "SYNTH-ALLERGEN-9", "since_text": "since childhood"}


@pytest.mark.parametrize("path, body, payload", [
    ("/symptoms", FEELING, {"symptom_text": "SYNTH dizzy", "severity": "6/10"}),
    ("/symptoms", {**FEELING, "severity": 0}, {"symptom_text": "SYNTH dizzy", "severity": "0/10"}),
    ("/symptoms", {**FEELING, "severity": None}, {"symptom_text": "SYNTH dizzy"}),
    ("/own-history", TOLD, {**TOLD}),
])
def test_a_symptom_or_own_history_is_kept_as_typed_and_corrected_with_a_reason(api, b5, path, body, payload):  # noqa: F811
    r = add(api, b5, body, path)
    assert r.status_code == 201, r.text
    first = r.json()
    assert (first["verification_status"], first["payload"]) == ("patient_reported", payload)
    assert first["date"] == body.get("date", datetime.now(BD).date().isoformat())  # own history: the day it was told
    fix = f"{path}/{first['event_id']}/correct"
    assert add(api, b5, body, fix).json()["code"] == "reason_required"
    other = "/own-history" if path == "/symptoms" else "/symptoms"
    assert add(api, b5, {**(TOLD if other == "/own-history" else FEELING), "reason": "x"}, f"{other}/{first['event_id']}/correct").status_code == 404
    second = add(api, b5, {**body, "reason": "SYNTH typo"}, fix).json()
    assert (second["supersedes"], second["version"], second["payload"]["correction_reason"]) == (first["event_id"], 2, "SYNTH typo")
    assert add(api, b5, {**body, "reason": "again"}, fix).json()["code"] == "already_corrected"
    assert api.conn.execute("SELECT count(*) FROM audit_logs WHERE action LIKE '%%.create' AND resource_id = %s", [first["event_id"]]).fetchone() == (1,)


@pytest.mark.parametrize("path, body", [
    *[("/symptoms", {**FEELING, **c}) for c in ({"symptom_text": " "}, {"symptom_text": "x" * 301}, {"severity": 11}, {"severity": -1}, {"severity": "6"},
                                                {"severity": 5.5}, {"severity": True}, {"date": "2999-01-01"}, {"advice": "x"})],
    *[("/own-history", {**TOLD, **c}) for c in ({"history_kind": "diagnosis"}, {"history_text": ""}, {"since_text": "x" * 101}, {"date": "2020-01-01"})],
])
def test_an_impossible_entry_is_refused(api, b5, path, body):  # noqa: F811
    assert add(api, b5, body, path).status_code == 422
    assert api.conn.execute("SELECT count(*) FROM events WHERE event_type IN ('symptom', 'own_history')").fetchone() == (0,)


def test_what_the_patient_tells_reaches_the_doctor_as_told_and_never_as_verified(api, b5):  # noqa: F811
    allergy, feeling = add(api, b5, TOLD, "/own-history").json()["event_id"], add(api, b5, FEELING, "/symptoms").json()["event_id"]
    for who in (b5.doctor, b5.verifier, b5.admin):
        for path, body in (("/symptoms", FEELING), ("/own-history", TOLD)):
            assert add(api, b5, body, path, headers=who).status_code == 403
    consent(api, b5, ("timeline",))
    got = api.http.get(f"{V1}/patients/{b5.patient_id}/summary", headers=b5.doctor).json()
    assert [(x["citations"], x["kind"]) for x in got["patient_reported"]] == [([allergy], "allergy"), ([feeling], None)]
    assert got["patient_reported"][1]["text"] == "SYNTH dizzy · 6/10 · 2026-12-01"
    assert [s["sentences"] for s in got["sections"] if s["id"] == "allergies"] == [[]]  # not a verified allergy
    export = api.http.get(f"{V1}/me/export", headers=b5.patient).json()
    assert [e["event_id"] for k in ("own_history", "symptoms") for e in export["patient_reported"][k]] == [allergy, feeling]
    assert not {allergy, feeling} & {e["event_id"] for e in export["events"]}


def test_a_doctor_sees_what_is_new_since_their_last_visit(api, b5):  # noqa: F811
    url = f"{V1}/patients/{b5.patient_id}/summary"

    def new():
        got = api.http.get(url, headers=b5.doctor).json()["new_since"]
        return got and [x["citations"] for x in got["entries"]]

    def tell(body, path):
        return add(api, b5, body, path).json()["event_id"]

    add(api, b5)
    consent(api, b5, ("timeline",))
    [first] = [c["id"] for c in api.http.get(f"{V1}/consents", headers=b5.patient).json() if c["status"] == "active"]
    assert new() is None and new() is None  # the first visit: everything is new, so nothing is marked, however often it is opened
    assert api.http.post(f"{V1}/consents/{first}/revoke", headers=b5.patient).status_code == 200
    later = tell(FEELING, "/symptoms")  # dated weeks ago, but told after the visit
    told = tell(TOLD, "/own-history")
    assert api.http.get(url, headers=b5.doctor).status_code == 403  # a refused look is not a visit
    consent(api, b5, ("timeline",))
    assert new() == [[told], [later]]
    assert new() == [[told], [later]]  # still new for the rest of this visit
    api.http.get(f"{V1}/patients/{b5.patient_id}/timeline", headers=b5.doctor)
    assert new() == [[told], [later]]
    assert [(x["event_type"], x["kind"]) for x in api.http.get(url, headers=b5.doctor).json()["new_since"]["entries"]] == [
        ("own_history", "allergy"), ("symptom", None)]


def test_a_long_list_never_pushes_a_told_allergy_off_the_doctors_page():
    def told(kind, day):
        return {"id": uuid4(), "event_type": "own_history", "verification_status": "patient_reported", "event_date": day,
                "date_precision": "day", "recorded_at": datetime.now(timezone.utc), "actor_role": "patient", "verified_by": None,
                "patient_id": uuid4(), "payload": {"history_kind": kind, "history_text": f"SYNTH {kind}"}}
    many = [told("family", date(2026, 12, 2)) for _ in range(build.SECTION_LIMIT)]
    lines = build.patient_reported([told("allergy", date(2026, 12, 1)), *many])
    assert len(lines) == len(many) + 1 and lines[-1]["kind"] == "allergy"
