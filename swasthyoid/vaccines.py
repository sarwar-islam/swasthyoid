"""Which vaccine dates come from a schedule a clinician approved (6.2). The schedule is content in the reviewed registry (safety/registry.py): none is
seeded, and without an approved one nothing here says or sends anything. A date is the birth date plus the age the schedule gives: nothing is
judged, and a date that has passed is never called missed, because only the patient knows what they had."""
from datetime import datetime, timedelta, timezone

from psycopg.rows import dict_row

from swasthyoid.core import notification, push
from swasthyoid.safety import registry

BD = timezone(timedelta(hours=6))
# engineering choices, not clinical ones
NOTICE_HOUR = 9
CATCH_UP = 7  # days: after a stop, or when a schedule is first approved, older dates are not announced

_DUE = """SELECT p.id AS patient_id, r.rule_id || '/' || (d->>'id') AS ref, (p.dob + make_interval(%s))::date AS due
          FROM patients p CROSS JOIN rules r CROSS JOIN LATERAL jsonb_array_elements(r.definition->'doses') d
          WHERE r.rule_type = 'vaccine_schedule' AND r.status = 'approved'""" % ", ".join(
    f"{unit} => CASE WHEN d->'age'->>'unit' = '{unit}' THEN (d->'age'->>'value')::int ELSE 0 END" for unit in ("days", "weeks", "months", "years"))
_RECORDED = """SELECT e.payload->>'schedule_dose' FROM events e WHERE e.patient_id = {} AND e.event_type = 'vaccination'
               AND e.payload ? 'schedule_dose' AND NOT EXISTS (SELECT 1 FROM events n WHERE n.supersedes = e.id)"""


def schedule(conn, patient_id):
    """The approved schedules with this patient's dates: each dose is `recorded` by the patient, `upcoming`, or `reached`."""
    due = {ref: day for _, ref, day in conn.execute(_DUE + " AND p.id = %s", [patient_id]).fetchall()}
    recorded = {ref for (ref,) in conn.execute(_RECORDED.format("%s"), [patient_id]).fetchall()}
    today = datetime.now(BD).date()

    def dose(rule_id, d):
        ref = f"{rule_id}/{d['id']}"
        return {"ref": ref, "vaccine": d["vaccine"], "dose": d["dose"], "due": due[ref],
                "state": "recorded" if ref in recorded else "upcoming" if due[ref] > today else "reached"}

    return [{**s, "doses": sorted((dose(s["id"], d) for d in s["doses"]), key=lambda d: d["due"])} for s in registry.published(conn, "vaccine_schedule")]


def known(conn, patient_id, ref):
    return conn.execute(f"SELECT 1 FROM ({_DUE}) x WHERE patient_id = %s AND ref = %s", [patient_id, ref]).fetchone() is not None


def fire_due(conn, now=None):
    """One notice for each patient and dose on its day, from 9 in the morning; how many. Safe from several workers (the primary key).
    shortcut: looks at every patient each round; keep the next date on the patient when there are more than some ten thousand."""
    now = (now or datetime.now(timezone.utc)).astimezone(BD)
    if now.hour < NOTICE_HOUR:
        return 0
    sent = 0
    rows = conn.cursor(row_factory=dict_row).execute(
        f"""SELECT x.patient_id, array_agg(x.ref) AS refs FROM ({_DUE} AND p.deletion_due_at IS NULL) x
            WHERE x.due <= %s AND x.due > %s AND NOT EXISTS (SELECT 1 FROM vaccine_notices v WHERE v.patient_id = x.patient_id AND v.dose_ref = x.ref)
              AND x.ref NOT IN ({_RECORDED.format('x.patient_id')}) GROUP BY x.patient_id""",
        [now.date(), now.date() - timedelta(days=CATCH_UP)]).fetchall()
    for r in rows:
        with conn.transaction():
            new = conn.execute("INSERT INTO vaccine_notices (patient_id, dose_ref) SELECT %s, unnest(%s::text[]) ON CONFLICT DO NOTHING",
                               [r["patient_id"], r["refs"]]).rowcount
            if new:  # several on one day are one notice; which ones stays in the app
                notification.enqueue(conn, recipient_id=r["patient_id"], template_id="VACCINE_DATE_PLACEHOLDER", payload={})
                push.enqueue_notice(conn, r["patient_id"], "vaccine", now)
                sent += 1
    return sent
