"""Reminders on the phone's own screen (core/push.py): the encryption, whose device it is, once per dose and device, and when nothing is sent."""
import base64
import json
import threading
from datetime import datetime, timedelta, timezone

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from swasthyoid import erasure
from swasthyoid.core import push
from swasthyoid.devtools import vapid
from swasthyoid.reminders import service
from swasthyoid.tests.test_api_m1 import V1, enter, login
from swasthyoid.tests.test_api_reminders import me  # noqa: F401
from swasthyoid.tests.test_api_triage import PATIENT_PHONE, PROFILE, api  # noqa: F401
from swasthyoid.tests.test_reminders import _ev

NOW = lambda: datetime.now(timezone.utc)  # noqa: E731


class Browser:
    """A made-up browser: its subscription, and what it can open."""

    def __init__(self, n=1, host="fcm.googleapis.com"):
        self.key, self.auth = ec.generate_private_key(ec.SECP256R1()), bytes([n]) * 16
        self.sub = {"endpoint": f"https://{host}/fcm/send/synthetic-{n}", "keys": {"p256dh": push._b64(push._point(self.key)), "auth": push._b64(self.auth)}}

    def open(self, body):
        salt, theirs, sealed = body[:16], body[21:86], body[86:]
        shared = self.key.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), theirs))
        derive = lambda n, salt, info, of: HKDF(algorithm=hashes.SHA256(), length=n, salt=salt, info=info).derive(of)  # noqa: E731
        secret = derive(32, self.auth, b"WebPush: info\0" + push._point(self.key) + theirs, shared)
        plain = AESGCM(derive(16, salt, b"Content-Encoding: aes128gcm\0", secret)).decrypt(derive(12, salt, b"Content-Encoding: nonce\0", secret), sealed, None)
        assert plain[-1] == 2
        return json.loads(plain[:-1])


class Service:
    """A push service that answers with these codes, the last one for ever, and keeps what it got."""

    def __init__(self, *codes):
        self.codes, self.got = list(codes) or [201], []

    def __call__(self, sub, message, ttl, topic):
        self.got.append((sub["endpoint"], message, ttl, topic))
        return self.codes.pop(0) if len(self.codes) > 1 else self.codes[0]


@pytest.fixture(autouse=True)
def key(monkeypatch):
    monkeypatch.setenv("VAPID_PRIVATE_KEY", vapid.new_key())
    monkeypatch.setattr(push.httpx, "post", lambda *a, **k: pytest.fail("a test must not call a real push service"))


def _on(api, headers, browser, **settings):  # noqa: F811
    r = api.http.post(f"{V1}/push/subscriptions", headers={**headers, "user-agent": "Android Chrome/140"}, json={**browser.sub, "lang": "bn"})
    assert r.status_code == 201, r.text
    r = api.http.put(f"{V1}/push/settings", headers=headers, json={"enabled": True, "show_names": False, "quiet_from": None, "quiet_to": None, **settings})
    assert r.status_code == 200, r.text
    return r.json()


def _enter(api, phone, device, way="login", **profile):  # noqa: F811
    return {"Authorization": f"Bearer {enter(api.http, way, phone, device=device, **profile).json()['access_token']}"}


def _due(api, me, minutes_ago=0, n=1):  # noqa: F811
    """The patient's reminder(s), on and due this many minutes ago."""
    ids = [r["id"] for r in api.http.get(f"{V1}/reminders", headers=me.headers).json()]
    while len(ids) < n:
        _ev(api.conn, me.id, "medication", {"name_as_written": f"SYNTH-MED-0{len(ids) + 1}", "dose_instruction": "1+0+0"})
        ids = [r["id"] for r in api.http.get(f"{V1}/reminders", headers=me.headers).json()]
    for i in ids:
        api.http.patch(f"{V1}/reminders/{i}", headers=me.headers, json={"status": "active"})
        api.http.patch(f"{V1}/reminders/{i}", headers=me.headers, json={"times": ["08:00"]})
    at = (NOW() - timedelta(minutes=minutes_ago)).replace(second=0, microsecond=0)
    api.conn.execute("UPDATE reminders SET next_fire_at = %s WHERE patient_id = %s", [at, me.id])
    return ids


