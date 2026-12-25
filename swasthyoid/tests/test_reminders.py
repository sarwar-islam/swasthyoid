"""M8 Reminders engine tests (FRD §6 M8; P8).

Verified prescription events generate proposed reminders, strict state machine for status transitions,
and active-only adherence logging.
"""
from datetime import date, datetime, timedelta
from types import SimpleNamespace
from uuid import uuid4

import psycopg
import pytest

from swasthyoid.core import events_provenance
from swasthyoid.identity import accounts
from swasthyoid.reminders import service


PATIENT_PHONE = "+8801700000001"
PROFILE = {"name": "Synthetic Reminder Patient", "dob": "1990-01-01", "sex": "F"}
FUTURE = (date.today() + timedelta(days=14)).isoformat()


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


def _doc(conn, patient_id):
    d = uuid4()
    conn.execute(
        "INSERT INTO documents (id, patient_id, doc_type, status, uploaded_by) "
        "VALUES (%s, %s, 'prescription', 'verified', %s)",
        [d, patient_id, patient_id],
    )
    return d


def _ev(conn, patient_id, event_type, payload, status="document_verified", day=FUTURE, supersedes=None):
    verified = status == "document_verified"
    return str(events_provenance.append(
        conn,
        patient_id=patient_id,
        event_type=event_type,
        event_date=day,
        date_precision="day",
        actor_id=patient_id,
        actor_role="patient",
        source_type="document" if verified else "patient",
        verification_status=status,
        source_document_id=_doc(conn, patient_id) if verified else None,
        verified_by=patient_id if verified else None,
        verified_at="2026-11-13T00:00:00Z" if verified else None,
        payload=payload,
        supersedes=supersedes,
    )["id"])


def test_generate_proposals_from_verified_events(conn, patient_id):
    _ev(conn, patient_id, "medication", {"name_as_written": "SYNTH-MED-01 500 mg", "strength": None, "dose_instruction": "1+0+1", "duration": "7 days"})
    _ev(conn, patient_id, "follow_up", {"follow_up_date": FUTURE})
    _ev(conn, patient_id, "lab_result", {"test_name": "SYNTH-LAB-01", "result": "5.2", "unit": "mmol/L"})
    _ev(conn, patient_id, "medication", {"name_as_written": "UNVERIFIED-MED"}, status="patient_reported")

    generated = service.generate_proposals(conn, patient_id)
    # a lab_result is a test already done, not an advised one; a patient-reported medicine is not a verified source
    assert {r["kind"]: r["as_written"] for r in generated} == {
        "medicine": "SYNTH-MED-01 500 mg · 1+0+1 · 7 days", "follow_up": FUTURE}
    assert all(r["times"] == [] for r in generated)  # clock times are never made up from "1+0+1" (REVIEWER-PENDING)

    # Second run must be idempotent (no duplicate proposals)
    assert service.generate_proposals(conn, patient_id) == []

    all_reminders = service.list_reminders(conn, patient_id)
    assert len(all_reminders) == 2
    assert all(r["status"] == "proposed" for r in all_reminders)


def test_state_transitions(conn, patient_id):
    _ev(conn, patient_id, "medication", {"name_as_written": "SYNTH-MED-01 500 mg", "dose_instruction": "1+0+1"})
    service.generate_proposals(conn, patient_id)
    rem = service.list_reminders(conn, patient_id)[0]
    actor = SimpleNamespace(id=patient_id, role="patient", device_id=None)

    # proposed -> paused is illegal
    with pytest.raises(service.Conflict) as exc:
        service.update_status(conn, rem["id"], patient_id, "paused", actor)
    assert exc.value.args == ("not_allowed_state",)

    # proposed -> active
    updated = service.update_status(conn, rem["id"], patient_id, "active", actor)
    assert updated["status"] == "active"

    # active -> paused
    updated = service.update_status(conn, rem["id"], patient_id, "paused", actor)
    assert updated["status"] == "paused"

    # paused -> active
    updated = service.update_status(conn, rem["id"], patient_id, "active", actor)
    assert updated["status"] == "active"

    # active -> ended
    updated = service.update_status(conn, rem["id"], patient_id, "ended", actor)
    assert updated["status"] == "ended"

    # ended -> any is illegal
    with pytest.raises(service.Conflict) as exc:
        service.update_status(conn, rem["id"], patient_id, "active", actor)
    assert exc.value.args == ("not_allowed_state",)


