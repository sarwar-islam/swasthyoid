"""Patient passwords over HTTP (identity/passwords.py): sign-up and sign-in with no code, reset by email. Synthetic only."""
import pytest

from swasthyoid.api import deps
from swasthyoid.api.main import app
from swasthyoid.identity import passwords
from swasthyoid.tests.test_api_m1 import PATIENT, PROFILE, V1, api, audit_reasons, login  # noqa: F401

GOOD, OTHER, EMAIL = "synthetic pass 1", "another synthetic 2", "synthetic.patient@example.test"


@pytest.fixture
def mail(api):  # noqa: F811
    sent = []
    app.dependency_overrides[deps.get_email_sender] = lambda: lambda email, purpose, code=None: sent.append((email, purpose, code))
    return sent


def sign_up(api, phone=PATIENT, device="dev-1", **profile):  # noqa: F811
    return api.http.post(f"{V1}/auth/password/register", json={
        "phone": phone, "password": GOOD, "device_id": device, "profile": {**PROFILE, "email": EMAIL, **profile}})


def sign_in(api, password=GOOD, device="dev-1", phone=PATIENT, **kw):  # noqa: F811
    r = api.http.post(f"{V1}/auth/password/login", json={"phone": phone, "password": password, "device_id": device}, **kw)
    return r.status_code, r.json().get("code")


def forgot(api, phone=PATIENT):  # noqa: F811
    return api.http.post(f"{V1}/auth/password/forgot", json={"phone": phone, "device_id": "d"}).status_code


def reset(api, code, password=OTHER, device="dev-9"):  # noqa: F811
    r = api.http.post(f"{V1}/auth/password/reset", json={"phone": PATIENT, "code": code, "new_password": password,
                                                          "device_id": device})
    return r.status_code, r.json().get("code")


def test_sign_up_then_sign_in_anywhere_with_no_code(api):  # noqa: F811
    r = sign_up(api, phone="01700000001")
    assert r.status_code == 201
    assert api.http.get(f"{V1}/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"}).json()["name"] == \
        PROFILE["name"]
    assert sign_in(api) == sign_in(api, device="a-new-phone") == (200, None)
    assert api.codes == {}
    row = api.conn.execute("SELECT password_hash, email_enc FROM patients").fetchone()
    assert GOOD not in row[0] and EMAIL not in row[1]
    logged = str(api.conn.execute("SELECT * FROM audit_logs").fetchall())
    assert GOOD not in logged and EMAIL not in logged and row[0] not in logged


def test_the_web_gets_the_refresh_token_only_as_a_cookie(api):  # noqa: F811
    sign_up(api)
    r = api.http.post(f"{V1}/auth/password/login", headers={"X-SwasthyoID-CSRF": "1"},
                      json={"phone": PATIENT, "password": GOOD, "device_id": "dev-1"})
    assert set(r.json()) == {"access_token"} and "HttpOnly" in r.headers["set-cookie"]


def test_a_number_is_taken_once_and_its_code_sign_in_ends(api):  # noqa: F811
    assert sign_up(api).status_code == 201
    r = sign_up(api, device="someone-else")
    assert (r.status_code, r.json()["code"]) == (409, "phone_registered")
    assert api.http.post(f"{V1}/auth/otp/request", json={"phone": PATIENT, "device_id": "x"}).status_code == 204
    r = api.http.post(f"{V1}/auth/otp/verify", json={"phone": PATIENT, "code": api.codes[PATIENT], "device_id": "x"})
    assert (r.status_code, r.json()["code"]) == (403, "password_required")
    assert sign_up(api, phone="+8801700000002", email=None).status_code == 201  # the email is optional
    assert sign_up(api, phone="+8801700000003", email="not an email").status_code == 422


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


