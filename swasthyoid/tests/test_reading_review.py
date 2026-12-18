"""Step 4 of docs/PRESCRIPTION_READING_PLAN.md (DECISIONS Q5a): the patient checks a dynamic reading and confirms it; the
verified items become the SAME events a field check gives, so reminders, safety checks, allergy and the timeline keep
working. Synthetic data only, real schema (the `prod` fixture)."""
import json

from swasthyoid.capture import extraction_crypto, reading
from swasthyoid.tests.test_api_b4a import b, events, in_review  # noqa: F401
from swasthyoid.tests.test_extraction_integration import V1, patient, prod, upload  # noqa: F401
from swasthyoid.verification import reading_map


def med(label, **attrs):
    return {"category": "medication", "label": label, "original_text": label, "status": "present", "source": {"page": 1},
            "attributes": {k: {"original_text": v, "status": "present"} for k, v in attrs.items()}}


def it(category, text, **over):
    return {"category": category, "label": category, "original_text": text, "status": "present", "source": {"page": 1},
            **over}


ITEMS = [it("date", "10/05/2018", normalized="2018-05-10"), it("doctor", "Dr. SYNTH Prescriber"),
         it("symptom", "SYNTH heartburn"), it("diagnosis", "(?) SYNTH-PUD"),
         med("Cap. SYNTH-DRUG-001 20", dose="১+০+১", timing="খাওয়ার ৩০মি. আগে", duration="০১ মাস"),
         med("Tab. SYNTH-DRUG-002", dose="SOS"),
         it("allergy", "Allergic to SYNTH-ALLERGEN"), it("advice", "কম তেল-মসলা দিয়ে খাবার খাবেন"),
         it("follow_up", "০১ মাস পর"), it("investigation", "CBC with ESR")]


def with_reading(b, items=ITEMS):
    doc_id = in_review(b)
    with b.connect() as conn:
        reading.store(conn, doc_id, reading.validate({"items": items, "summary": None}, pages=1), provider="synthetic",
                      model="synthetic/model:free", prompt_version=reading.PROMPT_VERSION)
    return doc_id


def put_reading(b, doc_id, items):
    return b.http.put(f"{V1}/documents/{doc_id}/review", headers=b.patient, json={"reading": {"items": items}})


def test_the_mapper_keeps_words_as_written_and_infers_nothing():
    checked = reading.validate({"items": ITEMS}, pages=1)["items"]
    f = reading_map.to_fields("prescription", checked)
    assert f["prescription_date"] == "2018-05-10" and f["prescriber_name"] == "Dr. SYNTH Prescriber"
    assert f["medications"] == [
        {"name_as_written": "Cap. SYNTH-DRUG-001 20", "dose_instruction": "১+০+১; খাওয়ার ৩০মি. আগে", "duration": "০১ মাস"},
        {"name_as_written": "Tab. SYNTH-DRUG-002", "dose_instruction": "SOS"}]  # no duration written: none given
    assert f["allergy_text"] == "Allergic to SYNTH-ALLERGEN"
    assert f["advice_text"] == "কম তেল-মসলা দিয়ে খাবার খাবেন; ০১ মাস পর"  # a follow-up without a date is advice, not a date
    assert "follow_up_date" not in f and not any("diagnosis" in k for k in f)  # it stays in the reading only
    # a date with no normalisation (or one the patient retyped) is read from its written text
    edited = [{**i, "normalized": None} for i in checked if i["category"] == "date"]
    assert reading_map.to_fields("prescription", edited) == {"prescription_date": "2018-05-10"}


def test_the_extraction_view_shows_the_reading_for_review(b):
    doc_id = with_reading(b)
    got = b.http.get(f"{V1}/documents/{doc_id}/extraction", headers=b.patient).json()
    assert [i["category"] for i in got["reading"]["reading"]["items"]][:3] == ["date", "doctor", "symptom"]
    assert got["reading"]["model"] == "synthetic/model:free" and got["reading_review"] is None