def test_adherence_logging_rules(conn, patient_id):
    _ev(conn, patient_id, "medication", {"name_as_written": "SYNTH-MED-01 500 mg", "dose_instruction": "1+0+1"})
    service.generate_proposals(conn, patient_id)
    rem = service.list_reminders(conn, patient_id)[0]
    actor = SimpleNamespace(id=patient_id, role="patient", device_id=None)

    # Cannot log on proposed reminder
    with pytest.raises(service.Conflict) as exc:
        service.log_adherence(conn, rem["id"], patient_id, "taken", "2026-11-18T08:05:00Z", actor)
    assert exc.value.args == ("not_allowed_state",)

    # Activate reminder
    service.update_status(conn, rem["id"], patient_id, "active", actor)

    # Invalid action raises Invalid
    with pytest.raises(service.Invalid) as exc:
        service.log_adherence(conn, rem["id"], patient_id, "doubled", "2026-11-18T08:05:00Z", actor)
    assert exc.value.args == ("invalid_action",)

    # Valid action on active reminder logs adherence
    logged = service.log_adherence(conn, rem["id"], patient_id, "taken", "2026-11-18T08:05:00Z", actor)
    assert len(logged["log"]) == 1
    assert logged["log"][0]["action"] == "taken"


def test_reminder_not_found(conn, patient_id):
    actor = SimpleNamespace(id=patient_id, role="patient", device_id=None)
    with pytest.raises(LookupError):
        service.update_status(conn, "r-nonexistent", patient_id, "active", actor)
    with pytest.raises(LookupError):
        service.log_adherence(conn, "r-nonexistent", patient_id, "taken", "2026-11-18T08:05:00Z", actor)


def _actions(conn):
    return [a for (a,) in conn.execute("SELECT action FROM audit_logs WHERE action LIKE 'reminders.%' ORDER BY seq")]


def test_changes_are_audited_and_the_log_is_append_only(conn, patient_id):
    _ev(conn, patient_id, "medication", {"name_as_written": "SYNTH-MED-01", "dose_instruction": "1+0+1"})
    rid = service.generate_proposals(conn, patient_id)[0]["id"]
    actor = SimpleNamespace(id=patient_id, role="patient", device_id=None)
    service.update_status(conn, rid, patient_id, "active", actor)
    service.log_adherence(conn, rid, patient_id, "taken", "2026-11-18T08:05:00Z", actor)
    assert _actions(conn) == ["reminders.status_change", "reminders.adherence_log"]
    for sql in ("UPDATE reminder_logs SET action = 'skipped'", "DELETE FROM reminder_logs"):
        with pytest.raises(psycopg.Error), conn.transaction():
            conn.execute(sql)


@pytest.mark.parametrize("at", [None, "", "yesterday", "2026-11-18T08:05:00", "2999-01-01T00:00:00Z", 5])
def test_a_log_needs_a_real_past_time(conn, patient_id, at):
    _ev(conn, patient_id, "medication", {"name_as_written": "SYNTH-MED-01", "dose_instruction": "1+0+1"})
    rid = service.generate_proposals(conn, patient_id)[0]["id"]
    actor = SimpleNamespace(id=patient_id, role="patient", device_id=None)
    service.update_status(conn, rid, patient_id, "active", actor)
    with pytest.raises(service.Invalid) as exc:
        service.log_adherence(conn, rid, patient_id, "taken", at, actor)
    assert exc.value.args == ("invalid_time",)


def test_a_dismissed_reminder_is_not_proposed_again(conn, patient_id):
    _ev(conn, patient_id, "medication", {"name_as_written": "SYNTH-MED-01", "dose_instruction": "1+0+1"})
    rid = service.generate_proposals(conn, patient_id)[0]["id"]
    service.update_status(conn, rid, patient_id, "ended", SimpleNamespace(id=patient_id, role="patient", device_id=None))
    assert service.generate_proposals(conn, patient_id) == []


def test_a_past_follow_up_is_never_proposed_and_ends_when_its_day_passes(conn, patient_id, monkeypatch):
    past = (date.today() - timedelta(days=3)).isoformat()
    _ev(conn, patient_id, "follow_up", {"follow_up_date": past}, day=past)
    assert service.generate_proposals(conn, patient_id) == []

    _ev(conn, patient_id, "follow_up", {"follow_up_date": FUTURE})
    service.generate_proposals(conn, patient_id)
    monkeypatch.setattr(service, "_today", lambda: date.today() + timedelta(days=30))
    service.generate_proposals(conn, patient_id)
    assert [r["status"] for r in service.list_reminders(conn, patient_id)] == ["ended"]
    assert _actions(conn) == ["reminders.source_ended"]
    assert conn.execute("SELECT actor_id, reason FROM audit_logs WHERE action = 'reminders.source_ended'").fetchall() == [
        (patient_id, "automatic")]


