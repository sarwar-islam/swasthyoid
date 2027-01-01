"""Web push for the patient's own medicine reminders (owner request 2026-12-26, replaces "no push"): RFC 8030, 8291 and 8292 with the
libraries already here. No paid service and no account anywhere: the browser's own push service carries a message only this device can open.

- A device is subscribed by its signed-in patient. Signing out by hand, on this device or everywhere, deletion of the account, a sign-in by
  anyone else on the device, or the push service saying 404 or 410 removes it. The end of an idle session does not: a reminder must
  reach a closed app.
- One row per reminder, due time and device (UNIQUE), so runs at the same moment queue nothing twice; what falls due together on one device goes out
  as one message. A run claims a device's rows under a lock and calls the push service with no lock held.
- A message later than LATE is dropped, never delivered hours later. Before each sending the reminder, its verified source and the patient's
  switches are looked at again.
- The message names no medicine unless the patient chose that. Addresses and keys are stored encrypted and never logged.
- "Taken" and "in 10 minutes" on the lock screen work without a session: the message carries a token for that one notice (use_action).

shortcut: messages go out one after another; send them side by side when hundreds of devices are due in the same minute.
"""
import base64
import json
import logging
import os
import re
import secrets
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

import httpx
import jwt
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from psycopg.rows import dict_row

from swasthyoid import pii
from swasthyoid.core import guardians

log = logging.getLogger(__name__)

# The push services of Chrome and Edge on Android, Firefox, Edge on Windows, and Safari. Nothing else is ever called (no SSRF).
HOSTS = re.compile(r"fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com")
BD = timezone(timedelta(hours=6))
# engineering limits, not clinical values
LATE = timedelta(minutes=30)
SNOOZE = timedelta(minutes=10)
ACTION_TTL = timedelta(hours=2)
LEASE = timedelta(minutes=2)
BACKOFF = timedelta(seconds=30)
MAX_DEVICES = 10
TEST_EVERY = timedelta(seconds=10)


class Invalid(Exception):
    """422: invalid_subscription, invalid_settings, invalid_action."""


class WouldMute(Exception):
    """409: the quiet hours cover these dose times and the patient has not said that is fine."""


def _b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _bytes(text):
    return base64.b64decode(text + "=" * (-len(text) % 4), altchars=b"-_", validate=True)


def private_key():
    """VAPID_PRIVATE_KEY (devtools/vapid.py makes one), or None: then the server offers no push. RuntimeError for a malformed one."""
    raw = os.environ.get("VAPID_PRIVATE_KEY")
    if not raw:
        return None
    try:
        data = _bytes(raw)
        if len(data) != 32:
            raise ValueError
        return ec.derive_private_key(int.from_bytes(data, "big"), ec.SECP256R1())
    except ValueError:
        raise RuntimeError("VAPID_PRIVATE_KEY must be the 32-byte key devtools/vapid.py prints") from None


def _point(key):
    return key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


def public_key():
    key = private_key()
    return key and _b64(_point(key))


def checked(raw):
    """A browser's PushSubscription as {endpoint, p256dh, auth}; Invalid unless it is https on a known push service with usable keys."""
    try:
        endpoint, keys = raw["endpoint"], raw["keys"]
        url = urlsplit(endpoint)
        if not (len(endpoint) <= 2000 and url.scheme == "https" and HOSTS.fullmatch(url.netloc) and url.path.strip("/")):
            raise ValueError
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), _bytes(keys["p256dh"]))
        if len(_bytes(keys["auth"])) != 16:
            raise ValueError
        return {"endpoint": endpoint, "p256dh": keys["p256dh"], "auth": keys["auth"]}
    except (KeyError, TypeError, ValueError, AttributeError):
        raise Invalid("invalid_subscription") from None


def seal(message, p256dh, auth, *, salt=None, ours=None):
    """The aes128gcm body of RFC 8291: one record only this browser can open."""
    ours, salt = ours or ec.generate_private_key(ec.SECP256R1()), salt or secrets.token_bytes(16)
    theirs = _bytes(p256dh)
    shared = ours.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), theirs))

    def derive(length, salt, info, secret):
        return HKDF(algorithm=hashes.SHA256(), length=length, salt=salt, info=info).derive(secret)

    secret = derive(32, _bytes(auth), b"WebPush: info\0" + theirs + _point(ours), shared)
    key = derive(16, salt, b"Content-Encoding: aes128gcm\0", secret)
    nonce = derive(12, salt, b"Content-Encoding: nonce\0", secret)
    return salt + (4096).to_bytes(4, "big") + bytes([65]) + _point(ours) + AESGCM(key).encrypt(nonce, message + b"\x02", None)


