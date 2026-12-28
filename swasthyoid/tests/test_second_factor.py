"""The staff's second step (identity/second_factor.py) over HTTP. Synthetic people only."""
import re
import time
from contextlib import nullcontext

import pytest

from swasthyoid import pii
from swasthyoid.api.main import app
from swasthyoid.identity import accounts, passwords, second_factor, sessions
from swasthyoid.tests.test_api_m1 import ADMIN, DOCTOR, PASSWORD, PATIENT, PROFILE, V1, api, enter, login  # noqa: F401

REVIEWER, ADMIN2 = "+8801900000003", "+8801900000004"


@pytest.fixture
def clock(monkeypatch):
    """The authenticator's clock, moved by hand: clock[0] is the time in seconds."""
    now = [time.time()]
    monkeypatch.setattr(second_factor.time, "time", lambda: now[0])
    return now


def auth(r):
    assert r.status_code in (200, 201), r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def sign_in(api, phone, device="dev-1"):  # noqa: F811
    return auth(enter(api.http, "login", phone, device, account="staff"))


def post(api, path, headers, **body):  # noqa: F811
    return api.http.post(f"{V1}{path}", headers=headers, json=body)


def code(secret):
    return second_factor.code_at(secret)


def set_up(api, headers):  # noqa: F811
    """(secret, recovery codes) of someone who sets the second step up as the page does."""
    started = post(api, "/auth/2fa/enrol", headers).json()
    done = post(api, "/auth/2fa/confirm", headers, code=code(started["secret"]))
    assert done.status_code == 200, done.text
    return started["secret"], done.json()["recovery_codes"]


@pytest.fixture
def admin(api):  # noqa: F811
    accounts.seed_admin(api.conn, phone=ADMIN, name="Synthetic Admin", password_hash=passwords.hashed(PASSWORD))
    return sign_in(api, ADMIN)


def missing(api, headers):  # noqa: F811
    return api.http.get(f"{V1}/auth/2fa", headers=headers).json()["missing"]


# RFC 6238 appendix B, the SHA-1 rows: seconds since 1970 and the last six of the eight digits printed there
@pytest.mark.parametrize("at, want", [(59, "287082"), (1111111109, "081804"), (1111111111, "050471"), (1234567890, "005924"),
                                      (2000000000, "279037"), (20000000000, "353130")])
