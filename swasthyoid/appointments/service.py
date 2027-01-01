"""Appointments: a doctor's open slots and a patient's request for one, which the doctor approves or declines (owner decision
2026-12-26). No clinical rule here: who should be seen, and how soon, is the doctor's.

Asking for a slot is the patient's own explicit consent (C1, purpose APPOINTMENT) for that doctor to read this one request: name,
Health ID, reason and time. It ends when the slot ends, or at once when either side says no. It never opens the record.
Every caller has passed RBAC; a doctor's read or answer has also passed C1 and C2 (api/appointments.py).
"""
from datetime import datetime, time, timedelta, timezone

import psycopg
from psycopg.rows import dict_row

from swasthyoid import pii
from swasthyoid.core import audit, consent_authz, notification

BD = timezone(timedelta(hours=6))  # Bangladesh keeps one offset all year
CATEGORY = "appointment"
DAYS_AHEAD = 90       # how far ahead a slot may be opened; technical limits, no clinical meaning
MAX_OPEN = 5          # requests one patient may have waiting or approved at a time, so nobody can hold every slot
LIVE = ("requested", "approved")
NOTICES = {"approved": "APPOINTMENT_APPROVED_PLACEHOLDER", "declined": "APPOINTMENT_DECLINED_PLACEHOLDER",
           "cancelled_by_doctor": "APPOINTMENT_CANCELLED_PLACEHOLDER"}


class Refused(Exception):
    """args[0] is the error code: slot_overlap, slot_in_past, slot_end, slot_too_far, slot_taken, slot_not_open, already_booked,
    too_many_open, appointment_closed."""


def _rows(conn, sql, params):
    return conn.cursor(row_factory=dict_row).execute(sql, params).fetchall()


# ---- the doctor's slots

