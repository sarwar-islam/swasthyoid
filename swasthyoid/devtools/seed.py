"""Synthetic development seed (B8a; owner decision 3, 2026-11-17). SYNTHETIC DATA ONLY: no real person, clinic or drug.

    python -m swasthyoid.devtools.seed        (scripts/dev_api.ps1 -Seed sets the environment)

Runs only with APP_ENV=development, against the database in DATABASE_URL, and only into an empty one (a second run
changes nothing). Everything after the admin goes through the real HTTP routes in process, so the seed takes the same
path as a person would: RBAC, consent, audit, and for documents the actual M3 workflow (upload, manual entry, check,
confirm). The admin is created with identity.accounts.seed_admin, as in a deployment (never over HTTP).

Seeded: an admin, two clinical reviewers, a verifier, a verified doctor (emergency capability OFF), a patient and a second
person account for trying caregiver mode; two prescriptions and three lab reports, confirmed, a third prescription left in
review, and the first prescription's page sent a second time (for "Check my record"; it cannot be confirmed again); home readings over three months; one vaccination and a note
for the doctor. Dates count back from today, so the record always
looks recent and the follow-up is still to come. Every value is made up. No clinical rule is seeded (FRD Q7). For the safety
alert of FRD 1.4 there is one made-up rule about two made-up ingredients (synthetic_catalog.csv), written by one synthetic
reviewer and approved by the other, and a second prescription that sets it off.
"""
import os
import secrets
import sys
import uuid
from datetime import datetime, time, timedelta
from types import SimpleNamespace

from fastapi.testclient import TestClient

from swasthyoid import db
from swasthyoid.api.m1 import POLICY_VERSION
from swasthyoid.api.main import app
from swasthyoid.identity import accounts, passwords, second_factor
from swasthyoid.vitals.readings import BD

V1 = "/api/v1"
PHONES = SimpleNamespace(admin="+8801900000101", reviewer="+8801900000102", reviewer2="+8801900000103",
                         verifier="+8801900000104", doctor="+8801900000105", patient="+8801700000101",
                         caregiver="+8801700000102")
RX_DAYS_AGO, FOLLOW_UP_IN_DAYS = 30, 14
RX = {"prescriber_name": "Dr. SYNTH Prescriber", "facility_name": "SYNTH Clinic",
      "allergy_text": "SYNTH-ALLERGEN-01", "advice_text": "SYNTH advice as written",
      "medications": [{"name_as_written": "SYNTH-DRUG-001 500 mg", "dose_instruction": "1+0+1"},
                      {"name_as_written": "SYNTH-DRUG-002 10 mg", "dose_instruction": "0+0+1"}]}
RX2_DAYS_AGO = 12
RX2 = {"prescriber_name": "Dr. SYNTH Second", "facility_name": "SYNTH Hospital",
       "medications": [{"name_as_written": "SYNTH-DRUG-003 5 mg", "dose_instruction": "0+1+0"}]}
RX3 = {"prescriber_name": "Dr. SYNTH Third", "facility_name": "SYNTH Clinic",
       "medications": [{"name_as_written": "SYNTH-DRUG-002 10 mg", "dose_instruction": "0+0+1"}]}
# not a clinical rule: neither ingredient exists. Severity is needed for an alert and means nothing here
DEMO_RULE = {"rule_type": "ddi", "severity": "major",
             "definition": {"schema": 1, "ingredients": ["SYNTH-INGREDIENT-A", "SYNTH-INGREDIENT-C"]},
             "explanation": {"en": "Demo only: SYNTH-DRUG-001 and SYNTH-DRUG-003 are made up, and so is this conflict. "
                                   "It shows how an alert works; it says nothing about any real medicine.",
                             "bn": "শুধু demo: SYNTH-DRUG-001 আর SYNTH-DRUG-003 বানানো নাম, এই সংঘাতও বানানো। "
                                   "সতর্কতা কীভাবে আসে তা দেখানোর জন্য; কোনো আসল ওষুধের কথা নয়।"}}
TEST_A = {"test_name": "SYNTH-TEST-A", "unit": "SYNTH-UNIT", "reference_range": "SYNTH-RANGE"}
# days ago, tests; the newest has a result with no unit, for "Check my record"
LABS = ((85, [{**TEST_A, "result": "6.4"}]), (45, [{**TEST_A, "result": "6.1"}]),
        (10, [{**TEST_A, "result": "5.8"}, {"test_name": "SYNTH-TEST-B", "result": "42"}]))
