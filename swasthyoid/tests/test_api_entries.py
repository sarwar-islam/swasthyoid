"""What the patient writes themself: vaccinations (append-only, patient_reported) and the note for the next visit. Synthetic only."""
from datetime import datetime, timedelta

import pytest

from swasthyoid.api.entries import BD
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
