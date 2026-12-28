"""The schema of the end-to-end improvements goes up, down (deploy/rollback) and up again, on a throwaway schema."""
import uuid
from pathlib import Path

import psycopg
import pytest

from swasthyoid import db

DOWN = (Path(__file__).parents[2] / "deploy/rollback/end-to-end-improvements.sql").read_text(encoding="utf-8")
NEW = {"push_deliveries", "push_subscriptions", "push_settings", "vaccine_notices", "reported_allergy_checks", "door_tries",
       "staff_recovery_codes", "staff_totp", "second_factor_failures", "guardianships"}


def shape(conn):
    """Every column, constraint, index and trigger, as the database describes it."""
    columns = conn.execute("SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns"
                           " WHERE table_schema = current_schema()").fetchall()
    rest = conn.execute(
        "SELECT conrelid::regclass::text, conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace = current_schema()::regnamespace"
        " UNION ALL SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = current_schema()"
        " UNION ALL SELECT tgrelid::regclass::text, tgname, pg_get_triggerdef(t.oid) FROM pg_trigger t JOIN pg_class c ON c.oid = tgrelid"
        " WHERE NOT tgisinternal AND relnamespace = current_schema()::regnamespace").fetchall()
    return set(columns) | set(rest)


def patient(conn):
    pid = uuid.uuid4()
    conn.execute("INSERT INTO patients (id, health_id, phone_enc, phone_hash, name_enc, dob, sex, language) VALUES (%s, %s, 'x', %s, 'x', '2000-01-01', 'F', 'bn')",
                 (pid, f"SID-{pid.hex[:10]}", pid.hex))
    return pid


def test_up_down_up(connect):
    conn = connect()
    db.apply_schema(conn)
    fresh = shape(conn)
    kept = patient(conn)
    conn.commit()
    for _ in range(2):  # running it twice changes nothing more
        conn.execute(DOWN)
        conn.commit()
    down = shape(conn)
    assert not {row[0] for row in down} & NEW
    assert not {row[:2] for row in down} & {("patients", "deletion_due_at"), ("patients", "policy_version"), ("users", "policy_version"),
                                            ("rules", "withdrawn_by"), ("refresh_tokens", "second_factor_at"), ("reminders", "push")}
    db.apply_schema(conn)
    assert shape(conn) == fresh
    assert conn.execute("SELECT id FROM patients").fetchall() == [(kept,)]


def test_down_refuses_to_lose_family_links_without_a_backup(connect):
    conn = connect()
    db.apply_schema(conn)
    a, b = patient(conn), patient(conn)
    conn.execute("INSERT INTO guardianships (id, patient_id, guardian_id, relationship) VALUES (%s, %s, %s, 'child')", (uuid.uuid4(), a, b))
    conn.commit()
    with pytest.raises(psycopg.errors.RaiseException, match="take a backup first"):
        conn.execute(DOWN)
    conn.rollback()
    assert conn.execute("SELECT count(*) FROM guardianships").fetchone() == (1,)
    conn.execute("SET LOCAL swasthyoid.backup_taken = 'yes'")
    conn.execute(DOWN)
    assert conn.execute("SELECT count(*) FROM patients").fetchone() == (2,)
