"""Primary care (2026-12-22): a verifier in an assisted session records vitals they measured and runs the triage guide with
the present patient; triage guides come from approved `triage_guide` rules; a failed check says so.

Synthetic data only, on a fresh database with the real schema (the `prod` fixture). No clinical content: every question,
term and department below is a SYNTH placeholder.
"""
import json
from datetime import date, datetime, timezone
from uuid import uuid4

import pytest
from psycopg.types.json import Jsonb

from swasthyoid.safety import definitions, registry
from swasthyoid.summary import build
from swasthyoid.tests.test_api_b4b import PATIENT_PHONE, open_session, v  # noqa: F401
from swasthyoid.tests.test_extraction_integration import V1, patient, prod  # noqa: F401

GUIDE = {"schema": 1, "terms": ["synth-itch"],
         "questions": [{"en": "SYNTH question one?", "bn": "সিনথেটিক প্রশ্ন এক?", "warning": False},
                       {"en": "SYNTH warning question?", "bn": "সিনথেটিক সতর্ক প্রশ্ন?", "warning": True}],
         "department": {"en": "SYNTH department", "bn": "সিনথেটিক বিভাগ"}}


def reading(value="120/80"):
    return {"id": str(uuid4()), "vital_type": "bp", "value": value, "unit": "mmHg", "context": "resting",
            "measured_at": datetime.now(timezone.utc).isoformat()}


def guide_rule(v, definition, status="approved"):
    rid = uuid4()
    with v.connect() as conn:
        verifier_id, admin_id = (conn.execute("SELECT id FROM users WHERE role = %s", [r]).fetchone()[0]
                                 for r in ("verifier", "admin"))
        conn.execute("INSERT INTO rules (id, rule_id, version, rule_type, definition, explanation_en, explanation_bn, created_by) "
                     "VALUES (%s, %s, 1, 'triage_guide', %s, 'SYNTH reason', 'সিনথেটিক কারণ', %s)",
                     [rid, f"SYNTH-TG-{rid.hex[:6].upper()}", Jsonb(definition), verifier_id])
        if status == "approved":
            conn.execute("UPDATE rules SET status = 'approved', reviewed_by = %s, reviewed_at = now() WHERE id = %s",
                         [admin_id, rid])


# ---- vitals a verifier measured

def test_a_verifier_in_session_records_a_reading_kept_apart_from_the_patients_own(v):
    r = v.http.post(f"{V1}/patients/{v.pid}/vitals", headers=v.verifier, json=reading())
    assert (r.status_code, r.json()["code"]) == (403, "consent_required")  # no session, no reading
    open_session(v)
    r = v.http.post(f"{V1}/patients/{v.pid}/vitals", headers=v.verifier, json=reading())
    assert r.status_code == 201, r.text
    saved = r.json()["reading"]
    assert (saved["source"], saved["verification_status"]) == ("chw_measured", "patient_reported")  # never verified
    own = v.http.post(f"{V1}/vitals", headers=v.patient, json=reading("130/85")).json()["reading"]
    assert own["source"] == "manual_entry"
    assert {(x["value"], x["source"]) for x in v.http.get(f"{V1}/vitals", headers=v.patient).json()} == {
        ("120/80", "chw_measured"), ("130/85", "manual_entry")}
    with v.connect() as conn:
        assert conn.execute("SELECT source_type, actor_role FROM events WHERE event_type = 'vital_reading' "
                            "ORDER BY recorded_at").fetchall() == [("chw_measurement", "verifier"), ("patient_entry", "patient")]
    # the verifier records only: no list, no correction, and the patient's access history shows the step
    assert v.http.get(f"{V1}/vitals", headers=v.verifier).status_code == 403
    assert v.http.post(f"{V1}/vitals/{saved['id']}/correct", headers=v.verifier, json=reading()).status_code == 403
    history = v.http.get(f"{V1}/me/access-history", headers=v.patient).json()
    assert any(h["actor_role"] == "verifier" and h["purpose"] == "ASSISTED_CAPTURE" and h["result"] == "allow" for h in history)


def test_the_summary_line_says_who_measured_a_reading():
    def event(source):
        return {"id": uuid4(), "event_type": "vital_reading", "verification_status": "patient_reported",
                "event_date": date(2026, 12, 22), "date_precision": "day", "recorded_at": datetime.now(timezone.utc), "actor_role": "verifier",
                "verified_by": None, "patient_id": uuid4(),
                "payload": {"value": "120/80", "unit": "mmHg", "context": "resting", "source": source}}
    lines = build.patient_reported([event("chw_measured"), event("manual_entry")])
    assert sorted(x["source"] for x in lines) == ["chw_measured", "manual_entry"]
    assert all(x["text"].startswith("120/80") for x in lines)  # the line itself is unchanged


