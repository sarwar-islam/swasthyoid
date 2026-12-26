"""Passwords over HTTP (identity/passwords.py): sign-up and sign-in with no code; only an admin replaces a forgotten staff one. Synthetic only."""
import pathlib

import pytest

from swasthyoid.api.m1 import POLICY_VERSION
from swasthyoid.identity import accounts, passwords
from swasthyoid.tests.test_api_m1 import (  # noqa: F401
    ADMIN, DOCTOR, PATIENT, PROFILE, V1, api, audit_reasons, give_second_factor, people,
)

GOOD, OTHER = "synthetic pass 1", "another synthetic 2"


def sign_up(api, phone=PATIENT, device="dev-1", **profile):  # noqa: F811
    return api.http.post(f"{V1}/auth/password/register", json={
        "phone": phone, "password": GOOD, "device_id": device, "policy_version": POLICY_VERSION, "profile": {**PROFILE, **profile}})


def sign_in(api, password=GOOD, device="dev-1", phone=PATIENT, **kw):  # noqa: F811
    r = api.http.post(f"{V1}/auth/password/login", json={"phone": phone, "password": password, "device_id": device}, **kw)
    return r.status_code, r.json().get("code")


def test_sign_up_then_sign_in_anywhere_with_no_code(api):  # noqa: F811
    r = sign_up(api, phone="01700000001")
    assert r.status_code == 201
    assert api.http.get(f"{V1}/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"}).json()["name"] == \
        PROFILE["name"]
    assert sign_in(api) == sign_in(api, device="a-new-phone") == (200, None)
    assert api.codes == {}
    row = api.conn.execute("SELECT password_hash FROM patients").fetchone()
    assert GOOD not in row[0]
    logged = str(api.conn.execute("SELECT * FROM audit_logs").fetchall())
    assert GOOD not in logged and row[0] not in logged


def test_the_web_gets_the_refresh_token_only_as_a_cookie(api):  # noqa: F811
    sign_up(api)
    r = api.http.post(f"{V1}/auth/password/login", headers={"X-SwasthyoID-CSRF": "1"},
                      json={"phone": PATIENT, "password": GOOD, "device_id": "dev-1"})
    assert set(r.json()) == {"access_token"} and "HttpOnly" in r.headers["set-cookie"]


def test_a_number_is_taken_once(api):  # noqa: F811
    assert sign_up(api).status_code == 201
    r = sign_up(api, device="someone-else")
    assert (r.status_code, r.json()["code"]) == (409, "phone_registered")
    assert sign_up(api, phone="+8801700000002").status_code == 201


def test_a_wrong_password_and_no_account_look_the_same(api):  # noqa: F811
    sign_up(api)
    assert sign_in(api, "wrong one") == sign_in(api, GOOD, phone="+8801700000077") == (401, "invalid_password")
    assert sign_in(api, GOOD, phone="12345") == (422, "invalid_phone")
    for _ in range(passwords.MAX_FAILURES):
        sign_in(api, "wrong one", phone="+8801700000077")
    assert sign_in(api, GOOD, phone="+8801700000077") == (429, "too_many_passwords")  # also with no account


def test_a_stranger_guessing_does_not_lock_out_the_owner_s_own_device(api):  # noqa: F811
    sign_up(api)  # dev-1 is the owner's
    assert [sign_in(api, "wrong one", device=f"stranger-{n}")[0] for n in range(passwords.MAX_FAILURES)] == [401] * 5
    assert sign_in(api, GOOD, device="stranger-9") == (429, "too_many_passwords")
    assert sign_in(api) == (200, None)
    assert audit_reasons(api, "auth.password_failed") == ["invalid_password"] * 5 + ["too_many_passwords"]
    api.conn.execute("UPDATE password_failures SET at = at - %s", [passwords.PAUSE])
    assert sign_in(api, GOOD, device="stranger-9") == (200, None)  # 15 minutes on


@pytest.mark.parametrize("weak", ["short 1", "x" * 129, "aaaaaaaa", "12345678", "01700000001", "+8801700000001"])
def test_a_weak_password_is_refused(api, weak):  # noqa: F811
    r = api.http.post(f"{V1}/auth/password/register", json={"phone": PATIENT, "password": weak, "device_id": "d",
                                                             "policy_version": POLICY_VERSION, "profile": PROFILE})
    assert (r.status_code, r.json()["code"]) == (422, "weak_password")
    assert api.conn.execute("SELECT count(*) FROM patients").fetchone()[0] == 0
    r = api.http.post(f"{V1}/auth/password/register", json={"phone": PATIENT, "password": "পাসওয়ার্ড ১২", "device_id": "d",
                                                             "policy_version": POLICY_VERSION, "profile": PROFILE})
    assert r.status_code == 201 and sign_in(api, "পাসওয়ার্ড ১২") == (200, None)


