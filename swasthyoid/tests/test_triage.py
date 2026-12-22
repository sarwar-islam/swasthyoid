"""M7 Triage engine tests (FRD §6 M7; P8).

Deterministic red-flag matching, multi-step symptom guide questions, department routing,
and ephemeral session privacy (no free-text symptoms stored).
"""
import pytest

from swasthyoid.identity import accounts
from swasthyoid.triage import engine


PATIENT_PHONE = "+8801700000001"
PROFILE = {"name": "Synthetic Patient", "dob": "1990-01-01", "sex": "F"}


@pytest.fixture
def patient_id(conn):
    p = accounts.register_patient(
        conn,
        phone=PATIENT_PHONE,
        name=PROFILE["name"],
        dob=PROFILE["dob"],
        sex=PROFILE["sex"],
    )
    return p["id"]


def test_check_red_flag_synthetic(conn):
    assert engine.check_red_flag(conn, "Patient with SYNTH-RED-FLAG reported") is True
    assert engine.check_red_flag(conn, "synth-red-flag in lower case") is True
    assert engine.check_red_flag(conn, "Mild cough and fever") is False


def test_start_session_red_flag(conn, patient_id):
    res = engine.start_session(conn, patient_id, "Sudden collapse SYNTH-RED-FLAG")
    assert res["state"] == "emergency"
    assert res["question"] is None
    assert res["suggestion"] is None
    assert res["session_id"].startswith("t-")


def test_start_session_normal(conn, patient_id):
    res = engine.start_session(conn, patient_id, "I have had a mild headache for 2 days")
    assert res["state"] == "question"
    assert res["suggestion"] is None
    assert res["question"]["id"] == "q1"
    assert "text" in res["question"]
    assert len(res["question"]["options"]) == 2
    assert {o["id"] for o in res["question"]["options"]} == {"yes", "no"}


def test_triage_session_ephemeral_privacy(conn, patient_id):
    """Invariant: no column in triage_sessions may store free text symptoms."""
    cols = [r[0] for r in conn.execute(
        "SELECT column_name FROM information_schema.columns WHERE table_name = 'triage_sessions'"
    ).fetchall()]
    # actor_id and guide_id are uuids (who runs it, which approved guide), never text
    assert set(cols) == {"id", "patient_id", "step_count", "status", "created_at", "updated_at", "actor_id", "guide_id"}
    assert "message" not in cols
    assert "symptom" not in cols
    assert "free_text" not in cols


def test_answer_session_flow_to_suggestion(conn, patient_id):
    init = engine.start_session(conn, patient_id, "Mild stomach pain")
    sid = init["session_id"]
    assert init["state"] == "question"
    assert init["question"]["id"] == "q1"

    # Step 1: answer q1
    step1 = engine.answer_session(conn, sid, patient_id, "no")
    assert step1["state"] == "question"
    assert step1["question"]["id"] == "q2"

    # Step 2: answer q2
    step2 = engine.answer_session(conn, sid, patient_id, "no")
    assert step2["state"] == "suggestion"
    assert step2["question"] is None
    assert step2["suggestion"] is not None
    assert "department" in step2["suggestion"]
    assert "reason" in step2["suggestion"]
    assert step2["suggestion"]["department"]["status"] in ("approved", "REVIEWER-PENDING")


def test_answer_session_red_flag_escalation(conn, patient_id):
    init = engine.start_session(conn, patient_id, "Mild fever")
    sid = init["session_id"]
    step1 = engine.answer_session(conn, sid, patient_id, "yes SYNTH-RED-FLAG")
    assert step1["state"] == "emergency"
    assert step1["question"] is None
    assert step1["suggestion"] is None


@pytest.mark.parametrize("answer", ["yes", "YES ", "হ্যাঁ", "", "not sure"])
def test_red_flag_question_goes_to_emergency_unless_no(conn, patient_id, answer):
    """Fail closed: q2 asks about warning symptoms, so only a plain "no" continues to a department."""
    sid = engine.start_session(conn, patient_id, "Mild fever")["session_id"]
    assert engine.answer_session(conn, sid, patient_id, "no")["question"]["id"] == "q2"
    res = engine.answer_session(conn, sid, patient_id, answer)
    assert (res["state"], res["question"], res["suggestion"]) == ("emergency", None, None)


@pytest.mark.parametrize("flagged_at", ["start", "answer"])
def test_emergency_ends_the_session(conn, patient_id, flagged_at):
    """A later "no" never turns an emergency back into questions or a department."""
    sid = engine.start_session(conn, patient_id, "SYNTH-RED-FLAG" if flagged_at == "start" else "Mild fever")["session_id"]
    if flagged_at == "answer":
        engine.answer_session(conn, sid, patient_id, "SYNTH-RED-FLAG")
    for _ in range(3):
        assert engine.answer_session(conn, sid, patient_id, "no")["state"] == "emergency"


def test_answer_session_not_found(conn, patient_id):
    with pytest.raises(LookupError):
        engine.answer_session(conn, "t-nonexistent", patient_id, "yes")


def test_fail_safe_emergency():
    res = engine.fail_safe_emergency("t-error")
    assert res == {"session_id": "t-error", "state": "emergency", "reason": "unavailable", "question": None,
                   "suggestion": None}
