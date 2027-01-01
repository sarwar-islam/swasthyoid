"""M8 reminders: propose from verified events, switch on, pause, stop, and log (P8; FRD M8).

- A proposal comes only from a current `document_verified` event and repeats its words; no dose or time is inferred.
- The patient may also write one themself: a medicine with no paper, or something to do such as "measure blood pressure" (owner decision
  2027-01-01). It repeats their words, has no source event, and is labelled as their own. It is no record entry: the safety checks, the
  timeline and the doctor do not get it.
- Nothing is active until the patient says so. A source that was corrected, or a follow-up day that has passed, ends it.
- The patient picks the clock times themself; fire_due() then writes an inbox notice at each one. No quiet hours:
  a notice comes only at a time the patient picked.
- REVIEWER-PENDING: clock times for a written frequency, and when a written duration is over, so no time is ever suggested and
  a medicine reminder ends only when the patient stops it.
- The patient may count a medicine (stock): "taken" lowers their own count, and one inbox notice says when it reaches the number they
  chose. Nothing is worked out from the prescription, and the notice does not name the medicine.
- The same notice goes to the phone's own screen where the patient turned that on (core/push.py). No SMS or email.
- PLACEHOLDER: no `test` proposals. The verified fields hold test results, not advised tests.
"""
import re
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from swasthyoid.core import audit, events_provenance, guardians, notification, push
from swasthyoid.vitals.readings import BD, CLOCK_SKEW

ALLOWED = {"proposed": ("active", "ended"), "active": ("paused", "ended"), "paused": ("active", "ended"), "ended": ()}
ACTIONS = ("taken", "skipped", "snoozed")
MAX_TIMES = 6  # engineering limit, not a clinical value
MAX_STOCK = 9999  # the same
MAX_OWN = 30  # the same: self-written reminders that have not ended
TIMED = ("medicine", "task")  # the kinds with clock times; a follow-up is a day
KINDS = {"medication": "medicine", "follow_up": "follow_up"}  # event type -> reminder kind
_MEDICINE_FIELDS = ("name_as_written", "strength", "form", "dose_instruction", "duration")


class Invalid(Exception):
    """422: invalid_action, invalid_time, invalid_times, invalid_stock, invalid_push."""


class Conflict(Exception):
    """409: not_allowed_state."""


def _today():
    return datetime.now(BD).date()


def _as_written(event):
    p = event["payload"]
    if event["event_type"] == "follow_up":
        return p.get("follow_up_date")
    # R9, REVIEWER-PENDING (docs/PRESCRIPTION_READING_PLAN.md 7.2): no reminder from a medicine name alone; written dose,
    # frequency or duration text is needed. The clinical reviewer decides what counts as enough schedule.
    if not p.get("name_as_written") or not (p.get("dose_instruction") or p.get("duration")):
        return None
    return " · ".join(p[f] for f in _MEDICINE_FIELDS if p.get(f))


def _record(conn, action, reminder, patient_id, actor_id, actor_role, device_id=None, reason=None):
    # reminder ids are text and resource_id is a uuid, so the entry points at the verified source event; a self-written one has none
    audit.append(conn, action=action, result="allow", actor_id=actor_id, actor_role=actor_role, device_id=device_id,
                 patient_id=patient_id, resource_type="reminder", resource_id=reminder["source_event_id"], reason=reason)


def _end_outdated(conn, patient_id):
    rows = conn.cursor(row_factory=dict_row).execute(
        """UPDATE reminders r SET status = 'ended', updated_at = clock_timestamp() FROM events e
           WHERE e.id = r.source_event_id AND r.patient_id = %s AND r.status <> 'ended'
             AND ((r.kind = 'follow_up' AND e.event_date < %s) OR EXISTS (SELECT 1 FROM events n WHERE n.supersedes = e.id))
           RETURNING r.source_event_id""", [patient_id, _today()]).fetchall()
    for row in rows:
        # the patient's own request triggers this; without an actor their access history would show an "unknown user"
        _record(conn, "reminders.source_ended", row, patient_id, patient_id, "patient", reason="automatic")


