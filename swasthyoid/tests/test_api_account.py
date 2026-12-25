"""The patient's account page over HTTP: a new password and a new email, both with the current password; a new email is used
only once a code sent to it comes back. Synthetic only."""
import pytest

from swasthyoid.api import deps
from swasthyoid.api.main import app
from swasthyoid.identity import otp
from swasthyoid.tests.test_api_m1 import DOCTOR, PATIENT, V1, api, audit_reasons, login  # noqa: F401
from swasthyoid.tests.test_api_password import EMAIL, GOOD, OTHER, mail, sign_in, sign_up  # noqa: F401

NEW_EMAIL = "new.synthetic@example.test"


def bearer(r):
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def patient(api, mail):  # noqa: F811
    return bearer(sign_up(api))


def change_password(api, who, current=GOOD, new=OTHER):  # noqa: F811
    r = api.http.post(f"{V1}/me/password", headers=who, json={"current_password": current, "new_password": new})
    return r.status_code, (r.json() or {}).get("code"), r


def change_email(api, who, email=NEW_EMAIL, current=GOOD):  # noqa: F811
    r = api.http.post(f"{V1}/me/email", headers=who, json={"current_password": current, "new_email": email})
    return r.status_code, r.status_code != 204 and r.json().get("code") or None


def confirm(api, who, code):  # noqa: F811
    r = api.http.post(f"{V1}/me/email/confirm", headers=who, json={"code": code})
    return r.status_code, r.json().get("code")


def me(api, who):  # noqa: F811
    return api.http.get(f"{V1}/me", headers=who).json()


def kinds(api, who):  # noqa: F811
    return [n["kind"] for n in api.http.get(f"{V1}/notifications", headers=who).json()]


def test_a_new_password_needs_the_current_one_and_ends_every_other_session(api, patient, mail):  # noqa: F811
    elsewhere = bearer(api.http.post(f"{V1}/auth/password/login",
                                     json={"phone": PATIENT, "password": GOOD, "device_id": "dev-2"}))
    assert change_password(api, patient, current="not the password")[:2] == (403, "invalid_password")
    assert me(api, patient)["has_password"] is True  # nothing changed
    status, _, r = change_password(api, patient)
    assert status == 200
    here = bearer(r)
    assert api.http.get(f"{V1}/me", headers=elsewhere).status_code == 401  # every other device is signed out
    assert api.http.get(f"{V1}/me", headers=here).status_code == 200  # this device is signed in again
    assert sign_in(api) == (401, "invalid_password") and sign_in(api, OTHER) == (200, None)
    assert "password_changed" in kinds(api, here)
    assert mail == [(EMAIL, "password_changed", None)]
    assert audit_reasons(api, "auth.password_set") == [None]
    assert "invalid_password" in audit_reasons(api, "auth.password_failed")


def test_wrong_current_passwords_pause_after_five(api, patient):  # noqa: F811
    for _ in range(5):
        assert change_password(api, patient, current="wrong guess 1")[:2] == (403, "invalid_password")
    assert change_password(api, patient)[:2] == (429, "too_many_passwords")


def test_a_weak_new_password_changes_nothing(api, patient):  # noqa: F811
    assert change_password(api, patient, new="short")[:2] == (422, "weak_password")
    assert sign_in(api) == (200, None)


def test_an_account_without_a_password_is_told_to_use_the_reset(api, patient):  # noqa: F811
    api.conn.execute("UPDATE patients SET password_hash = NULL")  # an account from before passwords
    who = patient
    assert change_password(api, who)[:2] == (409, "password_not_set")


def test_only_a_signed_in_patient_has_an_email_to_change(api, mail):  # noqa: F811
    assert api.http.post(f"{V1}/me/password", json={"current_password": GOOD, "new_password": OTHER}).status_code == 401
    doctor = login(api, DOCTOR, account="staff", staff={"role": "doctor", "name": "Synthetic Doctor"})
    for path, body in (("/me/email", {"current_password": GOOD, "new_email": NEW_EMAIL}),
                       ("/me/email/confirm", {"code": "123456"})):
        assert api.http.post(f"{V1}{path}", json=body).status_code == 401
        assert api.http.post(f"{V1}{path}", headers=doctor, json=body).status_code == 403


