"""One round of what is due by the clock: accounts to delete, reminders, messages to phones, the inbox queue. The delivery worker
(workers/deliver.py) runs it every few seconds. Where no worker can run all the time, a free scheduler calls POST /internal/dispatch, which
runs it once (docs/DEPLOYMENT.md). Two rounds at the same moment do nothing twice."""
import os

from swasthyoid import erasure, vaccines
from swasthyoid.core import notification, push
from swasthyoid.reminders import service as reminders


def secret():
    """DISPATCH_SECRET, or None: then the route does not exist."""
    value = os.environ.get("DISPATCH_SECRET") or None
    if value and len(value) < 32:
        raise RuntimeError("DISPATCH_SECRET must have at least 32 characters")
    return value


def run_once(conn):
    """How many of each were done."""
    return {"deleted": erasure.erase_due(conn), "reminders": reminders.fire_due(conn), "vaccine_dates": vaccines.fire_due(conn), "pushed": push.send_due(conn),
            "delivered": notification.deliver_due(conn, [("in_app", notification.in_app_channel)])}
