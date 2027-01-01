"""The one text of a reading (DECISIONS Q5c): items -> text -> items (capture/reading_text.py). Made-up papers only."""
import pytest

from swasthyoid.capture import reading, reading_text, structuring
from swasthyoid.tests.test_api_b4a import b, events, in_review  # noqa: F401
from swasthyoid.tests.test_extraction_integration import V1, patient, prod, upload  # noqa: F401
from swasthyoid.tests.test_reading_review import with_reading
from swasthyoid.verification import reading_map

LINES = ["Dr. Synth Physician", "BMDC Reg. No: 00000", "Synth Clinic", "নাম: নমুনা রোগী", "বয়স: ৪৫ বছর", "তারিখ: ১২/১১/২০২৬",
         "C/C:", "জ্বর ৩ দিন", "Diagnosis: (?) Synthitis", "Rx", "1. Tab. Synthol 500 mg", "১+০+১ খাবারের পরে ৭ দিন",
         "2. Syp. Madeup 100 ml", "২ চামচ করে দিনে ৩ বার", "উপদেশ: বেশি পানি খাবেন।", "৭ দিন পর আবার দেখাবেন"]


def items_of(lines=LINES, scores=None):
    got = {"pages": [{"items": [{"text": t, "confidence": (scores or {}).get(t, 0.95)} for t in lines]}]}
    return reading.validate(structuring.structure(got, [(1, 1)]), pages=1)["items"]


def back(text, items, doc_type="prescription"):
    got, unsettled = reading_text.read(text, items, doc_type)
    return reading.check_items(got, pages=1), unsettled


def medicines(items):
    return [(i["label"], {k: v["original_text"] for k, v in i["attributes"].items() if v["original_text"]})
            for i in items if i["category"] == "medication"]


def test_the_text_has_every_word_under_clear_headings_and_no_empty_part():
    text = reading_text.write(items_of(), "prescription")
    for heading in ("Patient Information", "Prescription Information", "Doctor Information", "Diagnosis",
                    "Prescribed Medicines, Dosage and Instructions", "Additional Notes"):
        assert heading in text["en"].split("\n")
    assert "1. Tab. Synthol 500 mg\n- How often: ১+০+১\n- How long: ৭ দিন\n- With food: খাবারের পরে" in text["en"]
    assert "২. Syp. Madeup 100 ml\n- ডোজ: ২ চামচ করে\n- দিনে কতবার: দিনে ৩ বার" in text["bn"]
    assert "তারিখ: ১২/১১/২০২৬" in text["bn"] and "(?) Synthitis" in text["bn"]
    for part in ("নমুনা রোগী", "৪৫ বছর", "Synth Clinic", "Dr. Synth Physician", "জ্বর ৩ দিন", "বেশি পানি খাবেন।", "৭ দিন পর আবার দেখাবেন"):
        assert reading_text._nfc(part) in text["bn"] and reading_text._nfc(part) in text["en"]
    only = reading_text.write([i for i in items_of() if i["category"] == "medication"], "prescription")
    assert only["en"].startswith("Prescribed Medicines") and "Diagnosis" not in only["en"] and "Date" not in only["en"]


@pytest.mark.parametrize("lang", ["bn", "en"])
def test_an_untouched_text_gives_back_exactly_the_items_it_was_written_from(lang):
    items = items_of()
    again, unsettled = back(reading_text.write(items, "prescription")[lang], items)
    assert sorted(again, key=lambda i: i["id"]) == sorted(items, key=lambda i: i["id"]) and unsettled == []
    assert reading_map.to_fields("prescription", again) == reading_map.to_fields("prescription", items)


def test_an_edited_dose_a_deleted_medicine_and_an_added_one():
    items = items_of()
    text = reading_text.write(items, "prescription")["bn"].replace("কতদিন: ৭ দিন", "কতদিন: ১৪ দিন")
    text = text.replace("২. Syp. Madeup 100 ml\n- ডোজ: ২ চামচ করে\n- দিনে কতবার: দিনে ৩ বার", "Cap. Added 20 mg ১+০+০ ৫ দিন")
    got, unsettled = back(text, items)
    assert unsettled == [] and medicines(got) == [
        ("Tab. Synthol 500 mg", {"frequency": "১+০+১", "duration": "১৪ দিন", "food_instruction": reading_text._nfc("খাবারের পরে")}),
        ("Cap. Added 20 mg", {"frequency": "১+০+০", "duration": "৫ দিন"})]
    first = next(i for i in items if i["category"] == "medication")
    assert next(i for i in got if i["label"] == "Tab. Synthol 500 mg")["id"] == first["id"]  # confirm can say what changed


