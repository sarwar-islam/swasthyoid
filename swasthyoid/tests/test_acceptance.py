"""The FRD 1.4 prototype acceptance scenario, end to end over the real routes on the demo seed, with the safety worker set up
as the demo Space sets it up. Synthetic data only: every drug, ingredient and rule is made up."""
import ast
import pathlib
import subprocess
import sys
import uuid
from datetime import datetime, timedelta

from fastapi.testclient import TestClient

from swasthyoid.api import deps
from swasthyoid.api.main import app
from swasthyoid.devtools import seed
from swasthyoid.tests.test_seed import dev_db  # noqa: F401

ROOT = pathlib.Path(__file__).resolve().parents[2]
V1 = "/api/v1"


def space_catalog():
    """The DRUG_CATALOG_* settings deploy/hf-space/app.py gives its safety worker (that file is not importable here)."""
    source = (ROOT / "deploy/hf-space/app.py").read_text(encoding="utf-8")
    call = next(c for c in ast.walk(ast.parse(source)) if isinstance(c, ast.Call) and getattr(c.func, "id", "") == "keep"
                and ast.literal_eval(c.args[0]) == "safety")
    return {k.arg: eval(compile(ast.Expression(k.value), "app.py", "eval"), {"ROOT": ROOT, "str": str})
            for k in call.keywords if k.arg.startswith("DRUG_CATALOG")}


def run_safety_worker():
    import os
    done = subprocess.run([sys.executable, "-m", "swasthyoid.workers.safety", "--once"], cwd=ROOT,
                          env={**os.environ, **space_catalog()}, capture_output=True, text=True, timeout=120)
    assert done.returncode == 0, done.stderr


def test_the_prototype_scenario(dev_db, monkeypatch):  # noqa: F811
    monkeypatch.setenv("TIMELINE_CONSENT_HOURS", "24")
    summary, codes = seed.run(out=lambda *_: None), {}
    monkeypatch.setitem(app.dependency_overrides, deps.get_code_sender,
                        lambda: lambda phone, code, context=None: codes.__setitem__(phone, code))
    http = TestClient(app)

    def call(method, path, headers=None, status=200, **kw):
        r = http.request(method, V1 + path, headers=headers, **kw)
        assert r.status_code == status, f"{method} {path}: {r.status_code} {r.text}"
        return r.json() if r.content else None

    def bearer(tokens):
        return {"Authorization": f"Bearer {tokens['access_token']}"}

    patient = bearer(call("POST", "/auth/password/login", json={"phone": seed.PHONES.patient, "device_id": "t",
                                                                "password": summary["patient_password"]}))
    call("POST", "/auth/otp/request", status=204, json={"phone": seed.PHONES.doctor, "device_id": "t"})
    doctor = bearer(call("POST", "/auth/otp/verify", json={"phone": seed.PHONES.doctor, "code": codes[seed.PHONES.doctor],
                                                           "device_id": "t", "account": "staff"}))
    pid = call("GET", "/me", patient)["id"]

    run_safety_worker()  # as on the Space, where it runs all the time: the seed's own prescriptions are checked first

    # 1 to 4: a photographed prescription, checked by a person, reaches the timeline
    page = seed._page("SYNTHETIC PRESCRIPTION", "SYNTH-DRUG-003 5 mg", str(uuid.uuid4()))
    doc = call("POST", "/documents", patient, 201, data={"doc_type": "prescription"}, files=[("images", ("p.jpg", page, "image/jpeg"))])["id"]
    call("POST", f"/documents/{doc}/manual-entry", patient)
    call("PUT", f"/documents/{doc}/review", patient, json={"fields": {
        "prescriber_name": "Dr. SYNTH Other", "prescription_date": datetime.now(seed.BD).date().isoformat(),
        "medications": [{"name_as_written": "SYNTH-DRUG-003 5 mg", "dose_instruction": "1+0+1"}]}})
    assert not any(e["source_document_id"] == doc for e in call("GET", f"/patients/{pid}/timeline", patient))
    call("POST", f"/documents/{doc}/confirm", patient)
    assert any(e["source_document_id"] == doc for e in call("GET", f"/patients/{pid}/timeline", patient))

    # 6: no consent, no record; then the patient approves the doctor's QR request and the summary opens
    call("GET", f"/patients/{pid}/summary", doctor, 403)
    asked = call("POST", "/consents/requests", doctor, 201, json={"health_id": summary["health_id"], "method": "qr",
                                                                 "categories": ["timeline", "documents", "safety"]})
    call("POST", f"/consents/qr/{asked['qr']['token']}/approve", patient)
    assert call("GET", f"/patients/{pid}/summary", doctor)["sections"]

    # 5: the medicine conflicts with one on an earlier prescription; the doctor acknowledges one alert and overrides another
    run_safety_worker()
    checks = call("GET", f"/patients/{pid}/safety-checks", doctor)
    assert checks and {c["status"] for c in checks} == {"completed"}
    alerts = call("GET", f"/patients/{pid}/safety-alerts", doctor)
    [new] = [a for a in alerts if a["source_document_id"] == doc]
    [old] = [a for a in alerts if a["source_document_id"] != doc]  # the seed's own pair of prescriptions
    assert "SYNTH" in new["explanation"]["en"] and len(new["evidence_event_ids"]) == 2
    call("POST", f"/safety/alerts/{new['id']}/ack", doctor, 422, json={"action": "override"})  # a reason is needed
    assert call("POST", f"/safety/alerts/{new['id']}/ack", doctor, json={"action": "override", "reason": "SYNTH reason"})["status"] == "overridden"
    assert call("POST", f"/safety/alerts/{old['id']}/ack", doctor, json={"action": "acknowledge"})["status"] == "acknowledged"
    call("GET", f"/patients/{pid}/safety-alerts", patient, 403)  # the raw alert is never shown to the patient

    # 7: the patient takes the consent back and the next read is refused, and says so in their history
    call("POST", f"/consents/{asked['id']}/revoke", patient)
    call("GET", f"/patients/{pid}/summary", doctor, 403)
    assert any(h["result"] == "deny" for h in call("GET", "/me/access-history", patient))

    # 8: a home reading is labelled as the patient's own
    call("POST", "/vitals", patient, 201, json={"id": str(uuid.uuid4()), "vital_type": "bp", "value": "128/82", "unit": "mmHg",
                                                "context": "home", "measured_at": (datetime.now(seed.BD) - timedelta(minutes=5)).isoformat()})
    [reading] = [e for e in call("GET", f"/patients/{pid}/timeline", patient) if e["payload"].get("value") == "128/82"]
    assert reading["verification_status"] == "patient_reported"