def _post(sub, message, ttl, topic):
    """The push service's status code, or 0 when it could not be reached."""
    url, key = urlsplit(sub["endpoint"]), private_key()
    token = jwt.encode({"aud": f"https://{url.netloc}", "exp": int(time.time()) + 12 * 3600,
                        "sub": os.environ.get("VAPID_SUBJECT") or "https://swasthyoid.vercel.app"}, key, algorithm="ES256")
    try:
        return httpx.post(sub["endpoint"], content=seal(json.dumps(message).encode(), sub["p256dh"], sub["auth"]), timeout=10, follow_redirects=False,
                          headers={"Authorization": f"vapid t={token}, k={_b64(_point(key))}", "Content-Encoding": "aes128gcm", "TTL": str(ttl),
                                   "Content-Type": "application/octet-stream", "Urgency": "high", "Topic": topic}).status_code
    except httpx.HTTPError:
        return 0


def _result(code):
    return ("sent" if 200 <= code < 300 else "gone" if code in (404, 410) else "again" if code in (0, 408, 429) or code >= 500 else "failed")


# ---- devices

def _endpoint_hash(endpoint):
    return pii.secret_hash("push:" + endpoint)


def subscribe(conn, patient_id, device_id, raw, label, lang):
    """This device of the signed-in patient; whoever had this browser before no longer does."""
    sub = checked(raw)
    with conn.transaction():
        conn.execute("DELETE FROM push_subscriptions WHERE endpoint_hash = %s AND (patient_id, device_id) <> (%s, %s)",
                     [_endpoint_hash(sub["endpoint"]), patient_id, device_id])
        new = conn.execute(
            """INSERT INTO push_subscriptions (patient_id, device_id, endpoint_hash, subscription_enc, device_label, lang) VALUES (%s, %s, %s, %s, %s, %s)
               ON CONFLICT (patient_id, device_id) DO UPDATE SET endpoint_hash = EXCLUDED.endpoint_hash,
                   subscription_enc = EXCLUDED.subscription_enc, device_label = EXCLUDED.device_label, lang = EXCLUDED.lang RETURNING id""",
            [patient_id, device_id, _endpoint_hash(sub["endpoint"]), pii.encrypt(json.dumps(sub)), label, "en" if lang == "en" else "bn"]).fetchone()[0]
        conn.execute("DELETE FROM push_subscriptions WHERE patient_id = %s AND id NOT IN (SELECT id FROM push_subscriptions WHERE patient_id = %s "
                     "ORDER BY created_at DESC, id LIMIT %s)", [patient_id, patient_id, MAX_DEVICES])
    return new


def replace(conn, old, new):
    """The browser changed its own subscription (pushsubscriptionchange), with no session at hand: whoever knows the whole old one, keys
    included, is that browser. False when nobody has the old one."""
    old, new = checked(old), checked(new)
    with conn.transaction():
        row = conn.execute("SELECT id, subscription_enc FROM push_subscriptions WHERE endpoint_hash = %s FOR UPDATE",
                           [_endpoint_hash(old["endpoint"])]).fetchone()
        if row is None or not secrets.compare_digest(pii.decrypt(row[1]), json.dumps(old)):
            return False
        conn.execute("DELETE FROM push_subscriptions WHERE endpoint_hash = %s AND id <> %s", [_endpoint_hash(new["endpoint"]), row[0]])
        conn.execute("UPDATE push_subscriptions SET endpoint_hash = %s, subscription_enc = %s WHERE id = %s",
                     [_endpoint_hash(new["endpoint"]), pii.encrypt(json.dumps(new)), row[0]])
        return True


def forget(conn, patient_id, *, device_id=None, but_device_id=None, subscription_id=None):
    """Stop sending to this patient's devices: all of them, or the one named, or all but one. Returns how many."""
    return conn.execute("DELETE FROM push_subscriptions WHERE patient_id = %s AND (%s::text IS NULL OR device_id = %s) "
                        "AND (%s::text IS NULL OR device_id <> %s) AND (%s::uuid IS NULL OR id = %s)",
                        [patient_id, device_id, device_id, but_device_id, but_device_id, subscription_id, subscription_id]).rowcount


def forget_others_here(conn, subject_id, device_id):
    """Someone signed in on this device: it gets nobody else's reminders from now on."""
    conn.execute("DELETE FROM push_subscriptions WHERE device_id = %s AND patient_id <> %s", [device_id, subject_id])