def test_a_forgotten_password_is_reset_by_email_and_ends_every_session(api, mail):  # noqa: F811
    old = {"Authorization": f"Bearer {sign_up(api).json()['access_token']}"}
    assert forgot(api) == 204
    [(email, purpose, code)] = mail
    assert (email, purpose) == (EMAIL, "reset") and api.codes == {}
    assert reset(api, code, "short") == (422, "weak_password")  # the code is not spent
    wrong = next(c for c in ("000000", "111111") if c != code)
    assert reset(api, wrong) == (401, "invalid_code")
    assert reset(api, code) == (200, None)
    assert reset(api, code) == (401, "invalid_code")  # once only
    assert api.http.get(f"{V1}/me", headers=old).status_code == 401
    assert sign_in(api) == (401, "invalid_password")
    assert sign_in(api, OTHER) == (200, None)
    assert audit_reasons(api, "auth.password_set") == [None]


def test_forgot_answers_the_same_with_no_account_or_no_email(api, mail):  # noqa: F811
    sign_up(api, phone="+8801700000002", email=None)
    assert forgot(api, "+8801700000077") == forgot(api, "+8801700000002") == 204
    assert mail == []
    assert forgot(api, "12345") == 422
    assert reset(api, "000000") == (401, "invalid_code")  # no account for PATIENT


def test_forgot_says_so_when_no_email_can_be_sent(api):  # noqa: F811
    r = api.http.post(f"{V1}/auth/password/forgot", json={"phone": PATIENT, "device_id": "d"})
    assert (r.status_code, r.json()["code"]) == (503, "email_unavailable")


def test_the_email_sender_is_chosen_from_the_environment(monkeypatch):
    for name in ("BREVO_API_KEY", "EMAIL_FROM", "DEV_LOG_CODES"):
        monkeypatch.delenv(name, raising=False)
    assert deps.get_email_sender() is None
    monkeypatch.setenv("BREVO_API_KEY", "synthetic")
    assert deps.get_email_sender() is None  # both are needed
    monkeypatch.setenv("EMAIL_FROM", "sender@example.test")
    assert deps.get_email_sender().__name__ == "send_email"


@pytest.mark.parametrize("weak", ["short 1", "x" * 129, "aaaaaaaa", "12345678", "01700000001", "+8801700000001"])
def test_a_weak_password_is_refused(api, weak):  # noqa: F811
    r = api.http.post(f"{V1}/auth/password/register", json={"phone": PATIENT, "password": weak, "device_id": "d",
                                                             "profile": PROFILE})
    assert (r.status_code, r.json()["code"]) == (422, "weak_password")
    assert api.conn.execute("SELECT count(*) FROM patients").fetchone()[0] == 0
    r = api.http.post(f"{V1}/auth/password/register", json={"phone": PATIENT, "password": "পাসওয়ার্ড ১২", "device_id": "d",
                                                             "profile": PROFILE})
    assert r.status_code == 201 and sign_in(api, "পাসওয়ার্ড ১২") == (200, None)


def test_the_email_carries_the_code_and_a_failure_is_logged_without_it(monkeypatch, caplog):
    import json
    import urllib.error

    from swasthyoid.core import notification
    monkeypatch.setenv("BREVO_API_KEY", "synthetic-key")
    monkeypatch.setenv("EMAIL_FROM", "sender@example.test")
    seen = []

    class Answer:
        def __enter__(self): return self
        def __exit__(self, *a): return False

    monkeypatch.setattr(notification.urllib.request, "urlopen", lambda r, timeout: seen.append(r) or Answer())
    notification.send_email(EMAIL, "reset", "123456")
    body = json.loads(seen[0].data)
    assert seen[0].full_url == "https://api.brevo.com/v3/smtp/email" and seen[0].get_header("Api-key") == "synthetic-key"
    assert body["to"] == [{"email": EMAIL}] and "123456" in body["textContent"]

    def refuse(r, timeout):
        raise urllib.error.HTTPError(r.full_url, 401, "no", {}, None)
    monkeypatch.setattr(notification.urllib.request, "urlopen", refuse)
    notification.send_email(EMAIL, "reset", "654321")
    assert "reset email not sent: 401" in caplog.text and "654321" not in caplog.text and EMAIL not in caplog.text