def test_an_unsure_place_is_marked_and_must_be_settled_before_it_can_be_saved():
    items = items_of(scores={"1. Tab. Synthol 500 mg": 0.5, "C/C:": 0.5, "Diagnosis: (?) Synthitis": 0.4})
    text = reading_text.write(items, "prescription")
    assert "1. Tab. Synthol 500 mg [Unclear]" in text["en"] and "১. Tab. Synthol 500 mg [অস্পষ্ট]" in text["bn"]
    assert "(?) Synthitis [Unclear]" in text["en"]
    assert back(text["en"], items)[1] == ["1. Tab. Synthol 500 mg [Unclear]"]  # the diagnosis is not in the record: it keeps its mark
    settled, unsettled = back(text["en"].replace("500 mg [Unclear]", "50 mg"), items)
    assert unsettled == [] and medicines(settled)[0][0] == "Tab. Synthol 50 mg"
    assert next(i for i in settled if i["category"] == "diagnosis")["status"] == "ambiguous"


@pytest.mark.parametrize("left", ["[Unclear", "Unclear]", "[ unclear ]", "[?]", "[অস্পষ্ট]"])
def test_a_half_deleted_mark_is_still_a_mark(left):
    items = items_of()
    text = reading_text.write(items, "prescription")["en"].replace("Tab. Synthol 500 mg", f"Tab. Synthol 500 mg {left}")
    assert back(text, items)[1] == [f"1. Tab. Synthol 500 mg {left}"]


def test_two_different_readings_stand_side_by_side_until_the_patient_picks():
    items = items_of()
    med = next(i for i in items if i["category"] == "medication")
    med["attributes"]["duration"].update(status="conflicting", second="১ দিন")
    med["attributes"]["dose"].update(status="conflicting", second=None, original_text="১টি")
    text = reading_text.write(items, "prescription")
    assert "- কতদিন: [মেলেনি: ৭ দিন | ১ দিন]" in text["bn"] and "- Dose: [Differs: ১টি | nothing written]" in text["en"]
    assert back(text["bn"], items)[1] == [f"- ডোজ: [মেলেনি: ১টি | {reading_text._nfc('কিছু লেখা নেই')}]", "- কতদিন: [মেলেনি: ৭ দিন | ১ দিন]"]
    med["attributes"]["dose"].update(status="not_mentioned", original_text=None)
    del med["attributes"]["dose"]["second"]
    got, unsettled = back(reading_text.write(items, "prescription")["bn"].replace("[মেলেনি: ৭ দিন | ১ দিন]", "৭ দিন"), items)
    assert unsettled == [] and medicines(got)[0][1]["duration"] == "৭ দিন"


def test_a_dose_never_moves_to_the_medicine_above_when_a_name_is_deleted():
    items = items_of()
    text = reading_text.write(items, "prescription")["en"]
    nameless = text.replace("2. Syp. Madeup 100 ml\n", "")  # the empty line between them is still there
    got, unsettled = back(nameless, items)
    assert "dose" not in medicines(got)[0][1] and unsettled[0] == "- Dose: ২ চামচ করে"
    joined = text.replace("\n\n2. Syp. Madeup 100 ml", "")  # both gone: two "How often" under one medicine
    assert any("How often" in line for line in back(joined, items)[1])