def test_a_corrected_prescription_ends_the_old_reminder(conn, patient_id):
    old = _ev(conn, patient_id, "medication", {"name_as_written": "SYNTH-MED-01", "dose_instruction": "1+0+1"})
    rid = service.generate_proposals(conn, patient_id)[0]["id"]
    _ev(conn, patient_id, "medication", {"name_as_written": "SYNTH-MED-02", "dose_instruction": "1+0+1"}, supersedes=old)
    # switching on the outdated one is refused even before the list is opened again
    with pytest.raises(service.Conflict):
        service.update_status(conn, rid, patient_id, "active", SimpleNamespace(id=patient_id, role="patient", device_id=None))
    service.generate_proposals(conn, patient_id)
    assert {r["as_written"]: r["status"] for r in service.list_reminders(conn, patient_id)} == {
        "SYNTH-MED-01 · 1+0+1": "ended", "SYNTH-MED-02 · 1+0+1": "proposed"}


def test_no_reminder_from_a_medicine_name_alone(conn, patient_id):
    """R9 (REVIEWER-PENDING): with no written dose, frequency or duration there is no schedule to remind about."""
    _ev(conn, patient_id, "medication", {"name_as_written": "SYNTH-MED-01"})
    _ev(conn, patient_id, "medication", {"name_as_written": "SYNTH-MED-02", "duration": "5 days"})
    assert [r["as_written"] for r in service.generate_proposals(conn, patient_id)] == ["SYNTH-MED-02 · 5 days"]


def test_another_patients_reminder_is_not_found(conn, patient_id):
    _ev(conn, patient_id, "medication", {"name_as_written": "SYNTH-MED-01", "dose_instruction": "1+0+1"})
    rid = service.generate_proposals(conn, patient_id)[0]["id"]
    other = accounts.register_patient(conn, phone="+8801700000002", name="Synthetic Other", dob="1990-01-01", sex="F")["id"]
    assert service.list_reminders(conn, other) == []
    with pytest.raises(LookupError):
        service.update_status(conn, rid, other, "active", SimpleNamespace(id=other, role="patient", device_id=None))


def _due(conn, rid):
    conn.execute("UPDATE reminders SET next_fire_at = next_fire_at - interval '1 day' WHERE id = %s", [rid])


def _notices(conn):
    return [p for (p,) in conn.execute("SELECT payload FROM notifications WHERE template_id = 'REMINDER_PLACEHOLDER' ORDER BY created_at")]


def test_a_time_the_patient_picked_gives_one_notice_when_it_comes(conn, patient_id):
    actor = SimpleNamespace(id=patient_id, role="patient", device_id=None)
    for name in ("SYNTH-MED-01", "SYNTH-MED-02"):
        _ev(conn, patient_id, "medication", {"name_as_written": name, "dose_instruction": "1+0+1"})
    first, second = [r["id"] for r in service.generate_proposals(conn, patient_id)]
    with pytest.raises(service.Conflict):  # nothing runs before the patient switches it on
        service.set_times(conn, first, patient_id, ["08:00"], actor)
    for rid in (first, second):
        service.update_status(conn, rid, patient_id, "active", actor)
        assert service.set_times(conn, rid, patient_id, ["20:30", "20:30"], actor)["times"] == ["20:30"]
    assert service.fire_due(conn) == 0  # not yet
    _due(conn, first), _due(conn, second)
    assert service.fire_due(conn) == 1  # two medicines at one time: one notice, which names neither
    assert _notices(conn) == [{"time": "20:30"}]
    assert service.fire_due(conn) == 0  # waits for tomorrow

    _due(conn, first), _due(conn, second)
    service.update_status(conn, first, patient_id, "paused", actor)
    service.set_times(conn, second, patient_id, [], actor)
    assert service.fire_due(conn) == 0
    assert service.update_status(conn, first, patient_id, "active", actor)["times"] == ["20:30"]
    assert service.fire_due(conn) == 0  # switched on again: the missed one is not sent late


def test_a_corrected_prescription_sends_no_more_notices(conn, patient_id):
    actor = SimpleNamespace(id=patient_id, role="patient", device_id=None)
    old = _ev(conn, patient_id, "medication", {"name_as_written": "SYNTH-MED-01", "dose_instruction": "1+0+1"})
    rid = service.generate_proposals(conn, patient_id)[0]["id"]
    service.update_status(conn, rid, patient_id, "active", actor)
    service.set_times(conn, rid, patient_id, ["08:00"], actor)
    _ev(conn, patient_id, "medication", {"name_as_written": "SYNTH-MED-02", "dose_instruction": "1+0+1"}, supersedes=old)
    _due(conn, rid)
    assert service.fire_due(conn) == 0


@pytest.mark.parametrize("after, expected", [("2026-12-25T07:59:00", "2026-12-25T08:00:00"), ("2026-12-25T08:00:00", "2026-12-25T20:00:00"),
                                             ("2026-12-31T23:30:00", "2027-01-01T08:00:00")])
def test_the_next_time(after, expected):
    at = lambda s: datetime.fromisoformat(s).replace(tzinfo=service.BD)  # noqa: E731
    assert service._next_fire(["08:00", "20:00"], at(after)) == at(expected)
