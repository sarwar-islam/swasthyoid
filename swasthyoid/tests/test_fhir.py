"""The FHIR R4 file: what each entry becomes, what is left out, and that nothing is stated beyond the record. Synthetic only.
No FHIR validator is installed, so the shape checks below are the mandatory elements and code lists of R4 for the resources used."""
import re
from datetime import date, datetime, timezone
from uuid import UUID, uuid4

import pytest

from swasthyoid import fhir
from swasthyoid.tests.test_api_b2 import cast  # noqa: F401
from swasthyoid.tests.test_api_b5 import b5  # noqa: F401
from swasthyoid.tests.test_api_entries import FEELING, SHOT, TOLD, add
from swasthyoid.tests.test_api_m1 import V1, api, people  # noqa: F401

ME = {"id": uuid4(), "health_id": "SID-SYNTH", "name": "SYNTH Patient", "sex": "F", "dob": date(1990, 1, 2)}
# R4: the elements with a minimum of one, and the allowed status codes where there is a status
MUST = {
    "MedicationStatement": ({"status", "medicationCodeableConcept", "subject"}, "active completed entered-in-error intended stopped on-hold unknown not-taken"),
    "AllergyIntolerance": ({"patient", "clinicalStatus"}, None),  # clinicalStatus: the rule for every entry that is not an error
    "Condition": ({"subject"}, None),
    "Observation": ({"status", "code"}, "registered preliminary final amended corrected cancelled entered-in-error unknown"),
    "Immunization": ({"status", "vaccineCode", "patient", "occurrenceDateTime"}, "completed entered-in-error not-done"),
    "Procedure": ({"status", "subject"}, "preparation in-progress not-done on-hold stopped completed entered-in-error unknown"),
    "FamilyMemberHistory": ({"status", "patient", "relationship"}, "partial completed entered-in-error health-unknown"),
}
WHEN = re.compile(r"\d{4}(-\d\d(-\d\d(T\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d))?)?)?")  # a FHIR dateTime, which may be a part of a date


def event(kind, status="document_verified", day="2026-10-02", precision="day", **payload):
    return {"id": uuid4(), "event_type": kind, "event_date": date.fromisoformat(day), "date_precision": precision, "verification_status": status,
            "payload": payload}


def one(e):
    """The one resource an event becomes, checked against R4's own demands."""
    made = fhir.bundle(ME, [e], datetime(2026, 12, 26, tzinfo=timezone.utc))
    assert set(made) == {"resourceType", "type", "timestamp", "entry"}  # total, search and request are not for a collection
    [_, entry] = made["entry"]
    r = entry["resource"]
    need, statuses = MUST[r["resourceType"]]
    assert need <= set(r) and (statuses is None or r["status"] in statuses.split())
    assert entry["fullUrl"] == f"urn:uuid:{r['id']}" == f"urn:uuid:{e['id']}"
    assert (r.get("subject") or r.get("patient")) == {"reference": made["entry"][0]["fullUrl"]}
    assert r["meta"]["tag"][0]["code"] == e["verification_status"]
    for k, v in r.items():
        assert v not in (None, "", [], {}), k  # FHIR allows no empty element
        if k.endswith("DateTime") or k in ("dateAsserted", "recordedDate"):
            assert WHEN.fullmatch(v), (k, v)
    return r


def test_a_medicine_and_an_allergy_are_text_as_written():
    r = one(event("medication", name_as_written="SYNTH-MED", strength="5 mg", dose_instruction="1+0+1", duration="7 days"))
    assert (r["medicationCodeableConcept"], r["dosage"], r["status"]) == ({"text": "SYNTH-MED · 5 mg"}, [{"text": "1+0+1 · 7 days"}], "unknown")
    assert "dosage" not in one(event("medication", name_as_written="SYNTH-MED"))
    r = one(event("allergy", allergy_text="SYNTH-ALLERGEN"))
    assert r["code"] == {"text": "SYNTH-ALLERGEN"} and r["verificationStatus"]["coding"][0]["code"] == "unconfirmed"


@pytest.mark.parametrize("result, unit, value", [
    ("6.2", "mmol/L", {"valueQuantity": {"value": 6.2, "unit": "mmol/L"}}), ("6.2", None, {"valueString": "6.2"}),
    ("< 5", "mg/L", {"valueString": "< 5 · mg/L"}), ("৬.২", "mmol/L", {"valueString": "৬.২ · mmol/L"}), ("Negative", None, {"valueString": "Negative"}),
    (None, None, {})])