def test_checked_items_confirm_into_the_same_events_and_nothing_exists_before(b):
    doc_id = with_reading(b)
    checked = reading.validate({"items": ITEMS}, pages=1)["items"]
    edited = [i for i in checked if i["category"] != "investigation"]  # the patient deletes one item
    edited.append(it("allergy", "SYNTH-ALLERGEN-02"))  # and adds one
    r = put_reading(b, doc_id, edited)
    assert r.status_code == 200, r.text
    assert events(b, doc_id) == []  # a saved check is not a record
    got = b.http.get(f"{V1}/documents/{doc_id}/extraction", headers=b.patient).json()
    assert [i["original_text"] for i in got["reading_review"]["items"]][-1] == "SYNTH-ALLERGEN-02"
    assert b.http.post(f"{V1}/documents/{doc_id}/confirm", headers=b.patient).status_code == 200
    rows = {(t, d): p for t, d, p, s, _ in events(b, doc_id)}
    assert set(rows) == {("prescription", "2018-05-10"), ("medication", "2018-05-10"), ("allergy", "2018-05-10")}
    assert rows[("allergy", "2018-05-10")] == {"allergy_text": "Allergic to SYNTH-ALLERGEN; SYNTH-ALLERGEN-02"}
    meds = [p for t, d, p, s, _ in events(b, doc_id) if t == "medication"]
    assert {m["name_as_written"] for m in meds} == {"Cap. SYNTH-DRUG-001 20", "Tab. SYNTH-DRUG-002"}
    assert all(s == "document_verified" for *_, s, _ in events(b, doc_id))
    assert not any("diagnosis" in json.dumps(p) or "SYNTH heartburn" in json.dumps(p) for _, _, p, _, _ in events(b, doc_id))
    with b.connect() as conn:  # the verified reading is kept with the check the verification points at
        stored = conn.execute("SELECT r.reading FROM verifications v JOIN document_reviews r ON r.id = v.review_id "
                              "WHERE v.document_id = %s", [doc_id]).fetchone()[0]
        assert len(extraction_crypto.open_fields(stored)["items"]) == len(edited)
        assert conn.execute("SELECT count(*) FROM safety_check_jobs WHERE document_id = %s", [doc_id]).fetchone()[0] == 1
        from swasthyoid.reminders import service as reminders
        pid = conn.execute("SELECT patient_id FROM documents WHERE id = %s", [doc_id]).fetchone()[0]
        proposed = {r["as_written"] for r in reminders.generate_proposals(conn, pid)}
    # reminders repeat the words as written (digits stored as 0-9 by review.clean, as on the field path): no time and no
    # duration that is not on the paper
    assert proposed == {"Cap. SYNTH-DRUG-001 20 · 1+0+1; খাওয়ার 30মি. আগে · 01 মাস", "Tab. SYNTH-DRUG-002 · SOS"}


def test_a_bad_item_from_the_patient_is_refused_not_dropped(b):
    doc_id = with_reading(b)
    r = put_reading(b, doc_id, [it("allergy", "  ")])
    assert (r.status_code, r.json()["code"], r.json()["details"]["field"]) == (422, "invalid_item", "items[0]")
    r = put_reading(b, doc_id, "not a list")
    assert (r.status_code, r.json()["code"]) == (422, "invalid_item")


def test_without_a_date_item_confirm_asks_for_the_date(b):
    doc_id = with_reading(b, [med("Tab. SYNTH-DRUG-003", dose="1+1+1")])
    assert put_reading(b, doc_id, reading.validate({"items": [med("Tab. SYNTH-DRUG-003")]}, pages=1)["items"]).status_code == 200
    r = b.http.post(f"{V1}/documents/{doc_id}/confirm", headers=b.patient)
    assert (r.status_code, r.json()["code"]) == (422, "date_required")


def test_confirm_records_what_the_patient_changed_per_item(b):
    """R8: corrections on a reading check are counted against the AI's items, by item id, so an edit, a deletion and an
    addition are each in the sealed history."""
    doc_id = with_reading(b)
    checked = reading.validate({"items": ITEMS}, pages=1)["items"]
    assert checked[4]["id"] == "i5" and checked[9]["category"] == "investigation"
    checked[4]["attributes"]["duration"]["original_text"] = "০২ মাস"  # edited
    edited = checked[:9] + [{**it("allergy", "SYNTH-ALLERGEN-02"), "id": "new-1"}]  # i10 deleted, one added
    assert put_reading(b, doc_id, edited).status_code == 200
    assert b.http.post(f"{V1}/documents/{doc_id}/confirm", headers=b.patient).status_code == 200
    with b.connect() as conn:
        total, count, sealed = conn.execute("SELECT fields_total, fields_corrected, corrections FROM verifications "
                                            "WHERE document_id = %s", [doc_id]).fetchone()
    changed = {c["path"]: (c["before"], c["after"]) for c in extraction_crypto.open_fields(sealed)}
    assert changed["items[i5].duration.original_text"] == ("০১ মাস", "০২ মাস")
    assert changed["items[i10].original_text"] == ("CBC with ESR", None)
    assert changed["items[new-1].original_text"] == (None, "SYNTH-ALLERGEN-02")
    assert count == len(changed) and total > count


def test_an_item_id_must_be_valid_and_unique(b):
    doc_id = with_reading(b)
    checked = reading.validate({"items": ITEMS}, pages=1)["items"]
    r = put_reading(b, doc_id, [checked[0], {**checked[1], "id": "i1"}])
    assert (r.status_code, r.json()["code"], r.json()["details"]["field"]) == (422, "invalid_item", "items[1].id")
    r = put_reading(b, doc_id, [{**checked[0], "id": "<script>"}])
    assert (r.status_code, r.json()["details"]["field"]) == (422, "items[0].id")


def test_the_extraction_view_says_why_there_may_be_no_reading(b):
    """R10: the page tells an opted-out patient how to turn the AI reading on, instead of showing nothing."""
    doc_id = in_review(b)
    got = b.http.get(f"{V1}/documents/{doc_id}/extraction", headers=b.patient).json()
    assert got["reading"] is None and got["cloud_ai"] == {"opted_in": False, "available": False, "can_reread": False}