def test_text_typed_by_hand_without_headings_is_read_by_the_same_rules():
    got, unsettled = back("১২/১১/২০২৬\nডা. নমুনা চিকিৎসক\nSynthol 500 mg 1+0+1 7 days\nTab. Madeup 20 mg\n0+0+1\nAllergy: SYNTH-ALLERGEN", [])
    fields = reading_map.to_fields("prescription", got)
    assert unsettled == [] and fields["prescription_date"] == "2026-11-12" and fields["prescriber_name"].endswith("নমুনা চিকিৎসক")
    assert [m["name_as_written"] for m in fields["medications"]] == ["Synthol 500 mg", "Tab. Madeup 20 mg"]
    assert "SYNTH-ALLERGEN" in fields["allergy_text"]
    assert back("Tab. Madeup 20 mg [অস্পষ্ট]\n0+0+1", [])[1] == ["Tab. Madeup 20 mg [অস্পষ্ট]"]
    assert back("", []) == ([], [])


def test_a_labelled_line_counts_wherever_it_is_and_the_code_never_picks_between_two_dates():
    items = [i for i in items_of() if i["category"] != "date"]
    text = reading_text.write(items, "prescription")["bn"]
    assert "prescription_date" not in reading_map.to_fields("prescription", back(text, items)[0])
    assert reading_map.to_fields("prescription", back(text + "\nতারিখ: ০১/০২/২০২৬", items)[0])["prescription_date"] == "2026-02-01"
    assert "prescription_date" not in reading_map.to_fields("prescription", back(text + "\nতারিখ: ০১/০২/২০২৬\nDate: 03/02/2026", items)[0])
    assert back(text + "\nতারিখ:", items)[0] == back(text, items)[0]  # an empty label is nothing


def test_a_models_short_name_does_not_leave_the_strength_out():
    med = {"category": "medication", "label": "Synthol", "original_text": "Tab. Synthol 500 mg 1+0+1", "status": "present",
           "source": {"page": 1}, "attributes": {"frequency": {"original_text": "1+0+1", "status": "present"}}}
    item = reading_text._with_name(reading.validate({"items": [med]}, pages=1)["items"][0])
    assert reading_text.write([item], "prescription")["en"].endswith("1. Tab. Synthol 500 mg\n- How often: 1+0+1")
    assert reading_text._with_name({**item, "label": "Other"})["label"] == "Other"  # a different name is not replaced


def test_a_document_with_fixed_fields_only_shows_them_and_every_other_line_of_its_text():
    cell = lambda raw, value=None, confidence=0.95: {"value": value or raw, "raw": raw, "confidence": confidence}  # noqa: E731
    fields = {"report_date": cell("12/11/2026", "2026-11-12"), "lab_name": cell("Synth Lab"), "printed_patient_name": cell(None),
              "tests": [{"test_name": cell("Hb"), "result": cell("12.1"), "unit": cell("g/dL"), "reference_range": cell("12-16", confidence=0.5)}]}
    items = reading_text.from_fields(fields, "Synth Lab\nReport date: 12/11/2026\nHb 12.1 g/dL 12-16\nChecked by SYNTH")
    text = reading_text.write(items, "lab_report")["en"]
    assert "Document Information\nDate: 12/11/2026\nHospital or clinic: Synth Lab" in text
    assert "Test: Hb\n- Result: 12.1\n- Unit: g/dL\n- Reference range: 12-16 [Unclear]" in text
    assert "Checked by SYNTH" in text and text.count("Hb") == 1
    assert back(text, items, "lab_report")[1] == ["- Reference range: 12-16 [Unclear]"]
    got = reading_map.to_fields("lab_report", back(text.replace(" [Unclear]", ""), items, "lab_report")[0])
    assert got == {"report_date": "2026-11-12", "lab_name": "Synth Lab",
                   "tests": [{"test_name": "Hb", "result": "12.1", "unit": "g/dL", "reference_range": "12-16"}]}


def test_a_discharge_paper_keeps_both_of_its_dates():
    fields = {"admission_date": "2026-11-01", "discharge_date": "2026-11-05", "facility_name": "Synth Hospital"}
    items = reading_text.from_fields(fields)
    got = reading_map.to_fields("discharge_summary", back(reading_text.write(items, "discharge_summary")["bn"], items, "discharge_summary")[0])
    assert got == fields


# ---- through the API, on the real schema

def shown(b, doc_id):  # noqa: F811
    return b.http.get(f"{V1}/documents/{doc_id}/extraction", headers=b.patient).json()