def open_slots(conn, doctor_id, day, start: time, end: time, minutes):
    """Slots of `minutes` from start to end on one day in Bangladesh; those already past are left out. Returns the new ones."""
    first, last, step = datetime.combine(day, start, BD), datetime.combine(day, end, BD), timedelta(minutes=minutes)
    now = datetime.now(BD)
    if last - first < step:
        raise Refused("slot_end")
    if day > now.date() + timedelta(days=DAYS_AHEAD):
        raise Refused("slot_too_far")
    starts = [at for i in range((last - first) // step) if (at := first + i * step) > now]
    if not starts:
        raise Refused("slot_in_past")
    with conn.transaction():
        conn.execute("SELECT 1 FROM users WHERE id = %s FOR UPDATE", [doctor_id])  # two tabs cannot open the same hour twice
        if conn.execute("SELECT 1 FROM appointment_slots WHERE doctor_id = %s AND removed_at IS NULL AND starts_at < %s "
                        "AND ends_at > %s LIMIT 1", [doctor_id, starts[-1] + step, starts[0]]).fetchone():
            raise Refused("slot_overlap")
        conn.cursor().executemany("INSERT INTO appointment_slots (doctor_id, starts_at, ends_at) VALUES (%s, %s, %s)",
                                  [[doctor_id, at, at + step] for at in starts])
    return len(starts)


def slots(conn, doctor_id):
    """The doctor's own slots that have not ended, with whether someone holds each. Says nothing about who."""
    return _rows(conn, """SELECT s.id, s.starts_at, s.ends_at, EXISTS (SELECT 1 FROM appointments a WHERE a.slot_id = s.id
                              AND a.status = ANY(%s)) AS taken
                          FROM appointment_slots s WHERE s.doctor_id = %s AND s.removed_at IS NULL AND s.ends_at > clock_timestamp()
                          ORDER BY s.starts_at""", [list(LIVE), doctor_id])


def remove_slot(conn, doctor_id, slot_id):
    """Take back a free slot. One that someone holds has to be answered or cancelled first."""
    with conn.transaction():
        if conn.execute("SELECT 1 FROM appointment_slots WHERE id = %s AND doctor_id = %s AND removed_at IS NULL FOR UPDATE",
                        [slot_id, doctor_id]).fetchone() is None:
            raise LookupError("slot not found")
        if conn.execute("SELECT 1 FROM appointments WHERE slot_id = %s AND status = ANY(%s)", [slot_id, list(LIVE)]).fetchone():
            raise Refused("slot_taken")
        conn.execute("UPDATE appointment_slots SET removed_at = clock_timestamp() WHERE id = %s", [slot_id])


# ---- the patient

def free_slots(conn):
    """Verified doctors who have a free slot ahead, each with those slots. A doctor who opened none is not listed."""
    doctors = {}
    for r in _rows(conn, """SELECT u.id AS doctor_id, u.name, s.id, s.starts_at, s.ends_at FROM appointment_slots s
                            JOIN users u ON u.id = s.doctor_id AND u.role = 'doctor' AND u.status = 'verified'
                            WHERE s.removed_at IS NULL AND s.starts_at > clock_timestamp() AND NOT EXISTS (
                                SELECT 1 FROM appointments a WHERE a.slot_id = s.id AND a.status = ANY(%s))
                            ORDER BY u.name, u.id, s.starts_at""", [list(LIVE)]):
        doctors.setdefault(r["doctor_id"], {"doctor_id": r["doctor_id"], "name": r["name"], "slots": []})["slots"].append(
            {k: r[k] for k in ("id", "starts_at", "ends_at")})
    return list(doctors.values())


def request(conn, patient_id, slot_id, reason, *, consent_version, policy_version, **context):
    """The patient asks for one free slot. Returns the appointment id."""
    with conn.transaction():
        conn.execute("SELECT 1 FROM patients WHERE id = %s FOR UPDATE", [patient_id])  # the two limits below hold across tabs
        slot = conn.execute("""SELECT s.doctor_id, s.ends_at FROM appointment_slots s JOIN users u ON u.id = s.doctor_id
                               WHERE s.id = %s AND s.removed_at IS NULL AND s.starts_at > clock_timestamp()
                                 AND u.role = 'doctor' AND u.status = 'verified' FOR UPDATE OF s""", [slot_id]).fetchone()
        if slot is None:
            raise Refused("slot_not_open")
        held = [r[0] for r in conn.execute("""SELECT s.doctor_id FROM appointments a JOIN appointment_slots s ON s.id = a.slot_id
                                              WHERE a.patient_id = %s AND a.status = ANY(%s) AND s.ends_at > clock_timestamp()""",
                                           [patient_id, list(LIVE)])]
        if slot[0] in held:  # also keeps one APPOINTMENT consent per pair, so C1 judges the right one
            raise Refused("already_booked")
        if len(held) >= MAX_OPEN:
            raise Refused("too_many_open")
        consent = consent_authz.create(conn, patient_id=patient_id, grantee_id=slot[0], grantee_role="doctor", purpose="APPOINTMENT",
                                       allowed_categories={CATEGORY}, consent_version=consent_version, policy_version=policy_version,
                                       actor_id=patient_id)
        consent_authz.activate(conn, consent["id"], method="in-app", expires_at=slot[1], actor_id=patient_id)
        try:
            with conn.transaction():
                made = conn.execute("INSERT INTO appointments (slot_id, patient_id, consent_id, reason_enc) VALUES (%s, %s, %s, %s) "
                                    "RETURNING id", [slot_id, patient_id, consent["id"], pii.encrypt(reason) if reason else None]).fetchone()[0]
        except psycopg.errors.UniqueViolation:
            raise Refused("slot_taken")
        audit.append(conn, action="appointment.request", result="allow", actor_id=patient_id, actor_role="patient", patient_id=patient_id,
                     resource_type="appointment", resource_id=made, consent_id=consent["id"], purpose="APPOINTMENT", **context)
        return made


_VIEW = """SELECT a.id, a.patient_id, a.consent_id, a.reason_enc, a.status, a.created_at, s.doctor_id, s.starts_at, s.ends_at,
                  s.starts_at <= clock_timestamp() AS started, s.ends_at <= clock_timestamp() AS over, u.name AS doctor_name,
                  u.status = 'verified' AS doctor_active
           FROM appointments a JOIN appointment_slots s ON s.id = a.slot_id JOIN users u ON u.id = s.doctor_id """


def _state(r):
    """What to show: a request nobody answered before its time has lapsed; a suspended doctor sees nobody."""
    if r["status"] in LIVE and not r["over"] and not r["doctor_active"]:
        return "doctor_unavailable"
    return "lapsed" if r["status"] == "requested" and r["started"] else r["status"]


def _view(r):
    return {"id": r["id"], "status": _state(r), "starts_at": r["starts_at"], "ends_at": r["ends_at"],
            "reason": pii.decrypt(r["reason_enc"]) if r["reason_enc"] else None}


def for_patient(conn, patient_id):
    """The patient's own appointments, the latest time first."""
    return [{**_view(r), "doctor_name": r["doctor_name"]}
            for r in _rows(conn, _VIEW + "WHERE a.patient_id = %s ORDER BY s.starts_at DESC, a.created_at DESC LIMIT 100", [patient_id])]


# ---- the doctor's side: `row` first, then C1 and C2 for that row's patient, then `for_doctor`

def rows_for_doctor(conn, doctor_id):
    """Waiting and approved appointments that have not ended: ids only, to be checked one by one before anything is shown."""
    return _rows(conn, _VIEW + "WHERE s.doctor_id = %s AND a.status = ANY(%s) AND s.ends_at > clock_timestamp() ORDER BY s.starts_at",
                 [doctor_id, list(LIVE)])


def get(conn, appointment_id):
    return next(iter(_rows(conn, _VIEW + "WHERE a.id = %s", [appointment_id])), None)


def for_doctor(conn, r):
    name, health_id = conn.execute("SELECT name_enc, health_id FROM patients WHERE id = %s", [r["patient_id"]]).fetchone()
    return {**_view(r), "patient_name": pii.decrypt(name), "health_id": health_id}


# ---- answers

def close(conn, consent_id, status):
    """The patient revoked the consent behind a live appointment (Consent Center): the appointment goes with it."""
    conn.execute("UPDATE appointments SET status = %s, updated_at = clock_timestamp() WHERE consent_id = %s AND status = ANY(%s)",
                 [status, consent_id, list(LIVE)])


def close_all(conn, patient_id):
    """The patient's account is to be deleted: their live appointments go (the consents end with core/consent_authz.end_all_of)."""
    conn.execute("UPDATE appointments SET status = 'cancelled_by_patient', updated_at = clock_timestamp() WHERE patient_id = %s "
                 "AND status = ANY(%s)", [patient_id, list(LIVE)])


def answer(conn, appointment_id, status, *, actor_id, actor_role, **context):
    """Move a live appointment to `status`. The patient is told of what the doctor decided; the doctor sees a cancelled one
    leave the list. A `no` from either side ends the consent at once."""
    with conn.transaction():
        was = conn.execute("SELECT status FROM appointments WHERE id = %s FOR UPDATE", [appointment_id]).fetchone()
        r = get(conn, appointment_id)
        waiting = status in ("approved", "declined")  # both answer a request; only a live one can be cancelled
        if was is None or r["over"] or was[0] not in (("requested",) if waiting else LIVE) or (status == "approved" and r["started"]):
            raise Refused("appointment_closed")
        conn.execute("UPDATE appointments SET status = %s, updated_at = clock_timestamp() WHERE id = %s", [status, appointment_id])
        if status == "cancelled_by_patient":
            consent_authz.revoke(conn, r["consent_id"], actor_id=actor_id)
        elif status != "approved":
            consent_authz.end_session(conn, r["consent_id"], grantee_id=actor_id, purpose="APPOINTMENT")
        if status in NOTICES:
            notification.enqueue(conn, recipient_id=r["patient_id"], template_id=NOTICES[status],
                                 payload={"consent_id": str(r["consent_id"]), "starts_at": r["starts_at"].isoformat()})
        audit.append(conn, action=f"appointment.{status}", result="allow", actor_id=actor_id, actor_role=actor_role,
                     patient_id=r["patient_id"], resource_type="appointment", resource_id=appointment_id, consent_id=r["consent_id"],
                     purpose="APPOINTMENT", **context)