# ---- the patient's switches

def _quiet(at, settings):
    """Is this "HH:MM" inside the quiet hours? They may run over midnight."""
    a, b = settings["quiet_from"], settings["quiet_to"]
    return bool(a) and (a <= at < b if a < b else at >= a or at < b)


def _settings(conn, patient_id):
    return conn.cursor(row_factory=dict_row).execute(
        "SELECT enabled, show_names, quiet_from, quiet_to FROM push_settings WHERE patient_id = %s", [patient_id]).fetchone() \
        or {"enabled": False, "show_names": False, "quiet_from": None, "quiet_to": None}


def view(conn, patient_id, device_id):
    devices = conn.cursor(row_factory=dict_row).execute(
        "SELECT id, device_label AS label, device_id = %s AS current, created_at, last_success_at, last_tried_at, last_result "
        "FROM push_subscriptions WHERE patient_id = %s ORDER BY current DESC, created_at DESC", [device_id, patient_id]).fetchall()
    return {"public_key": public_key(), **_settings(conn, patient_id), "devices": devices}


def _dose_times(conn, patient_id):
    """Of the patient and of whoever they look after: all of these reach their phone."""
    people = [patient_id, *(d["patient_id"] for d in guardians.of(conn, patient_id))]
    return sorted({t for (times,) in conn.execute("SELECT times FROM reminders WHERE patient_id = ANY(%s) AND status = 'active' AND push",
                                                  [people]).fetchall() for t in times})


def save_settings(conn, patient_id, body):
    """{enabled, show_names, quiet_from, quiet_to}, and accept_muted when the quiet hours cover a dose time and that is meant."""
    a, b = body.get("quiet_from"), body.get("quiet_to")
    clock = r"([01][0-9]|2[0-3]):[0-5][0-9]"
    if not (isinstance(body.get("enabled"), bool) and isinstance(body.get("show_names"), bool)
            and (a is None and b is None or isinstance(a, str) and isinstance(b, str) and a != b
                 and re.fullmatch(clock, a) and re.fullmatch(clock, b))):
        raise Invalid("invalid_settings")
    new = {"enabled": body["enabled"], "show_names": body["show_names"], "quiet_from": a, "quiet_to": b}
    before = _settings(conn, patient_id)
    muted = [t for t in _dose_times(conn, patient_id) if _quiet(t, new)]
    if muted and (a, b) != (before["quiet_from"], before["quiet_to"]) and body.get("accept_muted") is not True:
        raise WouldMute(muted)
    conn.execute("""INSERT INTO push_settings (patient_id, enabled, show_names, quiet_from, quiet_to) VALUES (%s, %s, %s, %s, %s)
                    ON CONFLICT (patient_id) DO UPDATE SET enabled = EXCLUDED.enabled, show_names = EXCLUDED.show_names,
                        quiet_from = EXCLUDED.quiet_from, quiet_to = EXCLUDED.quiet_to, updated_at = clock_timestamp()""", [patient_id, *new.values()])


# ---- sending

def enqueue(conn, patient_id, reminder_id, due_at, *, asked_for=False):
    """One row per device for this reminder and due time; the same again changes nothing. `asked_for`: the patient said "in 10 minutes",
    so quiet hours do not count. A time long gone (the server slept) is not queued."""
    phone_of = guardians.guardian_of(conn, patient_id) or patient_id  # someone without a phone is reminded through their guardian's
    settings = _settings(conn, phone_of)
    if not settings["enabled"] or due_at <= datetime.now(timezone.utc) - LATE or not asked_for and _quiet(due_at.astimezone(BD).strftime("%H:%M"), settings):
        return
    conn.execute("""INSERT INTO push_deliveries (subscription_id, patient_id, reminder_id, due_at, next_attempt_at)
                    SELECT s.id, r.patient_id, r.id, %s, %s FROM push_subscriptions s, reminders r
                    WHERE s.patient_id = %s AND r.patient_id = %s AND r.id = %s AND r.push ON CONFLICT DO NOTHING""",
                 [due_at, due_at, phone_of, patient_id, reminder_id])


def enqueue_notice(conn, patient_id, notice, now):
    """A plain message that names nothing ("vaccine"), to each device; not in the quiet hours, the inbox has it then."""
    phone_of = guardians.guardian_of(conn, patient_id) or patient_id
    settings = _settings(conn, phone_of)
    if settings["enabled"] and not _quiet(now.astimezone(BD).strftime("%H:%M"), settings):
        conn.execute("INSERT INTO push_deliveries (subscription_id, patient_id, notice, due_at, next_attempt_at) "
                     "SELECT id, %s, %s, %s, %s FROM push_subscriptions WHERE patient_id = %s", [patient_id, notice, now, now, phone_of])