def generate_proposals(conn, patient_id):
    """End outdated reminders and propose one for each verified event that has none. Returns the new proposals."""
    new = []
    with conn.transaction():
        _end_outdated(conn, patient_id)
        for e in events_provenance.current_events(conn, patient_id):
            kind = KINDS.get(e["event_type"])
            if kind is None or e["verification_status"] != "document_verified":
                continue
            text = _as_written(e)
            if not text or (kind == "follow_up" and e["event_date"] < _today()):
                continue
            row = conn.execute(
                "INSERT INTO reminders (id, patient_id, kind, as_written, source_event_id) VALUES (%s, %s, %s, %s, %s) "
                "ON CONFLICT (source_event_id) DO NOTHING RETURNING id",
                [f"r-{uuid4().hex}", patient_id, kind, text, e["id"]]).fetchone()
            if row:
                new.append(row[0])
        return [r for r in list_reminders(conn, patient_id) if r["id"] in new] if new else []


def list_reminders(conn, patient_id):
    """The patient's reminders, newest first, each with its log, newest first."""
    return conn.cursor(row_factory=dict_row).execute(
        """SELECT r.id, r.kind, r.status, r.as_written, r.times, r.push, r.source_event_id,
                  CASE WHEN r.stock_left IS NOT NULL THEN
                      jsonb_build_object('left', r.stock_left, 'each', r.stock_each, 'warn_at', r.stock_warn_at) END AS stock,
                  coalesce((SELECT jsonb_agg(jsonb_build_object('action', l.action, 'at', l.at) ORDER BY l.at DESC, l.created_at DESC)
                            FROM reminder_logs l WHERE l.reminder_id = r.id), '[]'::jsonb) AS log
           FROM reminders r WHERE r.patient_id = %s ORDER BY r.created_at DESC, r.id""", [patient_id]).fetchall()


def create_own(conn, patient_id, kind, text, times, actor):
    """A reminder the patient wrote themself, on at once: making it is their yes. Needs a time, or it would never come."""
    times = _checked_times(times)
    if not times:
        raise Invalid("invalid_times")
    with conn.transaction():
        if conn.execute("SELECT count(*) FROM reminders WHERE patient_id = %s AND source_event_id IS NULL AND status <> 'ended'",
                        [patient_id]).fetchone()[0] >= MAX_OWN:
            raise Conflict("too_many_own")
        new = f"r-{uuid4().hex}"
        conn.execute("INSERT INTO reminders (id, patient_id, kind, status, as_written, times, next_fire_at) VALUES (%s, %s, %s, 'active', %s, %s, %s)",
                     [new, patient_id, kind, text, Jsonb(times), _next_fire(times)])
        _record(conn, "reminders.create", {"source_event_id": None}, patient_id, actor.id, actor.role, actor.device_id, kind)
        return _view(conn, new, patient_id)


def _locked(conn, reminder_id, patient_id):
    row = conn.cursor(row_factory=dict_row).execute(
        "SELECT * FROM reminders WHERE id = %s AND patient_id = %s FOR UPDATE", [reminder_id, patient_id]).fetchone()
    if row is None:
        raise LookupError("reminder not found")
    return row


def _view(conn, reminder_id, patient_id):
    return next(r for r in list_reminders(conn, patient_id) if r["id"] == reminder_id)


def update_status(conn, reminder_id, patient_id, next_status, actor):
    with conn.transaction():
        _end_outdated(conn, patient_id)
        row = _locked(conn, reminder_id, patient_id)
        if next_status not in ALLOWED[row["status"]]:
            raise Conflict("not_allowed_state")
        conn.execute("UPDATE reminders SET status = %s, next_fire_at = %s, updated_at = clock_timestamp() WHERE id = %s",
                     [next_status, _next_fire(row["times"]) if next_status == "active" else None, reminder_id])
        _record(conn, "reminders.status_change", row, patient_id, actor.id, actor.role, actor.device_id,
               f"{row['status']} -> {next_status}")
        return _view(conn, reminder_id, patient_id)