def test_with_several_dates_the_code_picks_none_and_confirm_asks_for_the_date(b):
    """Live test 2026-12-17 (DD Form 1289 specimen): the AI listed the form's edition date, the prescription date and an
    expiry date as dates. The code never chooses one; the patient keeps the document's date and confirms."""
    dates = [it("date", "1 NOV 71"), it("date", "23 JAN 99", normalized="1999-01-23"), it("date", "12/02")]
    assert "prescription_date" not in reading_map.to_fields("prescription", reading.validate({"items": dates}, pages=1)["items"])
    doc_id = with_reading(b, dates)
    checked = reading.validate({"items": dates}, pages=1)["items"]
    assert put_reading(b, doc_id, checked).status_code == 200
    r = b.http.post(f"{V1}/documents/{doc_id}/confirm", headers=b.patient)
    assert (r.status_code, r.json()["code"]) == (422, "date_required")
    # "23 JAN 99" -> 1999-01-23 needs the century and the month name: the validator strips that normalisation as an
    # inference, so the patient keeps this date, deletes the other two and writes it day/month/year as the page asks
    assert checked[1]["normalized"] is None
    assert put_reading(b, doc_id, [{**checked[1], "original_text": "23/01/1999"}]).status_code == 200
    r = b.http.post(f"{V1}/documents/{doc_id}/confirm", headers=b.patient)
    assert r.status_code == 200, r.text
    assert {d for t, d, *_ in events(b, doc_id)} == {"1999-01-23"}


def test_the_prompt_keeps_other_dates_out_of_the_date_category():
    assert reading.PROMPT_VERSION == "reading-prompt/4"
    assert "ONLY for the date the document itself was written" in reading.PROMPT and "expiry" in reading.PROMPT


def test_a_supplied_quantity_is_never_how_to_take_the_medicine(b):
    """Live test 2026-12-18 (DD Form 1289 specimen): "15 ml", the amount to supply, reached the timeline and a reminder
    proposal as the dose. It has its own attribute: shown for review, kept in the verified reading, never in an event."""
    items = [it("date", "10/05/2018", normalized="2018-05-10"), med("SYNTH-DRUG-001", quantity="15 ml"),
             med("SYNTH-DRUG-002", dose="5 ml", quantity="120 ml")]
    checked = reading.validate({"items": items}, pages=1)["items"]
    assert checked[1]["attributes"]["quantity"]["original_text"] == "15 ml"
    assert checked[1]["attributes"]["dose"]["status"] == "not_mentioned"
    assert reading_map.to_fields("prescription", checked)["medications"] == [
        {"name_as_written": "SYNTH-DRUG-001"}, {"name_as_written": "SYNTH-DRUG-002", "dose_instruction": "5 ml"}]
    doc_id = with_reading(b, items)
    assert put_reading(b, doc_id, checked).status_code == 200
    r = b.http.post(f"{V1}/documents/{doc_id}/confirm", headers=b.patient)
    assert r.status_code == 200, r.text
    made = str(events(b, doc_id))
    assert "SYNTH-DRUG-001" in made and "15 ml" not in made and "120 ml" not in made
    proposed = [r["as_written"] for r in b.http.get(f"{V1}/reminders", headers=b.patient).json()]
    assert any("SYNTH-DRUG-002" in p and "5 ml" in p for p in proposed)
    assert not any("SYNTH-DRUG-001" in p or "120 ml" in p for p in proposed)


def test_every_medicine_has_a_quantity_and_the_prompt_tells_it_from_the_dose():
    assert "quantity" in reading.validate({"items": [med("SYNTH-DRUG-001")]}, pages=1)["items"][0]["attributes"]
    assert "quantity is the total amount to supply" in reading.PROMPT


def test_a_duration_read_as_a_quantity_is_flagged_and_never_moved():
    """Live test 2026-12-18 (printed Bangla sample): "০১ মাস" came back as the quantity, so how long was empty."""
    def quantity(text, **kw):
        return reading.validate({"items": [med("SYNTH-DRUG-001", quantity=text)]}, pages=1, **kw)["items"][0]["attributes"]
    for text in ("০১ মাস", "০৭ দিন", "১০দিন", "2 weeks", "5-7 Days"):
        a = quantity(text)
        assert (a["quantity"]["original_text"], a["quantity"]["status"]) == (text, "ambiguous"), text
        assert a["duration"]["status"] == "not_mentioned"  # flagged for the patient; the code does not move it
    for text in ("15 ml", "১০০ মি.লি.", "30 tablets", "মোট ১০টি দিন"):  # the last says "give 10", not "10 days"
        assert quantity(text)["quantity"]["status"] == "present", text


def test_the_patients_own_status_is_not_changed_by_the_flag():
    items = reading.validate({"items": [med("SYNTH-DRUG-001", quantity="7 days")]}, pages=1)["items"]
    items[0]["attributes"]["quantity"]["status"] = "present"
    assert reading.check_items(items, pages=1)[0]["attributes"]["quantity"]["status"] == "present"


def test_the_prompt_keeps_durations_and_past_medicines_in_their_place():
    assert "is always duration, never quantity" in reading.PROMPT
    assert "Drug History" in reading.PROMPT