def _claim(conn):
    """One device's due rows for one attempt; the lock on the device keeps two runs from taking parts of the same message."""
    with conn.transaction():
        sub = conn.execute("""SELECT id FROM push_subscriptions s WHERE EXISTS (SELECT 1 FROM push_deliveries d WHERE d.subscription_id = s.id
                                AND d.status = 'pending' AND d.next_attempt_at <= clock_timestamp()) LIMIT 1 FOR UPDATE SKIP LOCKED""").fetchone()
        if sub is None:
            return None
        return conn.cursor(row_factory=dict_row).execute(
            """UPDATE push_deliveries SET attempts = attempts + 1, next_attempt_at = clock_timestamp() + %s
               WHERE subscription_id = %s AND status = 'pending' AND next_attempt_at <= clock_timestamp()
               RETURNING id, subscription_id, patient_id, reminder_id, notice, due_at, attempts""", [LEASE, sub[0]]).fetchall()


# the phone is the patient's own, or that of the person who still looks after them
_THEIRS = "s.patient_id = d.patient_id OR s.patient_id = (SELECT guardian_id FROM guardianships g WHERE g.patient_id = d.patient_id AND g.ended_at IS NULL)"


def _still_wanted(conn, rows):
    """{delivery id: (the medicine's name as written, kind)} of the rows whose reminder is on and whose source is still a verified paper, or that
    the patient wrote themself; a notice has no name."""
    return {i: (name, kind) for i, name, kind in conn.execute(
        f"""SELECT d.id, CASE WHEN e.id IS NULL THEN r.as_written ELSE e.payload->>'name_as_written' END, r.kind
             FROM push_deliveries d JOIN reminders r ON r.id = d.reminder_id JOIN push_subscriptions s ON s.id = d.subscription_id
             JOIN push_settings p ON p.patient_id = s.patient_id LEFT JOIN events e ON e.id = r.source_event_id LEFT JOIN documents o ON o.id = e.source_document_id
           WHERE d.id = ANY(%s) AND r.status = 'active' AND r.push AND p.enabled AND (r.source_event_id IS NULL OR e.verification_status = 'document_verified'
             AND (o.id IS NULL OR o.status = 'verified') AND NOT EXISTS (SELECT 1 FROM events n WHERE n.supersedes = e.id))
             AND ({_THEIRS})
           UNION ALL SELECT d.id, NULL, NULL FROM push_deliveries d JOIN push_subscriptions s ON s.id = d.subscription_id JOIN push_settings p ON p.patient_id = s.patient_id
           WHERE d.id = ANY(%s) AND d.notice IS NOT NULL AND p.enabled AND ({_THEIRS})""", [[r["id"] for r in rows]] * 2).fetchall()}


def _finish(conn, rows, status, token_hash=None, retry=None):
    # only while this run's claim stands: after its lease another run may have the rows
    conn.execute("UPDATE push_deliveries SET status = %s, token_hash = %s, next_attempt_at = coalesce(%s, next_attempt_at) "
                 "WHERE id = ANY(%s) AND status = 'pending' AND attempts = %s",
                 [status, token_hash, retry, [r["id"] for r in rows], rows[0]["attempts"]])


def _outcome(conn, subscription_id, result):
    if result == "gone":  # the browser took its permission back, or the app's data was cleared
        conn.execute("DELETE FROM push_subscriptions WHERE id = %s", [subscription_id])
        return
    conn.execute("UPDATE push_subscriptions SET last_result = %s, last_tried_at = clock_timestamp(), "
                 "last_success_at = CASE WHEN %s = 'sent' THEN clock_timestamp() ELSE last_success_at END WHERE id = %s", [result, result, subscription_id])


