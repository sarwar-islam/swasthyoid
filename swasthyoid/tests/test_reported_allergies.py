"""3.1: allergies the patient told of, against the medicines on their papers. Synthetic names only; never mixed with M6's own alerts."""
import pytest

from swasthyoid.capture import drugmatch
from swasthyoid.safety import checks, engine, reported
from swasthyoid.tests.test_api_b2 import cast  # noqa: F401
from swasthyoid.tests.test_api_b4a import b, prod  # noqa: F401
from swasthyoid.tests.test_api_b5 import b5  # noqa: F401
from swasthyoid.tests.test_api_b6 import approved, consent
from swasthyoid.tests.test_api_m1 import V1, api, people  # noqa: F401
from swasthyoid.tests.test_api_p3_m6 import ALLERGY, CATALOG, rx

BN = {"id": "r1", "rule_type": "allergy", "severity": "major", "definition": {
    "schema": 1, "allergen_terms": ["সিন্থ-আলফা", "SYNTH-FAMILY"], "ingredients": ["synthgen-alpha"]}}  # a reviewer's approved spelling
MEDICINES = [("m-a", "SYNTHBRAND-A 500 mg"), ("m-b", "Tab. synthgen-beta"), ("m-x", "SYNTH-NOT-KNOWN")]


def result(text, medicines=MEDICINES, rules=(BN,), catalog=CATALOG):
    got = reported.evaluate(engine.load_rules(rules), medicines, [("e", text)], catalog)
    one = got["allergies"]["e"]
    return one["status"], one["medicines"], one["partly"], got["unchecked_medicines"]


@pytest.mark.parametrize("text, want", [
    ("synthgen-alpha", ("match", ["m-a"], False)),                    # the ingredient, against a brand on the paper
    ("SynthBrand-A", ("match", ["m-a"], False)),                      # the brand, against the same brand
    ("SYNTHBRAND-B", ("match", ["m-b"], False)),                      # the brand, against the ingredient on the paper
    ("সিন্থ-আলফা", ("match", ["m-a"], False)),                        # a Bangla spelling the reviewer approved
    ("সিন্থজেন আলফা", ("not_checked", [], False)),                     # one nobody approved: said, never guessed
    ("synthgen-alfa", ("not_checked", [], False)),                    # misspelt: no "close enough"
    ("SYNTHBRAND-A, synthgen-beta", ("match", ["m-a", "m-b"], False)),
    ("SYNTHBRAND-A ও SYNTHBRAND-B", ("match", ["m-a", "m-b"], False)),
    ("SYNTHBRAND-A, চিংড়ি", ("match", ["m-a"], True)),                 # one known, one not: both are said
    ("SYNTHBRAND-A shrimp", ("match", ["m-a"], True)),
    ("", ("not_checked", [], False)), ("...", ("not_checked", [], False)),
])
def test_only_known_names_match_and_the_rest_is_said_not_to_be_checked(text, want):
    assert result(text) == (*want, ["m-x"])  # a medicine that is not known is named every time


def test_a_known_allergy_with_no_such_medicine_is_no_match_and_no_catalog_is_never_one():
    assert result("synthgen-alpha", [("m-b", "SYNTHBRAND-B")]) == ("no_match", [], False, [])
    assert result("synthgen-alpha", [("m-b", "SYNTHBRAND-B")], catalog=None) == ("not_checked", [], False, ["m-b"])
    assert result("SYNTH-FAMILY", rules=()) == ("not_checked", [], False, ["m-x"])  # the rule is not approved
    both = drugmatch.Catalog("t", "SYNTHETIC", [{"id": "1", "generic": "synthgen-alpha", "brands": ["SAME"]},
                                                {"id": "2", "generic": "synthgen-beta", "brands": ["SAME"]}])
    assert result("SAME", [("m", "synthgen-alpha")], catalog=both)[0] == "not_checked"  # one name, two ingredients: not picked


def told(api, b5, text, path="/own-history", **more):  # noqa: F811
    r = api.http.post(f"{V1}{path}", headers=b5.patient, json={"history_kind": "allergy", "history_text": text, **more})
    assert r.status_code == 201, r.text
    return r.json()["event_id"]


def read(api, b5, who=None, status=200):  # noqa: F811
    r = api.http.get(f"{V1}/patients/{b5.patient_id}/reported-allergies", headers=who or b5.patient)
    assert r.status_code == status, r.text
    return r.json()


def notices(api, b5):  # noqa: F811
    return [n["kind"] for n in api.http.get(f"{V1}/notifications", headers=b5.patient).json()].count("reported_allergy")


