"""M7 Triage Engine (FRD §6 M7; P8).

Deterministic red-flag check, symptom guide question sequencing, and fail-safe routing to
emergency card (999).
INVARIANT: Patient free-text symptoms are never stored in the database (ephemeral session state).
"""
import secrets
from uuid import UUID

from psycopg.rows import dict_row

from swasthyoid.core import audit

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
    """Fail-safe response (FRD M7): rule engine or database failure always routes to 999 emergency card."""
    return {
        "session_id": session_id or "emergency",
        "state": "emergency",
        "question": None,
        "suggestion": None,
    }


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


def start_session(conn, patient_id: UUID, message: str) -> dict:
    """Start a new triage session. Never stores message free-text."""
    session_id = f"t-{secrets.token_hex(4)}"
    is_red = check_red_flag(conn, message)
    with conn.transaction():
        if is_red:
            conn.execute(
                "INSERT INTO triage_sessions (id, patient_id, step_count, status) VALUES (%s, %s, %s, %s)",
                [session_id, patient_id, 0, "emergency"],
            )
            audit.append(
                conn,
                actor_id=patient_id,
                actor_role="patient",
                action="triage.red_flag",
                result="allow",
                patient_id=patient_id,
            )
            return {
                "session_id": session_id,
                "state": "emergency",
                "question": None,
                "suggestion": None,
            }

        conn.execute(
            "INSERT INTO triage_sessions (id, patient_id, step_count, status) VALUES (%s, %s, %s, %s)",
            [session_id, patient_id, 0, "active"],
        )
        audit.append(
            conn,
            actor_id=patient_id,
            actor_role="patient",
            action="triage.start",
            result="allow",
            patient_id=patient_id,
        )
        return {
            "session_id": session_id,
            "state": "question",
            "question": QUESTIONS[0],
            "suggestion": None,
        }


def answer_session(conn, session_id: str, patient_id: UUID, answer: str) -> dict:
    """Advance a triage session with the patient's answer."""
    with conn.transaction():
        cur = conn.cursor(row_factory=dict_row)
        session = cur.execute(
            "SELECT id, step_count, status FROM triage_sessions WHERE id = %s AND patient_id = %s FOR UPDATE",
            [session_id, patient_id],
        ).fetchone()
        if session is None:
            raise LookupError("triage session not found")

        step = session["step_count"]
        asked = QUESTIONS[step]["id"] if step < len(QUESTIONS) else None
        if (session["status"] == "emergency" or check_red_flag(conn, answer)
                or (asked in RED_FLAG_QUESTIONS and answer.strip().lower() != "no")):
            conn.execute(
                "UPDATE triage_sessions SET status = 'emergency', updated_at = clock_timestamp() WHERE id = %s",
                [session_id],
            )
            audit.append(
                conn,
                actor_id=patient_id,
                actor_role="patient",
                action="triage.red_flag",
                result="allow",
                patient_id=patient_id,
            )
            return {
                "session_id": session_id,
                "state": "emergency",
                "question": None,
                "suggestion": None,
            }

        next_step = step + 1
        if next_step >= len(QUESTIONS):
            conn.execute(
                "UPDATE triage_sessions SET step_count = %s, status = 'completed', updated_at = clock_timestamp() WHERE id = %s",
                [next_step, session_id],
            )
            audit.append(
                conn,
                actor_id=patient_id,
                actor_role="patient",
                action="triage.suggestion",
                result="allow",
                patient_id=patient_id,
            )
            return {
                "session_id": session_id,
                "state": "suggestion",
                "question": None,
                "suggestion": SUGGESTION,
            }

        conn.execute(
            "UPDATE triage_sessions SET step_count = %s, updated_at = clock_timestamp() WHERE id = %s",
            [next_step, session_id],
        )
        audit.append(
            conn,
            actor_id=patient_id,
            actor_role="patient",
            action="triage.answer",
            result="allow",
            patient_id=patient_id,
        )
        return {
            "session_id": session_id,
            "state": "question",
            "question": QUESTIONS[next_step],
            "suggestion": None,
        }