def put_text(b, doc_id, text):  # noqa: F811
    return b.http.put(f"{V1}/documents/{doc_id}/review", headers=b.patient, json={"text": text})


def confirm(b, doc_id):  # noqa: F811
    return b.http.post(f"{V1}/documents/{doc_id}/confirm", headers=b.patient)


def test_the_checked_text_goes_into_the_history_only_on_confirm(b):  # noqa: F811
    doc_id = with_reading(b)
    got = shown(b, doc_id)
    text = got["text"]["bn"]
    assert "(?) SYNTH-PUD" in text and got["summary"]["bn"]  # the diagnosis is shown, and never becomes an event (R5)
    r = put_text(b, doc_id, text.replace("০১ মাস\n", "০২ মাস\n").replace("Allergic to SYNTH-ALLERGEN", "SYNTH-ALLERGEN-09"))
    assert r.status_code == 200, r.text
    assert r.json()["fields"]["medications"][0]["duration"] == "02 মাস" and r.json()["fields"]["prescription_date"] == "2018-05-10"
    assert events(b, doc_id) == [] and shown(b, doc_id)["status"] == "needs_review"  # saved, and nothing is confirmed
    assert "SYNTH-ALLERGEN-09" in shown(b, doc_id)["text"]["en"]  # the patient's own words come back
    assert confirm(b, doc_id).status_code == 200
    rows = events(b, doc_id)
    assert {t for t, *_ in rows} == {"prescription", "medication", "allergy"} and "SYNTH-PUD" not in str(rows)
    assert {"allergy_text": "SYNTH-ALLERGEN-09"} in [p for _, _, p, *_ in rows]
    after = shown(b, doc_id)
    assert "০২ মাস" in after["text"]["bn"] and "(?) SYNTH-PUD" in after["text"]["bn"]  # what was checked can be read again
    with b.connect() as conn:
        count = conn.execute("SELECT fields_corrected FROM verifications WHERE document_id = %s", [doc_id]).fetchone()[0]
    assert 2 <= count <= 6  # what the patient changed, not every line of the text


def test_an_unclear_medicine_is_refused_with_its_line_and_nothing_is_saved(b):  # noqa: F811
    doc_id = with_reading(b)
    text = shown(b, doc_id)["text"]["en"].replace("Tab. SYNTH-DRUG-002", "Tab. SYNTH-DRUG-002 [Unclear]")
    r = put_text(b, doc_id, text)
    assert (r.status_code, r.json()["code"], r.json()["details"]["lines"]) == (422, "unclear_left", ["2. Tab. SYNTH-DRUG-002 [Unclear]"])
    assert shown(b, doc_id)["reading_review"] is None and confirm(b, doc_id).json()["code"] == "review_required"
    for bad in (None, 5, ["x"], "x" * 40_001):
        r = b.http.put(f"{V1}/documents/{doc_id}/review", headers=b.patient, json={"text": bad})
        assert r.status_code == 422, bad


def test_a_paper_nothing_was_read_from_has_an_empty_text_and_can_be_typed(b):  # noqa: F811
    doc_id = upload(b, b.patient)
    assert b.http.post(f"{V1}/documents/{doc_id}/manual-entry", headers=b.patient).status_code == 200
    got = shown(b, doc_id)
    assert got["text"] == {"bn": "", "en": ""} and got["summary"] is None
    assert put_text(b, doc_id, "Tab. SYNTH-DRUG 5 mg 1+0+1").status_code == 200
    assert confirm(b, doc_id).json()["code"] == "date_required"
    assert put_text(b, doc_id, "তারিখ: 12/11/2026\nTab. SYNTH-DRUG 5 mg 1+0+1").status_code == 200
    assert confirm(b, doc_id).status_code == 200
    assert ("medication", "2026-11-12", {"name_as_written": "Tab. SYNTH-DRUG 5 mg", "dose_instruction": "1+0+1"}) in [
        (t, d, p) for t, d, p, *_ in events(b, doc_id)]