def test_the_patient_and_the_doctor_see_a_match_and_it_never_becomes_a_verified_alert(api, b5):  # noqa: F811
    _, (medicine, _) = rx(api, b5, "SYNTHBRAND-A 500 mg", "SYNTH-NOT-KNOWN")
    assert read(api, b5)["allergies"] == []
    eid = told(api, b5, "synthgen-alpha")
    waiting = read(api, b5)
    assert waiting["checking"] and [a["status"] for a in waiting["allergies"]] == ["not_checked"] and notices(api, b5) == 0

    assert reported.run_due(api.conn, CATALOG) == 1
    got = read(api, b5)
    assert (got["verified"], got["checking"]) == (False, False)
    assert got["allergies"] == [{"event_id": eid, "text": "synthgen-alpha", "since_text": None, "status": "match", "partly": False,
                                 "medicines": [{"event_id": medicine, "name_as_written": "SYNTHBRAND-A 500 mg"}]}]
    assert [m["name_as_written"] for m in got["unchecked_medicines"]] == ["SYNTH-NOT-KNOWN"]
    assert notices(api, b5) == 1
    reported.mark_due(api.conn, b5.patient_id)
    reported.run_due(api.conn, CATALOG)
    assert notices(api, b5) == 1  # the same match is told once

    checks.run_due(api.conn, CATALOG)
    assert api.conn.execute("SELECT count(*) FROM safety_alerts").fetchone() == (0,)  # apart from the verified ones
    stored = str(api.conn.execute("SELECT result FROM reported_allergy_checks").fetchone())
    assert "synthgen" not in stored.lower()  # ids and codes only

    read(api, b5, b5.doctor, 403)
    consent(api, b5, ("safety",))
    seen = read(api, b5, b5.doctor)
    assert seen["allergies"][0]["status"] == "match" and seen["allergies"][0]["text"] is None  # the words are timeline data
    assert seen["allergies"][0]["medicines"][0]["name_as_written"] is None
    consent(api, b5, ("timeline", "safety"))
    assert read(api, b5, b5.doctor)["allergies"][0]["text"] == "synthgen-alpha"
    for who in (b5.verifier, b5.reviewer, b5.admin):
        read(api, b5, who, 403)


def test_a_new_paper_a_correction_and_a_new_rule_are_checked_again(api, b5):  # noqa: F811
    eid = told(api, b5, "SYNTH-ALLERGEN")
    reported.run_due(api.conn, CATALOG)
    assert read(api, b5)["allergies"][0]["status"] == "not_checked"
    rx(api, b5, "SYNTHBRAND-A")
    assert read(api, b5)["checking"]
    reported.run_due(api.conn, CATALOG)
    assert read(api, b5)["allergies"][0]["status"] == "not_checked"
    approved(api, b5, ALLERGY)  # now SYNTH-ALLERGEN is an approved name
    assert read(api, b5)["checking"]
    reported.run_due(api.conn, CATALOG)
    assert read(api, b5)["allergies"][0]["status"] == "match" and notices(api, b5) == 1
    told(api, b5, "synthgen-beta", f"/own-history/{eid}/correct", reason="SYNTH typing mistake")
    again = read(api, b5)
    assert again["checking"] and [a["status"] for a in again["allergies"]] == ["not_checked"]  # the old answer is not shown for the new words
    reported.run_due(api.conn, CATALOG)
    assert read(api, b5)["allergies"][0]["status"] == "no_match"


def test_no_catalog_or_a_failure_is_shown_as_not_checked_and_tried_again(api, b5, monkeypatch):  # noqa: F811
    rx(api, b5, "SYNTHBRAND-A")
    told(api, b5, "synthgen-alpha")
    monkeypatch.setattr(reported, "evaluate", lambda *_: 1 / 0)
    reported.run_due(api.conn, CATALOG)
    assert read(api, b5)["checking"] and read(api, b5)["allergies"][0]["status"] == "not_checked"
    monkeypatch.undo()
    api.conn.execute("UPDATE reported_allergy_checks SET next_attempt_at = clock_timestamp()")
    reported.run_due(api.conn, None)
    got = read(api, b5)
    assert (got["reason"], got["allergies"][0]["status"]) == ("catalog_unavailable", "not_checked")
    assert [m["name_as_written"] for m in got["unchecked_medicines"]] == ["SYNTHBRAND-A"]
    reported.start(api.conn, CATALOG)  # the catalog is there at the next start
    reported.run_due(api.conn, CATALOG)
    assert read(api, b5)["allergies"][0]["status"] == "match"


def test_the_emergency_card_keeps_them_apart_and_only_when_the_patient_chose(api, b5, monkeypatch):  # noqa: F811
    from swasthyoid.emergency import profile
    monkeypatch.setenv("EMERGENCY_ACCESS_ENABLED", "1")
    told(api, b5, "synthgen-alpha")
    save = lambda *fields: api.http.put(f"{V1}/me/emergency-profile", headers=b5.patient, json={"enabled": True, "fields": list(fields)})  # noqa: E731
    assert save("allergies").status_code == 200
    assert profile.card(api.conn, b5.patient_id) == {"allergies": []}
    assert save("allergies", "reported_allergies").status_code == 200
    assert profile.card(api.conn, b5.patient_id) == {"allergies": [], "reported_allergies": ["synthgen-alpha"]}