def test_a_new_email_is_used_only_after_its_code_comes_back(api, patient, mail):  # noqa: F811
    assert change_email(api, patient, current="not the password") == (403, "invalid_password")
    assert mail == [] and me(api, patient)["email_pending"] is None
    assert change_email(api, patient) == (204, None)
    [(to, purpose, code)] = mail
    assert (to, purpose) == (NEW_EMAIL, "verify")
    mine = me(api, patient)
    assert (mine["email"], mine["email_pending"]) == (EMAIL, NEW_EMAIL)  # the old one stays in use
    wrong = next(c for c in ("000000", "111111") if c != code)
    assert confirm(api, patient, wrong) == (403, "invalid_code")
    assert me(api, patient)["email"] == EMAIL
    assert confirm(api, patient, code) == (200, None)
    mine = me(api, patient)
    assert (mine["email"], mine["email_pending"]) == (NEW_EMAIL, None)
    assert confirm(api, patient, code) == (403, "invalid_code")  # once only
    assert mail[-1] == (EMAIL, "email_changed", None)  # the old address is told
    assert "email_changed" in kinds(api, patient)
    assert api.http.get(f"{V1}/me", headers=patient).status_code == 200  # sessions go on
    assert audit_reasons(api, "auth.email_changed") == [None]
    logged = str(api.conn.execute("SELECT * FROM audit_logs").fetchall())
    assert NEW_EMAIL not in logged and code not in str(api.conn.execute("SELECT * FROM otp_codes").fetchall())
    # a reset code now goes to the new address
    assert api.http.post(f"{V1}/auth/password/forgot", json={"phone": PATIENT, "device_id": "d"}).status_code == 204
    assert mail[-1][:2] == (NEW_EMAIL, "reset")


def test_an_expired_code_and_a_replaced_request_do_not_work(api, patient, mail):  # noqa: F811
    change_email(api, patient)
    first = mail[-1][2]
    api.conn.execute("UPDATE otp_codes SET expires_at = clock_timestamp() - interval '1 second' WHERE kind = 'email'")
    assert confirm(api, patient, first) == (403, "invalid_code")
    change_email(api, patient, "first.synthetic@example.test")
    old_code = mail[-1][2]
    change_email(api, patient, "second.synthetic@example.test")
    assert confirm(api, patient, old_code) == (403, "invalid_code")  # it was for the address asked for before
    assert confirm(api, patient, mail[-1][2]) == (200, None)
    assert me(api, patient)["email"] == "second.synthetic@example.test"


def test_too_many_wrong_codes_and_too_many_requests(api, patient, mail):  # noqa: F811
    change_email(api, patient)
    code = mail[-1][2]
    wrong = next(c for c in ("000000", "111111") if c != code)
    for _ in range(otp.MAX_ATTEMPTS):
        confirm(api, patient, wrong)
    assert confirm(api, patient, code) == (429, "too_many_attempts")
    for _ in range(otp.MAX_REQUESTS - 1):
        assert change_email(api, patient) == (204, None)
    assert change_email(api, patient) == (429, "too_many_requests")


def test_no_code_to_confirm_and_no_email_service(api, patient):  # noqa: F811
    assert confirm(api, patient, "123456") == (403, "invalid_code")
    app.dependency_overrides[deps.get_email_sender] = lambda: None
    assert change_email(api, patient) == (503, "email_unavailable")


# ---- cloud AI (OpenRouter, Groq or Gemini) opt-in: the patient's own choice, audited; off by default

def test_cloud_ai_is_off_until_the_patient_turns_it_on_and_each_change_is_audited(api, patient, monkeypatch):  # noqa: F811
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    assert (me(api, patient)["cloud_ai_opt_in"], me(api, patient)["cloud_ai_available"]) == (False, False)
    monkeypatch.setenv("GEMINI_API_KEY", "synthetic-test-key")
    assert me(api, patient)["cloud_ai_available"] is True
    assert api.http.put(f"{V1}/me/cloud-ai", headers=patient, json={"opt_in": True}).json()["cloud_ai_opt_in"] is True
    assert api.http.put(f"{V1}/me/cloud-ai", headers=patient, json={"opt_in": False}).json()["cloud_ai_opt_in"] is False
    assert audit_reasons(api, "cloud_ai.opt_in") == [None] and audit_reasons(api, "cloud_ai.opt_out") == [None]
    assert api.http.put(f"{V1}/me/cloud-ai", headers=patient, json={"opt_in": "yes"}).status_code == 422