# days ago, value
BP = ((84, "142/90"), (72, "139/91"), (60, "141/88"), (48, "136/87"), (36, "137/85"), (24, "133/86"), (12, "134/84"), (2, "131/83"))
NOTE = "SYNTH demo: মাঝে মাঝে মাথা ঘোরে। নতুন ওষুধটা কতদিন খেতে হবে? (বানানো লেখা)"
GLUCOSE = ((80, "7.2"), (52, "6.8"), (25, "6.9"), (4, "6.5"))


class Refused(Exception):
    pass


def _page(*lines):
    """A synthetic page with these lines as JPEG, drawn here: the Space ships without tests/. Same paper, size and print as the
    test pages (tests/evaluation/generate.py render), so it passes the upload quality checks."""
    import io

    from PIL import Image, ImageDraw, ImageFont
    image = Image.new("L", (1000, 1400), 225)
    draw, font = ImageDraw.Draw(image), ImageFont.load_default(size=34)
    # the same foot on every page: a page with very little print is refused as blurred
    for y, text in enumerate((*lines, "", "Made up for the SwasthyoID demo seed.", "No real person, clinic, drug or test is named here.",
                              "Please do not use this page for any decision.")):
        draw.text((60, 80 + 90 * y), text, fill=20, font=font)
    out = io.BytesIO()
    image.save(out, format="JPEG", quality=92)
    return out.getvalue()


