"""M7 Triage Engine (FRD §6 M7; P8).

Deterministic red-flag check, symptom guide question sequencing, and fail-safe routing to
emergency card (999).
INVARIANT: Patient free-text symptoms are never stored in the database (ephemeral session state).

Guides (primary care, 2026-12-22): an approved `triage_guide` rule whose terms appear in the first message gives the
questions and the department; with none, the built-in placeholder guide below. A guide that does not fit its shape stops the
session on the emergency card (fail closed). The session runs for the patient, or for a verifier in an assisted session
(actor). Every emergency response says why: `red_flag`, or `unavailable` when the check itself could not run.
"""
import secrets
from uuid import UUID

from psycopg.rows import dict_row

from swasthyoid.core import audit
from swasthyoid.safety import definitions

MOCK_RED_FLAG = "SYNTH-RED-FLAG"

QUESTIONS = [
    {
        "id": "q1",
        "text": {
            "status": "REVIEWER-PENDING",
            "en": "[REVIEWER-PENDING] Have your symptoms started suddenly or gotten worse rapidly?",
            "bn": "[রিভিউয়ার-অনুমোদন বাকি] আপনার লক্ষণ কি হঠাৎ শুরু হয়েছে বা দ্রুত অবনতি হয়েছে?",
        },
        "options": [
            {"id": "yes", "text": {"status": "approved", "en": "Yes", "bn": "হ্যাঁ"}},
            {"id": "no", "text": {"status": "approved", "en": "No", "bn": "না"}},
        ],
    },
    {
        "id": "q2",
        "text": {
            "status": "REVIEWER-PENDING",
            "en": "[REVIEWER-PENDING] Are you experiencing any dizziness, chest discomfort, or breathing difficulty?",
            "bn": "[রিভিউয়ার-অনুমোদন বাকি] আপনার কি মাথা ঘোরা, বুকে অস্বস্তি বা শ্বাসকষ্ট হচ্ছে?",
        },
        "options": [
            {"id": "yes", "text": {"status": "approved", "en": "Yes", "bn": "হ্যাঁ"}},
            {"id": "no", "text": {"status": "approved", "en": "No", "bn": "না"}},
        ],
    },
]

# REVIEWER-PENDING: which questions ask about warning signs. Only a plain "no" moves past one; anything else is an emergency.
RED_FLAG_QUESTIONS = {"q2"}

SUGGESTION = {
    "department": {
        "status": "REVIEWER-PENDING",
        "en": "[REVIEWER-PENDING] General Medicine / Outpatient Department (OPD)",
        "bn": "[রিভিউয়ার-অনুমোদন বাকি] জেনারেল মেডিসিন / বহির্বিভাগ (ওপিডি)",
    },
    "reason": {
        "status": "REVIEWER-PENDING",
        "en": "[REVIEWER-PENDING] Based on non-emergency reported symptoms. This is department guidance, not a medical diagnosis.",
        "bn": "[রিভিউয়ার-অনুমোদন বাকি] অ-জরুরি লক্ষণের ভিত্তিতে নির্দেশিকা। এটি কোনো রোগ নির্ণয় বা চিকিৎসা নয়।",
    },
}


def fail_safe_emergency(session_id: str | None = None) -> dict:
    """Fail-safe response (FRD M7): rule engine or database failure always routes to 999 emergency card. `reason` tells the
    patient the check could not run, which is not the same as a warning sign found."""
    return _emergency(session_id or "emergency", "unavailable")


def _emergency(session_id, reason):
    return {"session_id": session_id, "state": "emergency", "reason": reason, "question": None, "suggestion": None}


def check_red_flag(conn, text: str) -> bool:
    """Deterministic red-flag evaluation against synthetic markers and approved M6 red_flag rules."""
    if not text or not isinstance(text, str):
        return False
    norm = text.upper()
    if MOCK_RED_FLAG in norm:
        return True
    try:
        cur = conn.cursor(row_factory=dict_row)
        rows = cur.execute(
            "SELECT definition FROM rules WHERE rule_type = 'red_flag' AND status = 'approved'"
        ).fetchall()
        lower_text = text.lower()
        for r in rows:
            definition = r.get("definition") or {}
            terms = definition.get("terms") or []
            if any(isinstance(t, str) and t.lower() in lower_text for t in terms):
                return True
    except Exception:
        # Fail safe: if rules check fails unexpectedly, do not silently pass
        return True
    return False