def test_a_lab_result_is_a_number_only_when_it_is_written_as_one(result, unit, value):
    r = one(event("lab_result", test_name="SYNTH-TEST", result=result, unit=unit, reference_range="4 - 6"))
    assert {k: v for k, v in r.items() if k.startswith("value")} == value
    assert r["referenceRange"] == [{"text": "4 - 6"}] and "interpretation" not in r


def test_home_readings_carry_their_own_code_and_unit():
    def reading(kind, value, unit, context="home"):
        return one(event("vital_reading", "patient_reported", vital_type=kind, value=value, unit=unit, context=context,
                         measured_at="2026-10-02T02:00:00+00:00"))

    bp = reading("bp", "121/81", "mmHg")
    assert bp["code"]["coding"][0]["code"] == "85354-9" and "valueQuantity" not in bp
    assert [(c["code"]["coding"][0]["code"], c["valueQuantity"]["value"], c["valueQuantity"]["code"]) for c in bp["component"]] == [
        ("8480-6", 121, "mm[Hg]"), ("8462-4", 81, "mm[Hg]")]
    for kind, value, unit, code, ucum in (("pulse", "70", "bpm", "8867-4", "/min"), ("weight", "60.5", "kg", "29463-7", "kg")):
        r = reading(kind, value, unit)
        assert (r["code"]["coding"][0]["code"], r["valueQuantity"]["code"], r["valueQuantity"]["unit"]) == (code, ucum, unit)
        assert r["category"][0]["coding"][0]["code"] == "vital-signs"
    sugar = reading("glucose", "6.2", "mmol/L", "fasting")
    assert "coding" not in sugar["code"] and "category" not in sugar and sugar["note"] == [{"text": "Context: fasting"}]


def test_what_the_patient_told_stays_their_own_word():
    told = {"status": "patient_reported"}
    r = one(event("vaccination", **told, day="2021-08-01", precision="month", name_as_written="SYNTH-VACCINE", dose_label="1", facility_name="SYNTH Clinic"))
    assert (r["occurrenceDateTime"], r["primarySource"], r["protocolApplied"]) == ("2021-08", False, [{"doseNumberString": "1"}])
    r = one(event("symptom", **told, symptom_text="SYNTH dizzy", severity="6/10"))
    assert (r["valueString"], r["component"][0]["valueInteger"]) == ("SYNTH dizzy", 6)
    assert "component" not in one(event("symptom", **told, symptom_text="SYNTH dizzy"))
    kinds = {"allergy": "AllergyIntolerance", "condition": "Condition", "operation": "Procedure", "medicine": "MedicationStatement", "family": "FamilyMemberHistory"}
    for kind, resource in kinds.items():
        for since in ({}, {"since_text": "2015"}):
            r = one(event("own_history", **told, history_kind=kind, history_text="SYNTH-TEXT", **since))
            assert r["resourceType"] == resource and "SYNTH-TEXT" in str(r) and ("2015" in str(r)) == bool(since)


def test_an_entry_that_would_need_a_made_up_fact_is_left_out():
    left_out = [event(k, facility_name="SYNTH Clinic") for k in ("visit", "admission", "discharge", "prescription", "follow_up", "medication", "lab_result")]
    made = fhir.bundle({**ME, "sex": "O", "dob": None}, left_out, datetime(2026, 12, 26, tzinfo=timezone.utc))
    [patient] = [x["resource"] for x in made["entry"]]
    assert patient["gender"] == "unknown" and "birthDate" not in patient


def test_the_patient_gets_their_current_entries_and_nobody_else_does(api, b5):  # noqa: F811
    add(api, b5)
    wrong = add(api, b5, FEELING, "/symptoms").json()["event_id"]
    right = add(api, b5, {**FEELING, "severity": 3, "reason": "typo"}, f"/symptoms/{wrong}/correct").json()["event_id"]
    add(api, b5, TOLD, "/own-history")
    r = api.http.get(f"{V1}/me/export/fhir", headers=b5.patient)
    assert (r.status_code, r.headers["content-type"], r.headers["cache-control"]) == (200, "application/fhir+json", "no-store")
    ids = [e["resource"]["id"] for e in r.json()["entry"]]
    assert ids[0] == str(b5.patient_id) and right in ids and wrong not in ids and len(ids) == 4 and all(UUID(i) for i in ids)
    assert SHOT["name_as_written"] in r.text
    for who in (b5.doctor, b5.verifier, b5.admin, {}):
        assert api.http.get(f"{V1}/me/export/fhir", headers=who).status_code in (401, 403)
    assert api.conn.execute("SELECT count(*) FROM audit_logs WHERE action = 'patient.export' AND reason = 'fhir' AND result = 'allow'").fetchone() == (1,)