def _status(api):  # noqa: F811
    return [s for (s,) in api.conn.execute("SELECT status FROM push_deliveries ORDER BY due_at, reminder_id").fetchall()]


# ---- the protocol

def test_the_message_is_sealed_as_in_the_example_of_rfc_8291():
    number = lambda t: int.from_bytes(push._bytes(t), "big")  # noqa: E731
    body = push.seal(b"When I grow up, I want to be a watermelon", "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
                     "BTBZMqHH6r4Tts7J_aSIgg", salt=push._bytes("DGv6ra1nlYgDCS1FRnbzlw"),
                     ours=ec.derive_private_key(number("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"), ec.SECP256R1()))
    assert push._b64(body) == ("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_"
                               "yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN")


def test_the_request_is_signed_for_that_push_service_and_only_the_browser_can_open_it(monkeypatch):
    seen, browser = {}, Browser()
    monkeypatch.setattr(push.httpx, "post", lambda url, **k: seen.update(k, url=url) or type("R", (), {"status_code": 201}))
    assert push._post(push.checked(browser.sub), {"k": "test"}, 60, "topic") == 201
    assert browser.open(seen["content"]) == {"k": "test"} and seen["follow_redirects"] is False and seen["headers"]["TTL"] == "60"
    signed = seen["headers"]["Authorization"].removeprefix("vapid t=").split(", k=")
    public = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), push._bytes(signed[1]))
    pem = public.public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    claims = push.jwt.decode(signed[0], pem, algorithms=["ES256"], audience="https://fcm.googleapis.com")
    assert claims["sub"].startswith("https://") and signed[1] == push.public_key()


@pytest.mark.parametrize("endpoint", ["http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://localhost/x", "https://fcm.googleapis.com.evil.example/x",
                                      "https://evil.example/fcm.googleapis.com", "https://me@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x",
                                      "https://fcm.googleapis.com", "https://notify.windows.com.evil.example/x", "https://169.254.169.254/latest", "", None, 7])
def test_only_known_push_services_over_https(endpoint):
    with pytest.raises(push.Invalid):
        push.checked({**Browser().sub, "endpoint": endpoint})


def test_the_browsers_we_know_and_bad_keys():
    for host in ("fcm.googleapis.com", "updates.push.services.mozilla.com", "wns2-par02p.notify.windows.com", "web.push.apple.com"):
        assert push.checked(Browser(host=host).sub)
    for keys in ({}, {"p256dh": "AAAA", "auth": Browser().sub["keys"]["auth"]}, {**Browser().sub["keys"], "auth": "AAAA"}, None):
        with pytest.raises(push.Invalid):
            push.checked({"endpoint": Browser().sub["endpoint"], "keys": keys})


# ---- a dose

def test_a_due_dose_reaches_each_device_once_without_the_medicines_name(api, me):  # noqa: F811
    phone, laptop = Browser(1), Browser(2, "wns2-par02p.notify.windows.com")
    _on(api, me.headers, phone)
    second = _enter(api, PATIENT_PHONE, "laptop")
    _on(api, second, laptop)
    [rid] = _due(api, me)
    post = Service()
    assert service.fire_due(api.conn) == 1 and push.send_due(api.conn, post) == 2
    assert service.fire_due(api.conn) == 0 and push.send_due(api.conn, post) == 0
    assert {g[0] for g in post.got} == {phone.sub["endpoint"], laptop.sub["endpoint"]}
    for _, message, ttl, _ in post.got:
        assert message["k"] == "dose" and message["r"] == [rid] and message["l"] == "bn" and 0 < ttl <= 1800
        assert "SYNTH" not in json.dumps(message)
    [device, _] = api.http.get(f"{V1}/push", headers=me.headers).json()["devices"]
    assert device["current"] and device["label"] == "Chrome · Android" and device["last_result"] == "sent" and device["last_success_at"]
    assert not api.conn.execute("SELECT 1 FROM push_subscriptions WHERE subscription_enc LIKE '%%googleapis%%'").fetchone()  # stored sealed