def test_without_a_key_it_cannot_be_turned_on(api, patient, monkeypatch):  # noqa: F811
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    r = api.http.put(f"{V1}/me/cloud-ai", headers=patient, json={"opt_in": True})
    assert (r.status_code, r.json()["code"]) == (409, "cloud_ai_unavailable")
    assert me(api, patient)["cloud_ai_opt_in"] is False


# ---- profile: name, date of birth, sex and language; the Health ID and the phone never change here

def edit(api, who, **body):  # noqa: F811
    return api.http.put(f"{V1}/me/profile", headers=who, json=body)


def test_the_patient_edits_their_profile_and_it_is_audited(api, patient):  # noqa: F811
    before = me(api, patient)
    r = edit(api, patient, name="Synthetic Renamed", dob="1985-06-30", sex="M", language="en")
    assert r.status_code == 200, r.text
    after = me(api, patient)
    assert (after["name"], after["dob"], after["sex"], after["language"]) == ("Synthetic Renamed", "1985-06-30", "M", "en")
    assert (after["health_id"], after["phone_tail"]) == (before["health_id"], before["phone_tail"])
    assert audit_reasons(api, "patient.profile_update") == [None]


@pytest.mark.parametrize("body", [{"name": "", "dob": "1985-06-30", "sex": "M"}, {"name": "A B", "dob": "2999-01-01", "sex": "M"},
                                  {"name": "A B", "dob": "1985-06-30", "sex": "X"}, {"name": "A B", "dob": "1985-06-30", "sex": "M",
                                                                                     "health_id": "SID-0000000000"}])
def test_a_bad_profile_changes_nothing(api, patient, body):  # noqa: F811
    before = me(api, patient)
    assert edit(api, patient, **body).status_code == 422
    assert me(api, patient) == before


def test_only_a_patient_has_a_profile_to_edit(api):  # noqa: F811
    doctor = login(api, DOCTOR, account="staff", staff={"role": "doctor", "name": "Synthetic Doctor"})
    assert edit(api, doctor, name="X Y", dob="1985-06-30", sex="M").status_code == 403


def test_a_new_number_needs_the_password_and_signs_in_from_then_on(api, patient, mail):  # noqa: F811
    def change(phone, current=GOOD):
        r = api.http.post(f"{V1}/me/phone", headers=patient, json={"current_password": current, "new_phone": phone})
        return r.status_code, r.json().get("code")

    new = "01700000077"
    assert change(new, "not the password") == (403, "invalid_password")
    assert change("12345") == (422, "invalid_phone")
    assert sign_in(api) == (200, None)
    assert change(new) == (200, None)
    assert me(api, patient)["phone_tail"] == "0077"  # this session goes on
    old = api.http.post(f"{V1}/auth/password/login", json={"phone": PATIENT, "password": GOOD, "device_id": "dev-1"})
    now = api.http.post(f"{V1}/auth/password/login", json={"phone": new, "password": GOOD, "device_id": "dev-1"})
    assert (old.status_code, now.status_code) == (401, 200)
    assert "phone_changed" in kinds(api, patient) and (EMAIL, "phone_changed", None) in mail
    assert audit_reasons(api, "auth.phone_changed") == [None]


def test_a_number_that_has_an_account_is_not_taken_over(api, patient):  # noqa: F811
    other = "01700000078"
    r = api.http.post(f"{V1}/auth/password/register", json={"phone": other, "password": OTHER, "device_id": "dev-9", "profile": {
        "name": "SYNTH Other", "dob": "1990-01-01", "sex": "F"}})
    assert r.status_code == 201
    r = api.http.post(f"{V1}/me/phone", headers=patient, json={"current_password": GOOD, "new_phone": other})
    assert (r.status_code, r.json()["code"]) == (409, "phone_registered")
    assert sign_in(api) == (200, None)