@pytest.mark.parametrize("words", ["As required", "when needed", "প্রয়োজনে", "1+0+1", "After meal"])
def test_a_rule_read_as_a_medicine_is_nobodys_until_the_patient_says_whose(words):
    item = {**reading_text._item("medication", words, "present", words), "id": "i1"}
    shown = [reading_text._nameless(item)]
    assert (shown[0]["id"], shown[0]["original_text"], shown[0]["status"]) == ("i1", "", "illegible")
    assert item["original_text"] == words and item["attributes"] == {}  # the reading itself stays as it was
    for lang in ("bn", "en"):
        text = reading_text.write(shown, "prescription")[lang]
        assert reading_text._nfc(words) in text and back(text, shown)[1]
    assert reading_text.read("Prescribed Medicines, Dosage and Instructions\n1. " + words, [item], "prescription")[1]  # an older check too


def test_a_rule_read_as_a_name_keeps_what_was_read_beside_it():
    item = {**reading_text._item("medication", "As required", "present", "As required"), "id": "i1"}
    reading_text._add(item, "frequency", "1+0+1", "present")
    got = reading_text._nameless(item)["attributes"]["frequency"]
    assert (got["original_text"], got["status"]) == ("1+0+1; As required", "conflicting")


@pytest.mark.parametrize("name", ["Tab. Synthol 500 mg", "Synthol", "Normal Saline Nasal Spray", "Syp. Synthol 15 mg/ 5 ml", "Synthol 1+0+1"])
def test_a_medicines_name_is_never_taken_for_a_rule(name):
    item = {**reading_text._item("medication", name, "present", name), "id": "i1"}
    assert reading_text._nameless(item) is item


def test_as_required_below_a_medicine_is_its_rule_and_a_second_rule_is_asked_about():
    alone, both = (next(i for i in items_of(["Rx", "Tab. Synthol 500 mg", *more]) if i["category"] == "medication")["attributes"]["frequency"]
                   for more in (["As required"], ["1+0+1", "As required"]))
    assert (alone["original_text"], alone["status"]) == ("As required", "present")
    assert (both["original_text"], both["status"]) == ("1+0+1; As required", "ambiguous")


MED = ["Rx", "Tab. Synthol 500 mg", "1+0+1", "Synthol Nasal Spray"]
NOTICE = "SAMPLE PRESCRIPTION - NOT FOR TREATMENT"


def _texts(items, category):
    return [i["original_text"] for i in items if i["category"] == category]


@pytest.mark.parametrize("dose", [[], ["2 drops 3 times daily"]])
@pytest.mark.parametrize("heading", [[], ["General Advice"], ["Advice & Instructions:"]])
def test_general_advice_and_printed_words_are_not_the_last_medicines_rule(dose, heading):
    items = items_of([*MED, *dose, *heading, "Adequate fluid intake", "Avoid dust and smoke", NOTICE])
    assert [name for name, _ in medicines(items)] == ["Tab. Synthol 500 mg", "Synthol Nasal Spray"]
    assert all("special_instruction" not in attributes for _, attributes in medicines(items))
    assert " ".join(_texts(items, "advice")) == "Adequate fluid intake Avoid dust and smoke" and _texts(items, "other") == [NOTICE]
    assert "smoke" in reading_map.to_fields("prescription", items)["advice_text"]


def test_advice_that_was_misread_is_asked_about_and_one_line_stays_with_its_medicine():
    rule = lambda *lines: next(i for i in items_of([*MED, *lines]) if "Spray" in i["label"])["attributes"]["special_instruction"]  # noqa: E731
    assert rule("Adolatequate fluid intake", "Aund dist and smoke")["status"] == "ambiguous"
    assert (rule("Shake well")["original_text"], rule("Shake well")["status"]) == ("Shake well", "present")


def test_a_medicine_after_an_advice_line_is_still_a_medicine():
    items = items_of(["Rx", "Tab. Synthol 500 mg", "1+0+1", "Avoid dust and smoke", "Tab. Madeup 20 mg", "0+0+1 after meal"])
    assert medicines(items) == [("Tab. Synthol 500 mg", {"frequency": "1+0+1"}),
                                ("Tab. Madeup 20 mg", {"frequency": "0+0+1", "food_instruction": "after meal"})]