def test_the_name_only_when_the_patient_chose_it_and_two_medicines_are_one_message(api, me):  # noqa: F811
    _on(api, me.headers, Browser(), show_names=True)
    _due(api, me, n=2)
    service.fire_due(api.conn)
    post = Service()
    assert push.send_due(api.conn, post) == 1
    [(_, message, _, _)] = post.got
    assert sorted(message["n"]) == ["SYNTH-MED-01", "SYNTH-MED-02"] and message["c"] == 2 and len(message["r"]) == 2
    assert _status(api) == ["sent", "sent"]
    # one press cannot say that both were taken
    r = api.http.post(f"{V1}/push/answer", json={"token": message["a"], "action": "taken"})
    assert (r.status_code, r.json()["code"]) == (422, "invalid_action")


@pytest.mark.parametrize("kind, names", [("task", False), ("task", True), ("medicine", True)])
def test_what_the_patient_wrote_themself_reaches_the_phone_and_a_task_is_no_medicine(api, me, kind, names):  # noqa: F811
    _on(api, me.headers, Browser(), show_names=names)
    made = api.http.post(f"{V1}/reminders", headers=me.headers, json={"kind": kind, "text": "SYNTH-OWN-01", "times": ["08:00"]}).json()
    api.conn.execute("UPDATE reminders SET next_fire_at = %s WHERE id = %s", [NOW().replace(second=0, microsecond=0), made["id"]])
    assert service.fire_due(api.conn) == 1
    post = Service()
    assert push.send_due(api.conn, post) == 1
    message = post.got[0][1]
    assert message.get("o") == (1 if kind == "task" else None) and message.get("n") == (["SYNTH-OWN-01"] if names else None)
    assert api.http.post(f"{V1}/push/answer", json={"token": message["a"], "action": "snoozed"}).json() == {"written": True}
    assert _status(api) == ["sent", "pending"]  # once more in ten minutes


def test_two_rounds_at_the_same_moment_send_nothing_twice(api, me, connect):  # noqa: F811
    _on(api, me.headers, Browser())
    _due(api, me, n=3)
    post, conns = Service(), [connect() for _ in range(4)]
    start = threading.Barrier(4)

    def go(c):
        c.autocommit = True
        start.wait()
        service.fire_due(c)
        push.send_due(c, post)
    runs = [threading.Thread(target=go, args=(c,)) for c in conns]
    [t.start() for t in runs]
    [t.join() for t in runs]
    push.send_due(api.conn, post)
    assert len({g[3] for g in post.got}) == 1 and sum(g[1]["c"] for g in post.got) == 3  # every medicine told exactly once


def test_a_late_dose_is_dropped_and_a_busy_service_is_asked_again(api, me):  # noqa: F811
    _on(api, me.headers, Browser())
    _due(api, me, minutes_ago=45)
    post = Service(503, 201)
    service.fire_due(api.conn)
    assert push.send_due(api.conn, post) == 0 and not post.got and _status(api) == []  # the inbox has it; the phone does not ring hours later
    _due(api, me)
    service.fire_due(api.conn)
    assert push.send_due(api.conn, post) == 0 and _status(api) == ["pending"]
    assert push.send_due(api.conn, post) == 0 and len(post.got) == 1  # not at once
    api.conn.execute("UPDATE push_deliveries SET next_attempt_at = clock_timestamp()")
    assert push.send_due(api.conn, post) == 1 and _status(api) == ["sent"]
    assert post.got[0][1] == post.got[1][1]  # the same notice, so a phone that got both shows one
    # a dose that waited too long in the queue
    api.conn.execute("UPDATE push_deliveries SET status = 'pending', due_at = due_at - interval '40 minutes', next_attempt_at = clock_timestamp()")
    assert push.send_due(api.conn, post) == 0 and _status(api) == ["late"] and len(post.got) == 2