def _send_group(conn, rows, post):
    """The rows of one device and due time, as one message."""
    wanted, now = _still_wanted(conn, rows), datetime.now(timezone.utc)
    gone, rows = [r for r in rows if r["id"] not in wanted], [r for r in rows if r["id"] in wanted]
    if gone:
        _finish(conn, gone, "cancelled")
    if not rows:
        return 0
    first, late_at = rows[0], rows[0]["due_at"] + LATE
    if now >= late_at:
        _finish(conn, rows, "late")
        _outcome(conn, first["subscription_id"], "late")
        return 0
    stored = conn.execute("SELECT subscription_enc, lang, show_names, patient_id FROM push_subscriptions JOIN push_settings USING (patient_id) WHERE id = %s",
                          [first["subscription_id"]]).fetchone()
    if stored is None:
        return 0
    about = f"{first['subscription_id']}:{first['due_at'].astimezone(timezone.utc).isoformat()}{first['notice'] or ''}"
    family = stored[3] != first["patient_id"]  # for someone they look after: a notice of its own that says so, never whose
    if family:
        about += str(first["patient_id"])
    token = pii.secret_hash("push-action:" + about)  # the same at every attempt: one that seemed to fail may have arrived
    message = {"k": "dose", "l": stored[1], "t": first["due_at"].astimezone(BD).strftime("%H:%M"), "a": token, "c": len(rows),
               "g": pii.secret_hash("push-tag:" + about)[:16], "r": [r["reminder_id"] for r in rows[:20]],
               **({"n": [wanted[r["id"]][0][:60] for r in rows[:5]]} if stored[2] else {}),
               **({"o": 1} if any(wanted[r["id"]][1] == "task" for r in rows) else {})} if not first["notice"] else {
               "k": first["notice"], "l": stored[1], "g": pii.secret_hash("push-tag:" + about)[:16]}
    if family:
        message["f"] = 1
    # a message holds 4 KB at most
    result = _result(post(json.loads(pii.decrypt(stored[0])), message, max(int((late_at - now).total_seconds()), 1),
                          pii.secret_hash("push-topic:" + about)[:32]))
    retry = now + BACKOFF * 2 ** (first["attempts"] - 1)
    if result == "again" and retry < late_at:
        _finish(conn, rows, "pending", retry=retry)
    else:
        _finish(conn, rows, "sent" if result == "sent" else "failed", pii.secret_hash(token))
    _outcome(conn, first["subscription_id"], "failed" if result == "again" else result)
    return result == "sent"


def send_due(conn, post=None, limit=500):
    """Send what is due and return how many messages the push services took. Safe from several runs at once."""
    if private_key() is None:
        return 0
    sent = 0
    for _ in range(limit):
        rows = _claim(conn)
        if rows is None:
            break
        groups = {}
        for r in rows:
            groups.setdefault((r["due_at"], r["attempts"], r["notice"], r["patient_id"]), []).append(r)
        for group in groups.values():
            sent += _send_group(conn, group, post or _post)
        conn.execute("DELETE FROM push_deliveries WHERE due_at < clock_timestamp() - interval '7 days'")
    return sent


def send_test(conn, patient_id, device_id, post=None):
    """A test to this device now: "sent" (the push service took it), "failed", "gone", or None when this device gets none or was just tested."""
    row = conn.execute("UPDATE push_subscriptions SET last_tried_at = clock_timestamp() WHERE patient_id = %s AND device_id = %s "
                       "AND (last_tried_at IS NULL OR last_tried_at < clock_timestamp() - %s) RETURNING id, subscription_enc, lang",
                       [patient_id, device_id, TEST_EVERY]).fetchone()
    if row is None or private_key() is None:
        return None
    result = _result((post or _post)(json.loads(pii.decrypt(row[1])), {"k": "test", "l": row[2]}, 60, "test"))
    result = "failed" if result == "again" else result
    _outcome(conn, row[0], result)
    return result


def use_action(conn, token, action):
    """The rows behind a lock-screen button, once: [] when that notice was already answered. LookupError for a token that is unknown,
    older than ACTION_TTL, or of a device that signed out. Several medicines in one notice cannot be marked taken together."""
    rows = conn.cursor(row_factory=dict_row).execute(
        """SELECT d.id, d.reminder_id, d.patient_id, d.action, s.device_id, s.patient_id AS phone_of FROM push_deliveries d JOIN push_subscriptions s ON s.id = d.subscription_id
           WHERE d.token_hash = %s AND d.due_at > clock_timestamp() - %s ORDER BY d.reminder_id FOR UPDATE OF d""",
        [pii.secret_hash(str(token)), ACTION_TTL]).fetchall()
    if not rows:
        raise LookupError("no such notice")
    if action not in ("taken", "snoozed") or action == "taken" and len(rows) > 1:
        raise Invalid("invalid_action")
    if any(r["action"] for r in rows):
        return []
    conn.execute("UPDATE push_deliveries SET action = %s WHERE id = ANY(%s)", [action, [r["id"] for r in rows]])
    return rows
