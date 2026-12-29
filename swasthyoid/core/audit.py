"""C2 — audit: hash chain and the append-only PostgreSQL store (FRD section 4.2)."""
import hashlib
import json
import re
from datetime import timezone
from uuid import UUID, uuid4

from swasthyoid import pii

GENESIS = "0" * 64

# Caller-supplied columns of audit_logs. id, at and the hashes are set by append().
FIELDS = (
    "actor_id", "actor_role", "device_id", "ip", "user_agent", "action", "patient_id",
    "resource_type", "resource_id", "consent_id", "purpose", "result", "reason",
)
_UUID_FIELDS = ("actor_id", "patient_id", "resource_id", "consent_id")
_COLUMNS = ("id", "at", *FIELDS, "prev_hash", "entry_hash")


def entry_hash(prev_hash, fields):
    """Hash of one entry: its fields (without prev_hash/entry_hash) chained to prev_hash."""
    body = json.dumps({"prev": prev_hash, "entry": fields}, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(body.encode("utf-8")).hexdigest()


def chain(prev_hash, fields):
    """Return the entry to append: fields plus prev_hash and entry_hash."""
    return {**fields, "prev_hash": prev_hash, "entry_hash": entry_hash(prev_hash, fields)}


def verify_chain(entries, head=GENESIS):
    """Index of the first broken entry, or None if the whole chain verifies."""
    prev = head
    for i, e in enumerate(entries):
        try:
            fields = {k: v for k, v in e.items() if k not in ("prev_hash", "entry_hash")}
            ok = e["prev_hash"] == prev and e["entry_hash"] == entry_hash(prev, fields)
        except Exception:
            ok = False  # a malformed entry is a broken chain
        if not ok:
            return i
        prev = e["entry_hash"]
    return None


def _hashable(row):
    """Row fields in the exact form that is hashed, identical before insert and after read."""
    fields = {k: row[k] for k in ("id", "at", *FIELDS)}
    fields["at"] = fields["at"].astimezone(timezone.utc).isoformat()
    return fields


def append(conn, **fields):
    """Append one audit entry and return it. Raises on any failure: the caller must
    let that fail the request (fail closed) and must not catch it to carry on.

    Runs inside the caller's transaction if one is open, so a read and its audit
    entry can commit or roll back together.
    """
    unknown = set(fields) - set(FIELDS)
    if unknown:
        raise ValueError(f"unknown audit fields: {sorted(unknown)}")
    row = {f: fields.get(f) for f in FIELDS}
    for f in _UUID_FIELDS:
        if row[f] is not None:
            row[f] = UUID(str(row[f]))  # normalise so the stored value hashes the same
    with conn.transaction():
        # One writer at a time, so every entry chains to the true head.
        conn.execute("SELECT pg_advisory_xact_lock(hashtext('audit_logs'))")
        head = conn.execute("SELECT entry_hash FROM audit_logs ORDER BY seq DESC LIMIT 1").fetchone()
        row["id"] = uuid4()
        row["at"], acting = conn.execute("SELECT clock_timestamp(), current_setting('swasthyoid.acting', true)").fetchone()  # server time only
        guardian, _, dependent = (acting or "").partition(":")
        if guardian and str(row["actor_id"]) == dependent:  # guardians.act: whoever writes the entry need not know
            row.update(actor_id=UUID(guardian), actor_role="guardian")
        entry = chain(head[0] if head else GENESIS, _hashable(row))
        row.update(prev_hash=entry["prev_hash"], entry_hash=entry["entry_hash"])
        conn.execute(
            f"INSERT INTO audit_logs ({', '.join(_COLUMNS)}) VALUES ({', '.join(['%s'] * len(_COLUMNS))})",
            [row[c] for c in _COLUMNS],
        )
    return row


def verify_stored(conn, head=GENESIS):
    """seq of the first broken stored entry, or None if the stored chain verifies."""
    cur = conn.execute(f"SELECT seq, {', '.join(_COLUMNS)} FROM audit_logs ORDER BY seq")
    rows = [dict(zip(("seq", *_COLUMNS), r)) for r in cur]
    entries = [{**_hashable(r), "prev_hash": r["prev_hash"], "entry_hash": r["entry_hash"]} for r in rows]
    bad = verify_chain(entries, head)
    return None if bad is None else rows[bad]["seq"]


def count_last_day(conn, action, patient_id=None):
    """How often `action` was allowed in the last 24 hours, for this patient or for everyone: a usage limit, not an access check."""
    return conn.execute("SELECT count(*) FROM audit_logs WHERE action = %s AND result = 'allow' AND at > clock_timestamp() - interval '24 hours' "
                        "AND (%s::uuid IS NULL OR patient_id = %s)", [action, patient_id, patient_id]).fetchone()[0]


def last_read_before(conn, actor_id, patient_id):
    """When this doctor last read this patient's record under an earlier TIMELINE consent than the one just used (their newest entry);
    None the first time. Reads under the current consent do not count, so what is new stays new until the next visit."""
    return conn.execute(
        """WITH reads AS (SELECT seq, at, consent_id FROM audit_logs WHERE actor_id = %s AND patient_id = %s AND result = 'allow'
                              AND purpose = 'TIMELINE' AND starts_with(action, 'GET ') AND consent_id IS NOT NULL)
           SELECT max(at) FROM reads WHERE consent_id <> (SELECT consent_id FROM reads ORDER BY seq DESC LIMIT 1)""",
        [actor_id, patient_id]).fetchone()[0]


# ---- The admin's view of the log (B5; owner decisions 2026-11-16): metadata only. No name, phone, IP, device, user agent or
# full id leaves through it; people and records are keyed references that cannot be joined back without HMAC_KEY.

REASON_CODE = re.compile(r"^[a-z_]+$")  # anything else may be free text (a break-glass reason can hold clinical detail)
PAGE_SIZE = 100


def reference(value):
    """A short, stable, keyed reference for an id (decision 5: HMAC with the prefix `auditref:`, 10 hex characters)."""
    return None if value is None else pii.secret_hash(f"auditref:{value}")[:10]


def admin_page(conn, *, action=None, result=None, role=None, limit=PAGE_SIZE):
    """The whole chain's verification and the newest `limit` entries matching the filters (action is a prefix).
    shortcut: the chain is verified in full on every call; cache the verified head when the log grows large."""
    broken_seq = verify_stored(conn)
    broken_id = broken_seq and conn.execute("SELECT id FROM audit_logs WHERE seq = %s", [broken_seq]).fetchone()[0]
    checked, checked_at = conn.execute("SELECT count(*), clock_timestamp() FROM audit_logs").fetchone()
    rows = conn.execute(
        "SELECT id, at, actor_id, actor_role, action, purpose, result, reason, patient_id, consent_id, prev_hash, entry_hash "
        "FROM audit_logs WHERE (%s::text IS NULL OR starts_with(action, %s)) AND (%s::text IS NULL OR result = %s) "
        "AND (%s::text IS NULL OR actor_role = %s) ORDER BY seq DESC LIMIT %s",
        [action, action, result, result, role, role, limit]).fetchall()
    entries = [{"id": r[0], "at": r[1], "actor_role": r[3], "actor_ref": reference(r[2]), "action": r[4], "purpose": r[5],
                "result": r[6], "reason": r[7] if r[7] is None or REASON_CODE.fullmatch(r[7]) else "free_text_hidden",
                "patient_ref": reference(r[8]), "consent_ref": reference(r[9]), "prev_hash": r[10], "entry_hash": r[11]}
               for r in rows]
    return {"chain": {"status": "broken" if broken_seq else "intact", "checked_at": checked_at, "entries_checked": checked,
                      "first_broken_id": broken_id}, "entries": entries}


def history_for_patient(conn, patient_id):
    """Patient transparency: who did what with this patient's data and when, newest first."""
    cols = ("at", "actor_id", "actor_role", "action", "purpose", "result", "reason", "consent_id")
    cur = conn.execute(f"SELECT {', '.join(cols)}, CASE WHEN resource_type = 'document' THEN resource_id END FROM audit_logs WHERE patient_id = %s ORDER BY seq DESC", [patient_id])
    return [dict(zip((*cols, "document_id"), r)) for r in cur]