@pytest.mark.parametrize("change", ["paused", "ended", "push", "master", "corrected", "rejected"])
def test_nothing_is_sent_once_the_reminder_is_off_or_its_paper_is_no_longer_good(api, me, change):  # noqa: F811
    _on(api, me.headers, Browser())
    [rid] = _due(api, me)
    service.fire_due(api.conn)
    source = api.conn.execute("SELECT source_event_id FROM reminders WHERE id = %s", [rid]).fetchone()[0]
    if change in ("paused", "ended"):
        api.http.patch(f"{V1}/reminders/{rid}", headers=me.headers, json={"status": change})
    elif change == "push":
        assert api.http.patch(f"{V1}/reminders/{rid}", headers=me.headers, json={"push": False}).json()["push"] is False
    elif change == "master":
        api.http.put(f"{V1}/push/settings", headers=me.headers, json={"enabled": False, "show_names": False, "quiet_from": None, "quiet_to": None})
    elif change == "corrected":
        _ev(api.conn, me.id, "medication", {"name_as_written": "SYNTH-MED-09", "dose_instruction": "1+0+1"}, supersedes=source)
    else:
        api.conn.execute("ALTER TABLE documents DISABLE TRIGGER USER")
        api.conn.execute("UPDATE documents SET status = 'rejected' WHERE id = (SELECT source_document_id FROM events WHERE id = %s)", [source])
        api.conn.execute("ALTER TABLE documents ENABLE TRIGGER USER")
    post = Service()
    assert push.send_due(api.conn, post) == 0 and not post.got and _status(api) == ["cancelled"]


# ---- whose device

def test_a_signed_out_device_gets_nothing_and_a_new_person_on_it_never_gets_the_old_ones(api, me):  # noqa: F811
    browser, post = Browser(), Service()
    _on(api, me.headers, browser)
    _due(api, me)
    service.fire_due(api.conn)  # queued, not yet sent
    other = login(api, "+8801700000009", profile=PROFILE)  # the same device, and nobody signed out
    assert push.send_due(api.conn, post) == 0 and not post.got
    assert api.http.get(f"{V1}/push", headers=other).json()["devices"] == []
    _on(api, other, browser)
    _due(api, me)
    service.fire_due(api.conn)
    assert push.send_due(api.conn, post) == 0 and not post.got
    assert api.http.post(f"{V1}/auth/logout", headers=other).status_code == 204
    assert api.conn.execute("SELECT count(*) FROM push_subscriptions").fetchone()[0] == 0


def test_the_end_of_an_idle_session_keeps_the_reminders_and_signing_out_everywhere_ends_them(api, me):  # noqa: F811
    _on(api, me.headers, Browser())
    api.conn.execute("UPDATE refresh_tokens SET last_seen_at = clock_timestamp() - interval '1 day'")
    assert api.http.get(f"{V1}/push", headers=me.headers).status_code == 401  # idle: the session is over
    assert api.conn.execute("SELECT count(*) FROM push_subscriptions").fetchone()[0] == 1
    again = login(api, PATIENT_PHONE)
    assert len(api.http.get(f"{V1}/push", headers=again).json()["devices"]) == 1
    laptop = _enter(api, PATIENT_PHONE, "laptop")
    _on(api, laptop, Browser(2))
    sessions = {s["current"]: s["id"] for s in api.http.get(f"{V1}/auth/sessions", headers=laptop).json()["items"]}
    assert api.http.post(f"{V1}/auth/sessions/{sessions[False]}/revoke", headers=laptop).status_code == 204
    assert [d["current"] for d in api.http.get(f"{V1}/push", headers=laptop).json()["devices"]] == [True]
    assert api.http.post(f"{V1}/auth/logout-all", headers=laptop).status_code == 204
    assert api.conn.execute("SELECT count(*) FROM push_subscriptions").fetchone()[0] == 0


def test_a_device_the_push_service_no_longer_knows_is_removed_and_one_can_be_taken_off_the_list(api, me):  # noqa: F811
    _on(api, me.headers, Browser())
    _due(api, me)
    service.fire_due(api.conn)
    assert push.send_due(api.conn, Service(410)) == 0
    assert api.http.get(f"{V1}/push", headers=me.headers).json()["devices"] == []
    [device] = _on(api, me.headers, Browser(3))["devices"]
    other = _enter(api, "+8801700000009", "elsewhere", "register", profile=PROFILE)
    assert api.http.delete(f"{V1}/push/subscriptions/{device['id']}", headers=other).status_code == 404
    assert api.http.delete(f"{V1}/push/subscriptions/{device['id']}", headers=me.headers).status_code == 204
    assert api.http.get(f"{V1}/push", headers=me.headers).json()["devices"] == []