def _guide_view(row):
    """A rule row as the questions, warning question ids and suggestion the session shows. Raises definitions.Invalid."""
    g = definitions.parse_triage(row["definition"])
    approved = lambda en, bn: {"status": "approved", "en": en, "bn": bn}  # noqa: E731
    questions = [{"id": f"q{i}", "text": approved(q["en"], q["bn"]), "options": QUESTIONS[0]["options"]}
                 for i, q in enumerate(g["questions"], 1)]
    warnings = {f"q{i}" for i, q in enumerate(g["questions"], 1) if q["warning"]}
    suggestion = {"department": approved(g["department"]["en"], g["department"]["bn"]),
                  "reason": approved(row["explanation_en"], row["explanation_bn"])}
    return questions, warnings, suggestion, g["terms"]


DEFAULT_GUIDE = (QUESTIONS, RED_FLAG_QUESTIONS, SUGGESTION)


def _pick_guide(conn, message):
    """(guide rule version id or None, guide) for a first message: the first approved guide, by rule id, with a term in it."""
    text = message.casefold()
    rows = conn.cursor(row_factory=dict_row).execute(
        "SELECT id, definition, explanation_en, explanation_bn FROM rules WHERE rule_type = 'triage_guide' "
        "AND status = 'approved' ORDER BY rule_id").fetchall()
    for row in rows:
        questions, warnings, suggestion, terms = _guide_view(row)  # one that does not fit stops the session (fail closed)
        if any(t in text for t in terms):
            return row["id"], (questions, warnings, suggestion)
    return None, DEFAULT_GUIDE


def _guide(conn, guide_id):
    if guide_id is None:
        return DEFAULT_GUIDE
    row = conn.cursor(row_factory=dict_row).execute(
        "SELECT id, definition, explanation_en, explanation_bn FROM rules WHERE id = %s", [guide_id]).fetchone()
    return _guide_view(row)[:3]


def start_session(conn, patient_id: UUID, message: str, actor_id: UUID | None = None, actor_role: str = "patient") -> dict:
    """Start a new triage session for the patient, run by the patient or a verifier (actor). Never stores message free-text."""
    actor_id = actor_id or patient_id
    session_id = f"t-{secrets.token_hex(4)}"
    is_red = check_red_flag(conn, message)
    guide_id, (questions, _, _) = (None, DEFAULT_GUIDE) if is_red else _pick_guide(conn, message)
    with conn.transaction():
        conn.execute(
            "INSERT INTO triage_sessions (id, patient_id, step_count, status, actor_id, guide_id) VALUES (%s, %s, %s, %s, %s, %s)",
            [session_id, patient_id, 0, "emergency" if is_red else "active", actor_id, guide_id],
        )
        audit.append(conn, actor_id=actor_id, actor_role=actor_role, action="triage.red_flag" if is_red else "triage.start",
                     result="allow", patient_id=patient_id)
    if is_red:
        return _emergency(session_id, "red_flag")
    return {"session_id": session_id, "state": "question", "reason": None, "question": questions[0], "suggestion": None}


def answer_session(conn, session_id: str, patient_id: UUID, answer: str, actor_id: UUID | None = None,
                   actor_role: str = "patient") -> dict:
    """Advance a triage session with an answer, from whoever started it."""
    actor_id = actor_id or patient_id
    with conn.transaction():
        session = conn.cursor(row_factory=dict_row).execute(
            "SELECT id, step_count, status, guide_id FROM triage_sessions WHERE id = %s AND patient_id = %s "
            "AND COALESCE(actor_id, patient_id) = %s FOR UPDATE",
            [session_id, patient_id, actor_id],
        ).fetchone()
        if session is None:
            raise LookupError("triage session not found")
        questions, warnings, suggestion = _guide(conn, session["guide_id"])

        def log(action):
            audit.append(conn, actor_id=actor_id, actor_role=actor_role, action=action, result="allow", patient_id=patient_id)

        step = session["step_count"]
        asked = questions[step]["id"] if step < len(questions) else None
        if (session["status"] == "emergency" or check_red_flag(conn, answer)
                or (asked in warnings and answer.strip().lower() != "no")):
            conn.execute("UPDATE triage_sessions SET status = 'emergency', updated_at = clock_timestamp() WHERE id = %s",
                         [session_id])
            log("triage.red_flag")
            return _emergency(session_id, "red_flag")

        next_step = step + 1
        if next_step >= len(questions):
            conn.execute("UPDATE triage_sessions SET step_count = %s, status = 'completed', updated_at = clock_timestamp() "
                         "WHERE id = %s", [next_step, session_id])
            log("triage.suggestion")
            return {"session_id": session_id, "state": "suggestion", "reason": None, "question": None,
                    "suggestion": suggestion}

        conn.execute("UPDATE triage_sessions SET step_count = %s, updated_at = clock_timestamp() WHERE id = %s",
                     [next_step, session_id])
        log("triage.answer")
        return {"session_id": session_id, "state": "question", "reason": None, "question": questions[next_step],
                "suggestion": None}