def pause_all(conn, patient_id, actor):
    for (reminder_id,) in conn.execute("SELECT id FROM reminders WHERE patient_id = %s AND status = 'active'", [patient_id]).fetchall():
        update_status(conn, reminder_id, patient_id, "paused", actor)


def _next_fire(times, after=None):
    """The first of the "HH:MM" times (Bangladesh) after `after` (now)."""
    after = (after or datetime.now(BD)).astimezone(BD)
    slots = [after.replace(hour=int(t[:2]), minute=int(t[3:]), second=0, microsecond=0) for t in times]
    return min((s if s > after else s + timedelta(days=1) for s in slots), default=None)


def _checked_times(times):
    if not (isinstance(times, list) and len(times) <= MAX_TIMES
            and all(isinstance(t, str) and re.fullmatch(r"([01][0-9]|2[0-3]):[0-5][0-9]", t) for t in times)):
        raise Invalid("invalid_times")
    return sorted(set(times))


def set_times(conn, reminder_id, patient_id, times, actor):
    """The clock times the patient picked for a reminder that is switched on; an empty list means no notices."""
    with conn.transaction():
        _end_outdated(conn, patient_id)
        row = _locked(conn, reminder_id, patient_id)
        if row["status"] != "active" or row["kind"] not in TIMED:
            raise Conflict("not_allowed_state")
        times = _checked_times(times)
        conn.execute("UPDATE reminders SET times = %s, next_fire_at = %s, updated_at = clock_timestamp() WHERE id = %s",
                     [Jsonb(times), _next_fire(times), reminder_id])
        _record(conn, "reminders.times_change", row, patient_id, actor.id, actor.role, actor.device_id)
        return _view(conn, reminder_id, patient_id)


def set_push(conn, reminder_id, patient_id, on, actor):
    """May this medicine's times come to the phone's own screen? The inbox gets them either way."""
    with conn.transaction():
        row = _locked(conn, reminder_id, patient_id)
        if not isinstance(on, bool):
            raise Invalid("invalid_push")
        conn.execute("UPDATE reminders SET push = %s, updated_at = clock_timestamp() WHERE id = %s", [on, reminder_id])
        _record(conn, "reminders.push_change", row, patient_id, actor.id, actor.role, actor.device_id, "on" if on else "off")
        return _view(conn, reminder_id, patient_id)


def _count(value):
    """A number of tablets, spoons or puffs as the patient typed it, to two decimals; Invalid for anything else."""
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= MAX_STOCK:  # also refuses NaN
        raise Invalid("invalid_stock")
    return round(Decimal(str(value)), 2)


def set_stock(conn, reminder_id, patient_id, stock, actor):
    """The patient's own count of a medicine that is switched on: {left, each, warn_at}; None stops counting."""
    with conn.transaction():
        _end_outdated(conn, patient_id)
        row = _locked(conn, reminder_id, patient_id)
        if row["status"] != "active" or row["kind"] != "medicine":
            raise Conflict("not_allowed_state")
        if stock is None:
            values = [None, None, None]
        elif isinstance(stock, dict) and set(stock) == {"left", "each", "warn_at"}:
            values = [_count(stock[k]) for k in ("left", "each", "warn_at")]
            if not values[1]:
                raise Invalid("invalid_stock")
        else:
            raise Invalid("invalid_stock")
        conn.execute("UPDATE reminders SET stock_left = %s, stock_each = %s, stock_warn_at = %s, updated_at = clock_timestamp() "
                     "WHERE id = %s", [*values, reminder_id])
        _record(conn, "reminders.stock_change", row, patient_id, actor.id, actor.role, actor.device_id, None if stock else "cleared")
        return _view(conn, reminder_id, patient_id)


