"""First-aid cards (6.3): written by one clinician with a source, approved by another, read by patients, withdrawn at once. Every text is SYNTH."""
import psycopg
import pytest

from swasthyoid.tests.test_api_b2 import cast  # noqa: F401
from swasthyoid.tests.test_api_b5 import b5, draft  # noqa: F401
from swasthyoid.tests.test_api_m1 import V1, api, people  # noqa: F401

SOURCE = {"name": "SYNTH source", "date": "2026-01-02", "url": "https://example.org/synthetic"}
CARD = {"rule_type": "first_aid", "severity": None, "explanation": {"en": "SYNTH when to use", "bn": "সিনথেটিক কখন"},
        "definition": {"schema": 1, "title": {"en": "SYNTH card", "bn": "সিনথেটিক কার্ড"}, "steps": [{"en": "SYNTH step", "bn": "সিনথেটিক ধাপ"}], "source": SOURCE}}


def but(**changed):
    return {**CARD, "definition": {**CARD["definition"], **changed}}


def do(api, headers, rule, verb, **body):  # noqa: F811
    return api.http.post(f"{V1}/rules/{rule['id']}/{verb}", headers=headers, json=body)


def cards(api, b5):  # noqa: F811
    return api.http.get(f"{V1}/first-aid", headers=b5.patient).json()


def test_patients_read_a_card_only_while_it_is_approved(api, b5):  # noqa: F811
    assert cards(api, b5) == []  # nothing is seeded
    v1 = draft(api, b5.reviewer, CARD).json()
    assert cards(api, b5) == []
    assert do(api, b5.reviewer, v1, "approve").json()["code"] == "four_eyes" and cards(api, b5) == []
    assert do(api, b5.reviewer2, v1, "approve").status_code == 200
    [card] = cards(api, b5)
    assert (card["id"], card["version"], card["about"], card["source"]) == (v1["rule_id"], 1, CARD["explanation"], SOURCE)
    assert card["title"] == CARD["definition"]["title"] and card["steps"] == CARD["definition"]["steps"] and card["approved_at"]

    v2 = draft(api, b5.reviewer2, {**but(title={"en": "SYNTH new", "bn": "সিনথেটিক নতুন"}), "rule_id": v1["rule_id"]}).json()
    assert [c["version"] for c in cards(api, b5)] == [1]  # the old one stays until the new one is approved
    do(api, b5.reviewer, v2, "approve")
    assert [c["version"] for c in cards(api, b5)] == [2]

    assert do(api, b5.reviewer, v2, "withdraw", reason=" ").json()["code"] == "reason_required"
    gone = do(api, b5.reviewer, v2, "withdraw", reason="SYNTH out of date").json()
    assert (gone["status"], gone["reason"], gone["withdrawn_by_name"]) == ("withdrawn", "SYNTH out of date", "Synthetic clinical_reviewer")
    assert gone["withdrawn_at"] and gone["reviewed_by_name"] == "Synthetic clinical_reviewer" and cards(api, b5) == []
    assert do(api, b5.reviewer, v2, "withdraw", reason="again").json()["code"] == "not_published"
    history = {r["version"]: r["status"] for r in api.http.get(f"{V1}/rules?type=first_aid", headers=b5.reviewer).json()}
    assert history == {1: "superseded", 2: "withdrawn"}
    assert draft(api, b5.reviewer, {**CARD, "rule_id": v1["rule_id"]}).json()["version"] == 3  # it can be written anew
    log = api.conn.execute("SELECT action, reason FROM audit_logs WHERE action LIKE 'rule.%%' AND result = 'allow' ORDER BY seq").fetchall()
    assert ("rule.withdraw", "reason_given") in log and not any("SYNTH" in (reason or "") for _, reason in log)


@pytest.mark.parametrize("body", [
    but(steps=[]), but(steps=[{"en": "only English"}]), but(steps=[{"en": "x", "bn": " "}]), but(title={"en": "x", "bn": ""}), but(more=1), but(schema=2),
    but(source=None), but(source={**SOURCE, "name": ""}), but(source={**SOURCE, "date": "2026-13-01"}), but(source={**SOURCE, "date": "last year"}),
    but(source={**SOURCE, "url": "javascript:alert(1)"}), but(source={**SOURCE, "url": "http://example.org"}), but(source={"name": "SYNTH", "date": "2026-01-01"})])
def test_a_card_without_both_languages_or_its_source_is_refused(api, b5, body):  # noqa: F811
    r = draft(api, b5.reviewer, body)
    assert (r.status_code, r.json()["code"]) == (422, "invalid_content")


def test_a_safety_rule_cannot_be_withdrawn(api, b5):  # noqa: F811
    rule = draft(api, b5.reviewer).json()  # an interaction rule
    do(api, b5.reviewer2, rule, "approve")
    assert do(api, b5.reviewer, rule, "withdraw", reason="SYNTH").json()["code"] == "not_published"
    with pytest.raises(psycopg.Error, match="illegal rule transition"):
        api.conn.execute("UPDATE rules SET status = 'withdrawn', withdrawn_by = created_by WHERE id = %s", [rule["id"]])
