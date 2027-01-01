"""Appointments: slots, a request, the doctor's answer, and that a booking never opens the record. Synthetic people only."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, time, timedelta

import pytest

from swasthyoid.appointments import service
from swasthyoid.appointments.service import BD
from swasthyoid.identity import accounts
from swasthyoid.tests.test_api_b2 import cast  # noqa: F401
from swasthyoid.tests.test_api_b3 import inbox
from swasthyoid.tests.test_api_b5 import b5  # noqa: F401
from swasthyoid.tests.test_api_m1 import PROFILE, V1, api, login, people  # noqa: F401

DAY = (datetime.now(BD) + timedelta(days=2)).date().isoformat()
HOUR = {"date": DAY, "start": "10:00", "end": "11:00", "minutes": 20}


def call(api, method, path, who, body=None, code=None):  # noqa: F811
    r = api.http.request(method, f"{V1}/appointments{path}", headers=who, json=body)
    if code is not None:
        assert (r.status_code, r.json()["code"]) == code, r.text
        return None
    assert r.status_code < 300, r.text
    return r.json() if r.content else None


def free(api, who):  # noqa: F811
    return [s["id"] for d in call(api, "GET", "/doctors", who) for s in d["slots"]]


@pytest.fixture
def booked(api, b5):  # noqa: F811
    """The doctor's three slots and the patient's request for the first; (appointment id, slot ids)."""
    assert call(api, "POST", "/slots", b5.doctor, HOUR) == {"opened": 3}
    slots = free(api, b5.patient)
    made = call(api, "POST", "", b5.patient, {"slot_id": slots[0], "reason": "SYNTH cough for a week"})
    assert made["status"] == "requested" and "reason" not in made
    return made["id"], slots


def test_a_doctor_approves_a_request_and_the_patient_is_told(api, b5, booked):  # noqa: F811
    aid, slots = booked
    assert free(api, b5.patient) == slots[1:]  # a waiting request already holds the slot
    [seen] = call(api, "GET", "", b5.doctor)
    assert (seen["patient_name"], seen["reason"], seen["status"]) == (PROFILE["name"], "SYNTH cough for a week", "requested")
    assert datetime.fromisoformat(seen["starts_at"]) == datetime.fromisoformat(f"{DAY}T10:00:00+06:00")
    assert call(api, "POST", f"/{aid}/approve", b5.doctor)["status"] == "approved"
    [mine] = call(api, "GET", "", b5.patient)
    assert (mine["status"], mine["doctor_name"]) == ("approved", "Synthetic Doctor")
    note = inbox(api, b5.patient)[0]
    assert (note["kind"], note["actor_name"], note["starts_at"][:10]) == ("appointment_approved", "Synthetic Doctor", DAY)
    call(api, "POST", f"/{aid}/approve", b5.doctor, code=(409, "appointment_closed"))
    call(api, "POST", f"/{aid}/decline", b5.doctor, code=(409, "appointment_closed"))


def test_a_booking_never_opens_the_record_and_every_look_is_audited(api, b5, booked):  # noqa: F811
    aid, _ = booked
    call(api, "POST", f"/{aid}/approve", b5.doctor)
    for part in ("timeline", "summary", "documents"):
        assert api.http.get(f"{V1}/patients/{b5.patient_id}/{part}", headers=b5.doctor).status_code == 403
    call(api, "GET", "", b5.doctor)
    seen = api.http.get(f"{V1}/me/access-history", headers=b5.patient).json()
    assert any(h["action"] == "GET /appointments" and h["purpose"] == "APPOINTMENT" and h["result"] == "allow" for h in seen)
    stored = str(api.conn.execute("SELECT reason_enc FROM appointments").fetchall()
                 + api.conn.execute("SELECT response FROM idempotency_keys").fetchall())
    assert "cough" not in stored


@pytest.mark.parametrize("end", ["decline", "cancel", "patient", "consent"])
def test_a_no_from_either_side_frees_the_slot_and_ends_what_the_doctor_sees(api, b5, booked, end):  # noqa: F811
    aid, slots = booked
    if end == "decline":
        call(api, "POST", f"/{aid}/decline", b5.doctor)
    elif end == "consent":  # taken back in the Consent Center instead
        [c] = [c for c in api.http.get(f"{V1}/consents", headers=b5.patient).json() if c["purpose"] == "APPOINTMENT"]
        assert api.http.post(f"{V1}/consents/{c['id']}/revoke", headers=b5.patient).status_code == 200
    else:
        call(api, "POST", f"/{aid}/approve", b5.doctor)
        call(api, "POST", f"/{aid}/cancel", b5.patient if end == "patient" else b5.doctor)
    assert call(api, "GET", "", b5.doctor) == []
    call(api, "POST", f"/{aid}/approve", b5.doctor, code=(404, "not_found"))
    assert free(api, b5.patient) == slots
    want = {"decline": "declined", "cancel": "cancelled_by_doctor"}.get(end, "cancelled_by_patient")
    assert [x["status"] for x in call(api, "GET", "", b5.patient)] == [want]
    assert api.conn.execute("SELECT status FROM consents WHERE purpose = 'APPOINTMENT'").fetchone()[0] == "revoked"
    call(api, "POST", "", b5.patient, {"slot_id": slots[0]})  # and it can be asked for again


def test_one_slot_is_never_given_twice(connect):
    """Three patients at the same instant, each on a connection of their own."""
    first = connect()
    first.autocommit = True
    doctor = accounts.register_user(first, phone="+8801700000090", password_hash="x", role="doctor", name="Synthetic Doctor")["id"]
    first.execute("UPDATE users SET status = 'verified'")
    who = [accounts.register_patient(first, phone=f"+88017000000{n}", password_hash="x", name="Synthetic Patient",
                                     dob=date(1990, 1, 1), sex="F", language="bn")["id"] for n in (91, 92, 93)]
    service.open_slots(first, doctor, (datetime.now(BD) + timedelta(days=2)).date(), time(10), time(10, 20), 20)
    [slot] = service.slots(first, doctor)

    def ask(args):
        patient, conn = args
        conn.autocommit = True
        try:
            return service.request(conn, patient, slot["id"], "", consent_version=0, policy_version="SYNTH") and "ok"
        except service.Refused as e:
            return e.args[0]

    conns = [connect() for _ in who]
    with ThreadPoolExecutor(3) as pool:
        assert sorted(pool.map(ask, zip(who, conns))) == ["ok", "slot_taken", "slot_taken"]
    assert first.execute("SELECT count(*) FROM consents").fetchone()[0] == 1  # the losers left nothing behind


def test_limits_on_slots_and_requests(api, b5, booked):  # noqa: F811
    aid, slots = booked
    call(api, "POST", "", b5.patient, {"slot_id": slots[1]}, code=(409, "already_booked"))
    call(api, "POST", "/slots", b5.doctor, {**HOUR, "start": "10:50", "end": "11:30"}, code=(409, "slot_overlap"))
    assert call(api, "POST", "/slots", b5.doctor, {**HOUR, "start": "11:00", "end": "11:30"}) == {"opened": 1}
    call(api, "DELETE", f"/slots/{slots[0]}", b5.doctor, code=(409, "slot_taken"))
    call(api, "DELETE", f"/slots/{slots[1]}", b5.doctor)
    assert slots[1] not in free(api, b5.patient)
    other = login(api, "+8801700000033", profile=PROFILE)
    call(api, "POST", "", other, {"slot_id": slots[1]}, code=(409, "slot_not_open"))
    call(api, "POST", f"/{aid}/cancel", other, code=(404, "not_found"))
    past = (datetime.now(BD) - timedelta(days=1)).date().isoformat()
    for bad, why in (({"date": past}, "slot_in_past"), ({"end": "10:10"}, "slot_end"), ({"end": "09:00"}, "slot_end"), ({"date": "2099-01-01"}, "slot_too_far"),
                     ({"minutes": 7}, "invalid_request")):
        call(api, "POST", "/slots", b5.doctor, {**HOUR, **bad}, code=(422, why))


def test_a_request_nobody_answered_lapses_and_the_slot_end_closes_the_view(api, b5, booked):  # noqa: F811
    aid, _ = booked
    api.conn.execute("UPDATE appointment_slots SET starts_at = clock_timestamp() - interval '1 minute' WHERE id = "
                     "(SELECT slot_id FROM appointments)")
    assert call(api, "GET", "", b5.patient)[0]["status"] == "lapsed"
    call(api, "POST", f"/{aid}/approve", b5.doctor, code=(409, "appointment_closed"))
    api.conn.execute("UPDATE consents SET expires_at = clock_timestamp() - interval '1 second' WHERE purpose = 'APPOINTMENT'")
    assert call(api, "GET", "", b5.doctor) == []  # C1 refuses it by time, whatever the appointment says


def test_only_the_right_role_and_only_verified_doctors(api, b5, booked):  # noqa: F811
    aid, slots = booked
    for who in (b5.verifier, b5.admin, b5.doctor):
        call(api, "GET", "/doctors", who, code=(403, "role_not_allowed"))
    call(api, "POST", "/slots", b5.patient, HOUR, code=(403, "role_not_allowed"))
    call(api, "POST", f"/{aid}/approve", b5.patient, code=(403, "role_not_allowed"))
    api.conn.execute("UPDATE users SET status = 'pending' WHERE role = 'doctor'")
    assert free(api, b5.patient) == []
    call(api, "GET", "", b5.doctor, code=(403, "user_not_verified"))
    assert call(api, "GET", "", b5.patient)[0]["status"] == "doctor_unavailable"
    other = login(api, "+8801700000034", profile=PROFILE)
    call(api, "POST", "", other, {"slot_id": slots[1]}, code=(409, "slot_not_open"))