def _use_stock(conn, row, patient_id):
    """One "taken" from the patient's count; one notice when it reaches the number they chose, not one at every dose after."""
    if row["stock_left"] is None:
        return
    left = max(row["stock_left"] - row["stock_each"], Decimal(0))
    conn.execute("UPDATE reminders SET stock_left = %s, updated_at = clock_timestamp() WHERE id = %s", [left, row["id"]])
    if row["stock_left"] > row["stock_warn_at"] >= left:
        notification.enqueue(conn, recipient_id=patient_id, template_id="MEDICINE_LOW_PLACEHOLDER", payload={})


def fire_due(conn):
    """Write one inbox notice per patient and clock time that has come, and return how many. Safe from several workers. After a
    stop, each reminder gives only the one notice it was waiting for: the notice names its time, and missed ones are not repeated."""
    sent = 0
    for (patient_id,) in conn.execute("SELECT DISTINCT patient_id FROM reminders WHERE status = 'active' "
                                      "AND next_fire_at <= clock_timestamp()").fetchall():
        with conn.transaction():
            _end_outdated(conn, patient_id)
            due = conn.cursor(row_factory=dict_row).execute(
                "SELECT id, times, next_fire_at FROM reminders WHERE patient_id = %s AND status = 'active' "
                "AND next_fire_at <= clock_timestamp() ORDER BY id FOR UPDATE SKIP LOCKED", [patient_id]).fetchall()
            for r in due:
                conn.execute("UPDATE reminders SET next_fire_at = %s WHERE id = %s", [_next_fire(r["times"]), r["id"]])
                push.enqueue(conn, patient_id, r["id"], r["next_fire_at"])
            for time in sorted({r["next_fire_at"].astimezone(BD).strftime("%H:%M") for r in due}):
                # the time only: which medicine stays on the reminders page
                notification.enqueue(conn, recipient_id=patient_id, template_id="REMINDER_PLACEHOLDER", payload={"time": time})
                sent += 1
    return sent


def log_adherence(conn, reminder_id, patient_id, action, at, actor):
    with conn.transaction():
        row = _locked(conn, reminder_id, patient_id)
        if row["status"] != "active":
            raise Conflict("not_allowed_state")
        if action not in ACTIONS:
            raise Invalid("invalid_action")
        try:
            when = datetime.fromisoformat(at)
        except (TypeError, ValueError):
            raise Invalid("invalid_time") from None
        if when.tzinfo is None or when > datetime.now(timezone.utc) + CLOCK_SKEW:
            raise Invalid("invalid_time")
        conn.execute("INSERT INTO reminder_logs (reminder_id, patient_id, action, at) VALUES (%s, %s, %s, %s)",
                     [reminder_id, patient_id, action, when])
        if action == "taken":
            _use_stock(conn, row, patient_id)
        elif action == "snoozed" and row["kind"] in TIMED:
            # to the minute, so that two presses in a row give one notice
            again = (datetime.now(timezone.utc) + push.SNOOZE).replace(second=0, microsecond=0)
            push.enqueue(conn, patient_id, reminder_id, again, asked_for=True)
        _record(conn, "reminders.adherence_log", row, patient_id, actor.id, actor.role, actor.device_id, action)
        return _view(conn, reminder_id, patient_id)


def answer(conn, token, action):
    """A button on the phone's lock screen, without a session: "taken" or "snoozed" through the token of that one notice. Written to the log
    once however often it is sent. Returns whether this call wrote it."""
    with conn.transaction():
        rows = push.use_action(conn, token, action)
        for r in rows:
            if r["phone_of"] != r["patient_id"]:
                if guardians.guardian_of(conn, r["patient_id"]) != r["phone_of"]:
                    raise LookupError("no longer theirs")
                guardians.act(conn, r["phone_of"], r["patient_id"])
            actor = SimpleNamespace(id=r["patient_id"], role="patient", device_id=r["device_id"])
            log_adherence(conn, r["reminder_id"], r["patient_id"], action, datetime.now(timezone.utc).isoformat(), actor)
        return bool(rows)