def run(out=print):
    """Seed an empty development database and return a summary, or None when it was already seeded."""
    if os.environ.get("APP_ENV") != "development":
        raise Refused("APP_ENV must be development")
    with db.connect(autocommit=True) as conn:
        db.apply_schema(conn)
        if conn.execute("SELECT (SELECT count(*) FROM users) + (SELECT count(*) FROM patients)").fetchone()[0]:
            out("seed: the database already has accounts; nothing changed")
            return None
        password = secrets.token_urlsafe(9)  # every account signs in with a password; a new one per seed, shown below
        accounts.seed_admin(conn, phone=PHONES.admin, name="SYNTH Admin", password_hash=passwords.hashed(password))

    http = TestClient(app)

    def call(method, path, headers=None, ok=(200, 201, 202, 204), **kw):
        r = http.request(method, V1 + path, headers=headers, **kw)
        if r.status_code not in ok:
            raise RuntimeError(f"seed: {method} {path} answered {r.status_code}")
        return r.json() if r.content else None

    def enter(way, phone, account="staff", **extra):
        tokens = call("POST", f"/auth/password/{way}", json={"phone": phone, "password": password, "device_id": "seed", "policy_version": POLICY_VERSION,
                                                             "account": account, **extra})
        return {"Authorization": f"Bearer {tokens['access_token']}"}

    def staff(way, phone, **extra):
        headers = enter(way, phone, **extra)
        code = second_factor.code_at(call("POST", "/auth/2fa/enrol", headers)["secret"])
        return {"Authorization": f"Bearer {call('POST', '/auth/2fa/confirm', headers, json={'code': code})['access_token']}"}

    admin = staff("login", PHONES.admin)
    for phone, role, name in ((PHONES.reviewer, "clinical_reviewer", "SYNTH Reviewer One"),
                              (PHONES.reviewer2, "clinical_reviewer", "SYNTH Reviewer Two"),
                              (PHONES.verifier, "verifier", "SYNTH Health Worker")):
        call("POST", "/admin/staff", admin, json={"role": role, "name": name, "phone": phone, "password": password})
    rule = call("POST", "/rules", staff("login", PHONES.reviewer), json=DEMO_RULE)
    call("POST", f"/rules/{rule['id']}/approve", staff("login", PHONES.reviewer2))
    doctor = staff("register", PHONES.doctor, staff={"role": "doctor", "name": "Dr. SYNTH Doctor"})
    credential = call("POST", "/credentials", doctor, json={"type": "BMDC", "number": "SYNTH-BMDC-0105"})
    call("POST", f"/credentials/{credential['id']}/document", doctor,
         files={"file": ("credential.jpg", _page(
             "SYNTHETIC CERTIFICATE (DEMO)", "Name: Dr. SYNTH Doctor", "BMDC: SYNTH-BMDC-0105", "Not a real registration"), "image/jpeg")})  # approval needs it (audit H-03)
    call("POST", f"/credentials/{credential['id']}/approve", admin)

    def sign_up(phone, **profile):
        return enter("register", phone, "patient", profile=profile)

    patient = sign_up(PHONES.patient, name="SYNTH Patient One", dob="1958-03-14", sex="F")
    sign_up(PHONES.caregiver, name="SYNTH Caregiver", dob="1985-07-01", sex="M")

    now = datetime.now(BD)

    def day(ago):
        return (now.date() - timedelta(days=ago)).isoformat()

    def document(doc_type, page, fields=None):
        doc = call("POST", "/documents", patient, data={"doc_type": doc_type},
                   files=[("images", ("page.jpg", page, "image/jpeg"))])
        call("POST", f"/documents/{doc['id']}/manual-entry", patient)
        if fields is not None:
            call("PUT", f"/documents/{doc['id']}/review", patient, json={"fields": fields})
            call("POST", f"/documents/{doc['id']}/confirm", patient)
        return doc["id"]

    def prescription(rx, *foot):
        return _page("SYNTHETIC PRESCRIPTION (DEMO)", f"{rx['prescriber_name']}, {rx['facility_name']}", f"Date: {rx['prescription_date']}",
                     *(f"{m['name_as_written']}   {m['dose_instruction']}" for m in rx["medications"]), *foot)

    rx = {**RX, "prescription_date": day(RX_DAYS_AGO), "follow_up_date": day(-FOLLOW_UP_IN_DAYS)}
    rx2 = {**RX2, "prescription_date": day(RX2_DAYS_AGO)}
    rx_page = prescription(rx, f"Allergy: {rx['allergy_text']}", rx["advice_text"], f"Follow-up: {rx['follow_up_date']}")
    confirmed = [document("prescription", rx_page, rx), document("prescription", prescription(rx2), rx2)]
    for ago, tests in LABS:
        page = _page("SYNTHETIC LAB REPORT (DEMO)", "SYNTH Laboratory", f"Date: {day(ago)}",
                     *(" ".join(filter(None, (t["test_name"], t["result"], t.get("unit")))) for t in tests))
        confirmed.append(document("lab_report", page, {"report_date": day(ago), "lab_name": "SYNTH Laboratory", "tests": tests}))
    document("prescription", rx_page)  # the same page again: "Check my record" shows it, and confirming it is refused
    waiting = document("prescription", prescription({**RX3, "prescription_date": day(3)}))  # left in review for the patient or a verifier
    for vital_type, unit, context, readings in (("bp", "mmHg", "home", BP), ("glucose", "mmol/L", "fasting", GLUCOSE)):
        for ago, value in readings:
            at = datetime.combine(now.date() - timedelta(days=ago), time(8), BD)
            call("POST", "/vitals", patient, json={"id": str(uuid.uuid4()), "vital_type": vital_type, "value": value,
                                                   "unit": unit, "context": context, "measured_at": at.isoformat()})
    call("POST", "/vaccinations", patient, json={"name_as_written": "SYNTH-VACCINE-01", "dose_label": "SYNTH dose 1",
                                                 "facility_name": "SYNTH Clinic", "date": day(400), "date_precision": "month"})
    for kind, text, since in (("allergy", "SYNTH-ALLERGEN-02", "SYNTH since childhood"), ("operation", "SYNTH operation", "2015")):
        call("POST", "/own-history", patient, json={"history_kind": kind, "history_text": text, "since_text": since})
    for ago, severity in ((9, 6), (4, 4), (1, 3)):
        call("POST", "/symptoms", patient, json={"symptom_text": "SYNTH headache", "severity": severity, "date": day(ago)})
    call("PUT", "/me/visit-note", patient, json={"text": NOTE})
    me = call("GET", "/me", patient)
    with db.connect(autocommit=True) as conn:  # whoever is given a staff account sets the second step up on their own phone
        for (who,) in conn.execute("SELECT id FROM users").fetchall():
            second_factor.reset(conn, who)

    summary = {"health_id": me["health_id"], "phones": vars(PHONES), "password": password, "confirmed_documents": confirmed,
               "document_in_review": waiting}
    out("seed: synthetic accounts created, all with the password below")
    for role, phone in vars(PHONES).items():
        out(f"  {role:10} {phone}")
    out(f"  password   {password} (synthetic accounts only); staff also set up an authenticator app at the first sign-in")
    out(f"  patient Health ID {me['health_id']}; {len(confirmed)} documents confirmed, 2 waiting in review, "
        f"{len(BP) + len(GLUCOSE)} home readings; one made-up safety rule, no clinical rule")
    return summary


if __name__ == "__main__":
    try:
        run()
    except Refused as e:
        print(f"seed: refused: {e}", file=sys.stderr)
        sys.exit(2)