def test_nobody_signs_up_without_agreeing_to_the_current_policy(api):  # noqa: F811
    """The version and the time are kept; the web's own constant must be the server's, or nobody could sign up."""
    for version in (None, "draft-2020-01-01"):
        r = api.http.post(f"{V1}/auth/password/register", json={"phone": PATIENT, "password": GOOD, "device_id": "d", "profile": PROFILE,
                                                                 "policy_version": version})
        assert (r.status_code, r.json()["code"]) == (422, "policy_not_accepted")
    assert sign_up(api).status_code == 201
    r = api.http.post(f"{V1}/auth/password/register", json={
        "phone": DOCTOR, "password": GOOD, "device_id": "d", "account": "staff", "staff": {"role": "doctor", "name": "SYNTH Doctor"},
        "policy_version": POLICY_VERSION})
    assert r.status_code == 201
    for table in ("patients", "users"):
        assert api.conn.execute(f"SELECT policy_version, policy_accepted_at > now() - interval '1 minute' FROM {table} "
                                "WHERE policy_version IS NOT NULL").fetchall() == [(POLICY_VERSION, True)]
    web = pathlib.Path(__file__).resolve().parents[2] / "web/src/policy.ts"
    assert f'"{POLICY_VERSION}"' in web.read_text(encoding="utf-8")


def test_a_patients_forgotten_password_has_no_way_back(api):  # noqa: F811
    """Owner decision 2026-12-25: no email, no SMS, no admin reset; a new account on another number is the only way on."""
    sign_up(api)
    for path in ("forgot", "reset"):
        assert api.http.post(f"{V1}/auth/password/{path}", json={"phone": PATIENT}).status_code == 404
    assert sign_up(api, device="dev-2").status_code == 409


# ---- staff: the same rule (owner decision 2026-12-25)

def staff(api, way, password=GOOD, phone=DOCTOR, device="dev-1", **extra):  # noqa: F811
    r = api.http.post(f"{V1}/auth/password/{way}", json={"phone": phone, "password": password, "device_id": device,
                                                          "account": "staff", "policy_version": POLICY_VERSION, **extra})
    if r.is_success:
        give_second_factor(api.conn, phone)
    return r


def test_a_doctor_signs_up_and_in_with_a_password_and_waits_for_approval(api):  # noqa: F811
    r = staff(api, "register", staff={"role": "doctor", "name": "Synthetic Doctor"})
    assert r.status_code == 201
    me = api.http.get(f"{V1}/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"}).json()
    assert (me["role"], me["status"]) == ("doctor", "pending")
    again = staff(api, "register", OTHER, staff={"role": "verifier", "name": "Someone Else"})
    assert (again.status_code, again.json()["code"]) == (409, "phone_registered")
    assert staff(api, "register", "12345678", "+8801900000066", staff={"role": "doctor", "name": "X"}).json()["code"] == "weak_password"
    assert staff(api, "login").status_code == 200 and staff(api, "login", OTHER).status_code == 401
    assert api.codes == {}


def test_the_patient_and_the_staff_account_of_one_number_are_apart(api):  # noqa: F811
    sign_up(api, phone=DOCTOR)
    assert staff(api, "register", OTHER, staff={"role": "doctor", "name": "Synthetic Doctor"}).status_code == 201
    assert staff(api, "login").status_code == sign_in(api, OTHER, phone=DOCTOR)[0] == 401  # not each other's password
    for n in range(passwords.MAX_FAILURES):
        sign_in(api, "wrong one", device="stranger", phone=DOCTOR)
    assert sign_in(api, GOOD, device="stranger", phone=DOCTOR)[0] == 429
    assert staff(api, "login", OTHER, device="stranger").status_code == 200  # nor each other's pause


def test_an_account_without_a_password_lets_nobody_in(api):  # noqa: F811
    accounts.seed_admin(api.conn, phone=ADMIN, name="Synthetic Admin")
    assert staff(api, "login", "", ADMIN).status_code == staff(api, "login", GOOD, ADMIN).status_code == 401
    assert staff(api, "register", GOOD, ADMIN, staff={"role": "doctor", "name": "Sneaky"}).status_code == 409