def test_deleting_the_account_stops_everything(api, me):  # noqa: F811
    _on(api, me.headers, Browser())
    _due(api, me)
    service.fire_due(api.conn)
    from types import SimpleNamespace
    sid = api.conn.execute("SELECT session_id FROM refresh_tokens LIMIT 1").fetchone()[0]
    erasure.request(api.conn, SimpleNamespace(id=me.id, role="patient", device_id="d", session_id=sid))
    post = Service()
    assert push.send_due(api.conn, post) == 0 and not post.got


def test_the_browser_changes_its_subscription_and_only_the_whole_old_one_proves_it(api, me):  # noqa: F811
    old, new = Browser(1), Browser(2)
    _on(api, me.headers, old)
    guess = {"endpoint": old.sub["endpoint"], "keys": new.sub["keys"]}
    assert api.http.post(f"{V1}/push/renew", json={"old": guess, "new": new.sub}).status_code == 404
    assert api.http.post(f"{V1}/push/renew", json={"old": old.sub, "new": {**new.sub, "endpoint": "https://evil.example/x"}}).status_code == 422
    assert api.http.post(f"{V1}/push/renew", json={"old": old.sub, "new": new.sub}).status_code == 204
    _due(api, me)
    service.fire_due(api.conn)
    post = Service()
    assert push.send_due(api.conn, post) == 1 and post.got[0][0] == new.sub["endpoint"]


# ---- the lock screen, the switches and the scheduler

def _message(api, me):  # noqa: F811
    _due(api, me)
    service.fire_due(api.conn)
    post = Service()
    assert push.send_due(api.conn, post) == 1
    return post.got[0][1]


def _log(api):  # noqa: F811
    return [a for (a,) in api.conn.execute("SELECT action FROM reminder_logs ORDER BY created_at").fetchall()]


def test_taken_on_the_lock_screen_is_written_once_without_a_session(api, me):  # noqa: F811
    _on(api, me.headers, Browser())
    token = _message(api, me)["a"]
    api.conn.execute("UPDATE refresh_tokens SET last_seen_at = clock_timestamp() - interval '1 day'")  # the app is closed and its session over
    press = lambda t, a: api.http.post(f"{V1}/push/answer", json={"token": t, "action": a})  # noqa: E731
    assert press(token, "taken").json() == {"written": True} and press(token, "taken").json() == {"written": False}
    assert press(token, "snoozed").json() == {"written": False} and _log(api) == ["taken"]
    assert press("wrong", "taken").status_code == 404 and press(None, "taken").status_code == 404
    entry = api.conn.execute("SELECT actor_id, reason FROM audit_logs WHERE action = 'reminders.adherence_log'").fetchall()
    assert entry == [(me.id, "taken")]


def test_in_ten_minutes_comes_once_even_in_quiet_hours_and_an_old_or_signed_out_notice_cannot_answer(api, me):  # noqa: F811
    _on(api, me.headers, Browser())
    first = _message(api, me)["a"]
    api.http.put(f"{V1}/push/settings", headers=me.headers, json={"enabled": True, "show_names": False, "quiet_from": "00:00", "quiet_to": "23:59", "accept_muted": True})
    for _ in range(2):
        assert api.http.post(f"{V1}/push/answer", json={"token": first, "action": "snoozed"}).status_code == 200
    due = [d for (d,) in api.conn.execute("SELECT due_at FROM push_deliveries WHERE status = 'pending'").fetchall()]
    assert len(due) == 1 and timedelta(minutes=8) < due[0] - NOW() <= timedelta(minutes=10) and _log(api) == ["snoozed"]
    assert push.send_due(api.conn, Service()) == 0  # not before its time
    api.conn.execute("UPDATE push_deliveries SET due_at = due_at - interval '3 hours', action = NULL WHERE status = 'sent'")
    assert api.http.post(f"{V1}/push/answer", json={"token": first, "action": "taken"}).status_code == 404
    api.http.post(f"{V1}/auth/logout", headers=me.headers)
    assert api.conn.execute("SELECT count(*) FROM push_deliveries").fetchone()[0] == 0