def test_the_codes_are_those_of_rfc_6238(at, want):
    assert second_factor.code_at("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", at // 30) == want  # base32 of "12345678901234567890"


def _staff_routes():
    """Every route but the public ones and the few a password alone may reach."""
    open_to_password = {"/auth/2fa", "/auth/2fa/enrol", "/auth/2fa/confirm", "/auth/2fa/verify", "/auth/logout"}
    public = {"/auth/password/register", "/auth/password/login", "/auth/password/take-over", "/auth/refresh",
              "/push/answer", "/push/renew", "/internal/dispatch"}  # the last three: proved by a token of their own, a session changes nothing
    for path, methods in app.openapi()["paths"].items():
        if path.startswith(V1) and not path.startswith(f"{V1}/_") and path.removeprefix(V1) not in open_to_password | public:
            for method in methods:
                yield method.upper(), path


def test_a_password_alone_reaches_no_other_route(api, admin):  # noqa: F811
    routes = list(_staff_routes())
    assert len(routes) > 100
    for method, path in routes:
        url = re.sub(r"\{\w+\}", "00000000-0000-4000-8000-000000000001", path)
        r = api.http.request(method, url, headers=admin, json={})
        # 422: the path or the body was refused before anyone was asked who is calling; nothing was read
        assert r.status_code in (403, 422) and (r.status_code == 422 or r.json()["code"] == "second_factor_required"), (method, path, r.text)


def test_setting_it_up_opens_the_session_and_ends_the_others(api, admin, clock):  # noqa: F811
    other = sign_in(api, ADMIN, "dev-2")
    assert missing(api, admin) == "enrol"
    assert api.http.get(f"{V1}/admin/staff", headers=admin).json()["details"] == {"step": "enrol"}
    secret, codes = set_up(api, admin)
    assert api.http.get(f"{V1}/admin/staff", headers=admin).status_code == 200
    assert api.http.get(f"{V1}/admin/staff", headers=other).status_code == 401
    assert len(set(codes)) == 10
    stored = " ".join(map(str, api.conn.execute("SELECT secret_enc, (SELECT string_agg(code_hash, ' ') FROM staff_recovery_codes) "
                                                "FROM staff_totp").fetchone()))
    assert secret not in stored and not any(c in stored or c.replace("-", "") in stored for c in codes)
    assert post(api, "/auth/2fa/enrol", admin).json()["code"] == "second_factor_on"  # a new phone: turn it off first


def test_every_sign_in_asks_and_a_code_works_once(api, admin, clock):  # noqa: F811
    secret, _ = set_up(api, admin)
    again = sign_in(api, ADMIN, "dev-2")
    assert missing(api, again) == "verify"
    used = post(api, "/auth/2fa/verify", again, code=code(secret))
    assert (used.status_code, used.json()["code"]) == (403, "invalid_code")  # the code that set it up
    clock[0] += 30
    assert post(api, "/auth/2fa/verify", again, code=code(secret)).status_code == 200
    assert api.http.get(f"{V1}/admin/staff", headers=again).status_code == 200
    third = sign_in(api, ADMIN, "dev-3")
    assert post(api, "/auth/2fa/verify", third, code=code(secret)).status_code == 403
    clock[0] += 120
    assert post(api, "/auth/2fa/verify", third, code=second_factor.code_at(secret, int(clock[0]) // 30 - 2)).status_code == 403


def test_a_password_only_sign_in_does_not_ride_on_the_same_device_session(api, admin, clock):  # noqa: F811
    set_up(api, admin)
    stolen = sign_in(api, ADMIN, "dev-1")  # the same device id as the open session
    assert api.http.get(f"{V1}/admin/staff", headers=stolen).status_code == 403


def test_a_recovery_code_works_once(api, admin, clock):  # noqa: F811
    _, codes = set_up(api, admin)
    again = sign_in(api, ADMIN, "dev-2")
    r = post(api, "/auth/2fa/verify", again, code=codes[0].lower())
    assert (r.status_code, r.json()["recovery_left"]) == (200, 9)
    assert post(api, "/auth/2fa/verify", sign_in(api, ADMIN, "dev-3"), code=codes[0]).status_code == 403


def test_wrong_codes_pause_and_are_audited(api, admin, clock):  # noqa: F811
    secret, codes = set_up(api, admin)
    again = sign_in(api, ADMIN, "dev-2")
    for _ in range(second_factor.MAX_FAILURES):
        assert post(api, "/auth/2fa/verify", again, code="000000").status_code == 403
    clock[0] += 30
    for right in (code(secret), codes[0]):
        assert (r := post(api, "/auth/2fa/verify", again, code=right)).status_code == 429 and r.json()["code"] == "too_many_codes"
    api.conn.execute("UPDATE second_factor_failures SET at = at - interval '16 minutes'")
    assert post(api, "/auth/2fa/verify", again, code=code(secret)).status_code == 200
    seen = [a for a, in api.conn.execute("SELECT action FROM audit_logs WHERE action LIKE 'auth.2fa%%' ORDER BY seq")]
    assert seen == ["auth.2fa_enrol"] + ["auth.2fa_failed"] * 7 + ["auth.2fa_verify"]
    assert secret not in str(api.conn.execute("SELECT array_agg(a::text) FROM audit_logs a").fetchone())


def test_a_silent_renewal_and_a_new_password_keep_it(api, admin, clock):  # noqa: F811
    set_up(api, admin)
    r = post(api, "/me/password", admin, current_password=PASSWORD, new_password="another synthetic one")
    renewed = api.http.post(f"{V1}/auth/refresh", json={"refresh_token": r.json()["refresh_token"], "device_id": "dev-1"})
    assert api.http.get(f"{V1}/admin/staff", headers=auth(renewed)).status_code == 200


def test_turning_it_off_needs_the_password_and_then_a_new_set_up(api, admin):  # noqa: F811
    set_up(api, admin)
    assert post(api, "/auth/2fa/disable", admin, current_password="wrong one").status_code == 403
    assert post(api, "/auth/2fa/disable", admin, current_password=PASSWORD).status_code == 200
    assert missing(api, admin) == "enrol"
    assert api.http.get(f"{V1}/admin/staff", headers=admin).status_code == 403
    assert api.conn.execute("SELECT count(*) FROM audit_logs WHERE action = 'auth.2fa_disable'").fetchone()[0] == 1


def test_an_admin_resets_anothers_never_their_own(api, admin, clock):  # noqa: F811
    set_up(api, admin)
    ids = {}
    for phone, role in ((REVIEWER, "clinical_reviewer"), (ADMIN2, "admin")):
        ids[role] = accounts._insert_user(api.conn, phone, role, "Synthetic Staff", "verified", passwords.hashed(PASSWORD))["id"]
        theirs = sign_in(api, phone)
        set_up(api, theirs)
        assert post(api, f"/admin/users/{ids[role]}/2fa/reset", admin).status_code == 204
        assert api.http.get(f"{V1}/auth/2fa", headers=theirs).status_code == 401
        assert missing(api, sign_in(api, phone)) == "enrol"
    me = api.conn.execute("SELECT id FROM users WHERE phone_hash = %s", [pii.phone_hash(ADMIN)]).fetchone()[0]
    own = post(api, f"/admin/users/{me}/2fa/reset", admin)
    assert (own.status_code, own.json()["code"]) == (403, "own_second_factor")
    reviewer = sign_in(api, REVIEWER)
    set_up(api, reviewer)
    assert post(api, f"/admin/users/{me}/2fa/reset", reviewer).json()["code"] == "role_not_allowed"
    assert api.conn.execute("SELECT count(*) FROM audit_logs WHERE action = 'auth.2fa_reset'").fetchone()[0] == 2


def test_doctors_need_it_unless_the_server_says_otherwise(api, monkeypatch, clock):  # noqa: F811
    doctor = auth(enter(api.http, "register", DOCTOR, account="staff", staff={"role": "doctor", "name": "Synthetic Doctor"}))
    assert missing(api, doctor) == "enrol"
    monkeypatch.setenv("SECOND_FACTOR_OPTIONAL_ROLES", "doctor, verifier")
    assert missing(api, doctor) is None
    assert api.http.get(f"{V1}/auth/sessions", headers=doctor).status_code == 200
    set_up(api, doctor)
    assert missing(api, sign_in(api, DOCTOR, "dev-2")) == "verify"  # someone who set it up is always asked
    monkeypatch.setenv("SECOND_FACTOR_OPTIONAL_ROLES", "admin")
    with pytest.raises(RuntimeError):
        sessions.optional_second_factor()


def test_a_patient_has_no_second_step(api):  # noqa: F811
    patient = login(api, PATIENT, profile=PROFILE)
    assert api.http.get(f"{V1}/me", headers=patient).status_code == 200
    assert api.http.get(f"{V1}/auth/2fa", headers=patient).json()["code"] == "role_not_allowed"


def test_the_operator_can_clear_a_locked_out_admin(api, admin, clock, monkeypatch, capsys):  # noqa: F811
    set_up(api, admin)

    # the command opens a connection of its own; the test's tables are on this one
    monkeypatch.setattr(second_factor.db, "connect", lambda **_: nullcontext(api.conn))
    assert second_factor.main(["reset", "+8801900000099"]) == 1 and second_factor.main([]) == 2
    assert second_factor.main(["reset", ADMIN]) == 0
    assert missing(api, sign_in(api, ADMIN)) == "enrol"
    assert api.conn.execute("SELECT actor_role, reason FROM audit_logs WHERE action = 'auth.2fa_reset'").fetchone() == \
        ("server", "operator_command")