def test_staff_change_their_own_password(api, people):  # noqa: F811
    def change(current, new):
        r = api.http.post(f"{V1}/me/password", headers=people.doctor, json={"current_password": current, "new_password": new})
        return r.status_code, r.json().get("code")

    assert change("not the password", OTHER) == (403, "invalid_password")
    assert change(GOOD, DOCTOR) == (422, "weak_password")
    assert change(GOOD, OTHER) == (200, None)  # still pending: allowed, it is their own account
    assert staff(api, "login").status_code == 401 and staff(api, "login", OTHER).status_code == 200
    assert api.conn.execute("SELECT actor_role FROM audit_logs WHERE action = 'auth.password_set'").fetchall() == [("doctor",)]


def test_an_admin_replaces_a_forgotten_staff_password(api, people):  # noqa: F811
    ids = dict(api.conn.execute("SELECT role, id FROM users").fetchall())

    def replace(who, password=OTHER, headers=people.admin):
        r = api.http.post(f"{V1}/admin/users/{who}/password", headers=headers, json={"password": password})
        return r.status_code, r.content and r.json()["code"] or None

    for _ in range(passwords.MAX_FAILURES):
        staff(api, "login", "wrong one", device="new-desk")
    assert replace(ids["doctor"], "short") == (422, "weak_password")
    assert replace(ids["doctor"], headers=people.doctor) == (403, "role_not_allowed")
    assert api.http.get(f"{V1}/me", headers=people.doctor).status_code == 200  # nothing changed yet
    assert replace(ids["doctor"]) == (204, None)
    assert api.http.get(f"{V1}/me", headers=people.doctor).status_code == 401  # signed out everywhere
    assert staff(api, "login").status_code == 401
    assert staff(api, "login", OTHER, device="new-desk").status_code == 200  # and the pause is over
    patient_id = api.conn.execute("SELECT id FROM patients").fetchone()[0]
    assert replace(ids["admin"]) == replace(patient_id) == (404, "not_found")  # never an admin's, never a patient's
    row = api.conn.execute("SELECT actor_id, actor_role, resource_id::text FROM audit_logs WHERE action = 'auth.password_set'").fetchall()
    assert row == [(ids["admin"], "admin", str(ids["doctor"]))]
    assert OTHER not in str(api.conn.execute("SELECT * FROM audit_logs").fetchall())


def test_one_device_or_address_cannot_try_many_numbers(api, monkeypatch):  # noqa: F811
    """2.5: sign-up has to say that a number is taken, so how often one place may ask is limited; the answer is then the same for
    a number with an account and one without."""
    monkeypatch.setitem(passwords.LIMITS, "sign_up", (3, 5, passwords.PAUSE))
    monkeypatch.setitem(passwords.LIMITS, "sign_in", (2, 4, passwords.PAUSE))
    ask = lambda phone, device: api.http.post(f"{V1}/auth/password/register", json={  # noqa: E731
        "phone": phone, "device_id": device, "password": GOOD, "profile": PROFILE, "policy_version": POLICY_VERSION})
    taken, free = "+8801700000001", iter(f"+88017000001{i:02}" for i in range(20))
    assert [ask(taken, "one").status_code, ask(taken, "one").status_code, ask(next(free), "one").status_code] == [201, 409, 201]
    assert {(r.status_code, r.json()["code"]) for r in (ask(taken, "one"), ask(next(free), "one"))} == {(429, "too_many_requests")}
    assert [ask(taken, "two").status_code, ask(next(free), "three").status_code] == [409, 201]
    assert ask(next(free), "four").status_code == 429  # a new device at the same address

    enter = lambda phone, device, password="wrong password": api.http.post(f"{V1}/auth/password/login", json={  # noqa: E731
        "phone": phone, "device_id": device, "password": password}).status_code
    assert [enter(taken, "x"), enter(next(free), "x"), enter(taken, "x"), enter(taken, "x", GOOD)] == [401, 401, 429, 429]
    assert enter(taken, "y", GOOD) == 200  # signing in with the right password is not counted
    assert [enter(taken, "z"), enter(taken, "z"), enter(taken, "w", GOOD)] == [401, 401, 429]
    api.conn.execute("UPDATE door_tries SET at = at - interval '1 hour'")
    assert enter(taken, "w", GOOD) == 200
    stored = str(api.conn.execute("SELECT DISTINCT source FROM door_tries").fetchall())
    assert "testclient" not in stored and "device" not in stored  # neither the address nor the device in the clear