def test_quiet_hours_over_midnight_ask_before_they_cover_a_dose(api, me):  # noqa: F811
    _on(api, me.headers, Browser())
    [rid] = _due(api, me)  # 08:00
    night = {"enabled": True, "show_names": False, "quiet_from": "22:00", "quiet_to": "09:00"}
    r = api.http.put(f"{V1}/push/settings", headers=me.headers, json=night)
    assert (r.status_code, r.json()["code"], r.json()["details"]) == (409, "would_mute", {"times": ["08:00"]})
    assert api.http.put(f"{V1}/push/settings", headers=me.headers, json={**night, "accept_muted": True}).status_code == 200
    assert api.http.put(f"{V1}/push/settings", headers=me.headers, json={**night, "show_names": True}).status_code == 200  # not asked again
    day = datetime(2026, 12, 28, 0, 0, tzinfo=push.BD)
    settings = {"quiet_from": "22:00", "quiet_to": "09:00"}
    assert [h for h in range(24) if push._quiet((day + timedelta(hours=h)).strftime("%H:%M"), settings)] == [*range(9), 22, 23]
    assert not push._quiet("08:00", {"quiet_from": None, "quiet_to": None}) and push._quiet("13:00", {"quiet_from": "13:00", "quiet_to": "15:00"})
    api.conn.execute("UPDATE push_settings SET quiet_from = '00:00', quiet_to = '23:59'")
    service.fire_due(api.conn)
    assert _status(api) == []
    assert api.conn.execute("SELECT count(*) FROM notifications WHERE template_id = 'REMINDER_PLACEHOLDER'").fetchone()[0] == 1  # the inbox has it
    for bad in ({}, {**night, "quiet_to": None}, {**night, "quiet_to": "22:00"}, {**night, "quiet_from": "25:00"}, {**night, "enabled": "yes"}):
        assert api.http.put(f"{V1}/push/settings", headers=me.headers, json=bad).status_code == 422


def test_a_test_message_and_a_server_without_a_key(api, me, monkeypatch):  # noqa: F811
    assert api.http.post(f"{V1}/push/test", headers=me.headers).status_code == 409  # this device is not on
    _on(api, me.headers, Browser())
    codes = []
    monkeypatch.setattr(push, "_post", lambda sub, message, ttl, topic: codes.append(message) or 201)
    assert api.http.post(f"{V1}/push/test", headers=me.headers).json() == {"result": "sent"}
    assert api.http.post(f"{V1}/push/test", headers=me.headers).status_code == 409 and codes == [{"k": "test", "l": "bn"}]  # not twice in a row
    monkeypatch.delenv("VAPID_PRIVATE_KEY")
    assert api.http.get(f"{V1}/push", headers=me.headers).json()["public_key"] is None and push.send_due(api.conn) == 0
    assert api.http.post(f"{V1}/push/subscriptions", headers=me.headers, json=Browser().sub).status_code == 503
    monkeypatch.setenv("VAPID_PRIVATE_KEY", base64.b64encode(b"short").decode())
    with pytest.raises(RuntimeError):
        push.private_key()


def test_the_dispatch_route_needs_its_secret_in_a_header(api, me, monkeypatch):  # noqa: F811
    url = f"{V1}/internal/dispatch"
    monkeypatch.delenv("DISPATCH_SECRET", raising=False)
    assert api.http.post(url).status_code == 404
    monkeypatch.setenv("DISPATCH_SECRET", "s" * 32)
    assert api.http.post(url).status_code == 401 and api.http.post(f"{url}?secret={'s' * 32}").status_code == 401
    _on(api, me.headers, Browser())
    _due(api, me)
    monkeypatch.setattr(push, "_post", Service())
    head = {"X-Dispatch-Secret": "s" * 32}
    assert [api.http.post(url, headers=head).json()["pushed"] for _ in range(2)] == [1, 0]
