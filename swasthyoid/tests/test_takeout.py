"""The export with the original photos (6.4), over the real route on the demo seed. Synthetic data only."""
import hashlib
import io
import json
import os
import pathlib
import tracemalloc
import zipfile
from datetime import datetime, timezone

from swasthyoid import takeout
from swasthyoid.tests.test_erasure import V1, demo  # noqa: F401
from swasthyoid.tests.test_seed import dev_db  # noqa: F401


def take(d, headers=None, password=None):
    return d.client.post(V1 + "/me/export/zip", headers=headers or d.patient, json={"current_password": password or d.password})


def test_the_zip_has_the_record_the_fhir_file_and_every_original_photo(demo):  # noqa: F811
    r = take(demo)
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store" and r.headers["content-type"] == "application/zip"
    assert "content-disposition" not in r.headers  # a download manager on the computer would take the answer away from the page
    files = zipfile.ZipFile(io.BytesIO(r.content))
    assert files.testzip() is None
    record, bundle = (json.loads(files.read(n)) for n in ("swasthyoid-export.json", "swasthyoid-fhir.json"))
    assert record["profile"]["health_id"] == demo.me["health_id"] and record["not_included"] == [] and bundle["resourceType"] == "Bundle"
    photos = [n for n in files.namelist() if n.startswith("photos/")]
    stored = demo.conn.execute("SELECT i.sha256 FROM document_images i JOIN documents d ON d.id = i.document_id WHERE d.patient_id = %s", [demo.me["id"]]).fetchall()
    assert photos and sorted(hashlib.sha256(files.read(n)).hexdigest() for n in photos) == sorted(h for (h,) in stored)
    assert demo.conn.execute("SELECT reason, actor_id::text FROM audit_logs WHERE action = 'patient.export'").fetchall() == [("zip", demo.me["id"])]


def test_it_needs_the_password_and_gives_nobody_elses_papers(demo):  # noqa: F811
    assert take(demo, password="not the password").json()["code"] == "invalid_password"
    assert take(demo, headers=demo.doctor).status_code == 403
    assert not demo.conn.execute("SELECT 1 FROM audit_logs WHERE action = 'patient.export'").fetchall()
    other = zipfile.ZipFile(io.BytesIO(take(demo, headers=demo.caregiver).content))
    assert not [n for n in other.namelist() if n.startswith("photos/")]


def test_a_damaged_photo_is_left_out_and_named(demo):  # noqa: F811
    [(key,)] = demo.conn.execute("SELECT storage_key FROM document_images i JOIN documents d ON d.id = i.document_id WHERE d.patient_id = %s "
                                 "ORDER BY d.created_at LIMIT 1", [demo.me["id"]]).fetchall()
    (pathlib.Path(os.environ["DOCUMENT_STORE"]) / key).write_bytes(b"damaged")
    files = zipfile.ZipFile(io.BytesIO(take(demo).content))
    assert files.testzip() is None
    named = files.read(takeout.MISSING).decode().split()
    assert len(named) == 1 and named[0].startswith("photos/") and named[0] not in files.namelist()


def test_a_large_record_is_never_whole_in_memory(monkeypatch):
    monkeypatch.setattr(takeout.documents, "original", lambda page: os.urandom(2_000_000))
    page = {"document_id": "0" * 8, "doc_type": "other", "content_type": "image/jpeg", "created_at": datetime(2026, 12, 1, tzinfo=timezone.utc)}
    tracemalloc.start()
    total = sum(len(piece) for piece in takeout.zipped([], [{**page, "n": n} for n in range(60)]))
    peak = tracemalloc.get_traced_memory()[1]
    tracemalloc.stop()
    assert total > 120_000_000 and peak < 20_000_000
