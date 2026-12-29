"""A person who looks after someone without a phone (6.1): a child, a parent. The dependent has a patient record of their own, with its own
Health ID, consents and audit trail, but no number and no password, so nobody can sign in to it. The guardian stays signed in as
themself and names the dependent on each request (api/deps.py actor); this module decides whether they may, and every such request
leaves a line in the dependent's audit trail with the guardian as the one who acted.

LEGAL-PENDING: the relationship is what the guardian says it is; nobody checks it. The access ends when the dependent takes the record
over with their own number (identity/accounts.py take_over), or when the record is deleted.
"""
from uuid import uuid4

from psycopg.rows import dict_row

from swasthyoid.core import audit

RELATIONSHIPS = ("child", "parent", "spouse", "sibling", "other")  # what the dependent is to the guardian
MAX_DEPENDENTS = 10  # engineering default, not an FRD value


class Refused(Exception):
    """args[0]: too_many_dependents, or deletion_waiting (the guardian's own account is about to be deleted)."""


def add(conn, guardian_id, patient_id, relationship):
    """Link a new record to its guardian. Call in the transaction that made the record."""
    # the lock also stops a deletion of the guardian's account that is asked for at the same moment (erasure.py)
    if conn.execute("SELECT deletion_due_at FROM patients WHERE id = %s FOR UPDATE", [guardian_id]).fetchone()[0]:
        raise Refused("deletion_waiting")
    if len(of(conn, guardian_id)) >= MAX_DEPENDENTS:
        raise Refused("too_many_dependents")
    conn.execute("INSERT INTO guardianships (id, patient_id, guardian_id, relationship) VALUES (%s, %s, %s, %s)",
                 [uuid4(), patient_id, guardian_id, relationship])


def of(conn, guardian_id):
    """[{patient_id, relationship, created_at}] this person looks after now."""
    return conn.cursor(row_factory=dict_row).execute(
        "SELECT patient_id, relationship, created_at FROM guardianships WHERE guardian_id = %s AND ended_at IS NULL ORDER BY created_at",
        [guardian_id]).fetchall()


def guardian_of(conn, patient_id):
    """The person who looks after this record now, or None."""
    row = conn.execute("SELECT guardian_id FROM guardianships WHERE patient_id = %s AND ended_at IS NULL", [patient_id]).fetchone()
    return row and row[0]


def ever(conn, patient_id):
    """Everyone who has looked after this record, so that its access history can name them."""
    return [g for (g,) in conn.execute("SELECT DISTINCT guardian_id FROM guardianships WHERE patient_id = %s", [patient_id])]


def check(conn, guardian_id, patient_id, **entry):
    """May this person act on that record now? The answer is audited before anything is read (fail closed)."""
    allowed = guardian_of(conn, patient_id) == guardian_id
    # a refusal is a stranger's guess: it stays out of the trail of a record that may be somebody else's
    audit.append(conn, result="allow" if allowed else "deny", reason=None if allowed else "not_guardian", actor_id=guardian_id,
                 actor_role="guardian", patient_id=patient_id if allowed else None, purpose="GUARDIAN", **entry)
    return allowed


def act(conn, guardian_id=None, patient_id=None):
    """From here on this connection's audit entries name the guardian where they would name the dependent (audit.append); without
    arguments, nobody."""
    conn.execute("SELECT set_config('swasthyoid.acting', %s, false)", [f"{guardian_id}:{patient_id}" if guardian_id else ""])


def end(conn, patient_id):
    """The dependent has the record now. Returns who looked after it."""
    return conn.execute("UPDATE guardianships SET ended_at = clock_timestamp() WHERE patient_id = %s AND ended_at IS NULL RETURNING guardian_id",
                        [patient_id]).fetchone()[0]
