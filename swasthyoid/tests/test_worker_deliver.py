"""W3 notification runner: configuration, one pass over the queue, and no phone number or payload in its output."""
import contextlib
from uuid import uuid4

from swasthyoid.core import notification as c3
from swasthyoid.workers import deliver as notify


def test_loop_mode_needs_the_interval(monkeypatch):
    monkeypatch.delenv("NOTIFY_POLL_SECONDS", raising=False)
    assert notify.main([]) == 2


def test_one_pass_delivers_the_queue(connect, monkeypatch, capsys):
    conn = connect()
    conn.autocommit = True
    n = c3.enqueue(conn, recipient_id=uuid4(), template_id="PLACEHOLDER_TEMPLATE", payload={"synthetic": "SECRET-PAYLOAD"})
    monkeypatch.setattr(notify.db, "connect_worker", lambda: contextlib.nullcontext(conn))
    fired = []
    monkeypatch.setattr(notify.dispatch.reminders, "fire_due", fired.append)
    assert notify.main(["--once"]) == 0
    assert fired == [conn]  # M8: due reminders join the queue on every pass
    assert conn.execute("SELECT status FROM notifications WHERE id = %s", [n["id"]]).fetchone()[0] == "delivered"
    err = capsys.readouterr().err
    assert "code=cycle channel=in_app tried=1" in err and "SECRET" not in err


def test_a_database_failure_is_an_infrastructure_error(monkeypatch, capsys):
    def down():
        raise ConnectionError("db down")
    monkeypatch.setattr(notify.db, "connect_worker", down)
    assert notify.main(["--once"]) == 1
    assert "code=infrastructure_error kind=ConnectionError" in capsys.readouterr().err