# ---- triage with the present patient

def test_a_verifier_runs_triage_for_the_present_patient_and_only_they_continue_it(v):
    r = v.http.post(f"{V1}/patients/{v.pid}/triage/sessions", headers=v.verifier, json={"message": "cough"})
    assert r.status_code == 403  # no session
    open_session(v)
    r = v.http.post(f"{V1}/patients/{v.pid}/triage/sessions", headers=v.verifier, json={"message": "cough"})
    assert r.status_code == 201, r.text
    sid = r.json()["session_id"]
    assert r.json()["state"] == "question"
    # the patient's own app cannot continue a session the verifier runs
    assert v.http.post(f"{V1}/triage/sessions/{sid}/answer", headers=v.patient, json={"answer": "no"}).status_code == 404
    r = v.http.post(f"{V1}/patients/{v.pid}/triage/sessions/{sid}/answer", headers=v.verifier, json={"answer": "no"})
    assert r.json()["question"]["id"] == "q2"
    r = v.http.post(f"{V1}/patients/{v.pid}/triage/sessions/{sid}/answer", headers=v.verifier, json={"answer": "yes"})
    assert (r.json()["state"], r.json()["reason"]) == ("emergency", "red_flag")
    with v.connect() as conn:
        rows = conn.execute("SELECT actor_role, action FROM audit_logs WHERE action LIKE 'triage.%%' ORDER BY id").fetchall()
        stored = json.dumps([list(x) for x in conn.execute("SELECT * FROM triage_sessions").fetchall()], default=str)
    assert {role for role, _ in rows} == {"verifier"} and ("verifier", "triage.red_flag") in rows
    assert "cough" not in stored  # still no free text


# ---- guides from approved triage_guide rules

def test_an_approved_guide_gives_its_questions_and_department(v):
    guide_rule(v, {**GUIDE, "department": {"en": "SYNTH draft department", "bn": "সিনথেটিক খসড়া"}}, status="draft")
    guide_rule(v, GUIDE)
    s = v.http.post(f"{V1}/triage/sessions", headers=v.patient, json={"message": "Bad SYNTH-ITCH today"}).json()
    assert s["question"]["text"] == {"status": "approved", "en": "SYNTH question one?", "bn": "সিনথেটিক প্রশ্ন এক?"}
    answer = lambda a: v.http.post(f"{V1}/triage/sessions/{s['session_id']}/answer", headers=v.patient,  # noqa: E731
                                   json={"answer": a}).json()
    assert answer("yes")["question"]["id"] == "q2"  # not a warning question: any answer moves on
    done = answer("no")
    assert done["suggestion"]["department"]["en"] == "SYNTH department"
    assert done["suggestion"]["reason"] == {"status": "approved", "en": "SYNTH reason", "bn": "সিনথেটিক কারণ"}
    # a message without the guide's terms keeps the built-in placeholder guide
    other = v.http.post(f"{V1}/triage/sessions", headers=v.patient, json={"message": "headache"}).json()
    assert other["question"]["text"]["status"] == "REVIEWER-PENDING"


def test_a_guide_that_does_not_fit_stops_on_the_emergency_card_and_says_the_check_did_not_run(v):
    guide_rule(v, {**GUIDE, "questions": []})  # approved by hand past the registry's check: a damaged definition
    r = v.http.post(f"{V1}/triage/sessions", headers=v.patient, json={"message": "headache"})
    assert (r.status_code, r.json()["state"], r.json()["reason"]) == (201, "emergency", "unavailable")


def test_the_registry_takes_only_guides_that_fit_the_shape():
    assert definitions.parse_triage(GUIDE)["terms"] == ["synth-itch"]
    for bad in ({**GUIDE, "terms": []}, {**GUIDE, "questions": [{"en": "x", "bn": "y"}]}, {**GUIDE, "extra": 1},
                {**GUIDE, "department": {"en": " "}}, {**GUIDE, "schema": True}):
        with pytest.raises(definitions.Invalid):
            definitions.parse_triage(bad)
    with pytest.raises(registry.Invalid, match="invalid_rule_definition"):
        registry._check({"rule_type": "triage_guide", "definition": {**GUIDE, "terms": []},
                         "explanation": {"en": "SYNTH", "bn": "সিনথেটিক"}})
    assert registry._check({"rule_type": "triage_guide", "definition": GUIDE,
                            "explanation": {"en": "SYNTH", "bn": "সিনথেটিক"}})[0] == "triage_guide"
