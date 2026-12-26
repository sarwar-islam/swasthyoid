"""W3 notification sender: `python -m swasthyoid.workers.deliver [--once]`.

Deletes the accounts whose patients asked for it and whose waiting time is over (erasure.py). Queues the reminders whose time has come (reminders/service.py fire_due), then delivers queued notifications (core/notification.py deliver_due: claim -> send -> record, retry with backoff, in-app
fallback plus an audit entry after the last attempt). Reminders also go to the phones that were
turned on for it, when VAPID_PRIVATE_KEY is set (core/push.py). No SMS or email. One round is workers/dispatch.py. Configuration: DATABASE_URL; NOTIFY_POLL_SECONDS in loop mode.
Exit codes: 0 done, 1 infrastructure failure, 2 invalid usage or configuration. Diagnostics name settings and counts only,
never a phone number, payload or patient data. The runner never applies the schema.
"""
import argparse
import logging
import os
import sys
import time

from swasthyoid import db, runtime_mode
from swasthyoid.core import push
from swasthyoid.workers import dispatch
from swasthyoid.workers.extract import check_database_url, parse_poll_seconds

def _say(code, **fields):
    sys.stderr.write(f"deliver-runner: code={code}{''.join(f' {k}={v}' for k, v in fields.items())}\n")


def main(argv=None):
    parser = argparse.ArgumentParser(prog="python -m swasthyoid.workers.deliver")
    parser.add_argument("--once", action="store_true", help="try every due notification once, then exit")
    args = parser.parse_args(argv)
    setting = "APP_ENV"
    try:
        runtime_mode.check_test_mode_config()
        setting = "VAPID_PRIVATE_KEY"
        push.private_key()
        poll = None if args.once else parse_poll_seconds(os.environ.get("NOTIFY_POLL_SECONDS"))
        check_database_url()
    except RuntimeError:
        _say("config_error", setting=setting)
        return 2
    except ValueError as e:
        _say("config_error", reason=e.args[0] if e.args else "invalid")
        return 2
    logging.basicConfig(level=logging.INFO, format="%(name)s: %(message)s")
    try:
        with db.connect_worker() as conn:
            while True:
                done = dispatch.run_once(conn)
                _say("cycle", channel="in_app", tried=done["delivered"], pushed=done["pushed"])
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
