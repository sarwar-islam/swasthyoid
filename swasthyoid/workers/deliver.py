"""W3 notification sender: `python -m swasthyoid.workers.deliver [--once]`.

Deletes the accounts whose patients asked for it and whose waiting time is over (erasure.py). Queues the reminders whose time has come (reminders/service.py fire_due), then delivers queued notifications (core/notification.py deliver_due: claim -> send -> record, retry with backoff, in-app
fallback plus an audit entry after the last attempt). The in-app inbox is the only channel: no SMS, email or push (owner
decision 2026-12-25). Configuration: DATABASE_URL; NOTIFY_POLL_SECONDS in loop mode.
Exit codes: 0 done, 1 infrastructure failure, 2 invalid usage or configuration. Diagnostics name settings and counts only,
never a phone number, payload or patient data. The runner never applies the schema.
"""
import argparse
import logging
import os
import sys
import time

from swasthyoid import db, erasure, runtime_mode
from swasthyoid.core import notification
from swasthyoid.reminders import service as reminders
from swasthyoid.workers.extract import check_database_url, parse_poll_seconds

def _say(code, **fields):
    sys.stderr.write(f"deliver-runner: code={code}{''.join(f' {k}={v}' for k, v in fields.items())}\n")


def main(argv=None):
    parser = argparse.ArgumentParser(prog="python -m swasthyoid.workers.deliver")
    parser.add_argument("--once", action="store_true", help="try every due notification once, then exit")
    args = parser.parse_args(argv)
    try:
        runtime_mode.check_test_mode_config()
        poll = None if args.once else parse_poll_seconds(os.environ.get("NOTIFY_POLL_SECONDS"))
        check_database_url()
    except RuntimeError:
        _say("config_error", setting="APP_ENV")
        return 2
    except ValueError as e:
        _say("config_error", reason=e.args[0] if e.args else "invalid")
        return 2
    logging.basicConfig(level=logging.INFO, format="%(name)s: %(message)s")
    try:
        with db.connect_worker() as conn:
            channels = [("in_app", notification.in_app_channel)]
            while True:
                erasure.erase_due(conn)
                reminders.fire_due(conn)  # M8: due reminders join the queue first
                _say("cycle", channel="in_app", tried=notification.deliver_due(conn, channels))
                if args.once:
                    return 0
                time.sleep(poll)
    except KeyboardInterrupt:
        return 0
    except Exception as e:
        _say("infrastructure_error", kind=type(e).__name__)
        return 1


if __name__ == "__main__":
    sys.exit(main())
